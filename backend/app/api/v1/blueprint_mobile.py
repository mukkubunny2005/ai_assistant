"""Blueprint Mobile API v1 routes (Auth lifecycle, Models, Tools, Agents, Billing, Support, Privacy)."""

from datetime import datetime, timedelta, timezone
import hashlib
import secrets
import time
from typing import Any
from fastapi import APIRouter, Depends, Header, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.core.errors import AppError, ForbiddenError, NotFoundError
from app.core.rate_limit import enforce_rate_limit
from app.core.security import AuthenticatedUser, get_current_user
from app.core.totp import hash_token
from app.db.session import get_db, seed_platform_defaults
from app.models.blueprint_entities import (
    AIAgent,
    AgentActionRequest,
    AgentCapability,
    AgentConsent,
    AppConfigVersion,
    DevicePermission,
    DevicePushToken,
    DocumentationArticle,
    FileProcessingTask,
    InvoiceRecord,
    NotificationPreference,
    PaymentGatewayOrder,
    PlanAgentAccess,
    PlanModelAccess,
    RefundRequest,
    SupportMessage,
    SupportTicket,
    TemporaryObjectRef,
    ToolExecutionRecord,
    UserAgentPreference,
    UserConsentRecord,
    UserDataRequest,
    UserModelPreference,
    UserSession,
    UserVerificationEvent,
)
from app.models.entities import (
    AIModel,
    AIProvider,
    ChatMessage,
    Conversation,
    GlobalAppControl,
    PaymentRecord,
    Profile,
    SubscriptionPlan,
    UserSubscription,
)
from app.services.audit_service import create_notification, record_audit_log
from app.services.subscription_service import get_plan_by_slug, resolve_effective_entitlements

router = APIRouter(tags=["blueprint-mobile"], dependencies=[Depends(enforce_rate_limit)])


# ---------------------------------------------------------------------------
# Public App Config Version & FAQ
# ---------------------------------------------------------------------------
@router.get("/app/config")
def get_versioned_app_config(db: Session = Depends(get_db)):
    seed_platform_defaults(db)
    ctrl = db.get(GlobalAppControl, "global")
    cfg = (
        db.query(AppConfigVersion)
        .filter(AppConfigVersion.is_active.is_(True))
        .order_by(AppConfigVersion.created_at.desc())
        .first()
    )
    return {
        "deployment_version": get_settings().deployment_version,
        "version_label": cfg.version_label if cfg else "1.0.0",
        "terms_version": cfg.terms_version if cfg else "1.0",
        "privacy_version": cfg.privacy_version if cfg else "1.0",
        "min_supported_version": ctrl.min_supported_app_version if ctrl else "1.0.0",
        "maintenance_mode": ctrl.maintenance_mode if ctrl else False,
        "maintenance_message": ctrl.maintenance_message if ctrl else "",
        "emergency_ai_stop": ctrl.emergency_ai_stop if ctrl else False,
        "enabled_features": ctrl.enabled_features if ctrl else {},
    }


@router.get("/faq")
def list_public_faq(q: str = Query(default=""), db: Session = Depends(get_db)):
    seed_platform_defaults(db)
    query = db.query(DocumentationArticle).filter(DocumentationArticle.is_public_faq.is_(True))
    if q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(
            or_(
                DocumentationArticle.title.ilike(like),
                DocumentationArticle.content_markdown.ilike(like),
            )
        )
    rows = query.order_by(DocumentationArticle.updated_at.desc()).all()
    return [
        {"id": r.id, "slug": r.slug, "title": r.title, "content_markdown": r.content_markdown}
        for r in rows
    ]


# ---------------------------------------------------------------------------
# Auth Lifecycle, Consent & Session Management
# ---------------------------------------------------------------------------
class VerifyContactRequest(BaseModel):
    channel: str = Field(pattern="^(email|phone)$")
    status: str = Field(default="requested", pattern="^(requested|verified|failed)$")


class ForgotPasswordRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)


class ResetPasswordRequest(BaseModel):
    reset_token: str = Field(min_length=6, max_length=512)
    new_password: str = Field(min_length=8, max_length=128)


class ConsentRecordRequest(BaseModel):
    policy_type: str = Field(default="terms_privacy", max_length=48)
    policy_version: str = Field(min_length=1, max_length=32)
    accepted: bool
    analytics_opt_in: bool = False


class ProfileUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=160)
    timezone: str | None = Field(default=None, max_length=64)
    language: str | None = Field(default=None, max_length=16)


