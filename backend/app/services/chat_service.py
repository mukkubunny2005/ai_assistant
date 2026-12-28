"""Service layer for AI chat conversations, entitlement checks, memory context, and streaming."""

from collections.abc import AsyncIterator
from datetime import datetime, timezone
import json
from sqlalchemy.orm import Session
from app.core.errors import AppError, ConflictError, NotFoundError
from app.integrations.base import ChatRequestPayload, call_with_transient_retry
from app.integrations.registry import get_provider_adapter
from app.models.entities import (
    AIModel,
    AIProvider,
    AppSetting,
    ChatMessage,
    Conversation,
    UploadedFile,
    UserMemory,
)
from app.services.provider_service import (
    get_accessible_model,
    get_accessible_provider,
    get_decrypted_key_for_provider,
)
from app.services.subscription_service import (
    enforce_ai_request_allowed,
    extract_token_metrics,
    record_usage_log,
)


def get_owned_conversation(db: Session, user_id: str, conversation_id: str) -> Conversation:
    conv = (
        db.query(Conversation)
        .filter(Conversation.id == conversation_id, Conversation.user_id == user_id)
        .first()
    )
    if conv is None:
        raise NotFoundError("Conversation not found.")
    return conv


def _build_memory_context(db: Session, user_id: str, base_system: str | None) -> str | None:
    memories = (
        db.query(UserMemory)
        .filter(UserMemory.user_id == user_id)
        .order_by(UserMemory.importance.desc(), UserMemory.updated_at.desc())
        .limit(10)
        .all()
    )
    if not memories:
        return base_system
    mem_lines = "\n".join(f"- {m.memory_key}: {m.content}" for m in memories)
    prefix = (base_system or "").strip()
    return f"{prefix}\n\nUser Personal Memory:\n{mem_lines}".strip()


def _resolve_chat_context(
    db: Session,
    *,
    user_id: str,
    email: str,
    user_role: str,
    conversation: Conversation,
    provider_id_override: str | None,
    model_id_override: str | None,
    temperature_override: float | None,
    max_tokens_override: int | None,
    system_override: str | None,
    streaming: bool = False,
):
    settings_row = db.query(AppSetting).filter(AppSetting.user_id == user_id).first()
    if settings_row and not settings_row.ai_enabled:
        raise ConflictError("AI execution is currently paused in AI Configuration.")

    provider_id = provider_id_override or conversation.provider_id or (
        settings_row.default_provider_id if settings_row else None
    )
    model_id = model_id_override or conversation.model_id or (
        settings_row.default_model_id if settings_row else None
    )

    # Resolve a usable provider when the conversation and user settings do not
    # contain an explicit selection. Prefer the user's default provider, then
    # an enabled global provider. This avoids an unnecessary ENGINE_NOT_CONFIGURED
    # response for users who have already configured a provider and model.
    if not provider_id:
        default_provider = (
            db.query(AIProvider)
            .filter(
                AIProvider.user_id == user_id,
                AIProvider.is_enabled.is_(True),
            )
            .order_by(AIProvider.is_default.desc(), AIProvider.created_at.asc())
            .first()
        )
        if default_provider is None:
            default_provider = (
                db.query(AIProvider)
                .filter(
                    AIProvider.is_global_admin_managed.is_(True),
                    AIProvider.is_enabled.is_(True),
                )
                .order_by(AIProvider.is_default.desc(), AIProvider.created_at.asc())
                .first()
            )
        if default_provider:
            provider_id = default_provider.id
    if not model_id and provider_id:
        default_model = (
            db.query(AIModel)
            .filter(
                AIModel.provider_id == provider_id,
                AIModel.is_enabled.is_(True),
                AIModel.discovered_by_credential_id.isnot(None),
            )
            .order_by(AIModel.is_default.desc(), AIModel.created_at.asc())
            .first()
        )
        if default_model:
            model_id = default_model.id

    if not provider_id or not model_id:
        raise AppError(
            "ENGINE_NOT_CONFIGURED",
            "AI Engine is not configured yet. Add and enable a provider, connect an API key, then discover or add and enable at least one model.",
            status_code=422,
        )

    provider = get_accessible_provider(db, user_id, provider_id)
    if not provider.is_enabled:
        raise ConflictError("Selected AI provider is currently disabled.")

    model = get_accessible_model(db, user_id, model_id)
    if not model.is_enabled:
        raise ConflictError("Selected AI model is currently disabled.")

    ent = enforce_ai_request_allowed(
        db,
        user_id=user_id,
        email=email,
        user_role=user_role,
        provider_type=provider.provider_type,
        model_allowed_plans=model.allowed_plan_slugs,
        streaming=streaming,
    )

    temperature = (
        temperature_override
        if temperature_override is not None
        else (settings_row.temperature if settings_row else 0.4)
    )
    max_tokens = (
        max_tokens_override
        if max_tokens_override is not None
        else (settings_row.max_output_tokens if settings_row else 2048)
    )
    if max_tokens > model.max_output_limit:
        raise AppError(
            "TOKEN_LIMIT_EXCEEDED",
            f"Requested max_output_tokens ({max_tokens}) exceeds model limit ({model.max_output_limit}).",
            status_code=422,
        )

    raw_system = (
        system_override
        or conversation.system_instructions_override
        or (settings_row.system_instructions if settings_row else None)
    )
    system_prompt = (
        _build_memory_context(db, user_id, raw_system)
        if ent.effective_features.get("personal_memory", True)
        else raw_system
    )
    context_turns = settings_row.context_turns if settings_row else 12

    return settings_row, provider, model, temperature, max_tokens, system_prompt, context_turns


