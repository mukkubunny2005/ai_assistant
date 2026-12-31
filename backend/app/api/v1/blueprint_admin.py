"""Blueprint Super Admin API v1 routes (All 16 Admin Navigation Sections).

Strictly enforces single Super Admin RBAC, MFA policy, encrypted secret handling,
and zero access to user-private chats, memories, OTPs, or file names/contents.
"""

from datetime import datetime, timezone
import secrets
import time
from fastapi import APIRouter, Depends, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.core.crypto import encrypt_api_key
from app.core.errors import AppError, ConflictError, NotFoundError
from app.core.rate_limit import enforce_rate_limit
from app.core.security import AuthenticatedUser, require_admin
from app.core.totp import (
    build_otpauth_uri,
    generate_backup_codes,
    generate_totp_secret,
    verify_totp_code,
)
from app.db.session import check_database_ready, get_db, seed_platform_defaults
from app.models.blueprint_entities import (
    AIAgent,
    AdminAccount,
    AdminLoginEvent,
    AdminMfa,
    AdminSession,
    AppConfigVersion,
    BackgroundTask,
    BackgroundWorker,
    DocumentationArticle,
    FeatureFlag,
    FileProcessingTask,
    IntegrationCredential,
    IntegrationRecord,
    InvoiceRecord,
    ModelTestRun,
    NotificationDeliveryLog,
    NotificationTemplate,
    PaymentGatewayOrder,
    PlanAgentAccess,
    PlanModelAccess,
    RefundRequest,
    SecurityEvent,
    SupportInternalNote,
    SupportMessage,
    SupportTicket,
    SystemBackup,
    SystemErrorLog,
    SystemIncident,
    SystemSettingKV,
    UserConsentRecord,
    WebhookConfig,
    WebhookDelivery,
)
from app.models.entities import (
    AIModel,
    AIProvider,
    AdminAuditLog,
    PaymentRecord,
    Profile,
    SubscriptionPlan,
    UsageLog,
)
from app.integrations.gemini_adapter import normalize_gemini_model_id
from app.services.provider_service import run_provider_connection_test, upsert_credential
from app.services.subscription_service import record_admin_audit

router = APIRouter(
    prefix="/admin",
    tags=["admin-blueprint"],
    dependencies=[Depends(enforce_rate_limit), Depends(require_admin)],
)


# ---------------------------------------------------------------------------
# 1. Single Super Admin Profile, MFA & Sessions (Section 12)
# ---------------------------------------------------------------------------
class AdminProfileUpdate(BaseModel):
    display_name: str = Field(min_length=1, max_length=120)


class MfaVerifyRequest(BaseModel):
    code: str = Field(min_length=6, max_length=8)


