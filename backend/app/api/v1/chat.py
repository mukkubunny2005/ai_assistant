"""API v1 routes for conversations and real AI chat completions / streaming."""

from fastapi import APIRouter, Depends, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from app.core.errors import AppError
from app.core.rate_limit import enforce_rate_limit
from app.core.security import AuthenticatedUser, get_current_user
from app.db.session import get_db
from app.models.entities import ChatMessage, Conversation
from app.schemas.chat import (
    ChatCompletionRequest,
    ChatMessageOut,
    ChatRegenerateRequest,
    ConversationCreate,
    ConversationOut,
    ConversationUpdate,
)
from app.services.chat_service import (
    execute_chat_completion,
    get_owned_conversation,
    stream_chat_completion,
)

router = APIRouter(tags=["chat"], dependencies=[Depends(enforce_rate_limit)])


@router.get("/conversations", response_model=list[ConversationOut])
def list_conversations(
    q: str | None = None,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Conversation).filter(Conversation.user_id == user.user_id)
    if q:
        query = query.filter(Conversation.title.ilike(f"%{q.strip()}%"))
    return query.order_by(Conversation.last_message_at.desc()).all()


@router.post("/conversations", response_model=ConversationOut, status_code=status.HTTP_201_CREATED)
def create_conversation(
    body: ConversationCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = Conversation(
        user_id=user.user_id,
        title=body.title.strip(),
        provider_id=body.provider_id,
        model_id=body.model_id,
        system_instructions_override=body.system_instructions_override,
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return conv


@router.get("/conversations/{conversation_id}/messages", response_model=list[ChatMessageOut])
def list_messages(
    conversation_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_owned_conversation(db, user.user_id, conversation_id)
    return (
        db.query(ChatMessage)
        .filter(
            ChatMessage.conversation_id == conversation_id,
            ChatMessage.user_id == user.user_id,
        )
        .order_by(ChatMessage.created_at.asc())
        .all()
    )


@router.patch("/conversations/{conversation_id}", response_model=ConversationOut)
def update_conversation(
    conversation_id: str,
    body: ConversationUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = get_owned_conversation(db, user.user_id, conversation_id)
    if body.title is not None:
        conv.title = body.title.strip()
    if body.provider_id is not None:
        conv.provider_id = body.provider_id
    if body.model_id is not None:
        conv.model_id = body.model_id
    if body.system_instructions_override is not None:
        conv.system_instructions_override = body.system_instructions_override
    if body.is_archived is not None:
        conv.is_archived = body.is_archived
    db.commit()
    db.refresh(conv)
    return conv


@router.delete("/conversations/{conversation_id}/messages", status_code=status.HTTP_204_NO_CONTENT)
def clear_conversation_messages(
    conversation_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_owned_conversation(db, user.user_id, conversation_id)
    db.query(ChatMessage).filter(
        ChatMessage.conversation_id == conversation_id,
        ChatMessage.user_id == user.user_id,
    ).delete()
    db.commit()


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conversation_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = get_owned_conversation(db, user.user_id, conversation_id)
    db.delete(conv)
    db.commit()


@router.post("/chat/completions")
async def create_chat_completion(
    body: ChatCompletionRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user_msg, assistant_msg = await execute_chat_completion(
        db,
        user_id=user.user_id,
        email=user.email,
        user_role=user.role,
        conversation_id=body.conversation_id,
        prompt=body.prompt,
        provider_id=body.provider_id,
        model_id=body.model_id,
        temperature=body.temperature,
        max_output_tokens=body.max_output_tokens,
        system_instructions=body.system_instructions,
        attachment_ids=body.attachment_ids,
    )
    return {
        "user_message": ChatMessageOut.model_validate(user_msg),
        "assistant_message": ChatMessageOut.model_validate(assistant_msg),
    }


@router.post("/chat/stream")
async def stream_chat(
    body: ChatCompletionRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return StreamingResponse(
        stream_chat_completion(
            db,
            user_id=user.user_id,
            email=user.email,
            user_role=user.role,
            conversation_id=body.conversation_id,
            prompt=body.prompt,
            provider_id=body.provider_id,
            model_id=body.model_id,
            temperature=body.temperature,
            max_output_tokens=body.max_output_tokens,
            system_instructions=body.system_instructions,
        ),
        media_type="text/event-stream",
    )


@router.post("/chat/regenerate")
async def regenerate_last_response(
    body: ChatRegenerateRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_owned_conversation(db, user.user_id, body.conversation_id)
    last_user_msg = (
        db.query(ChatMessage)
        .filter(
            ChatMessage.conversation_id == body.conversation_id,
            ChatMessage.user_id == user.user_id,
            ChatMessage.role == "user",
        )
        .order_by(ChatMessage.created_at.desc())
        .first()
    )
    if last_user_msg is None:
        raise AppError("NO_USER_MESSAGE", "No user prompt found to regenerate.", status_code=422)

    _u, assistant_msg = await execute_chat_completion(
        db,
        user_id=user.user_id,
        email=user.email,
        user_role=user.role,
        conversation_id=body.conversation_id,
        prompt=last_user_msg.content,
        provider_id=body.provider_id,
        model_id=body.model_id,
    )
    return {"assistant_message": ChatMessageOut.model_validate(assistant_msg)}
