"""API v1 routes for settings, privacy, security, analytics, and Excel Center."""

from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, File, Request, Response, UploadFile
import httpx
from pydantic import BaseModel, Field
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.core.errors import AppError, ForbiddenError
from app.services.subscription_service import resolve_effective_entitlements
from app.core.rate_limit import enforce_rate_limit
from app.core.security import AuthenticatedUser, get_current_user, invalidate_user_cache
from app.db.session import check_database_ready, get_db, run_parallel_queries
from app.models.entities import (
    AIModel,
    AIProvider,
    ApiCredential,
    ApiKeyModelAccess,
    AppSetting,
    AuditLog,
    AutomationRule,
    ChatMessage,
    Conversation,
    DeviceRecord,
    NotificationItem,
    PermissionRecord,
    Profile,
    ProviderTestLog,
    TaskItem,
    UploadedFile,
    UsageLog,
)
from app.schemas.ai import CredentialOut, ModelOut, ProviderOut, ProviderTestLogOut
from app.schemas.chat import ConversationOut
from app.schemas.operations import (
    AccountDeletionRequest,
    AppSettingsUpdate,
    AutomationOut,
    ConsentUpdate,
    ExcelConfirmImportRequest,
    SelectiveDeleteRequest,
    TaskOut,
)
from app.services.audit_service import record_audit_log
from app.services.provider_service import serialize_models_with_access
from app.services.excel_service import (
    confirm_staged_import,
    export_dataset_workbook,
    validate_import_workbook,
)

router = APIRouter(tags=["governance"], dependencies=[Depends(enforce_rate_limit)])


class DirectRegisterRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=120)


@router.post("/auth/register")
async def direct_register_without_email_verification(body: DirectRegisterRequest):
    """Create a confirmed Supabase Auth user without requiring email verification and return a session."""
    settings = get_settings()
    base_url = settings.supabase_url.rstrip("/")
    email = body.email.strip().lower()
    full_name = body.full_name.strip()
    service_key = settings.supabase_service_role_key.strip()
    anon_key = settings.supabase_anon_key.strip()

    if not service_key or not anon_key:
        raise AppError(
            "AUTH_CONFIG_INCOMPLETE",
            "Supabase Auth server credentials are not configured on the backend.",
            status_code=503,
        )

    async with httpx.AsyncClient(timeout=15.0) as client:
        create_res = await client.post(
            f"{base_url}/auth/v1/admin/users",
            headers={
                "apikey": service_key,
                "Authorization": f"Bearer {service_key}",
                "Content-Type": "application/json",
            },
            json={
                "email": email,
                "password": body.password,
                "email_confirm": True,
                "user_metadata": {"full_name": full_name},
            },
        )
        if create_res.status_code >= 400:
            err_body = create_res.json() if create_res.content else {}
            msg = str(
                err_body.get("msg")
                or err_body.get("error_description")
                or err_body.get("message")
                or "Account registration failed."
            )
            lowered = msg.lower()
            status_code = 409 if ("already" in lowered or "exists" in lowered or "registered" in lowered) else 422
            raise AppError("REGISTRATION_FAILED", msg, status_code=status_code)

        login_res = await client.post(
            f"{base_url}/auth/v1/token?grant_type=password",
            headers={
                "apikey": anon_key,
                "Content-Type": "application/json",
            },
            json={"email": email, "password": body.password},
        )
        if login_res.status_code >= 400:
            raise AppError(
                "SIGNIN_AFTER_REGISTER_FAILED",
                "Account was created, but immediate sign-in failed. Please sign in manually.",
                status_code=502,
            )
        return login_res.json()