@router.post("/auth/verify")
def record_contact_verification(
    body: VerifyContactRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Record verification event metadata only — OTP values are NEVER accepted or logged."""
    evt = UserVerificationEvent(
        user_id=user.user_id,
        channel=body.channel,
        event_type="contact_verification",
        status=body.status,
    )
    db.add(evt)
    db.commit()
    return {"id": evt.id, "channel": evt.channel, "status": evt.status}


@router.post("/auth/forgot-password")
def forgot_password_generic(_body: ForgotPasswordRequest):
    """Non-enumerating password recovery endpoint (never reveals whether account exists)."""
    return {
        "accepted": True,
        "message": "If an account exists for that email, a password recovery link has been dispatched via your identity provider.",
    }


@router.post("/auth/reset-password")
def reset_password_info(_body: ResetPasswordRequest):
    """Delegates password reset completion to configured Supabase Auth recovery session."""
    return {
        "accepted": True,
        "message": "Submit password updates through the active Supabase Auth recovery link session.",
    }


@router.post("/auth/refresh")
def refresh_session_notice():
    return {
        "mode": "supabase_auth",
        "message": "Refresh tokens are rotated directly via Supabase Auth /auth/v1/token?grant_type=refresh_token.",
    }


@router.post("/auth/logout")
def logout_current_session(
    authorization: str | None = Header(default=None),
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if authorization and authorization.lower().startswith("bearer "):
        tok_hash = hash_token(authorization[7:].strip())
        sess = (
            db.query(UserSession)
            .filter(UserSession.user_id == user.user_id, UserSession.session_token_hash == tok_hash)
            .first()
        )
        if sess:
            sess.revoked_at = datetime.now(timezone.utc)
            db.commit()
    return {"signed_out": True}


@router.get("/auth/sessions")
def list_user_sessions(
    authorization: str | None = Header(default=None),
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if authorization and authorization.lower().startswith("bearer "):
        tok_hash = hash_token(authorization[7:].strip())
        existing = db.query(UserSession).filter(UserSession.session_token_hash == tok_hash).first()
        if existing is None:
            db.add(
                UserSession(
                    user_id=user.user_id,
                    device_label="Current Session",
                    platform="mobile_or_web",
                    session_token_hash=tok_hash,
                )
            )
            db.commit()
    rows = (
        db.query(UserSession)
        .filter(UserSession.user_id == user.user_id, UserSession.revoked_at.is_(None))
        .order_by(UserSession.last_seen_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "device_label": r.device_label,
            "platform": r.platform,
            "last_seen_at": r.last_seen_at,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.delete("/auth/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_user_session(
    session_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sess = (
        db.query(UserSession)
        .filter(UserSession.id == session_id, UserSession.user_id == user.user_id)
        .first()
    )
    if sess is None:
        raise NotFoundError("Session not found.")
    sess.revoked_at = datetime.now(timezone.utc)
    db.commit()


@router.post("/consents", status_code=status.HTTP_201_CREATED)
def save_user_consent(
    body: ConsentRecordRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    row = UserConsentRecord(
        user_id=user.user_id,
        policy_type=body.policy_type,
        policy_version=body.policy_version,
        accepted=body.accepted,
        analytics_opt_in=body.analytics_opt_in,
        accepted_at=now if body.accepted else None,
        revoked_at=None if body.accepted else now,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "policy_type": row.policy_type,
        "policy_version": row.policy_version,
        "accepted": row.accepted,
        "analytics_opt_in": row.analytics_opt_in,
        "accepted_at": row.accepted_at,
    }


@router.get("/consents")
def list_user_consents(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(UserConsentRecord)
        .filter(UserConsentRecord.user_id == user.user_id)
        .order_by(UserConsentRecord.created_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "policy_type": r.policy_type,
            "policy_version": r.policy_version,
            "accepted": r.accepted,
            "analytics_opt_in": r.analytics_opt_in,
            "accepted_at": r.accepted_at,
            "revoked_at": r.revoked_at,
        }
        for r in rows
    ]


@router.get("/me")
def get_me(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.get(Profile, user.user_id)
    if profile is None:
        raise NotFoundError("Profile not found.")
    return {
        "id": profile.id,
        "email": profile.email,
        "full_name": profile.full_name,
        "timezone": profile.timezone,
        "language": profile.language,
        "role": profile.role,
        "account_status": profile.account_status,
        "created_at": profile.created_at,
    }


@router.patch("/me")
def update_me(
    body: ProfileUpdateRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.get(Profile, user.user_id)
    if profile is None:
        raise NotFoundError("Profile not found.")
    if body.full_name is not None:
        profile.full_name = body.full_name.strip()
    if body.timezone is not None:
        profile.timezone = body.timezone.strip()
    if body.language is not None:
        profile.language = body.language.strip()
    db.commit()
    db.refresh(profile)
    return {
        "id": profile.id,
        "email": profile.email,
        "full_name": profile.full_name,
        "timezone": profile.timezone,
        "language": profile.language,
        "role": profile.role,
    }


# ---------------------------------------------------------------------------
# Entitled Models & Safe Details (NEVER returns provider keys!)
# ---------------------------------------------------------------------------
@router.get("/models/available")
def list_available_models(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ent = resolve_effective_entitlements(db, user_id=user.user_id, email=user.email)
    plan_slug = ent.plan.slug
    providers = {p.id: p for p in db.query(AIProvider).all()}
    explicit_access = {
        r.model_id: r.is_allowed
        for r in db.query(PlanModelAccess).filter(PlanModelAccess.plan_id == ent.plan.id).all()
    }
    models = db.query(AIModel).filter(AIModel.is_enabled.is_(True)).all()
    out = []
    for m in models:
        prov = providers.get(m.provider_id)
        if not prov or not prov.is_enabled:
            continue
        if not (m.user_id == user.user_id or prov.is_global_admin_managed):
            continue
        # Only expose Admin-added (manual) global models to mobile users, never discovered clutter.
        if prov.is_global_admin_managed and m.user_id != user.user_id and m.source != "manual":
            continue
        allowed_slugs = m.allowed_plan_slugs or ["free", "pro", "premium"]
        if m.id in explicit_access:
            allowed = explicit_access[m.id]
        else:
            allowed = user.role == "admin" or plan_slug in allowed_slugs
        if not allowed:
            continue
        out.append(
            {
                "id": m.id,
                "provider_id": m.provider_id,
                "provider_label": prov.display_name,
                "provider_type": prov.provider_type,
                "model_identifier": m.model_identifier,
                "display_name": m.display_name,
                "capabilities": m.capabilities or ["chat"],
                "context_window": m.context_window,
                "max_output_limit": m.max_output_limit,
                "availability": prov.connection_status,
            }
        )
    return out


@router.get("/models/{model_id}")
def get_safe_model_details(
    model_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = db.get(AIModel, model_id)
    if m is None or not m.is_enabled:
        raise NotFoundError("Model not found or disabled.")
    prov = db.get(AIProvider, m.provider_id)
    if prov is None or not (m.user_id == user.user_id or prov.is_global_admin_managed):
        raise NotFoundError("Model not found.")
    ent = resolve_effective_entitlements(db, user_id=user.user_id, email=user.email)
    allowed_slugs = m.allowed_plan_slugs or ["free", "pro", "premium"]
    if user.role != "admin" and ent.plan.slug not in allowed_slugs:
        raise ForbiddenError("Your current subscription plan does not include this model.")
    return {
        "id": m.id,
        "provider_label": prov.display_name,
        "provider_type": prov.provider_type,
        "model_identifier": m.model_identifier,
        "display_name": m.display_name,
        "capabilities": m.capabilities or ["chat"],
        "context_window": m.context_window,
        "max_output_limit": m.max_output_limit,
        "availability": prov.connection_status,
        "notes": m.notes,
    }


class ModelPrefUpdate(BaseModel):
    default_model_id: str | None = None
    response_style: str = Field(default="balanced", pattern="^(concise|balanced|detailed)$")


@router.put("/models/preferences")
def update_model_preferences(
    body: ModelPrefUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pref = db.query(UserModelPreference).filter(UserModelPreference.user_id == user.user_id).first()
    if pref is None:
        pref = UserModelPreference(user_id=user.user_id)
        db.add(pref)
    pref.default_model_id = body.default_model_id
    pref.response_style = body.response_style
    db.commit()
    return {"default_model_id": pref.default_model_id, "response_style": pref.response_style}


# ---------------------------------------------------------------------------
# Private Chat Search & User-Initiated Export
# ---------------------------------------------------------------------------
@router.get("/chat/search")
def search_own_chats(
    q: str = Query(min_length=1, max_length=120),
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    like = f"%{q.strip()}%"
    convs = (
        db.query(Conversation)
        .filter(Conversation.user_id == user.user_id, Conversation.title.ilike(like))
        .order_by(Conversation.updated_at.desc())
        .limit(20)
        .all()
    )
    msgs = (
        db.query(ChatMessage)
        .filter(ChatMessage.user_id == user.user_id, ChatMessage.content.ilike(like))
        .order_by(ChatMessage.created_at.desc())
        .limit(25)
        .all()
    )
    return {
        "conversations": [{"id": c.id, "title": c.title, "updated_at": c.updated_at} for c in convs],
        "messages": [
            {
                "id": m.id,
                "conversation_id": m.conversation_id,
                "role": m.role,
                "snippet": m.content[:180],
                "created_at": m.created_at,
            }
            for m in msgs
        ],
    }


@router.post("/chat/conversations/{conversation_id}/export")
def export_own_conversation(
    conversation_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = (
        db.query(Conversation)
        .filter(Conversation.id == conversation_id, Conversation.user_id == user.user_id)
        .first()
    )
    if conv is None:
        raise NotFoundError("Conversation not found.")
    msgs = (
        db.query(ChatMessage)
        .filter(ChatMessage.conversation_id == conv.id, ChatMessage.user_id == user.user_id)
        .order_by(ChatMessage.created_at.asc())
        .all()
    )
    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "conversation": {"id": conv.id, "title": conv.title, "created_at": conv.created_at},
        "messages": [
            {"role": m.role, "content": m.content, "model": m.model_identifier, "created_at": m.created_at}
            for m in msgs
        ],
    }


# ---------------------------------------------------------------------------
# Opaque Scoped File Processing Tasks & AI Tools
# ---------------------------------------------------------------------------
class FileTaskCreateRequest(BaseModel):
    mime_category: str = Field(default="document", pattern="^(pdf|image|office|data|document)$")
    size_bytes: int = Field(ge=1, le=50_000_000)
    consent_accepted: bool
    consent_version: str = Field(default="1.0", max_length=24)


class ToolRunRequest(BaseModel):
    query: str = Field(min_length=2, max_length=4000)
    scope: str = Field(default="general", max_length=120)
    data_payload: str | None = Field(default=None, max_length=20000)


@router.post("/files/tasks", status_code=status.HTTP_201_CREATED)
def create_scoped_file_task(
    body: FileTaskCreateRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not body.consent_accepted:
        raise AppError("CONSENT_REQUIRED", "Explicit file processing consent is required.", status_code=422)
    settings = get_settings()
    if body.size_bytes > settings.max_upload_bytes:
        raise AppError("FILE_TOO_LARGE", f"Maximum file size is {settings.max_upload_bytes // (1024 * 1024)} MB.", status_code=413)
    band = (
        "tiny" if body.size_bytes < 50_000 else
        "small" if body.size_bytes < 1_000_000 else
        "medium" if body.size_bytes < 5_000_000 else
        "large"
    )
    expires = datetime.now(timezone.utc) + timedelta(minutes=settings.file_retention_minutes)
    task = FileProcessingTask(
        user_id=user.user_id,
        opaque_task_ref=f"ft_{secrets.token_hex(10)}",
        mime_category=body.mime_category,
        size_band=band,
        status="pending_upload",
        consent_accepted=True,
        consent_version=body.consent_version,
        expires_at=expires,
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return {
        "id": task.id,
        "opaque_task_ref": task.opaque_task_ref,
        "mime_category": task.mime_category,
        "size_band": task.size_band,
        "status": task.status,
        "expires_at": task.expires_at,
    }


@router.post("/files/tasks/{task_id}/upload-session")
def create_scoped_upload_session(
    task_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = (
        db.query(FileProcessingTask)
        .filter(FileProcessingTask.id == task_id, FileProcessingTask.user_id == user.user_id)
        .first()
    )
    if task is None:
        raise NotFoundError("File processing task not found.")
    obj_key = f"tmp_{secrets.token_hex(16)}"
    expires = datetime.now(timezone.utc) + timedelta(minutes=15)
    ref = TemporaryObjectRef(
        user_id=user.user_id,
        task_id=task.id,
        opaque_object_key=obj_key,
        expires_at=expires,
    )
    db.add(ref)
    task.status = "awaiting_upload"
    db.commit()
    return {
        "task_id": task.id,
        "opaque_object_key": obj_key,
        "upload_endpoint": "/api/v1/files/upload",
        "expires_at": expires,
        "retention_notice": f"Temporary object expires automatically after {get_settings().file_retention_minutes} minutes.",
    }


@router.get("/files/tasks/{task_id}")
def get_file_task_status(
    task_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = (
        db.query(FileProcessingTask)
        .filter(FileProcessingTask.id == task_id, FileProcessingTask.user_id == user.user_id)
        .first()
    )
    if task is None:
        raise NotFoundError("File processing task not found.")
    return {
        "id": task.id,
        "opaque_task_ref": task.opaque_task_ref,
        "mime_category": task.mime_category,
        "size_band": task.size_band,
        "status": task.status,
        "duration_ms": task.duration_ms,
        "error_category": task.error_category,
        "expires_at": task.expires_at,
        "deleted_at": task.deleted_at,
    }


@router.delete("/files/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_file_task(
    task_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = (
        db.query(FileProcessingTask)
        .filter(FileProcessingTask.id == task_id, FileProcessingTask.user_id == user.user_id)
        .first()
    )
    if task is None:
        raise NotFoundError("File processing task not found.")
    now = datetime.now(timezone.utc)
    task.status = "deleted"
    task.deleted_at = now
    db.query(TemporaryObjectRef).filter(TemporaryObjectRef.task_id == task.id).update(
        {"deleted_at": now}
    )
    db.commit()


@router.post("/tools/web-research")
def run_web_research_tool(
    body: ToolRunRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    started = time.perf_counter()
    result = {
        "query": body.query,
        "scope": body.scope,
        "status": "queued_local_synthesis",
        "findings": [
            "Web research provider connector is ready for upstream search API credentials.",
            "Configure an AI provider in Chat or attach a search integration in Admin -> Integrations to fetch live citations.",
        ],
        "sources": [],
    }
    latency_ms = int((time.perf_counter() - started) * 1000)
    rec = ToolExecutionRecord(
        user_id=user.user_id,
        tool_type="web_research",
        input_summary=body.query[:240],
        result_payload=result,
        status="completed",
        latency_ms=latency_ms,
    )
    db.add(rec)
    db.commit()
    return {"id": rec.id, "tool_type": rec.tool_type, "result": result, "created_at": rec.created_at}


@router.post("/tools/data-analysis")
def run_data_analysis_tool(
    body: ToolRunRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    started = time.perf_counter()
    raw = (body.data_payload or body.query).strip()
    lines = [ln for ln in raw.splitlines() if ln.strip()]
    numeric_values: list[float] = []
    for ln in lines:
        for part in ln.replace(",", " ").split():
            try:
                numeric_values.append(float(part))
            except ValueError:
                continue
    summary: dict[str, Any] = {
        "row_count": len(lines),
        "char_count": len(raw),
        "numeric_count": len(numeric_values),
    }
    if numeric_values:
        summary["min"] = round(min(numeric_values), 4)
        summary["max"] = round(max(numeric_values), 4)
        summary["mean"] = round(sum(numeric_values) / len(numeric_values), 4)
        summary["sum"] = round(sum(numeric_values), 4)
    latency_ms = int((time.perf_counter() - started) * 1000)
    rec = ToolExecutionRecord(
        user_id=user.user_id,
        tool_type="data_analysis",
        input_summary=body.query[:240],
        result_payload=summary,
        status="completed",
        latency_ms=latency_ms,
    )
    db.add(rec)
    db.commit()
    return {"id": rec.id, "tool_type": rec.tool_type, "result": summary, "created_at": rec.created_at}


@router.get("/tools/history")
def list_tool_history(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(ToolExecutionRecord)
        .filter(ToolExecutionRecord.user_id == user.user_id)
        .order_by(ToolExecutionRecord.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": r.id,
            "tool_type": r.tool_type,
            "input_summary": r.input_summary,
            "result_payload": r.result_payload,
            "status": r.status,
            "latency_ms": r.latency_ms,
            "created_at": r.created_at,
        }
        for r in rows
    ]


# ---------------------------------------------------------------------------
# Mobile Agents, Consents, Permissions & Preferences
# ---------------------------------------------------------------------------
class AgentConsentRequest(BaseModel):
    scope_summary: str = Field(min_length=4, max_length=600)
    consent_version: str = Field(default="1.0", max_length=24)
    granted: bool = True


class AgentTaskCreateRequest(BaseModel):
    agent_id: str
    action_category: str = Field(min_length=2, max_length=64)
    confirmed: bool = False


class DevicePermissionUpdate(BaseModel):
    permission_key: str = Field(min_length=2, max_length=64)
    status: str = Field(pattern="^(granted|denied|revoked|not_requested)$")


class AgentPrefsUpdate(BaseModel):
    battery_aware_mode: bool = True
    max_task_timeout_seconds: int = Field(default=120, ge=15, le=600)
    notify_on_complete: bool = True
    notify_on_confirmation: bool = True


@router.get("/agents")
def list_agents(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    seed_platform_defaults(db)
    ent = resolve_effective_entitlements(db, user_id=user.user_id, email=user.email)
    plan_access = {
        pa.agent_id: pa.is_allowed
        for pa in db.query(PlanAgentAccess).filter(PlanAgentAccess.plan_id == ent.plan.id).all()
    }
    consents = {
        c.agent_id: c
        for c in db.query(AgentConsent)
        .filter(AgentConsent.user_id == user.user_id, AgentConsent.revoked_at.is_(None))
        .all()
    }
    rank = {"free": 0, "pro": 1, "premium": 2}
    agents = db.query(AIAgent).order_by(AIAgent.sort_order.asc()).all()
    return [
        {
            "id": a.id,
            "slug": a.slug,
            "name": a.name,
            "description": a.description,
            "purpose": a.purpose,
            "required_permissions": a.required_permissions,
            "capabilities": a.capabilities,
            "stop_behavior": a.stop_behavior,
            "default_timeout_seconds": a.default_timeout_seconds,
            "is_enabled": a.is_enabled,
            "min_plan_slug": a.min_plan_slug,
            "plan_allowed": bool(
                user.role == "admin"
                or plan_access.get(a.id, rank.get(ent.plan.slug, 0) >= rank.get(a.min_plan_slug, 1))
            ),
            "consent_granted": bool(a.id in consents and consents[a.id].granted),
        }
        for a in agents
    ]


@router.get("/agents/permissions")
def list_agent_permissions(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.query(DevicePermission).filter(DevicePermission.user_id == user.user_id).all()
    return [{"id": r.id, "permission_key": r.permission_key, "status": r.status, "updated_at": r.updated_at} for r in rows]


@router.put("/agents/permissions")
def upsert_agent_permission(
    body: DevicePermissionUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(DevicePermission)
        .filter(DevicePermission.user_id == user.user_id, DevicePermission.permission_key == body.permission_key)
        .first()
    )
    if row is None:
        row = DevicePermission(user_id=user.user_id, permission_key=body.permission_key, status=body.status)
        db.add(row)
    else:
        row.status = body.status
    db.commit()
    db.refresh(row)
    return {"id": row.id, "permission_key": row.permission_key, "status": row.status}


@router.delete("/agents/permissions/{perm_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_agent_permission(
    perm_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(DevicePermission)
        .filter(DevicePermission.id == perm_id, DevicePermission.user_id == user.user_id)
        .first()
    )
    if row is None:
        raise NotFoundError("Permission record not found.")
    row.status = "revoked"
    db.commit()


@router.get("/agents/preferences")
def get_agent_preferences(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pref = db.query(UserAgentPreference).filter(UserAgentPreference.user_id == user.user_id).first()
    if pref is None:
        pref = UserAgentPreference(user_id=user.user_id)
        db.add(pref)
        db.commit()
        db.refresh(pref)
    return {
        "battery_aware_mode": pref.battery_aware_mode,
        "max_task_timeout_seconds": pref.max_task_timeout_seconds,
        "notify_on_complete": pref.notify_on_complete,
        "notify_on_confirmation": pref.notify_on_confirmation,
    }


@router.patch("/agents/preferences")
def update_agent_preferences(
    body: AgentPrefsUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pref = db.query(UserAgentPreference).filter(UserAgentPreference.user_id == user.user_id).first()
    if pref is None:
        pref = UserAgentPreference(user_id=user.user_id)
        db.add(pref)
    pref.battery_aware_mode = body.battery_aware_mode
    pref.max_task_timeout_seconds = body.max_task_timeout_seconds
    pref.notify_on_complete = body.notify_on_complete
    pref.notify_on_confirmation = body.notify_on_confirmation
    db.commit()
    return {
        "battery_aware_mode": pref.battery_aware_mode,
        "max_task_timeout_seconds": pref.max_task_timeout_seconds,
        "notify_on_complete": pref.notify_on_complete,
        "notify_on_confirmation": pref.notify_on_confirmation,
    }


@router.get("/agents/tasks")
def list_agent_tasks(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(AgentActionRequest)
        .filter(AgentActionRequest.user_id == user.user_id)
        .order_by(AgentActionRequest.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": r.id,
            "agent_id": r.agent_id,
            "action_category": r.action_category,
            "status": r.status,
            "duration_ms": r.duration_ms,
            "error_category": r.error_category,
            "created_at": r.created_at,
            "completed_at": r.completed_at,
        }
        for r in rows
    ]


@router.post("/agents/tasks", status_code=status.HTTP_201_CREATED)
def create_agent_task(
    body: AgentTaskCreateRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    agent = db.get(AIAgent, body.agent_id)
    if agent is None or not agent.is_enabled:
        raise NotFoundError("Agent not found or disabled.")
    ent = resolve_effective_entitlements(db, user_id=user.user_id, email=user.email)
    rank = {"free": 0, "pro": 1, "premium": 2}
    if user.role != "admin" and rank.get(ent.plan.slug, 0) < rank.get(agent.min_plan_slug, 1):
        raise ForbiddenError(f"Upgrade to {agent.min_plan_slug.title()} plan to run {agent.name}.")
    now = datetime.now(timezone.utc)
    task = AgentActionRequest(
        user_id=user.user_id,
        agent_id=agent.id,
        action_category=body.action_category,
        status="confirmed" if body.confirmed else "pending",
        requires_confirmation=True,
        confirmed_at=now if body.confirmed else None,
        started_at=now if body.confirmed else None,
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return {"id": task.id, "agent_id": task.agent_id, "status": task.status, "action_category": task.action_category}


@router.post("/agents/tasks/{task_id}/stop")
def stop_agent_task(
    task_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = (
        db.query(AgentActionRequest)
        .filter(AgentActionRequest.id == task_id, AgentActionRequest.user_id == user.user_id)
        .first()
    )
    if task is None:
        raise NotFoundError("Agent task not found.")
    task.status = "cancelled"
    task.completed_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": task.id, "status": task.status}


@router.get("/agents/{agent_id}")
def get_agent_detail(
    agent_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    agent = db.get(AIAgent, agent_id)
    if agent is None:
        raise NotFoundError("Agent not found.")
    caps = db.query(AgentCapability).filter(AgentCapability.agent_id == agent.id).all()
    return {
        "id": agent.id,
        "slug": agent.slug,
        "name": agent.name,
        "description": agent.description,
        "purpose": agent.purpose,
        "required_permissions": agent.required_permissions,
        "capabilities": [
            {"key": c.capability_key, "display_name": c.display_name, "requires_confirmation": c.requires_confirmation}
            for c in caps
        ],
        "stop_behavior": agent.stop_behavior,
        "default_timeout_seconds": agent.default_timeout_seconds,
        "min_plan_slug": agent.min_plan_slug,
    }


@router.post("/agents/{agent_id}/consents", status_code=status.HTTP_201_CREATED)
def record_agent_consent(
    agent_id: str,
    body: AgentConsentRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    agent = db.get(AIAgent, agent_id)
    if agent is None:
        raise NotFoundError("Agent not found.")
    now = datetime.now(timezone.utc)
    c = AgentConsent(
        user_id=user.user_id,
        agent_id=agent.id,
        scope_summary=body.scope_summary,
        consent_version=body.consent_version,
        granted=body.granted,
        granted_at=now,
        revoked_at=None if body.granted else now,
    )
    db.add(c)
    db.commit()
    return {"id": c.id, "agent_id": agent.id, "granted": c.granted}


# ---------------------------------------------------------------------------
# Subscriptions, Orders, Invoices & Refunds
# ---------------------------------------------------------------------------
class CreateOrderRequest(BaseModel):
    plan_slug: str = Field(min_length=1, max_length=48)
    gateway: str = Field(default="sandbox", max_length=32)


class RefundCreateRequest(BaseModel):
    payment_id: str
    reason: str = Field(min_length=5, max_length=1000)


@router.get("/subscriptions/plans")
def blueprint_list_plans(db: Session = Depends(get_db)):
    seed_platform_defaults(db)
    plans = (
        db.query(SubscriptionPlan)
        .filter(SubscriptionPlan.is_active.is_(True))
        .order_by(SubscriptionPlan.sort_order.asc())
        .all()
    )
    return [
        {
            "id": p.id,
            "slug": p.slug,
            "name": p.name,
            "description": p.description,
            "price_cents": p.price_cents,
            "currency": p.currency,
            "billing_period": p.billing_period,
            "daily_ai_requests_limit": p.daily_ai_requests_limit,
            "monthly_ai_requests_limit": p.monthly_ai_requests_limit,
            "max_memories": p.max_memories,
            "feature_permissions": p.feature_permissions,
        }
        for p in plans
    ]


@router.get("/subscriptions/me")
def blueprint_my_subscription(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ent = resolve_effective_entitlements(db, user_id=user.user_id, email=user.email)
    return {
        "plan": {
            "id": ent.plan.id,
            "slug": ent.plan.slug,
            "name": ent.plan.name,
            "price_cents": ent.plan.price_cents,
        },
        "status": ent.subscription.status,
        "is_trial": ent.is_trial,
        "is_downgraded_to_free": ent.is_downgraded_to_free,
        "started_at": ent.subscription.started_at,
        "expires_at": ent.subscription.expires_at,
        "daily_ai_used": ent.daily_ai_used,
        "daily_ai_limit": ent.plan.daily_ai_requests_limit,
        "monthly_ai_used": ent.monthly_ai_used,
        "monthly_ai_limit": ent.plan.monthly_ai_requests_limit,
        "effective_features": ent.effective_features,
    }


@router.post("/subscriptions/cancel")
def cancel_subscription_request(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sub = (
        db.query(UserSubscription)
        .filter(UserSubscription.user_id == user.user_id, UserSubscription.status.in_(["active", "trial"]))
        .order_by(UserSubscription.created_at.desc())
        .first()
    )
    if sub is None:
        raise NotFoundError("No active subscription to cancel.")
    sub.status = "cancelled"
    sub.updated_at = datetime.now(timezone.utc)
    db.commit()
    create_notification(
        db,
        user_id=user.user_id,
        category="billing",
        severity="info",
        title="Subscription Cancelled",
        message="Your subscription cancellation has been recorded. Core Free chat remains available.",
    )
    return {"id": sub.id, "status": sub.status}


@router.post("/payments/orders", status_code=status.HTTP_201_CREATED)
def create_payment_order(
    body: CreateOrderRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    plan = get_plan_by_slug(db, body.plan_slug)
    if plan.slug == "free":
        raise AppError("FREE_PLAN_NO_ORDER", "Free plan requires no payment order.", status_code=422)
    idem = (idempotency_key or f"ord-{user.user_id[:8]}-{plan.slug}-{secrets.token_hex(6)}").strip()
    existing = db.query(PaymentGatewayOrder).filter(PaymentGatewayOrder.idempotency_key == idem).first()
    if existing:
        return {
            "id": existing.id,
            "gateway_order_ref": existing.gateway_order_ref,
            "status": existing.status,
            "amount_cents": existing.amount_cents,
            "currency": existing.currency,
        }
    order = PaymentGatewayOrder(
        user_id=user.user_id,
        plan_id=plan.id,
        gateway=body.gateway,
        gateway_order_ref=f"gw_{secrets.token_hex(8)}",
        idempotency_key=idem,
        amount_cents=plan.price_cents,
        currency=plan.currency,
        tax_cents=0,
        status="pending_webhook",
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    return {
        "id": order.id,
        "gateway_order_ref": order.gateway_order_ref,
        "amount_cents": order.amount_cents,
        "currency": order.currency,
        "status": order.status,
        "note": "Activation requires verified signed webhook from payment gateway.",
    }


@router.get("/payments/{payment_id}")
def get_payment_order_or_record(
    payment_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = (
        db.query(PaymentGatewayOrder)
        .filter(PaymentGatewayOrder.id == payment_id, PaymentGatewayOrder.user_id == user.user_id)
        .first()
    )
    if order:
        return {
            "id": order.id,
            "gateway_order_ref": order.gateway_order_ref,
            "amount_cents": order.amount_cents,
            "currency": order.currency,
            "status": order.status,
            "created_at": order.created_at,
        }
    rec = (
        db.query(PaymentRecord)
        .filter(PaymentRecord.id == payment_id, PaymentRecord.user_id == user.user_id)
        .first()
    )
    if rec:
        return {
            "id": rec.id,
            "external_payment_id": rec.external_payment_id,
            "amount_cents": rec.amount_cents,
            "currency": rec.currency,
            "status": rec.status,
            "paid_at": rec.paid_at,
        }
    raise NotFoundError("Payment not found.")


@router.get("/invoices")
def list_user_invoices(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(InvoiceRecord)
        .filter(InvoiceRecord.user_id == user.user_id)
        .order_by(InvoiceRecord.issued_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "invoice_number": r.invoice_number,
            "plan_name": r.plan_name,
            "subtotal_cents": r.subtotal_cents,
            "tax_cents": r.tax_cents,
            "total_cents": r.total_cents,
            "currency": r.currency,
            "status": r.status,
            "issued_at": r.issued_at,
        }
        for r in rows
    ]


@router.post("/refund-requests", status_code=status.HTTP_201_CREATED)
def submit_refund_request(
    body: RefundCreateRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pay = (
        db.query(PaymentRecord)
        .filter(PaymentRecord.id == body.payment_id, PaymentRecord.user_id == user.user_id)
        .first()
    )
    if pay is None:
        raise NotFoundError("Payment record not found.")
    req = RefundRequest(user_id=user.user_id, payment_id=pay.id, reason=body.reason.strip(), status="pending")
    db.add(req)
    db.commit()
    db.refresh(req)
    return {"id": req.id, "status": req.status, "created_at": req.created_at}


@router.get("/refund-requests")
def list_my_refund_requests(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(RefundRequest)
        .filter(RefundRequest.user_id == user.user_id)
        .order_by(RefundRequest.created_at.desc())
        .all()
    )
    return [
        {"id": r.id, "payment_id": r.payment_id, "reason": r.reason, "status": r.status, "admin_note": r.admin_note, "created_at": r.created_at}
        for r in rows
    ]


# ---------------------------------------------------------------------------
# Notification Preferences & Push Tokens
# ---------------------------------------------------------------------------
class NotifPrefsUpdate(BaseModel):
    essential_enabled: bool = True
    billing_enabled: bool = True
    product_enabled: bool = True
    promotional_enabled: bool = False
    push_enabled: bool = False


class PushTokenRequest(BaseModel):
    platform: str = Field(pattern="^(android|ios|web)$")
    token: str = Field(min_length=8, max_length=512)


@router.get("/notification-preferences")
def get_notif_prefs(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pref = db.query(NotificationPreference).filter(NotificationPreference.user_id == user.user_id).first()
    if pref is None:
        pref = NotificationPreference(user_id=user.user_id)
        db.add(pref)
        db.commit()
        db.refresh(pref)
    return {
        "essential_enabled": pref.essential_enabled,
        "billing_enabled": pref.billing_enabled,
        "product_enabled": pref.product_enabled,
        "promotional_enabled": pref.promotional_enabled,
        "push_enabled": pref.push_enabled,
    }


@router.patch("/notification-preferences")
def update_notif_prefs(
    body: NotifPrefsUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pref = db.query(NotificationPreference).filter(NotificationPreference.user_id == user.user_id).first()
    if pref is None:
        pref = NotificationPreference(user_id=user.user_id)
        db.add(pref)
    pref.essential_enabled = True  # Essential security/service notices remain enabled
    pref.billing_enabled = body.billing_enabled
    pref.product_enabled = body.product_enabled
    pref.promotional_enabled = body.promotional_enabled
    pref.push_enabled = body.push_enabled
    db.commit()
    return {
        "essential_enabled": pref.essential_enabled,
        "billing_enabled": pref.billing_enabled,
        "product_enabled": pref.product_enabled,
        "promotional_enabled": pref.promotional_enabled,
        "push_enabled": pref.push_enabled,
    }


@router.post("/push-tokens", status_code=status.HTTP_201_CREATED)
def register_push_token(
    body: PushTokenRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    th = hashlib.sha256(body.token.encode("utf-8")).hexdigest()
    existing = db.query(DevicePushToken).filter(DevicePushToken.token_hash == th).first()
    if existing:
        existing.is_active = True
        db.commit()
        return {"id": existing.id, "registered": True}
    row = DevicePushToken(user_id=user.user_id, platform=body.platform, token_hash=th)
    db.add(row)
    db.commit()
    return {"id": row.id, "registered": True}


# ---------------------------------------------------------------------------
# Support Tickets & Data Rights Requests
# ---------------------------------------------------------------------------
class SupportTicketCreate(BaseModel):
    category: str = Field(default="general", max_length=48)
    subject: str = Field(min_length=3, max_length=180)
    description: str = Field(min_length=5, max_length=4000)


class SupportReplyCreate(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


@router.post("/support/tickets", status_code=status.HTTP_201_CREATED)
def create_support_ticket(
    body: SupportTicketCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ticket = SupportTicket(
        ticket_number=f"TKT-{secrets.token_hex(3).upper()}",
        user_id=user.user_id,
        category=body.category,
        subject=body.subject.strip(),
        description=body.description.strip(),
        status="open",
        priority="normal",
    )
    db.add(ticket)
    db.commit()
    db.refresh(ticket)
    return {
        "id": ticket.id,
        "ticket_number": ticket.ticket_number,
        "category": ticket.category,
        "subject": ticket.subject,
        "status": ticket.status,
        "created_at": ticket.created_at,
    }


@router.get("/support/tickets")
def list_my_support_tickets(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(SupportTicket)
        .filter(SupportTicket.user_id == user.user_id)
        .order_by(SupportTicket.updated_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "ticket_number": r.ticket_number,
            "category": r.category,
            "subject": r.subject,
            "status": r.status,
            "priority": r.priority,
            "created_at": r.created_at,
            "updated_at": r.updated_at,
        }
        for r in rows
    ]


@router.get("/support/tickets/{ticket_id}")
def get_my_support_ticket(
    ticket_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    t = (
        db.query(SupportTicket)
        .filter(SupportTicket.id == ticket_id, SupportTicket.user_id == user.user_id)
        .first()
    )
    if t is None:
        raise NotFoundError("Support ticket not found.")
    msgs = (
        db.query(SupportMessage)
        .filter(SupportMessage.ticket_id == t.id)
        .order_by(SupportMessage.created_at.asc())
        .all()
    )
    return {
        "id": t.id,
        "ticket_number": t.ticket_number,
        "category": t.category,
        "subject": t.subject,
        "description": t.description,
        "status": t.status,
        "created_at": t.created_at,
        "messages": [
            {"id": m.id, "sender_role": m.sender_role, "body": m.body, "created_at": m.created_at}
            for m in msgs
        ],
    }


@router.post("/support/tickets/{ticket_id}/messages", status_code=status.HTTP_201_CREATED)
def reply_my_support_ticket(
    ticket_id: str,
    body: SupportReplyCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    t = (
        db.query(SupportTicket)
        .filter(SupportTicket.id == ticket_id, SupportTicket.user_id == user.user_id)
        .first()
    )
    if t is None:
        raise NotFoundError("Support ticket not found.")
    m = SupportMessage(ticket_id=t.id, sender_role="user", sender_id=user.user_id, body=body.body.strip())
    t.updated_at = datetime.now(timezone.utc)
    db.add(m)
    db.commit()
    return {"id": m.id, "sender_role": m.sender_role, "body": m.body, "created_at": m.created_at}


@router.post("/data-export-requests", status_code=status.HTTP_201_CREATED)
def request_data_export(
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    req = UserDataRequest(
        user_id=user.user_id,
        request_type="export",
        status="ready_via_sync_endpoint",
        opaque_artifact_ref=f"exp_{secrets.token_hex(6)}",
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
    )
    db.add(req)
    record_audit_log(db, user_id=user.user_id, action="DATA_EXPORT_REQUESTED", resource_type="user_data_requests", request=request)
    db.commit()
    return {"id": req.id, "status": req.status, "download_endpoint": "/api/v1/privacy/export", "created_at": req.created_at}


@router.get("/data-export-requests")
def list_data_export_requests(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(UserDataRequest)
        .filter(UserDataRequest.user_id == user.user_id, UserDataRequest.request_type == "export")
        .order_by(UserDataRequest.created_at.desc())
        .all()
    )
    return [{"id": r.id, "status": r.status, "created_at": r.created_at, "expires_at": r.expires_at} for r in rows]


@router.post("/account-deletion-requests", status_code=status.HTTP_201_CREATED)
def request_account_deletion(
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    req = UserDataRequest(
        user_id=user.user_id,
        request_type="delete_account",
        status="pending_confirmation",
    )
    db.add(req)
    record_audit_log(db, user_id=user.user_id, action="ACCOUNT_DELETION_REQUESTED", resource_type="user_data_requests", request=request)
    db.commit()
    return {"id": req.id, "status": req.status, "created_at": req.created_at}
