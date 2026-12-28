"""Dedicated API Playground testing service with exact (Provider, Key, Model) binding."""

from datetime import datetime, timezone
from sqlalchemy.orm import Session
from app.core.errors import ConflictError, NotFoundError
from app.integrations.base import ChatRequestPayload, call_with_transient_retry
from app.models.entities import (
    ModelTestMessage,
    ModelTestSession,
    ProviderTestLog,
    UsageLog,
)
from app.services import provider_service
from app.services.provider_service import (
    get_decrypted_key_for_provider,
    get_owned_model,
    get_owned_provider,
)
from app.services.subscription_service import extract_token_metrics


def _extract_total_tokens(usage_metadata: dict | None) -> int | None:
    if not isinstance(usage_metadata, dict):
        return None
    for key in ("total_tokens", "totalTokenCount", "total"):
        val = usage_metadata.get(key)
        if isinstance(val, int):
            return val
    return None


def get_owned_playground_session(
    db: Session, user_id: str, session_id: str
) -> ModelTestSession:
    session = (
        db.query(ModelTestSession)
        .filter(ModelTestSession.id == session_id, ModelTestSession.user_id == user_id)
        .first()
    )
    if session is None:
        raise NotFoundError("Playground session not found.")
    return session


async def run_playground_prompt(
    db: Session,
    *,
    user_id: str,
    provider_id: str,
    credential_id: str | None = None,
    model_identifier: str,
    prompt: str,
) -> dict:
    """Execute one-shot live Playground prompt using exact provider & key without auto-fallback."""
    provider = get_owned_provider(db, user_id, provider_id)
    if not provider.is_enabled:
        raise ConflictError("Selected provider is disabled.")
    cred, api_key = get_decrypted_key_for_provider(
        db, user_id, provider, credential_id=credential_id
    )
    model = (
        db.query(provider_service.AIModel)
        .filter(
            provider_service.AIModel.user_id == user_id,
            provider_service.AIModel.provider_id == provider.id,
            provider_service.AIModel.model_identifier == model_identifier,
        )
        .first()
    )
    if model and model.discovered_by_credential_id != cred.id:
        raise ConflictError("Selected API key is not assigned to this model.")
    adapter = provider_service.get_provider_adapter(provider.provider_type, provider.base_url)

    completion = await call_with_transient_retry(
        lambda: adapter.generate_chat(
            api_key,
            ChatRequestPayload(
                model_identifier=model_identifier,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.2,
                max_output_tokens=1024,
            ),
        )
    )

    now = datetime.now(timezone.utc)
    cred.usage_count = (cred.usage_count or 0) + 1
    cred.last_used_at = now
    if completion.success:
        cred.validation_status = "valid"
        cred.last_validated_at = now
        cred.last_error_summary = None
    else:
        cred.last_error_summary = completion.error_summary

    in_tok, out_tok, tot_tok, est_cost, cost_src = extract_token_metrics(
        completion.usage_metadata, model_identifier
    )
    db.add(
        UsageLog(
            user_id=user_id,
            provider_id=provider.id,
            credential_id=cred.id,
            model_identifier=model_identifier,
            request_type="playground",
            status="success" if completion.success else "failed",
            latency_ms=completion.latency_ms,
            tokens_reported=tot_tok,
            input_tokens=in_tok,
            output_tokens=out_tok,
            estimated_cost_usd=est_cost,
            cost_source=cost_src,
            error_summary=None if completion.success else completion.error_summary,
        )
    )

    log = ProviderTestLog(
        user_id=user_id,
        provider_id=provider.id,
        credential_id=cred.id,
        model_identifier=model_identifier,
        test_type="prompt",
        status="success" if completion.success else "failed",
        latency_ms=completion.latency_ms,
        error_category=completion.error_category,
        error_summary="Test prompt completed." if completion.success else completion.error_summary,
        response_preview=completion.content[:400] if completion.success else None,
        usage_metadata=completion.usage_metadata,
    )
    db.add(log)
    db.commit()
    db.refresh(log)

    return {
        "log_id": log.id,
        "credential_id": cred.id,
        "credential_label": cred.label,
        "success": completion.success,
        "response_text": completion.content if completion.success else None,
        "latency_ms": completion.latency_ms,
        "error_category": completion.error_category,
        "error_summary": completion.error_summary,
        "usage_metadata": completion.usage_metadata,
        "usage_source": completion.usage_source,
    }