def _load_history_messages(db: Session, conversation_id: str, limit: int) -> list[dict[str, str]]:
    rows = (
        db.query(ChatMessage)
        .filter(
            ChatMessage.conversation_id == conversation_id,
            ChatMessage.status == "completed",
            ChatMessage.role.in_(["user", "assistant"]),
        )
        .order_by(ChatMessage.created_at.desc())
        .limit(limit)
        .all()
    )
    rows.reverse()
    return [{"role": row.role, "content": row.content} for row in rows]


def _extract_total_tokens(usage_metadata: dict | None) -> int | None:
    if not isinstance(usage_metadata, dict):
        return None
    for key in ("total_tokens", "totalTokenCount"):
        val = usage_metadata.get(key)
        if isinstance(val, int):
            return val
    return None


async def execute_chat_completion(
    db: Session,
    *,
    user_id: str,
    email: str = "",
    user_role: str = "user",
    conversation_id: str,
    prompt: str,
    provider_id: str | None = None,
    model_id: str | None = None,
    temperature: float | None = None,
    max_output_tokens: int | None = None,
    system_instructions: str | None = None,
    attachment_ids: list[str] | None = None,
) -> tuple[ChatMessage, ChatMessage]:
    conv = get_owned_conversation(db, user_id, conversation_id)
    settings_row, provider, model, temp, max_tok, sys_prompt, turns = _resolve_chat_context(
        db,
        user_id=user_id,
        email=email,
        user_role=user_role,
        conversation=conv,
        provider_id_override=provider_id,
        model_id_override=model_id,
        temperature_override=temperature,
        max_tokens_override=max_output_tokens,
        system_override=system_instructions,
        streaming=False,
    )

    if model.provider_id != provider.id or not model.discovered_by_credential_id:
        raise ConflictError("Selected model has no valid API key assigned for this provider.")
    cred, api_key = get_decrypted_key_for_provider(
        db, user_id, provider, credential_id=model.discovered_by_credential_id
    )

    clean_attachment_ids = [aid for aid in (attachment_ids or []) if aid]
    attachment_blocks: list[str] = []
    if clean_attachment_ids:
        attached_files = (
            db.query(UploadedFile)
            .filter(UploadedFile.user_id == user_id, UploadedFile.id.in_(clean_attachment_ids))
            .all()
        )
        if len(attached_files) != len(set(clean_attachment_ids)):
            raise NotFoundError("One or more attached files could not be accessed.")
        for f in attached_files:
            excerpt = (f.extracted_text or "")[:12_000]
            attachment_blocks.append(f"[Attached File: {f.filename} ({f.mime_type})]\n{excerpt}")

    user_msg = ChatMessage(
        user_id=user_id,
        conversation_id=conv.id,
        role="user",
        content=prompt,
        attachment_ids=clean_attachment_ids,
        status="completed",
    )
    db.add(user_msg)
    if conv.title == "New Conversation":
        conv.title = prompt[:48] + ("…" if len(prompt) > 48 else "")
    conv.provider_id = provider.id
    conv.model_id = model.id
    conv.last_message_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(user_msg)

    history = _load_history_messages(db, conv.id, turns)
    if attachment_blocks and history and history[-1]["role"] == "user":
        history[-1] = {
            "role": "user",
            "content": "\n\n".join(attachment_blocks) + f"\n\nUser Message: {history[-1]['content']}",
        }
    payload = ChatRequestPayload(
        model_identifier=model.model_identifier,
        messages=history,
        system_instructions=sys_prompt,
        temperature=temp,
        max_output_tokens=max_tok,
    )

    adapter = get_provider_adapter(provider.provider_type, provider.base_url)
    result = await call_with_transient_retry(lambda: adapter.generate_chat(api_key, payload))
    used_provider = provider
    used_model = model
    used_cred = cred

    if (
        not result.success
        and settings_row
        and settings_row.fallback_provider_id
        and settings_row.fallback_model_id
        and settings_row.fallback_provider_id != provider.id
    ):
        try:
            fb_provider = get_accessible_provider(db, user_id, settings_row.fallback_provider_id)
            fb_model: AIModel = get_accessible_model(db, user_id, settings_row.fallback_model_id)
            if fb_provider.is_enabled and fb_model.is_enabled:
                if fb_model.provider_id != fb_provider.id or not fb_model.discovered_by_credential_id:
                    raise ConflictError("Fallback model has no API key assigned to it.")
                fb_cred, fb_key = get_decrypted_key_for_provider(
                    db, user_id, fb_provider, credential_id=fb_model.discovered_by_credential_id
                )
                fb_adapter = get_provider_adapter(fb_provider.provider_type, fb_provider.base_url)
                fb_payload = ChatRequestPayload(
                    model_identifier=fb_model.model_identifier,
                    messages=history,
                    system_instructions=sys_prompt,
                    temperature=temp,
                    max_output_tokens=min(max_tok, fb_model.max_output_limit),
                )
                fb_result = await call_with_transient_retry(
                    lambda: fb_adapter.generate_chat(fb_key, fb_payload)
                )
                if fb_result.success:
                    result = fb_result
                    used_provider = fb_provider
                    used_model = fb_model
                    used_cred = fb_cred
        except Exception:
            pass

    now = datetime.now(timezone.utc)
    used_cred.usage_count = (used_cred.usage_count or 0) + 1
    used_cred.last_used_at = now
    if result.success:
        used_cred.last_error_summary = None
    else:
        used_cred.last_error_summary = result.error_summary

    assistant_msg = ChatMessage(
        user_id=user_id,
        conversation_id=conv.id,
        role="assistant",
        content=result.content if result.success else "",
        provider_id=used_provider.id,
        model_identifier=used_model.model_identifier,
        status="completed" if result.success else "error",
        latency_ms=result.latency_ms,
        usage_metadata=result.usage_metadata,
        usage_source=result.usage_source,
        error_message=result.error_summary if not result.success else None,
    )
    db.add(assistant_msg)
    conv.last_message_at = now
    db.commit()
    db.refresh(assistant_msg)

    in_tok, out_tok, tot_tok, est_cost, cost_src = extract_token_metrics(
        result.usage_metadata, used_model.model_identifier
    )
    record_usage_log(
        db,
        user_id=user_id,
        provider_id=used_provider.id,
        model_identifier=used_model.model_identifier,
        request_type="chat",
        status="success" if result.success else "failed",
        latency_ms=result.latency_ms,
        tokens_reported=tot_tok,
        input_tokens=in_tok,
        output_tokens=out_tok,
        estimated_cost_usd=est_cost,
        cost_source=cost_src,
    )
    return user_msg, assistant_msg