@router.get("/bootstrap")
def get_app_bootstrap(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Hydrate core frontend state in a single HTTP request with parallel DB reads on PostgreSQL."""
    settings = get_settings()
    uid = user.user_id

    def _fetch_health(s: Session):
        return check_database_ready(s)

    def _fetch_entitlements(s: Session):
        ent = resolve_effective_entitlements(s, user_id=uid, email=user.email)
        return {
            "user": {
                "id": uid,
                "email": user.email,
                "role": user.role,
                "account_status": user.account_status,
            },
            "plan": {
                "id": ent.plan.id,
                "slug": ent.plan.slug,
                "name": ent.plan.name,
                "price_cents": ent.plan.price_cents,
                "billing_period": ent.plan.billing_period,
            },
            "subscription_status": ent.subscription.status,
            "is_trial": ent.is_trial,
            "is_downgraded_to_free": ent.is_downgraded_to_free,
            "expires_at": ent.subscription.expires_at,
            "trial_seconds_remaining": ent.trial_seconds_remaining,
            "limits": {
                "daily_ai_requests_limit": ent.plan.daily_ai_requests_limit,
                "monthly_ai_requests_limit": ent.plan.monthly_ai_requests_limit,
                "max_memories": ent.plan.max_memories,
            },
            "usage": {
                "daily_ai_used": ent.daily_ai_used,
                "monthly_ai_used": ent.monthly_ai_used,
            },
            "effective_features": ent.effective_features,
            "app_controls": {
                "maintenance_mode": ent.controls.maintenance_mode,
                "maintenance_message": ent.controls.maintenance_message,
                "emergency_ai_stop": ent.controls.emergency_ai_stop,
                "min_supported_app_version": ent.controls.min_supported_app_version,
                "announcement_active": ent.controls.announcement_active,
                "announcement_title": ent.controls.announcement_title,
                "announcement_body": ent.controls.announcement_body,
            },
        }

    def _fetch_providers(s: Session):
        rows = (
            s.query(AIProvider)
            .filter(or_(AIProvider.user_id == uid, AIProvider.is_global_admin_managed.is_(True)))
            .order_by(AIProvider.created_at.asc())
            .all()
        )
        return [ProviderOut.model_validate(p) for p in rows]

    def _fetch_credentials(s: Session):
        rows = (
            s.query(ApiCredential)
            .filter(ApiCredential.user_id == uid)
            .order_by(ApiCredential.created_at.desc())
            .all()
        )
        return [CredentialOut.model_validate(c) for c in rows]

    def _fetch_models(s: Session):
        rows = (
            s.query(AIModel)
            .join(AIProvider, AIModel.provider_id == AIProvider.id)
            .filter(
                or_(
                    AIModel.user_id == uid,
                    and_(
                        AIProvider.is_global_admin_managed.is_(True),
                        AIModel.source == "manual",
                        AIModel.is_enabled.is_(True),
                    ),
                )
            )
            .order_by(AIModel.created_at.desc())
            .all()
        )
        return [ModelOut.model_validate(m) for m in serialize_models_with_access(s, rows)]

    def _fetch_conversations(s: Session):
        rows = (
            s.query(Conversation)
            .filter(Conversation.user_id == uid)
            .order_by(Conversation.last_message_at.desc())
            .all()
        )
        return [ConversationOut.model_validate(c) for c in rows]

    def _fetch_tasks(s: Session):
        rows = s.query(TaskItem).filter(TaskItem.user_id == uid).order_by(TaskItem.created_at.desc()).all()
        return [TaskOut.model_validate(t) for t in rows]

    def _fetch_notifications(s: Session):
        rows = (
            s.query(NotificationItem)
            .filter(NotificationItem.user_id == uid)
            .order_by(NotificationItem.created_at.desc())
            .all()
        )
        return [
            {
                "id": n.id,
                "category": n.category,
                "severity": n.severity,
                "title": n.title,
                "message": n.message,
                "is_read": n.is_read,
                "read_at": n.read_at,
                "created_at": n.created_at,
            }
            for n in rows
        ]

    def _fetch_test_logs(s: Session):
        rows = (
            s.query(ProviderTestLog)
            .filter(ProviderTestLog.user_id == uid)
            .order_by(ProviderTestLog.created_at.desc())
            .limit(100)
            .all()
        )
        return [ProviderTestLogOut.model_validate(t) for t in rows]

    def _fetch_automations(s: Session):
        rows = (
            s.query(AutomationRule)
            .filter(AutomationRule.user_id == uid)
            .order_by(AutomationRule.created_at.desc())
            .all()
        )
        return [AutomationOut.model_validate(a) for a in rows]

    def _fetch_devices(s: Session):
        rows = s.query(DeviceRecord).filter(DeviceRecord.user_id == uid).all()
        return {
            "future_capability_only": True,
            "flutter_connected": False,
            "devices": [
                {
                    "id": d.id,
                    "device_name": d.device_name,
                    "device_type": d.device_type,
                    "platform": d.platform,
                    "status": d.status,
                    "last_sync_at": d.last_sync_at,
                    "device_settings": d.device_settings,
                }
                for d in rows
            ],
        }

    def _fetch_consents(s: Session):
        rows = s.query(PermissionRecord).filter(PermissionRecord.user_id == uid).all()
        return [
            {
                "permission_key": r.permission_key,
                "granted": r.granted,
                "granted_at": r.granted_at,
                "revoked_at": r.revoked_at,
                "notes": r.notes,
            }
            for r in rows
        ]

    def _fetch_audits(s: Session):
        rows = (
            s.query(AuditLog)
            .filter(AuditLog.user_id == uid)
            .order_by(AuditLog.created_at.desc())
            .limit(50)
            .all()
        )
        return [
            {
                "id": a.id,
                "action": a.action,
                "resource_type": a.resource_type,
                "status": a.status,
                "ip_address": a.ip_address,
                "metadata": a.metadata_json,
                "created_at": a.created_at,
            }
            for a in rows
        ]

    def _fetch_settings(s: Session):
        return get_settings_and_profile(user=user, db=s)

    res = run_parallel_queries(
        db,
        {
            "health": _fetch_health,
            "entitlements": _fetch_entitlements,
            "providers": _fetch_providers,
            "credentials": _fetch_credentials,
            "models": _fetch_models,
            "conversations": _fetch_conversations,
            "tasks": _fetch_tasks,
            "notifications": _fetch_notifications,
            "test_logs": _fetch_test_logs,
            "automations": _fetch_automations,
            "devices": _fetch_devices,
            "consents": _fetch_consents,
            "audits": _fetch_audits,
            "settings": _fetch_settings,
        },
    )
    ready, mode = res["health"]
    creds = res["credentials"]

    return {
        "health": {
            "ready": ready,
            "database_mode": mode,
            "supabase_configured": settings.is_database_configured,
        },
        "entitlements": res["entitlements"],
        "providers": res["providers"],
        "credentials": creds,
        "models": res["models"],
        "conversations": res["conversations"],
        "tasks": res["tasks"],
        "notifications": res["notifications"],
        "test_logs": res["test_logs"],
        "automations": res["automations"],
        "devices": res["devices"],
        "settings": res["settings"],
        "security_overview": {
            "jwt_verified": True,
            "rls_enforced_in_supabase": True,
            "credential_encryption": "AES-256-GCM",
            "credentials_count": len(creds),
            "audit_logs": res["audits"],
        },
        "consents": res["consents"],
    }


# --- Settings ---
@router.get("/settings")
def get_settings_and_profile(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.get(Profile, user.user_id)
    s = db.query(AppSetting).filter(AppSetting.user_id == user.user_id).first()
    return {
        "profile": {
            "id": user.user_id,
            "email": profile.email if profile else user.email,
            "full_name": profile.full_name if profile else "Administrator",
            "timezone": profile.timezone if profile else "UTC",
            "language": profile.language if profile else "en-US",
        },
        "settings": {
            "ai_enabled": s.ai_enabled if s else True,
            "theme": s.theme if s else "dark",
            "language": s.language if s else "en-US",
            "default_provider_id": s.default_provider_id if s else None,
            "default_credential_id": s.default_credential_id if s else None,
            "default_model_id": s.default_model_id if s else None,
            "fallback_provider_id": s.fallback_provider_id if s else None,
            "fallback_credential_id": s.fallback_credential_id if s else None,
            "fallback_model_id": s.fallback_model_id if s else None,
            "system_instructions": s.system_instructions if s else "",
            "temperature": s.temperature if s else 0.4,
            "max_output_tokens": s.max_output_tokens if s else 2048,
            "context_turns": s.context_turns if s else 12,
            "stream_responses": s.stream_responses if s else True,
            "markdown_formatting": s.markdown_formatting if s else True,
            "concise_mode": s.concise_mode if s else False,
            "chat_retention_days": s.chat_retention_days if s else 90,
            "finished_task_retention_days": s.finished_task_retention_days if s else 30,
            "notification_prefs": s.notification_prefs if s else {},
            "sync_prefs": s.sync_prefs if s else {},
        },
    }


@router.patch("/settings")
def update_settings(
    body: AppSettingsUpdate,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.get(Profile, user.user_id)
    s = db.query(AppSetting).filter(AppSetting.user_id == user.user_id).first()
    previous_ai_enabled = s.ai_enabled if s else True
    data = body.model_dump(exclude_unset=True)

    if profile:
        if "full_name" in data and data["full_name"] is not None:
            profile.full_name = data.pop("full_name")
        if "timezone" in data and data["timezone"] is not None:
            profile.timezone = data.pop("timezone")
        if "language" in data and data["language"] is not None:
            profile.language = data["language"]
    else:
        data.pop("full_name", None)
        data.pop("timezone", None)

    if s:
        next_prov_id = data.get("default_provider_id", s.default_provider_id)
        next_cred_id = data.get("default_credential_id", s.default_credential_id)
        next_model_id = data.get("default_model_id", s.default_model_id)

        if next_cred_id:
            cred = db.get(ApiCredential, next_cred_id)
            if cred is None or not cred.is_enabled or (next_prov_id and cred.provider_id != next_prov_id):
                raise AppError(
                    "INVALID_CREDENTIAL_HIERARCHY",
                    "Selected default API key must be enabled and belong to the selected default provider.",
                    status_code=422,
                )

        if next_model_id:
            mod = db.get(AIModel, next_model_id)
            if mod is None or not mod.is_enabled or (next_prov_id and mod.provider_id != next_prov_id):
                raise AppError(
                    "INVALID_MODEL_HIERARCHY",
                    "Selected default model must be enabled and belong to the selected default provider.",
                    status_code=422,
                )
            if next_cred_id:
                acc = (
                    db.query(ApiKeyModelAccess)
                    .filter(
                        ApiKeyModelAccess.credential_id == next_cred_id,
                        ApiKeyModelAccess.model_id == next_model_id,
                    )
                    .first()
                )
                cred_has_discovery = (
                    db.query(ApiKeyModelAccess.id)
                    .filter(ApiKeyModelAccess.credential_id == next_cred_id)
                    .first()
                    is not None
                )
                model_has_discovery = (
                    mod.source == "discovered"
                    and db.query(ApiKeyModelAccess.id)
                    .filter(ApiKeyModelAccess.model_id == next_model_id)
                    .first()
                    is not None
                )
                if (acc is not None and not acc.is_accessible) or (
                    acc is None and (cred_has_discovery or model_has_discovery) and mod.source == "discovered"
                ):
                    raise AppError(
                        "KEY_MODEL_INACCESSIBLE",
                        "Selected default model is not accessible through the selected API key.",
                        status_code=422,
                    )

        for k, v in data.items():
            if hasattr(s, k):
                setattr(s, k, v)
    db.commit()

    if "ai_enabled" in data and bool(data["ai_enabled"]) != previous_ai_enabled:
        record_audit_log(
            db,
            user_id=user.user_id,
            action="AI_ENGINE_ACTIVATED" if data["ai_enabled"] else "AI_ENGINE_PAUSED",
            resource_type="ai_settings",
            metadata={"ai_enabled": bool(data["ai_enabled"])},
            request=request,
        )

    return get_settings_and_profile(user=user, db=db)


@router.post("/settings/reset")
def reset_ai_settings(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s = db.query(AppSetting).filter(AppSetting.user_id == user.user_id).first()
    if s:
        s.ai_enabled = True
        s.system_instructions = "You are AI Controller Assistant. Provide accurate, structured, helpful responses."
        s.temperature = 0.4
        s.max_output_tokens = 2048
        s.context_turns = 12
        s.stream_responses = True
        s.markdown_formatting = True
        s.concise_mode = False
        db.commit()
    return get_settings_and_profile(user=user, db=db)


# --- Privacy Center ---
@router.get("/privacy/consents")
def list_consents(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.query(PermissionRecord).filter(PermissionRecord.user_id == user.user_id).all()
    return [
        {
            "permission_key": r.permission_key,
            "granted": r.granted,
            "granted_at": r.granted_at,
            "revoked_at": r.revoked_at,
            "notes": r.notes,
        }
        for r in rows
    ]


@router.post("/privacy/consents")
def upsert_consent(
    body: ConsentUpdate,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(PermissionRecord)
        .filter(
            PermissionRecord.user_id == user.user_id,
            PermissionRecord.permission_key == body.permission_key,
        )
        .first()
    )
    now = datetime.now(timezone.utc)
    if row is None:
        row = PermissionRecord(
            user_id=user.user_id,
            permission_key=body.permission_key,
            granted=body.granted,
            granted_at=now if body.granted else None,
            revoked_at=None if body.granted else now,
            notes=body.notes,
        )
        db.add(row)
    else:
        row.granted = body.granted
        if body.granted:
            row.granted_at = now
        else:
            row.revoked_at = now
        row.notes = body.notes
    db.commit()
    record_audit_log(
        db,
        user_id=user.user_id,
        action="PRIVACY_CONSENT_UPDATED",
        resource_type="permissions",
        resource_id=body.permission_key,
        metadata={"granted": body.granted},
        request=request,
    )
    return {"permission_key": row.permission_key, "granted": row.granted}


@router.get("/privacy/export")
def export_privacy_data(
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return user's personal data export strictly excluding encrypted/raw secrets."""
    profile = db.get(Profile, user.user_id)
    convs = db.query(Conversation).filter(Conversation.user_id == user.user_id).all()
    tasks = db.query(TaskItem).filter(TaskItem.user_id == user.user_id).all()
    consents = db.query(PermissionRecord).filter(PermissionRecord.user_id == user.user_id).all()
    record_audit_log(
        db,
        user_id=user.user_id,
        action="PRIVACY_DATA_EXPORTED",
        resource_type="privacy",
        request=request,
    )
    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "secrets_excluded": True,
        "profile": {"email": profile.email if profile else user.email, "full_name": profile.full_name if profile else ""},
        "conversations": [{"id": c.id, "title": c.title, "created_at": c.created_at} for c in convs],
        "tasks": [{"id": t.id, "title": t.title, "status": t.status} for t in tasks],
        "consents": [{"key": p.permission_key, "granted": p.granted} for p in consents],
    }