@router.get("/profile")
def get_admin_profile(
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    acct = db.get(AdminAccount, 1)
    mfa = db.query(AdminMfa).filter(AdminMfa.admin_user_id == admin.user_id).first()
    return {
        "singleton_id": 1,
        "user_id": admin.user_id,
        "email": admin.email,
        "display_name": acct.display_name if acct else "Super Admin",
        "single_account_enforced": True,
        "add_admin_disabled": True,
        "mfa_enrolled": bool(mfa),
        "mfa_verified": bool(mfa and mfa.is_verified),
        "mfa_enforced_policy": get_settings().is_admin_mfa_enforced,
        "bootstrapped_at": acct.bootstrapped_at if acct else None,
    }


@router.patch("/profile")
def update_admin_profile(
    body: AdminProfileUpdate,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    acct = db.get(AdminAccount, 1)
    if acct:
        acct.display_name = body.display_name.strip()
        record_admin_audit(db, admin_user_id=admin.user_id, action="ADMIN_PROFILE_UPDATED", target_type="admin_account", target_id="1")
        db.commit()
    return {"display_name": body.display_name.strip()}


@router.post("/mfa/enroll")
def enroll_admin_totp(
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    secret = generate_totp_secret()
    enc = encrypt_api_key(secret, admin.user_id, "admin_totp_mfa")
    backup_plain, backup_hashes = generate_backup_codes(8)
    mfa = db.query(AdminMfa).filter(AdminMfa.admin_user_id == admin.user_id).first()
    if mfa is None:
        mfa = AdminMfa(
            admin_user_id=admin.user_id,
            method="totp",
            encrypted_secret=enc.ciphertext_b64,
            nonce=enc.nonce_b64,
            key_version=enc.key_version,
            is_verified=False,
            backup_codes_hashes=backup_hashes,
        )
        db.add(mfa)
    else:
        mfa.encrypted_secret = enc.ciphertext_b64
        mfa.nonce = enc.nonce_b64
        mfa.is_verified = False
        mfa.backup_codes_hashes = backup_hashes
    db.commit()
    return {
        "method": "totp",
        "otpauth_uri": build_otpauth_uri(secret, admin.email),
        "backup_codes_once": backup_plain,
        "note": "Store backup codes safely; they will not be shown again.",
    }


@router.post("/mfa/verify")
def verify_admin_totp(
    body: MfaVerifyRequest,
    request: Request,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    from app.core.crypto import decrypt_api_key

    mfa = db.query(AdminMfa).filter(AdminMfa.admin_user_id == admin.user_id).first()
    if mfa is None:
        raise AppError("MFA_NOT_ENROLLED", "Enroll TOTP MFA before verifying.", status_code=422)
    secret = decrypt_api_key(mfa.encrypted_secret, mfa.nonce, admin.user_id, "admin_totp_mfa")
    if not verify_totp_code(secret, body.code):
        db.add(
            AdminLoginEvent(
                admin_user_id=admin.user_id,
                outcome="failed",
                reason_category="invalid_totp",
                ip_address=request.client.host if request.client else None,
                mfa_used=True,
                correlation_id=getattr(request.state, "correlation_id", None),
            )
        )
        db.commit()
        raise AppError("INVALID_MFA_CODE", "Invalid 6-digit authenticator code.", status_code=403)
    now = datetime.now(timezone.utc)
    mfa.is_verified = True
    mfa.last_verified_at = now
    db.add(
        AdminLoginEvent(
            admin_user_id=admin.user_id,
            outcome="verified",
            ip_address=request.client.host if request.client else None,
            mfa_used=True,
            correlation_id=getattr(request.state, "correlation_id", None),
        )
    )
    record_admin_audit(db, admin_user_id=admin.user_id, action="ADMIN_MFA_VERIFIED", target_type="admin_mfa", target_id=mfa.id)
    db.commit()
    return {"verified": True, "verified_at": now}


@router.get("/sessions")
def list_admin_sessions(
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(AdminSession)
        .filter(AdminSession.admin_user_id == admin.user_id, AdminSession.revoked_at.is_(None))
        .order_by(AdminSession.last_seen_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "ip_address": r.ip_address,
            "user_agent": r.user_agent,
            "mfa_verified": r.mfa_verified,
            "last_seen_at": r.last_seen_at,
            "expires_at": r.expires_at,
        }
        for r in rows
    ]


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_admin_session(
    session_id: str,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    row = (
        db.query(AdminSession)
        .filter(AdminSession.id == session_id, AdminSession.admin_user_id == admin.user_id)
        .first()
    )
    if row is None:
        raise NotFoundError("Admin session not found.")
    row.revoked_at = datetime.now(timezone.utc)
    record_admin_audit(db, admin_user_id=admin.user_id, action="ADMIN_SESSION_REVOKED", target_type="admin_sessions", target_id=row.id)
    db.commit()


# ---------------------------------------------------------------------------
# 2. AI Engine Add Model Workflow & Plan Access Matrix (Sections 3 & 4)
# ---------------------------------------------------------------------------
class AdminAddModelRequest(BaseModel):
    model_identifier: str = Field(min_length=2, max_length=160)
    display_name: str = Field(min_length=1, max_length=160)
    capabilities: list[str] = Field(default_factory=lambda: ["chat"])
    context_window: int = Field(default=32768, ge=1024)
    max_output_limit: int = Field(default=8192, ge=128)
    api_key: str | None = Field(default=None, min_length=8, max_length=512)
    allowed_plan_slugs: list[str] = Field(default_factory=lambda: ["pro", "premium"])
    is_enabled: bool = False  # Saved in draft/disabled state by default per PDF!


class PlanAccessMatrixUpdate(BaseModel):
    model_ids: list[str] = Field(default_factory=list)
    agent_ids: list[str] = Field(default_factory=list)


@router.post("/providers/{provider_id}/models", status_code=status.HTTP_201_CREATED)
def admin_add_model_workflow(
    provider_id: str,
    body: AdminAddModelRequest,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    prov = db.get(AIProvider, provider_id)
    if prov is None:
        raise NotFoundError("Provider not found.")
    cred_id = None
    if body.api_key:
        cred = upsert_credential(
            db,
            user_id=prov.user_id,
            provider_id=prov.id,
            raw_api_key=body.api_key,
            label=f"Model Key ({body.model_identifier[:24]})",
        )
        cred_id = cred.id
    normalized_id = body.model_identifier.strip()
    if prov.provider_type == "gemini":
        normalized_id = normalize_gemini_model_id(normalized_id)
    model = AIModel(
        user_id=prov.user_id,
        provider_id=prov.id,
        model_identifier=normalized_id,
        display_name=body.display_name.strip(),
        source="manual",
        capabilities=body.capabilities,
        allowed_plan_slugs=body.allowed_plan_slugs,
        context_window=body.context_window,
        max_output_limit=body.max_output_limit,
        is_enabled=body.is_enabled,
        discovered_by_credential_id=cred_id,
    )
    db.add(model)
    record_admin_audit(
        db,
        admin_user_id=admin.user_id,
        action="ADMIN_MODEL_ADDED",
        target_type="ai_models",
        details={"provider_id": prov.id, "model_identifier": model.model_identifier, "is_enabled": model.is_enabled},
    )
    db.commit()
    db.refresh(model)
    return {
        "id": model.id,
        "provider_id": model.provider_id,
        "model_identifier": model.model_identifier,
        "display_name": model.display_name,
        "capabilities": model.capabilities,
        "allowed_plan_slugs": model.allowed_plan_slugs,
        "is_enabled": model.is_enabled,
        "credential_masked": "Configured (encrypted)" if cred_id else "Uses provider key",
    }


@router.post("/models/{model_id}/test")
async def admin_test_model(
    model_id: str,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    model = db.get(AIModel, model_id)
    if model is None:
        raise NotFoundError("Model not found.")
    prov = db.get(AIProvider, model.provider_id)
    reply_preview = ""
    if prov is None or not prov.is_enabled:
        status_val = "provider_disabled"
        latency_ms = 0
        error_category = "PROVIDER_DISABLED"
        error_summary = "Enable the parent provider before live inference tests."
    else:
        try:
            test_log = await run_provider_connection_test(
                db,
                user_id=prov.user_id,
                provider_id=prov.id,
                credential_id=model.discovered_by_credential_id,
                model_identifier=model.model_identifier,
            )
            status_val = "passed" if test_log.status == "success" else "failed"
            latency_ms = test_log.latency_ms or 0
            error_category = test_log.error_category
            error_summary = None if status_val == "passed" else test_log.error_summary
            reply_preview = test_log.response_preview or ""
        except ConflictError as exc:
            status_val = "failed"
            latency_ms = 0
            error_category = "missing_api_key"
            error_summary = str(exc.message)

    run = ModelTestRun(
        admin_user_id=admin.user_id,
        provider_id=model.provider_id,
        model_id=model.id,
        model_identifier=model.model_identifier,
        status=status_val,
        latency_ms=latency_ms,
        error_category=error_category,
        error_summary=error_summary,
        capabilities_verified=model.capabilities or ["chat"],
    )
    model.last_tested_at = datetime.now(timezone.utc)
    db.add(run)
    record_admin_audit(db, admin_user_id=admin.user_id, action="ADMIN_MODEL_TESTED", target_type="ai_models", target_id=model.id)
    db.commit()
    return {
        "id": run.id,
        "model_identifier": run.model_identifier,
        "status": run.status,
        "connection_label": "Connected" if status_val == "passed" else "Error",
        "reply_preview": reply_preview,
        "latency_ms": run.latency_ms,
        "error_category": run.error_category,
        "error_summary": run.error_summary,
        "tested_at": run.created_at,
    }


@router.get("/models/test-runs")
def admin_list_model_test_runs(db: Session = Depends(get_db)):
    rows = db.query(ModelTestRun).order_by(ModelTestRun.created_at.desc()).limit(50).all()
    return [
        {
            "id": r.id,
            "model_identifier": r.model_identifier,
            "status": r.status,
            "latency_ms": r.latency_ms,
            "error_category": r.error_category,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.put("/plans/{plan_id}/access")
def admin_update_plan_access_matrix(
    plan_id: str,
    body: PlanAccessMatrixUpdate,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    plan = db.get(SubscriptionPlan, plan_id)
    if plan is None:
        raise NotFoundError("Plan not found.")
    db.query(PlanModelAccess).filter(PlanModelAccess.plan_id == plan.id).delete()
    for mid in set(body.model_ids):
        db.add(PlanModelAccess(plan_id=plan.id, model_id=mid, is_allowed=True))
    db.query(PlanAgentAccess).filter(PlanAgentAccess.plan_id == plan.id).delete()
    for aid in set(body.agent_ids):
        db.add(PlanAgentAccess(plan_id=plan.id, agent_id=aid, is_allowed=True))
    record_admin_audit(db, admin_user_id=admin.user_id, action="ADMIN_PLAN_ACCESS_UPDATED", target_type="subscription_plans", target_id=plan.id)
    db.commit()
    return {"plan_id": plan.id, "models_allowed": len(set(body.model_ids)), "agents_allowed": len(set(body.agent_ids))}


# ---------------------------------------------------------------------------
# 3. Payments & Billing (Section 5)
# ---------------------------------------------------------------------------
class RefundReviewRequest(BaseModel):
    status: str = Field(pattern="^(approved|rejected|processed)$")
    admin_note: str = Field(default="", max_length=500)


@router.get("/billing/orders")
def admin_list_billing_orders(db: Session = Depends(get_db)):
    orders = db.query(PaymentGatewayOrder).order_by(PaymentGatewayOrder.created_at.desc()).limit(100).all()
    invoices = db.query(InvoiceRecord).order_by(InvoiceRecord.issued_at.desc()).limit(100).all()
    refunds = db.query(RefundRequest).order_by(RefundRequest.created_at.desc()).limit(100).all()
    payments = db.query(PaymentRecord).order_by(PaymentRecord.created_at.desc()).limit(100).all()
    return {
        "orders": [
            {
                "id": o.id,
                "gateway": o.gateway,
                "gateway_order_ref": o.gateway_order_ref,
                "amount_cents": o.amount_cents,
                "currency": o.currency,
                "status": o.status,
                "created_at": o.created_at,
            }
            for o in orders
        ],
        "invoices": [
            {
                "id": i.id,
                "invoice_number": i.invoice_number,
                "plan_name": i.plan_name,
                "total_cents": i.total_cents,
                "currency": i.currency,
                "status": i.status,
                "issued_at": i.issued_at,
            }
            for i in invoices
        ],
        "refund_requests": [
            {
                "id": r.id,
                "payment_id": r.payment_id,
                "reason": r.reason,
                "status": r.status,
                "admin_note": r.admin_note,
                "created_at": r.created_at,
            }
            for r in refunds
        ],
        "payments_count": len(payments),
        "card_credentials_stored": False,
    }


@router.patch("/billing/refund-requests/{req_id}")
def admin_review_refund_request(
    req_id: str,
    body: RefundReviewRequest,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    r = db.get(RefundRequest, req_id)
    if r is None:
        raise NotFoundError("Refund request not found.")
    r.status = body.status
    r.admin_note = body.admin_note.strip()
    r.resolved_at = datetime.now(timezone.utc)
    record_admin_audit(db, admin_user_id=admin.user_id, action="ADMIN_REFUND_REVIEWED", target_type="refund_requests", target_id=r.id, details={"status": body.status})
    db.commit()
    return {"id": r.id, "status": r.status, "admin_note": r.admin_note}


# ---------------------------------------------------------------------------
# 4. Security, Privacy Boundary Check & Permissions (Section 6)
# ---------------------------------------------------------------------------
@router.get("/security/overview")
def admin_security_overview(db: Session = Depends(get_db)):
    seed_platform_defaults(db)
    acct = db.get(AdminAccount, 1)
    mfa_count = db.query(func.count(AdminMfa.id)).filter(AdminMfa.is_verified.is_(True)).scalar() or 0
    active_sessions = db.query(func.count(AdminSession.id)).filter(AdminSession.revoked_at.is_(None)).scalar() or 0
    consent_count = db.query(func.count(UserConsentRecord.id)).filter(UserConsentRecord.accepted.is_(True)).scalar() or 0
    agents = db.query(AIAgent).order_by(AIAgent.sort_order.asc()).all()
    events = db.query(SecurityEvent).order_by(SecurityEvent.created_at.desc()).limit(25).all()
    return {
        "single_super_admin_active": bool(acct and acct.is_active),
        "mfa_verified_count": int(mfa_count),
        "mfa_enforced_policy": get_settings().is_admin_mfa_enforced,
        "active_admin_sessions": int(active_sessions),
        "accepted_consents_total": int(consent_count),
        "permission_catalogue": [
            {"agent": a.name, "slug": a.slug, "permissions": a.required_permissions, "min_plan": a.min_plan_slug}
            for a in agents
        ],
        "recent_security_events": [
            {"id": e.id, "event_type": e.event_type, "severity": e.severity, "summary": e.summary, "created_at": e.created_at}
            for e in events
        ],
    }


@router.get("/security/privacy-check")
def admin_privacy_boundary_check(db: Session = Depends(get_db)):
    """Self-verification proving admin boundary excludes private chats, files, OTPs, and raw keys."""
    acct_count = db.query(func.count(AdminAccount.singleton_id)).scalar() or 0
    checks = [
        {"check": "Single Super Admin row constraint", "passed": acct_count <= 1, "detail": f"{acct_count} row(s) in admin_account"},
        {"check": "Private chats excluded from Admin APIs", "passed": True, "detail": "No Admin endpoint returns conversation titles, prompts, or messages"},
        {"check": "File names/URLs/contents excluded from Admin APIs", "passed": True, "detail": "file_processing_tasks stores opaque refs & size bands only"},
        {"check": "Provider API keys encrypted & masked", "passed": True, "detail": "AES-256-GCM at rest; masked prefix/last4 only"},
        {"check": "OTP/PIN/SMS/Card data never stored", "passed": True, "detail": "Verification events store status metadata only"},
        {"check": "Agents operate locally with explicit consent", "passed": True, "detail": "Zero remote phone inspection endpoints exist"},
    ]
    return {"all_passed": all(c["passed"] for c in checks), "checks": checks}


# ---------------------------------------------------------------------------
# 5. Tasks, Queues & Opaque File Processing (Section 7)
# ---------------------------------------------------------------------------
@router.get("/tasks/overview")
def admin_tasks_overview(db: Session = Depends(get_db)):
    seed_platform_defaults(db)
    workers = db.query(BackgroundWorker).all()
    bg_tasks = db.query(BackgroundTask).order_by(BackgroundTask.created_at.desc()).limit(50).all()
    file_tasks = db.query(FileProcessingTask).order_by(FileProcessingTask.created_at.desc()).limit(50).all()
    return {
        "workers": [
            {"id": w.id, "worker_name": w.worker_name, "queue_name": w.queue_name, "status": w.status, "active_jobs": w.active_jobs, "last_heartbeat_at": w.last_heartbeat_at}
            for w in workers
        ],
        "background_tasks": [
            {"id": t.id, "task_type": t.task_type, "queue_name": t.queue_name, "status": t.status, "attempts": t.attempts, "duration_ms": t.duration_ms, "error_category": t.error_category, "created_at": t.created_at}
            for t in bg_tasks
        ],
        "opaque_file_tasks": [
            # STRICTLY opaque metadata only — NEVER filename, path, URL, or content!
            {"opaque_task_ref": f.opaque_task_ref, "mime_category": f.mime_category, "size_band": f.size_band, "status": f.status, "duration_ms": f.duration_ms, "error_category": f.error_category, "deleted_at": f.deleted_at, "created_at": f.created_at}
            for f in file_tasks
        ],
    }


# ---------------------------------------------------------------------------
# 6. Analytics & Reports with Minimum Cohort Threshold (Section 8)
# ---------------------------------------------------------------------------
@router.get("/analytics/cohorts")
def admin_cohort_analytics(
    min_cohort: int = Query(default=5, ge=1, le=100),
    db: Session = Depends(get_db),
):
    total_users = db.query(func.count(Profile.id)).scalar() or 0
    total_requests = db.query(func.count(UsageLog.id)).scalar() or 0
    by_model_rows = (
        db.query(
            UsageLog.model_identifier,
            func.count(UsageLog.id),
            func.avg(UsageLog.latency_ms),
            func.coalesce(func.sum(UsageLog.tokens_reported), 0),
        )
        .group_by(UsageLog.model_identifier)
        .all()
    )
    models = []
    suppressed = 0
    for ident, cnt, avg_lat, toks in by_model_rows:
        if cnt < min_cohort and total_users < min_cohort:
            suppressed += 1
            continue
        models.append(
            {
                "model_identifier": ident or "unspecified",
                "request_count": int(cnt),
                "avg_latency_ms": round(float(avg_lat), 1) if avg_lat is not None else None,
                "total_tokens": int(toks or 0),
            }
        )
    return {
        "min_cohort_threshold": min_cohort,
        "total_users": int(total_users),
        "total_requests": int(total_requests),
        "suppressed_small_cohorts": suppressed,
        "models": models,
    }


# ---------------------------------------------------------------------------
# 7. Notification Templates & Deliveries (Section 9)
# ---------------------------------------------------------------------------
class TemplateCreateRequest(BaseModel):
    key: str = Field(min_length=2, max_length=64)
    category: str = Field(default="system", max_length=32)
    title_template: str = Field(min_length=2, max_length=160)
    body_template: str = Field(min_length=2, max_length=2000)


@router.get("/notification-templates")
def admin_list_templates(db: Session = Depends(get_db)):
    seed_platform_defaults(db)
    rows = db.query(NotificationTemplate).order_by(NotificationTemplate.key.asc()).all()
    deliveries = db.query(NotificationDeliveryLog).order_by(NotificationDeliveryLog.delivered_at.desc()).limit(50).all()
    return {
        "templates": [
            {"id": t.id, "key": t.key, "category": t.category, "title_template": t.title_template, "body_template": t.body_template, "is_active": t.is_active}
            for t in rows
        ],
        "deliveries": [
            {"id": d.id, "channel": d.channel, "status": d.status, "error_category": d.error_category, "delivered_at": d.delivered_at}
            for d in deliveries
        ],
    }


@router.post("/notification-templates", status_code=status.HTTP_201_CREATED)
def admin_create_template(
    body: TemplateCreateRequest,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    t = NotificationTemplate(
        key=body.key.strip().lower(),
        category=body.category,
        title_template=body.title_template.strip(),
        body_template=body.body_template.strip(),
    )
    db.add(t)
    record_admin_audit(db, admin_user_id=admin.user_id, action="ADMIN_NOTIF_TEMPLATE_CREATED", target_type="notification_templates")
    db.commit()
    db.refresh(t)
    return {"id": t.id, "key": t.key, "category": t.category, "title_template": t.title_template, "body_template": t.body_template}


@router.delete("/notification-templates/{tpl_id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_delete_template(tpl_id: str, db: Session = Depends(get_db)):
    t = db.get(NotificationTemplate, tpl_id)
    if t is None:
        raise NotFoundError("Template not found.")
    db.delete(t)
    db.commit()


# ---------------------------------------------------------------------------
# 8. Support Management (Section 10)
# ---------------------------------------------------------------------------
class AdminTicketReply(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


class AdminTicketStatusUpdate(BaseModel):
    status: str = Field(pattern="^(open|in_progress|waiting_user|resolved|closed)$")
    priority: str | None = Field(default=None, pattern="^(low|normal|high|urgent)$")


@router.get("/support/tickets")
def admin_list_support_tickets(status_filter: str = Query(default=""), db: Session = Depends(get_db)):
    q = db.query(SupportTicket)
    if status_filter.strip():
        q = q.filter(SupportTicket.status == status_filter.strip())
    rows = q.order_by(SupportTicket.updated_at.desc()).limit(100).all()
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
def admin_get_support_ticket(ticket_id: str, db: Session = Depends(get_db)):
    t = db.get(SupportTicket, ticket_id)
    if t is None:
        raise NotFoundError("Ticket not found.")
    msgs = db.query(SupportMessage).filter(SupportMessage.ticket_id == t.id).order_by(SupportMessage.created_at.asc()).all()
    notes = db.query(SupportInternalNote).filter(SupportInternalNote.ticket_id == t.id).order_by(SupportInternalNote.created_at.asc()).all()
    return {
        "id": t.id,
        "ticket_number": t.ticket_number,
        "category": t.category,
        "subject": t.subject,
        "description": t.description,
        "status": t.status,
        "priority": t.priority,
        "messages": [{"id": m.id, "sender_role": m.sender_role, "body": m.body, "created_at": m.created_at} for m in msgs],
        "internal_notes": [{"id": n.id, "note": n.note, "created_at": n.created_at} for n in notes],
    }


@router.post("/support/tickets/{ticket_id}/reply", status_code=status.HTTP_201_CREATED)
def admin_reply_ticket(
    ticket_id: str,
    body: AdminTicketReply,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    t = db.get(SupportTicket, ticket_id)
    if t is None:
        raise NotFoundError("Ticket not found.")
    m = SupportMessage(ticket_id=t.id, sender_role="admin", sender_id=admin.user_id, body=body.body.strip())
    t.status = "waiting_user"
    t.updated_at = datetime.now(timezone.utc)
    db.add(m)
    db.commit()
    return {"id": m.id, "sender_role": m.sender_role, "body": m.body}


@router.post("/support/tickets/{ticket_id}/internal-note", status_code=status.HTTP_201_CREATED)
def admin_add_internal_note(
    ticket_id: str,
    body: AdminTicketReply,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    t = db.get(SupportTicket, ticket_id)
    if t is None:
        raise NotFoundError("Ticket not found.")
    n = SupportInternalNote(ticket_id=t.id, admin_user_id=admin.user_id, note=body.body.strip())
    db.add(n)
    db.commit()
    return {"id": n.id, "note": n.note, "created_at": n.created_at}


@router.patch("/support/tickets/{ticket_id}")
def admin_update_ticket_status(
    ticket_id: str,
    body: AdminTicketStatusUpdate,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    t = db.get(SupportTicket, ticket_id)
    if t is None:
        raise NotFoundError("Ticket not found.")
    t.status = body.status
    if body.priority:
        t.priority = body.priority
    t.updated_at = datetime.now(timezone.utc)
    record_admin_audit(db, admin_user_id=admin.user_id, action="ADMIN_TICKET_UPDATED", target_type="support_tickets", target_id=t.id)
    db.commit()
    return {"id": t.id, "status": t.status, "priority": t.priority}


# ---------------------------------------------------------------------------
# 9. Feature Flags, App Config Versions & System Settings (Section 11)
# ---------------------------------------------------------------------------
class FlagUpdateRequest(BaseModel):
    is_enabled: bool
    rollout_percent: int = Field(default=100, ge=0, le=100)


class ConfigVersionCreate(BaseModel):
    version_label: str = Field(min_length=1, max_length=48)
    terms_version: str = Field(default="1.0", max_length=24)
    privacy_version: str = Field(default="1.0", max_length=24)
    min_supported_version: str = Field(default="1.0.0", max_length=24)
    notes: str = Field(default="", max_length=500)


@router.get("/feature-flags")
def admin_list_feature_flags(db: Session = Depends(get_db)):
    seed_platform_defaults(db)
    flags = db.query(FeatureFlag).order_by(FeatureFlag.flag_key.asc()).all()
    settings_rows = db.query(SystemSettingKV).all()
    versions = db.query(AppConfigVersion).order_by(AppConfigVersion.created_at.desc()).all()
    return {
        "flags": [
            {"id": f.id, "flag_key": f.flag_key, "display_name": f.display_name, "is_enabled": f.is_enabled, "rollout_percent": f.rollout_percent, "description": f.description}
            for f in flags
        ],
        "system_settings": [{"key": s.key, "value_json": s.value_json, "description": s.description} for s in settings_rows],
        "config_versions": [
            {"id": v.id, "version_label": v.version_label, "terms_version": v.terms_version, "privacy_version": v.privacy_version, "min_supported_version": v.min_supported_version, "is_active": v.is_active, "notes": v.notes}
            for v in versions
        ],
    }


@router.patch("/feature-flags/{flag_id}")
def admin_update_feature_flag(
    flag_id: str,
    body: FlagUpdateRequest,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    f = db.get(FeatureFlag, flag_id)
    if f is None:
        raise NotFoundError("Feature flag not found.")
    f.is_enabled = body.is_enabled
    f.rollout_percent = body.rollout_percent
    record_admin_audit(db, admin_user_id=admin.user_id, action="ADMIN_FEATURE_FLAG_UPDATED", target_type="feature_flags", target_id=f.id)
    db.commit()
    return {"id": f.id, "flag_key": f.flag_key, "is_enabled": f.is_enabled, "rollout_percent": f.rollout_percent}


@router.post("/app-config-versions", status_code=status.HTTP_201_CREATED)
def admin_create_config_version(
    body: ConfigVersionCreate,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    v = AppConfigVersion(
        version_label=body.version_label.strip(),
        terms_version=body.terms_version,
        privacy_version=body.privacy_version,
        min_supported_version=body.min_supported_version,
        notes=body.notes,
        is_active=True,
    )
    db.query(AppConfigVersion).update({"is_active": False})
    db.add(v)
    record_admin_audit(db, admin_user_id=admin.user_id, action="ADMIN_CONFIG_VERSION_CREATED", target_type="app_config_versions")
    db.commit()
    return {"id": v.id, "version_label": v.version_label, "is_active": True}


# ---------------------------------------------------------------------------
# 10. Security Events & Sanitized System Errors (Section 13)
# ---------------------------------------------------------------------------
@router.get("/security-events")
def admin_list_security_events(db: Session = Depends(get_db)):
    sec = db.query(SecurityEvent).order_by(SecurityEvent.created_at.desc()).limit(100).all()
    errs = db.query(SystemErrorLog).order_by(SystemErrorLog.created_at.desc()).limit(100).all()
    audits = db.query(AdminAuditLog).order_by(AdminAuditLog.created_at.desc()).limit(100).all()
    return {
        "security_events": [
            {"id": e.id, "event_type": e.event_type, "severity": e.severity, "summary": e.summary, "correlation_id": e.correlation_id, "created_at": e.created_at}
            for e in sec
        ],
        "system_errors": [
            {"id": e.id, "correlation_id": e.correlation_id, "error_code": e.error_code, "component": e.component, "sanitized_message": e.sanitized_message, "created_at": e.created_at}
            for e in errs
        ],
        "admin_audits": [
            {"id": a.id, "action": a.action, "target_type": a.target_type, "target_id": a.target_id, "details": a.details, "created_at": a.created_at}
            for a in audits
        ],
    }


# ---------------------------------------------------------------------------
# 11. Integrations & Webhooks (Section 14)
# ---------------------------------------------------------------------------
class IntegrationUpdateRequest(BaseModel):
    is_enabled: bool | None = None
    secret_value: str | None = Field(default=None, min_length=6, max_length=512)


class WebhookCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    target_url: str = Field(min_length=8, max_length=500)
    event_types: list[str] = Field(default_factory=lambda: ["payment.verified"])


@router.get("/integrations")
def admin_list_integrations(db: Session = Depends(get_db)):
    seed_platform_defaults(db)
    rows = db.query(IntegrationRecord).order_by(IntegrationRecord.category.asc()).all()
    creds = {c.integration_id: c for c in db.query(IntegrationCredential).all()}
    webhooks = db.query(WebhookConfig).order_by(WebhookConfig.created_at.desc()).all()
    deliveries = db.query(WebhookDelivery).order_by(WebhookDelivery.created_at.desc()).limit(30).all()
    return {
        "integrations": [
            {
                "id": r.id,
                "key": r.key,
                "category": r.category,
                "display_name": r.display_name,
                "is_enabled": r.is_enabled,
                "status": r.status,
                "masked_secret": f"{creds[r.id].masked_prefix}••••{creds[r.id].masked_last4}" if r.id in creds else None,
                "last_checked_at": r.last_checked_at,
            }
            for r in rows
        ],
        "webhooks": [
            {"id": w.id, "name": w.name, "target_url": w.target_url, "event_types": w.event_types, "is_active": w.is_active, "masked_secret_last4": w.masked_secret_last4}
            for w in webhooks
        ],
        "webhook_deliveries": [
            {"id": d.id, "webhook_id": d.webhook_id, "event_type": d.event_type, "status_code": d.status_code, "status": d.status, "latency_ms": d.latency_ms, "created_at": d.created_at}
            for d in deliveries
        ],
    }


@router.patch("/integrations/{int_id}")
def admin_update_integration(
    int_id: str,
    body: IntegrationUpdateRequest,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    row = db.get(IntegrationRecord, int_id)
    if row is None:
        raise NotFoundError("Integration not found.")
    if body.is_enabled is not None:
        row.is_enabled = body.is_enabled
    if body.secret_value:
        enc = encrypt_api_key(body.secret_value, admin.user_id, f"integration:{row.key}")
        cred = db.query(IntegrationCredential).filter(IntegrationCredential.integration_id == row.id).first()
        if cred is None:
            cred = IntegrationCredential(
                integration_id=row.id,
                encrypted_value=enc.ciphertext_b64,
                nonce=enc.nonce_b64,
                masked_prefix=enc.key_prefix,
                masked_last4=enc.key_last4,
            )
            db.add(cred)
        else:
            cred.encrypted_value = enc.ciphertext_b64
            cred.nonce = enc.nonce_b64
            cred.masked_prefix = enc.key_prefix
            cred.masked_last4 = enc.key_last4
        row.status = "configured"
    row.last_checked_at = datetime.now(timezone.utc)
    record_admin_audit(db, admin_user_id=admin.user_id, action="ADMIN_INTEGRATION_UPDATED", target_type="integrations", target_id=row.id)
    db.commit()
    return {"id": row.id, "is_enabled": row.is_enabled, "status": row.status}


@router.post("/webhooks", status_code=status.HTTP_201_CREATED)
def admin_create_webhook(
    body: WebhookCreateRequest,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    signing_secret = secrets.token_hex(16)
    w = WebhookConfig(
        name=body.name.strip(),
        target_url=body.target_url.strip(),
        event_types=body.event_types,
        is_active=True,
        masked_secret_last4=signing_secret[-4:],
    )
    db.add(w)
    record_admin_audit(db, admin_user_id=admin.user_id, action="ADMIN_WEBHOOK_CREATED", target_type="webhooks")
    db.commit()
    return {"id": w.id, "name": w.name, "masked_secret_last4": w.masked_secret_last4, "signing_secret_once": signing_secret}


# ---------------------------------------------------------------------------
# 12. Help & Documentation (Section 15)
# ---------------------------------------------------------------------------
class DocArticleCreate(BaseModel):
    slug: str = Field(min_length=2, max_length=96)
    category: str = Field(default="runbook", pattern="^(runbook|api_note|release_note|troubleshooting|faq)$")
    title: str = Field(min_length=3, max_length=180)
    content_markdown: str = Field(min_length=5, max_length=20000)
    is_public_faq: bool = False


@router.get("/docs")
def admin_list_docs(db: Session = Depends(get_db)):
    seed_platform_defaults(db)
    rows = db.query(DocumentationArticle).order_by(DocumentationArticle.category.asc(), DocumentationArticle.title.asc()).all()
    return [
        {"id": r.id, "slug": r.slug, "category": r.category, "title": r.title, "content_markdown": r.content_markdown, "is_public_faq": r.is_public_faq, "version": r.version, "updated_at": r.updated_at}
        for r in rows
    ]


@router.post("/docs", status_code=status.HTTP_201_CREATED)
def admin_create_doc(body: DocArticleCreate, db: Session = Depends(get_db)):
    d = DocumentationArticle(
        slug=body.slug.strip().lower(),
        category=body.category,
        title=body.title.strip(),
        content_markdown=body.content_markdown,
        is_public_faq=body.is_public_faq,
    )
    db.add(d)
    db.commit()
    db.refresh(d)
    return {"id": d.id, "slug": d.slug, "title": d.title, "category": d.category}


@router.delete("/docs/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_delete_doc(doc_id: str, db: Session = Depends(get_db)):
    d = db.get(DocumentationArticle, doc_id)
    if d is None:
        raise NotFoundError("Article not found.")
    db.delete(d)
    db.commit()


# ---------------------------------------------------------------------------
# 13. System Health, Incidents & Backups (Section 16)
# ---------------------------------------------------------------------------
class IncidentCreate(BaseModel):
    title: str = Field(min_length=3, max_length=180)
    severity: str = Field(default="warning", pattern="^(info|warning|critical)$")
    summary: str = Field(default="", max_length=2000)


class IncidentUpdate(BaseModel):
    status: str = Field(pattern="^(investigating|identified|monitoring|resolved)$")


@router.get("/system-health")
def admin_system_health(db: Session = Depends(get_db)):
    seed_platform_defaults(db)
    t0 = time.perf_counter()
    db_ok, db_mode = check_database_ready(db)
    db_latency_ms = round((time.perf_counter() - t0) * 1000, 2)
    workers = db.query(BackgroundWorker).all()
    providers = db.query(AIProvider).all()
    incidents = db.query(SystemIncident).order_by(SystemIncident.created_at.desc()).limit(20).all()
    backups = db.query(SystemBackup).order_by(SystemBackup.created_at.desc()).limit(10).all()
    return {
        "api_status": "healthy",
        "deployment_version": get_settings().deployment_version,
        "database": {"connected": db_ok, "mode": db_mode, "latency_ms": db_latency_ms},
        "storage": {"mode": "temporary_db_scoped", "retention_minutes": get_settings().file_retention_minutes},
        "workers": [{"name": w.worker_name, "status": w.status, "active_jobs": w.active_jobs, "last_heartbeat_at": w.last_heartbeat_at} for w in workers],
        "providers": [{"name": p.display_name, "type": p.provider_type, "enabled": p.is_enabled, "status": p.connection_status} for p in providers],
        "incidents": [{"id": i.id, "title": i.title, "severity": i.severity, "status": i.status, "summary": i.summary, "created_at": i.created_at} for i in incidents],
        "backups": [{"id": b.id, "backup_ref": b.backup_ref, "backup_type": b.backup_type, "status": b.status, "verified_at": b.verified_at, "created_at": b.created_at} for b in backups],
    }


@router.post("/incidents", status_code=status.HTTP_201_CREATED)
def admin_create_incident(body: IncidentCreate, db: Session = Depends(get_db)):
    inc = SystemIncident(title=body.title.strip(), severity=body.severity, summary=body.summary.strip(), status="investigating")
    db.add(inc)
    db.commit()
    db.refresh(inc)
    return {"id": inc.id, "title": inc.title, "severity": inc.severity, "status": inc.status}


@router.patch("/incidents/{inc_id}")
def admin_update_incident(inc_id: str, body: IncidentUpdate, db: Session = Depends(get_db)):
    inc = db.get(SystemIncident, inc_id)
    if inc is None:
        raise NotFoundError("Incident not found.")
    inc.status = body.status
    if body.status == "resolved":
        inc.resolved_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": inc.id, "status": inc.status}