async def send_playground_session_message(
    db: Session,
    *,
    user_id: str,
    session_id: str,
    prompt: str,
    provider_id: str | None = None,
    credential_id: str | None = None,
    model_id: str | None = None,
    temperature: float = 0.3,
    max_output_tokens: int = 1024,
) -> tuple[ModelTestMessage, ModelTestMessage]:
    """Send message inside persistent Playground chat session strictly using selected Provider, Key & Model."""
    session = get_owned_playground_session(db, user_id, session_id)
    target_provider_id = provider_id or session.provider_id
    target_cred_id = credential_id or session.credential_id
    target_model_id = model_id or session.model_id

    if not target_provider_id or not target_cred_id or not target_model_id:
        raise ConflictError("Select Provider, API Key, and Model before testing in Playground.")

    provider = get_owned_provider(db, user_id, target_provider_id)
    if not provider.is_enabled:
        raise ConflictError(f"Provider '{provider.display_name}' is disabled.")

    cred, api_key = get_decrypted_key_for_provider(
        db, user_id, provider, credential_id=target_cred_id
    )
    model = get_owned_model(db, user_id, target_model_id)
    if model.provider_id != provider.id:
        raise ConflictError("Selected model does not belong to the selected provider.")
    if not model.discovered_by_credential_id or model.discovered_by_credential_id != cred.id:
        raise ConflictError("Selected API key is not assigned to this model. Each model can use only its assigned key.")

    user_msg = ModelTestMessage(
        user_id=user_id,
        session_id=session.id,
        role="user",
        content=prompt,
        provider_id=provider.id,
        credential_id=cred.id,
        model_identifier=model.model_identifier,
        status="completed",
    )
    db.add(user_msg)
    session.provider_id = provider.id
    session.credential_id = cred.id
    session.model_id = model.id
    db.commit()
    db.refresh(user_msg)

    history = (
        db.query(ModelTestMessage)
        .filter(
            ModelTestMessage.session_id == session.id,
            ModelTestMessage.status == "completed",
            ModelTestMessage.role.in_(["user", "assistant"]),
        )
        .order_by(ModelTestMessage.created_at.asc())
        .limit(20)
        .all()
    )
    messages_payload = [{"role": m.role, "content": m.content} for m in history]

    adapter = provider_service.get_provider_adapter(provider.provider_type, provider.base_url)
    completion = await call_with_transient_retry(
        lambda: adapter.generate_chat(
            api_key,
            ChatRequestPayload(
                model_identifier=model.model_identifier,
                messages=messages_payload,
                temperature=temperature,
                max_output_tokens=min(max_output_tokens, model.max_output_limit),
            ),
        )
    )

    now = datetime.now(timezone.utc)
    cred.usage_count = (cred.usage_count or 0) + 1
    cred.last_used_at = now
    model.last_tested_at = now

    if completion.success:
        cred.validation_status = "valid"
        cred.last_validated_at = now
        cred.last_error_summary = None
        model.last_error_summary = None
    else:
        cred.last_error_summary = completion.error_summary
        model.last_error_summary = completion.error_summary

    in_tok, out_tok, tot_tok, est_cost, cost_src = extract_token_metrics(
        completion.usage_metadata, model.model_identifier
    )
    assistant_msg = ModelTestMessage(
        user_id=user_id,
        session_id=session.id,
        role="assistant",
        content=completion.content if completion.success else "",
        provider_id=provider.id,
        credential_id=cred.id,
        model_identifier=model.model_identifier,
        status="completed" if completion.success else "error",
        latency_ms=completion.latency_ms,
        usage_metadata=completion.usage_metadata,
        usage_source=completion.usage_source,
        error_category=completion.error_category,
        error_message=completion.error_summary if not completion.success else None,
    )
    db.add(assistant_msg)
    db.add(
        UsageLog(
            user_id=user_id,
            provider_id=provider.id,
            credential_id=cred.id,
            model_identifier=model.model_identifier,
            request_type="playground",
            status="success" if completion.success else "failed",
            latency_ms=completion.latency_ms,
            tokens_reported=tot_tok,
            input_tokens=in_tok,
            output_tokens=out_tok,
            estimated_cost_usd=est_cost,
            cost_source=cost_src,
            error_summary=None if completion.success else completion.error_summary,
        )
    )
    db.add(
        ProviderTestLog(
            user_id=user_id,
            provider_id=provider.id,
            credential_id=cred.id,
            model_identifier=model.model_identifier,
            test_type="prompt",
            status="success" if completion.success else "failed",
            latency_ms=completion.latency_ms,
            error_category=completion.error_category,
            error_summary="Playground chat turn succeeded." if completion.success else completion.error_summary,
            response_preview=completion.content[:400] if completion.success else None,
            usage_metadata=completion.usage_metadata,
        )
    )
    db.commit()
    db.refresh(assistant_msg)
    return user_msg, assistant_msg