@router.post("/privacy/delete-data")
def delete_selected_data(
    body: SelectiveDeleteRequest,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    deleted = {}
    if body.delete_conversations:
        deleted["messages"] = db.query(ChatMessage).filter(ChatMessage.user_id == user.user_id).delete()
        deleted["conversations"] = db.query(Conversation).filter(Conversation.user_id == user.user_id).delete()
    if body.delete_finished_tasks:
        deleted["finished_tasks"] = (
            db.query(TaskItem)
            .filter(TaskItem.user_id == user.user_id, TaskItem.status.in_(["completed", "cancelled"]))
            .delete()
        )
    if body.delete_test_logs:
        deleted["test_logs"] = db.query(ProviderTestLog).filter(ProviderTestLog.user_id == user.user_id).delete()
    db.commit()
    record_audit_log(
        db,
        user_id=user.user_id,
        action="PRIVACY_SELECTIVE_DELETE",
        resource_type="privacy",
        metadata=deleted,
        request=request,
    )
    return {"deleted": deleted}


@router.post("/privacy/delete-account")
def request_account_deletion(
    body: AccountDeletionRequest,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if body.confirmation_phrase.strip() != "DELETE MY ACCOUNT":
        raise AppError(
            "CONFIRMATION_REQUIRED",
            "Type 'DELETE MY ACCOUNT' exactly to confirm deletion.",
            status_code=422,
        )
    for model_cls in [
        ChatMessage,
        Conversation,
        ApiCredential,
        AIModel,
        AIProvider,
        TaskItem,
        AutomationRule,
        DeviceRecord,
        NotificationItem,
        PermissionRecord,
        ProviderTestLog,
        UploadedFile,
        AppSetting,
    ]:
        db.query(model_cls).filter(model_cls.user_id == user.user_id).delete()
    db.query(Profile).filter(Profile.id == user.user_id).delete()
    db.commit()
    invalidate_user_cache(user.user_id)
    record_audit_log(
        db,
        user_id=user.user_id,
        action="ACCOUNT_DATA_PURGED",
        resource_type="account",
        request=request,
    )
    return {"status": "purged", "message": "All user-owned application data has been deleted."}


# --- Security Center ---
@router.get("/security/overview")
def security_overview(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    creds_count = db.query(ApiCredential).filter(ApiCredential.user_id == user.user_id).count()
    logs = (
        db.query(AuditLog)
        .filter(AuditLog.user_id == user.user_id)
        .order_by(AuditLog.created_at.desc())
        .limit(50)
        .all()
    )
    return {
        "jwt_verified": True,
        "rls_enforced_in_supabase": True,
        "credential_encryption": "AES-256-GCM",
        "credentials_count": creds_count,
        "audit_logs": [
            {
                "id": a.id,
                "action": a.action,
                "resource_type": a.resource_type,
                "status": a.status,
                "ip_address": a.ip_address,
                "metadata": a.metadata_json,
                "created_at": a.created_at,
            }
            for a in logs
        ],
    }


# --- Analytics (Measurable local counts + real provider metadata only) ---
@router.get("/analytics/overview")
def analytics_overview(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    conversations_count = db.query(Conversation).filter(Conversation.user_id == user.user_id).count()
    messages = db.query(ChatMessage).filter(ChatMessage.user_id == user.user_id).all()
    usage_rows = (
        db.query(UsageLog)
        .filter(UsageLog.user_id == user.user_id)
        .order_by(UsageLog.created_at.desc())
        .limit(1000)
        .all()
    )
    latencies = [m.latency_ms for m in messages if m.latency_ms is not None]
    avg_latency = round(sum(latencies) / len(latencies)) if latencies else None

    providers = db.query(AIProvider).filter(AIProvider.user_id == user.user_id).all()
    provider_usage = [
        {
            "provider_id": p.id,
            "display_name": p.display_name,
            "messages_count": sum(1 for m in messages if m.provider_id == p.id),
        }
        for p in providers
    ]

    model_buckets: dict[str, dict] = {}
    daily_buckets: dict[str, dict] = {}
    total_in = 0
    total_out = 0
    total_tok = 0
    total_cost = 0.0
    any_estimated = False
    failed_recent = []

    for u in usage_rows:
        in_t = u.input_tokens or 0
        out_t = u.output_tokens or 0
        t_tok = u.tokens_reported if u.tokens_reported is not None else (in_t + out_t)
        c_val = float(u.estimated_cost_usd or 0.0)
        if u.cost_source == "estimated":
            any_estimated = True
        total_in += in_t
        total_out += out_t
        total_tok += t_tok
        total_cost += c_val

        mod_id = u.model_identifier or "unspecified"
        m_entry = model_buckets.setdefault(
            mod_id,
            {
                "model_identifier": mod_id,
                "requests": 0,
                "failed_requests": 0,
                "input_tokens": 0,
                "output_tokens": 0,
                "total_tokens": 0,
                "estimated_cost_usd": 0.0,
                "latencies": [],
            },
        )
        m_entry["requests"] += 1
        if u.status != "success":
            m_entry["failed_requests"] += 1
            if len(failed_recent) < 15:
                failed_recent.append(
                    {
                        "id": u.id,
                        "model_identifier": u.model_identifier,
                        "request_type": u.request_type,
                        "status": u.status,
                        "error_summary": u.error_summary,
                        "created_at": u.created_at,
                    }
                )
        m_entry["input_tokens"] += in_t
        m_entry["output_tokens"] += out_t
        m_entry["total_tokens"] += t_tok
        m_entry["estimated_cost_usd"] = round(m_entry["estimated_cost_usd"] + c_val, 6)
        if u.latency_ms is not None:
            m_entry["latencies"].append(u.latency_ms)

        u_dt = u.created_at if u.created_at.tzinfo is not None else u.created_at.replace(tzinfo=timezone.utc)
        if u_dt >= now - timedelta(days=30):
            day_key = u_dt.strftime("%Y-%m-%d")
            d_entry = daily_buckets.setdefault(
                day_key,
                {"date": day_key, "requests": 0, "failed": 0, "tokens": 0, "estimated_cost_usd": 0.0},
            )
            d_entry["requests"] += 1
            if u.status != "success":
                d_entry["failed"] += 1
            d_entry["tokens"] += t_tok
            d_entry["estimated_cost_usd"] = round(d_entry["estimated_cost_usd"] + c_val, 6)

    test_logs = (
        db.query(ProviderTestLog)
        .filter(ProviderTestLog.user_id == user.user_id)
        .order_by(ProviderTestLog.created_at.desc())
        .limit(50)
        .all()
    )

    return {
        "usage_honesty_note": "Counts and latencies reflect actual recorded database rows. Token usage is recorded only when returned by an AI provider; cost estimates apply public reference rates solely to reported token counts.",
        "conversations_count": conversations_count,
        "messages_count": len(messages),
        "provider_reported_messages": sum(1 for m in messages if m.usage_source == "provider_reported"),
        "average_chat_latency_ms": avg_latency,
        "provider_usage": provider_usage,
        "test_history_count": len(test_logs),
        "error_history_count": sum(1 for t in test_logs if t.status == "failed"),
        "token_usage": {
            "total_input_tokens": total_in,
            "total_output_tokens": total_out,
            "total_tokens": total_tok,
            "estimated_cost_usd": round(total_cost, 6),
            "cost_source": "estimated" if any_estimated else "unavailable",
        },
        "model_usage": [
            {
                "model_identifier": m["model_identifier"],
                "requests": m["requests"],
                "failed_requests": m["failed_requests"],
                "input_tokens": m["input_tokens"],
                "output_tokens": m["output_tokens"],
                "total_tokens": m["total_tokens"],
                "estimated_cost_usd": m["estimated_cost_usd"],
                "avg_latency_ms": round(sum(m["latencies"]) / len(m["latencies"])) if m["latencies"] else None,
            }
            for m in sorted(model_buckets.values(), key=lambda x: x["requests"], reverse=True)
        ],
        "daily_usage": sorted(daily_buckets.values(), key=lambda x: x["date"]),
        "failed_requests_recent": failed_recent,
    }


# --- Excel Center (Phase 8) ---
@router.get("/excel/export/{dataset}")
def excel_export(
    dataset: str,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ent = resolve_effective_entitlements(db, user_id=user.user_id, email=user.email)
    if not ent.effective_features.get("excel_export", False) and user.role != "admin":
        raise ForbiddenError("Excel export requires a Pro or Premium subscription.")
    content = export_dataset_workbook(db, user_id=user.user_id, dataset=dataset)
    record_audit_log(
        db,
        user_id=user.user_id,
        action="EXCEL_EXPORTED",
        resource_type="excel",
        resource_id=dataset,
        request=request,
    )
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="ai_controller_{dataset}.xlsx"'},
    )


@router.post("/excel/import/validate")
async def excel_import_validate(
    file: UploadFile = File(...),
    user: AuthenticatedUser = Depends(get_current_user),
):
    if not file.filename or not file.filename.lower().endswith(".xlsx"):
        raise AppError("INVALID_EXCEL_EXTENSION", "Only .xlsx Excel workbooks are supported.", status_code=422)
    raw = await file.read()
    return validate_import_workbook(user.user_id, raw)


@router.post("/excel/import/confirm")
def excel_import_confirm(
    body: ExcelConfirmImportRequest,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    result = confirm_staged_import(db, user_id=user.user_id, token=body.token)
    record_audit_log(
        db,
        user_id=user.user_id,
        action="EXCEL_IMPORTED",
        resource_type="excel",
        metadata=result,
        request=request,
    )
    return result