async def stream_chat_completion(
    db: Session,
    *,
    user_id: str,
    email: str = "",
    user_role: str = "user",
    conversation_id: str,
    prompt: str,
    provider_id: str | None = None,
    model_id: str | None = None,
    temperature: float | None = None,
    max_output_tokens: int | None = None,
    system_instructions: str | None = None,
) -> AsyncIterator[str]:
    conv = get_owned_conversation(db, user_id, conversation_id)
    _settings_row, provider, model, temp, max_tok, sys_prompt, turns = _resolve_chat_context(
        db,
        user_id=user_id,
        email=email,
        user_role=user_role,
        conversation=conv,
        provider_id_override=provider_id,
        model_id_override=model_id,
        temperature_override=temperature,
        max_tokens_override=max_output_tokens,
        system_override=system_instructions,
        streaming=True,
    )
    if model.provider_id != provider.id or not model.discovered_by_credential_id:
        raise ConflictError("Selected model has no valid API key assigned for this provider.")
    cred, api_key = get_decrypted_key_for_provider(
        db, user_id, provider, credential_id=model.discovered_by_credential_id
    )

    user_msg = ChatMessage(
        user_id=user_id,
        conversation_id=conv.id,
        role="user",
        content=prompt,
        status="completed",
    )
    db.add(user_msg)
    db.commit()

    history = _load_history_messages(db, conv.id, turns)
    payload = ChatRequestPayload(
        model_identifier=model.model_identifier,
        messages=history,
        system_instructions=sys_prompt,
        temperature=temp,
        max_output_tokens=max_tok,
    )
    adapter = get_provider_adapter(provider.provider_type, provider.base_url)

    chunks: list[str] = []
    try:
        async for delta in adapter.stream_chat(api_key, payload):
            chunks.append(delta)
            yield f"data: {json.dumps({'delta': delta})}\n\n"
        full_text = "".join(chunks)
        assistant_msg = ChatMessage(
            user_id=user_id,
            conversation_id=conv.id,
            role="assistant",
            content=full_text,
            provider_id=provider.id,
            model_identifier=model.model_identifier,
            status="completed",
            usage_source="unavailable",
        )
        db.add(assistant_msg)
        conv.last_message_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(assistant_msg)
        record_usage_log(
            db,
            user_id=user_id,
            provider_id=provider.id,
            model_identifier=model.model_identifier,
            request_type="chat_stream",
            status="success",
        )
        yield f"data: {json.dumps({'done': True, 'message_id': assistant_msg.id})}\n\n"
    except Exception as exc:
        err_msg = str(exc)[:300]
        assistant_msg = ChatMessage(
            user_id=user_id,
            conversation_id=conv.id,
            role="assistant",
            content="",
            provider_id=provider.id,
            model_identifier=model.model_identifier,
            status="error",
            error_message=err_msg,
            usage_source="unavailable",
        )
        db.add(assistant_msg)
        db.commit()
        record_usage_log(
            db,
            user_id=user_id,
            provider_id=provider.id,
            model_identifier=model.model_identifier,
            request_type="chat_stream",
            status="failed",
        )
        yield f"data: {json.dumps({'error': err_msg})}\n\n"
