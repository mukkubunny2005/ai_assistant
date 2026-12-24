"""Admin-only API routes for Dashboard, User Management, Plans, Providers, and App Controls."""

from datetime import datetime, timedelta, timezone
import time
from fastapi import APIRouter, Depends, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.core.errors import AppError, NotFoundError
from app.core.crypto import encrypt_api_key
from app.core.rate_limit import enforce_rate_limit
from app.core.security import AuthenticatedUser, invalidate_user_cache, require_admin
from app.db.session import get_db, seed_platform_defaults
from app.models.entities import (
    AIModel,
    AIProvider,
    ApiCredential,
    ApiKeyModelAccess,
    AdminAuditLog,
    GlobalAppControl,
    NotificationItem,
    PaymentRecord,
    Profile,
    ProviderTestLog,
    SubscriptionPlan,
    UsageLog,
    UserSubscription,
)
from app.schemas.ai import CredentialOut
from app.services.admin_command_service import build_command_center_telemetry
from app.services.provider_service import (
    create_provider,
    discover_provider_models,
    run_provider_connection_test,
    serialize_models_with_access,
    upsert_credential,
)
from app.services.subscription_service import (
    activate_paid_subscription,
    get_plan_by_slug,
    record_admin_audit,
    resolve_effective_entitlements,
)

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(enforce_rate_limit), Depends(require_admin)],
)


class SuspendUserRequest(BaseModel):
    reason: str = Field(default="Suspended by administrator", max_length=400)


class AdminAssignSubscriptionRequest(BaseModel):
    plan_slug: str = Field(min_length=1, max_length=48)
    extend_days: int | None = Field(default=None, ge=1, le=3650)
    notes: str | None = Field(default=None, max_length=400)


class PlanCreateRequest(BaseModel):
    slug: str = Field(min_length=2, max_length=48)
    name: str = Field(min_length=1, max_length=80)
    description: str = ""
    price_cents: int = Field(default=0, ge=0)
    currency: str = Field(default="USD", max_length=8)
    billing_period: str = Field(default="monthly")
    daily_ai_requests_limit: int = Field(default=50, ge=0)
    monthly_ai_requests_limit: int = Field(default=1000, ge=0)
    max_memories: int = Field(default=50, ge=0)
    feature_permissions: dict = Field(default_factory=dict)
    is_active: bool = True


class PlanUpdateRequest(BaseModel):
    name: str | None = None
    description: str | None = None
    price_cents: int | None = Field(default=None, ge=0)
    currency: str | None = Field(default=None, min_length=3, max_length=8)
    billing_period: str | None = None
    daily_ai_requests_limit: int | None = Field(default=None, ge=0)
    monthly_ai_requests_limit: int | None = Field(default=None, ge=0)
    max_memories: int | None = Field(default=None, ge=0)
    feature_permissions: dict | None = None
    is_active: bool | None = None


class AdminGlobalProviderCreate(BaseModel):
    provider_type: str
    display_name: str = Field(min_length=1, max_length=120)
    base_url: str | None = None
    api_key: str | None = Field(default=None, min_length=8, max_length=512)
    allowed_plan_slugs: list[str] = Field(default_factory=lambda: ["free", "pro", "premium"])


class AdminModelAccessUpdate(BaseModel):
    is_enabled: bool | None = None
    is_default: bool | None = None
    allowed_plan_slugs: list[str] | None = None


class AppControlsUpdateRequest(BaseModel):
    maintenance_mode: bool | None = None
    maintenance_message: str | None = None
    emergency_ai_stop: bool | None = None
    min_supported_app_version: str | None = None
    trial_duration_days: int | None = Field(default=None, ge=0, le=90)
    announcement_title: str | None = None
    announcement_body: str | None = None
    announcement_active: bool | None = None
    enabled_features: dict | None = None
    provider_availability: dict | None = None


_ADMIN_START_MONO = time.monotonic()


class AdminBroadcastNotificationRequest(BaseModel):
    title: str = Field(min_length=2, max_length=160)
    message: str = Field(min_length=2, max_length=1000)
    severity: str = Field(default="info", pattern="^(info|warning|error|success)$")


@router.get("/command-center")
def get_admin_command_center(
    range: str = Query(default="30d"),
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return build_command_center_telemetry(
        db,
        admin_user_id=admin.user_id,
        range_key=range,
        uptime_seconds=time.monotonic() - _ADMIN_START_MONO,
    )


@router.post("/notifications/broadcast", status_code=status.HTTP_201_CREATED)
def broadcast_system_notification(
    body: AdminBroadcastNotificationRequest,
    request: Request,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    profiles = db.query(Profile).filter(Profile.account_status == "active").all()
    for prof in profiles:
        db.add(
            NotificationItem(
                user_id=prof.id,
                category="system",
                severity=body.severity,
                title=body.title.strip(),
                message=body.message.strip(),
            )
        )
    db.commit()
    record_admin_audit(
        db,
        admin_user_id=admin.user_id,
        action="SYSTEM_NOTIFICATION_BROADCAST",
        target_type="notifications",
        details={"recipients": len(profiles), "severity": body.severity},
        ip_address=request.client.host if request.client else None,
    )
    return {"sent_count": len(profiles), "title": body.title.strip()}


@router.get("/dashboard")
def get_admin_dashboard(
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    seed_platform_defaults(db)
    now = datetime.now(timezone.utc)
    profiles = db.query(Profile).all()
    plans = {p.id: p for p in db.query(SubscriptionPlan).all()}
    subscriptions = db.query(UserSubscription).order_by(UserSubscription.created_at.desc()).all()
    latest_sub: dict[str, UserSubscription] = {}
    for s in subscriptions:
        if s.user_id not in latest_sub:
            latest_sub[s.user_id] = s

    total_users = len(profiles)
    active_users = sum(1 for p in profiles if p.account_status == "active")
    suspended_users = sum(1 for p in profiles if p.account_status == "suspended")

    free_users = 0
    trial_users = 0
    paid_users = 0
    expired_users = 0

    for p in profiles:
        sub = latest_sub.get(p.id)
        if sub is None:
            ent = resolve_effective_entitlements(db, user_id=p.id, email=p.email)
            is_trial = ent.is_trial
            plan_slug = ent.plan.slug
            sub_status = ent.subscription.status
            is_downgraded = ent.is_downgraded_to_free
        else:
            exp_dt = sub.expires_at
            if exp_dt is not None and exp_dt.tzinfo is None:
                exp_dt = exp_dt.replace(tzinfo=timezone.utc)
            if sub.status in {"trial", "active"} and exp_dt is not None and exp_dt <= now:
                ent = resolve_effective_entitlements(db, user_id=p.id, email=p.email)
                is_trial = ent.is_trial
                plan_slug = ent.plan.slug
                sub_status = ent.subscription.status
                is_downgraded = ent.is_downgraded_to_free
            else:
                plan_obj = plans.get(sub.plan_id)
                plan_slug = plan_obj.slug if plan_obj else "free"
                sub_status = sub.status
                is_trial = sub.status == "trial" and (exp_dt is None or exp_dt > now)
                is_downgraded = sub.status == "expired" or sub.auto_downgraded_at is not None

        if is_trial:
            trial_users += 1
        elif plan_slug in {"pro", "premium"} and sub_status == "active":
            paid_users += 1
        else:
            free_users += 1
        if is_downgraded:
            expired_users += 1

    paid_payments = db.query(PaymentRecord).filter(PaymentRecord.status == "paid").all()
    total_revenue_cents = sum(p.amount_cents for p in paid_payments)
    total_payments = db.query(PaymentRecord).count()

    total_ai_requests = db.query(UsageLog).count()
    failed_ai_requests = db.query(UsageLog).filter(UsageLog.status == "failed").count()

    providers = db.query(AIProvider).all()
    recent_audits = (
        db.query(AdminAuditLog).order_by(AdminAuditLog.created_at.desc()).limit(10).all()
    )

    return {
        "users": {
            "total_registered": total_users,
            "active": active_users,
            "suspended": suspended_users,
            "free": free_users,
            "trial": trial_users,
            "paid": paid_users,
            "expired_or_downgraded": expired_users,
        },
        "revenue": {
            "total_revenue_cents": total_revenue_cents,
            "paid_transactions": len(paid_payments),
            "total_transactions": total_payments,
        },
        "ai_usage": {
            "total_requests": total_ai_requests,
            "failed_requests": failed_ai_requests,
        },
        "provider_health": [
            {
                "id": pr.id,
                "display_name": pr.display_name,
                "provider_type": pr.provider_type,
                "is_enabled": pr.is_enabled,
                "is_global_admin_managed": pr.is_global_admin_managed,
                "connection_status": pr.connection_status,
                "last_tested_at": pr.last_tested_at,
                "last_error_summary": pr.last_error_summary,
            }
            for pr in providers
        ],
        "recent_activities": [
            {
                "id": a.id,
                "admin_user_id": a.admin_user_id,
                "action": a.action,
                "target_type": a.target_type,
                "target_id": a.target_id,
                "details": a.details,
                "created_at": a.created_at,
            }
            for a in recent_audits
        ],
    }


@router.get("/users")
def list_users(
    q: str = "",
    status_filter: str = "all",
    plan_filter: str = "all",
    sort_by: str = "created_at",
    page: int = 1,
    page_size: int = 20,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Search, filter, sort, and paginate users without exposing private conversations or memories."""
    query = db.query(Profile)
    if q.strip():
        needle = f"%{q.strip().lower()}%"
        query = query.filter(
            func.lower(Profile.email).like(needle) | func.lower(Profile.full_name).like(needle)
        )
    if status_filter in {"active", "suspended"}:
        query = query.filter(Profile.account_status == status_filter)

    if sort_by == "email":
        query = query.order_by(Profile.email.asc())
    else:
        query = query.order_by(Profile.created_at.desc())

    all_rows = query.all()
    now = datetime.now(timezone.utc)
    plans = {pl.id: pl for pl in db.query(SubscriptionPlan).all()}
    subscriptions = db.query(UserSubscription).order_by(UserSubscription.created_at.desc()).all()
    latest_sub: dict[str, UserSubscription] = {}
    for s in subscriptions:
        if s.user_id not in latest_sub:
            latest_sub[s.user_id] = s

    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    usage_rows = db.query(UsageLog).filter(UsageLog.status == "success", UsageLog.created_at >= month_start).all()
    daily_usage_map: dict[str, int] = {}
    monthly_usage_map: dict[str, int] = {}
    for u in usage_rows:
        monthly_usage_map[u.user_id] = monthly_usage_map.get(u.user_id, 0) + 1
        u_dt = u.created_at if u.created_at.tzinfo is not None else u.created_at.replace(tzinfo=timezone.utc)
        if u_dt >= day_start:
            daily_usage_map[u.user_id] = daily_usage_map.get(u.user_id, 0) + 1

    enriched = []
    for p in all_rows:
        sub = latest_sub.get(p.id)
        if sub is None:
            ent = resolve_effective_entitlements(db, user_id=p.id, email=p.email)
            plan_slug = ent.plan.slug
            plan_name = ent.plan.name
            sub_status = ent.subscription.status
            expires_at = ent.subscription.expires_at
        else:
            exp_dt = sub.expires_at
            if exp_dt is not None and exp_dt.tzinfo is None:
                exp_dt = exp_dt.replace(tzinfo=timezone.utc)
            if sub.status in {"trial", "active"} and exp_dt is not None and exp_dt <= now:
                ent = resolve_effective_entitlements(db, user_id=p.id, email=p.email)
                plan_slug = ent.plan.slug
                plan_name = ent.plan.name
                sub_status = ent.subscription.status
                expires_at = ent.subscription.expires_at
            else:
                plan_obj = plans.get(sub.plan_id)
                plan_slug = plan_obj.slug if plan_obj else "free"
                plan_name = plan_obj.name if plan_obj else "Free"
                sub_status = sub.status
                expires_at = sub.expires_at

        if plan_filter != "all" and plan_slug != plan_filter:
            continue
        enriched.append(
            {
                "id": p.id,
                "email": p.email,
                "full_name": p.full_name,
                "role": p.role,
                "account_status": p.account_status,
                "created_at": p.created_at,
                "last_active_at": p.last_active_at,
                "plan_slug": plan_slug,
                "plan_name": plan_name,
                "subscription_status": sub_status,
                "expires_at": expires_at,
                "daily_ai_used": daily_usage_map.get(p.id, 0),
                "monthly_ai_used": monthly_usage_map.get(p.id, 0),
            }
        )

    total = len(enriched)
    start = max(0, (page - 1) * page_size)
    end = start + page_size
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "privacy_protected": True,
        "items": enriched[start:end],
    }


@router.get("/users/{user_id}")
def get_user_detail(
    user_id: str,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Return user profile, subscription, and usage summary while excluding private chats/memories."""
    profile = db.get(Profile, user_id)
    if profile is None:
        raise NotFoundError("User not found.")
    ent = resolve_effective_entitlements(db, user_id=profile.id, email=profile.email)
    usage_rows = (
        db.query(UsageLog)
        .filter(UsageLog.user_id == profile.id)
        .order_by(UsageLog.created_at.desc())
        .limit(20)
        .all()
    )
    return {
        "profile": {
            "id": profile.id,
            "email": profile.email,
            "full_name": profile.full_name,
            "role": profile.role,
            "account_status": profile.account_status,
            "suspended_reason": profile.suspended_reason,
            "created_at": profile.created_at,
            "last_active_at": profile.last_active_at,
        },
        "subscription": {
            "plan_slug": ent.plan.slug,
            "plan_name": ent.plan.name,
            "status": ent.subscription.status,
            "expires_at": ent.subscription.expires_at,
            "is_downgraded_to_free": ent.is_downgraded_to_free,
        },
        "usage": {
            "daily_ai_used": ent.daily_ai_used,
            "monthly_ai_used": ent.monthly_ai_used,
            "recent_usage_logs": [
                {
                    "id": u.id,
                    "model_identifier": u.model_identifier,
                    "status": u.status,
                    "latency_ms": u.latency_ms,
                    "created_at": u.created_at,
                }
                for u in usage_rows
            ],
        },
        "private_conversations_and_memories_redacted": True,
    }


@router.post("/users/{user_id}/suspend")
def suspend_user(
    user_id: str,
    body: SuspendUserRequest,
    request: Request,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    profile = db.get(Profile, user_id)
    if profile is None:
        raise NotFoundError("User not found.")
    if profile.id == admin.user_id:
        raise AppError("CANNOT_SUSPEND_SELF", "Administrators cannot suspend their own account.", status_code=422)
    profile.account_status = "suspended"
    profile.suspended_reason = body.reason
    db.commit()
    invalidate_user_cache(profile.id)
    record_admin_audit(
        db,
        admin_user_id=admin.user_id,
        action="USER_SUSPENDED",
        target_type="user",
        target_id=user_id,
        details={"reason": body.reason},
        ip_address=request.client.host if request.client else None,
    )
    return {"id": profile.id, "account_status": profile.account_status}


@router.post("/users/{user_id}/reactivate")
def reactivate_user(
    user_id: str,
    request: Request,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    profile = db.get(Profile, user_id)
    if profile is None:
        raise NotFoundError("User not found.")
    profile.account_status = "active"
    profile.suspended_reason = None
    db.commit()
    invalidate_user_cache(profile.id)
    record_admin_audit(
        db,
        admin_user_id=admin.user_id,
        action="USER_REACTIVATED",
        target_type="user",
        target_id=user_id,
        ip_address=request.client.host if request.client else None,
    )
    return {"id": profile.id, "account_status": profile.account_status}


@router.post("/users/{user_id}/subscription")
def admin_assign_or_extend_subscription(
    user_id: str,
    body: AdminAssignSubscriptionRequest,
    request: Request,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    profile = db.get(Profile, user_id)
    if profile is None:
        raise NotFoundError("User not found.")
    plan = get_plan_by_slug(db, body.plan_slug)

    if body.extend_days and body.plan_slug == "extend":
        current = (
            db.query(UserSubscription)
            .filter(UserSubscription.user_id == user_id, UserSubscription.status.in_(["trial", "active"]))
            .order_by(UserSubscription.created_at.desc())
            .first()
        )
        if current:
            base = current.expires_at or datetime.now(timezone.utc)
            if base.tzinfo is None:
                base = base.replace(tzinfo=timezone.utc)
            current.expires_at = base + timedelta(days=body.extend_days)
            db.commit()
            return {"status": "extended", "expires_at": current.expires_at}

    sub, _payment = activate_paid_subscription(
        db,
        user_id=user_id,
        plan=plan,
        external_payment_id=f"admin-{admin.user_id}-{user_id}-{int(datetime.now(timezone.utc).timestamp())}",
        provider="admin_grant",
        assigned_by_admin=True,
        notes=body.notes or "Assigned by administrator.",
    )
    if body.extend_days:
        sub.expires_at = datetime.now(timezone.utc) + timedelta(days=body.extend_days)
        db.commit()
        db.refresh(sub)

    record_admin_audit(
        db,
        admin_user_id=admin.user_id,
        action="USER_SUBSCRIPTION_ASSIGNED",
        target_type="user",
        target_id=user_id,
        details={"plan_slug": plan.slug, "extend_days": body.extend_days},
        ip_address=request.client.host if request.client else None,
    )
    return {"subscription_id": sub.id, "plan_slug": plan.slug, "status": sub.status, "expires_at": sub.expires_at}


# --- Plans & Payments ---
@router.get("/plans")
def admin_list_plans(
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    seed_platform_defaults(db)
    plans = db.query(SubscriptionPlan).order_by(SubscriptionPlan.sort_order.asc()).all()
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
            "is_active": p.is_active,
        }
        for p in plans
    ]


@router.post("/plans", status_code=status.HTTP_201_CREATED)
def admin_create_plan(
    body: PlanCreateRequest,
    request: Request,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    plan = SubscriptionPlan(
        slug=body.slug.strip().lower(),
        name=body.name.strip(),
        description=body.description.strip(),
        price_cents=body.price_cents,
        currency=body.currency,
        billing_period=body.billing_period,
        daily_ai_requests_limit=body.daily_ai_requests_limit,
        monthly_ai_requests_limit=body.monthly_ai_requests_limit,
        max_memories=body.max_memories,
        feature_permissions=body.feature_permissions,
        is_active=body.is_active,
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)
    record_admin_audit(
        db,
        admin_user_id=admin.user_id,
        action="SUBSCRIPTION_PLAN_CREATED",
        target_type="subscription_plans",
        target_id=plan.id,
        details={"slug": plan.slug},
        ip_address=request.client.host if request.client else None,
    )
    return {"id": plan.id, "slug": plan.slug, "name": plan.name}


@router.patch("/plans/{plan_id}")
def admin_update_plan(
    plan_id: str,
    body: PlanUpdateRequest,
    request: Request,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    plan = db.get(SubscriptionPlan, plan_id)
    if plan is None:
        raise NotFoundError("Subscription plan not found.")
    for field, value in body.model_dump(exclude_unset=True).items():
        if plan.slug == "free" and field == "is_active" and value is False:
            raise AppError("FREE_PLAN_REQUIRED", "Free Plan must remain available.", status_code=422)
        if plan.slug == "free" and field == "feature_permissions":
            merged_permissions = {**(plan.feature_permissions or {}), **(value or {})}
            if merged_permissions.get("ai_chat") is False:
                raise AppError(
                    "FREE_CHAT_REQUIRED",
                    "The Free Plan must keep normal AI chat enabled so users can continue chatting after expiry.",
                    status_code=422,
                )
            if merged_permissions.get("phone_control") is True:
                raise AppError(
                    "FREE_PHONE_CONTROL_DISABLED",
                    "Phone-control actions cannot be enabled on the Free Plan.",
                    status_code=422,
                )
        setattr(plan, field, value)
    db.commit()
    db.refresh(plan)
    record_admin_audit(
        db,
        admin_user_id=admin.user_id,
        action="SUBSCRIPTION_PLAN_UPDATED",
        target_type="subscription_plans",
        target_id=plan.id,
        details=body.model_dump(exclude_unset=True),
        ip_address=request.client.host if request.client else None,
    )
    return {"id": plan.id, "slug": plan.slug, "is_active": plan.is_active}


@router.get("/payments")
def admin_list_payments(
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rows = db.query(PaymentRecord).order_by(PaymentRecord.created_at.desc()).limit(100).all()
    return [
        {
            "id": p.id,
            "user_id": p.user_id,
            "plan_id": p.plan_id,
            "external_payment_id": p.external_payment_id,
            "provider": p.provider,
            "amount_cents": p.amount_cents,
            "currency": p.currency,
            "status": p.status,
            "paid_at": p.paid_at,
            "created_at": p.created_at,
        }
        for p in rows
    ]


@router.post("/payments/{payment_id}/refund")
def admin_refund_payment(
    payment_id: str,
    request: Request,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    payment = db.get(PaymentRecord, payment_id)
    if payment is None:
        raise NotFoundError("Payment record not found.")
    payment.status = "refunded"
    if payment.subscription_id:
        sub = db.get(UserSubscription, payment.subscription_id)
        if sub:
            sub.status = "cancelled"
    db.commit()
    resolve_effective_entitlements(db, user_id=payment.user_id)
    record_admin_audit(
        db,
        admin_user_id=admin.user_id,
        action="PAYMENT_REFUNDED",
        target_type="payments",
        target_id=payment.id,
        ip_address=request.client.host if request.client else None,
    )
    return {"id": payment.id, "status": payment.status}


# --- Admin Global AI Providers & Plan-Based Models ---
@router.get("/providers")
def admin_list_providers(
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    providers = (
        db.query(AIProvider)
        .filter(AIProvider.is_global_admin_managed.is_(True))
        .order_by(AIProvider.created_at.desc())
        .all()
    )
    provider_ids = [provider.id for provider in providers]
    models = (
        db.query(AIModel).filter(AIModel.provider_id.in_(provider_ids)).all()
        if provider_ids
        else []
    )
    credentials = (
        db.query(ApiCredential)
        .filter(
            ApiCredential.user_id == admin.user_id,
            ApiCredential.provider_id.in_(provider_ids),
        )
        .order_by(ApiCredential.created_at.desc())
        .all()
        if provider_ids
        else []
    )
    credential_map = {credential.id: credential for credential in credentials}
    model_ids = [model.id for model in models]
    model_key_map: dict[str, list[dict]] = {model_id: [] for model_id in model_ids}
    if model_ids:
        for access in (
            db.query(ApiKeyModelAccess)
            .filter(
                ApiKeyModelAccess.model_id.in_(model_ids),
                ApiKeyModelAccess.is_accessible.is_(True),
            )
            .all()
        ):
            credential = credential_map.get(access.credential_id)
            if credential:
                model_key_map.setdefault(access.model_id, []).append(
                    {
                        "id": credential.id,
                        "label": credential.label,
                        "key_last4": credential.key_last4,
                        "validation_status": credential.validation_status,
                    }
                )
    test_errors = (
        db.query(ProviderTestLog)
        .filter(
            ProviderTestLog.status == "failed",
            ProviderTestLog.provider_id.in_(provider_ids),
        )
        .count()
        if provider_ids
        else 0
    )
    return {
        "providers": [
            {
                "id": p.id,
                "provider_type": p.provider_type,
                "display_name": p.display_name,
                "is_enabled": p.is_enabled,
                "is_default": p.is_default,
                "is_global_admin_managed": p.is_global_admin_managed,
                "allowed_plan_slugs": p.allowed_plan_slugs,
                "connection_status": p.connection_status,
                "last_error_summary": p.last_error_summary,
                "credentials": [
                    CredentialOut.model_validate(credential).model_dump()
                    for credential in credentials
                    if credential.provider_id == p.id
                ],
            }
            for p in providers
        ],
        "models": [
            {
                "id": m.id,
                "provider_id": m.provider_id,
                "model_identifier": m.model_identifier,
                "display_name": m.display_name,
                "capabilities": m.capabilities,
                "context_window": m.context_window,
                "max_output_limit": m.max_output_limit,
                "is_enabled": m.is_enabled,
                "is_default": m.is_default,
                "last_tested_at": m.last_tested_at,
                "last_error_summary": m.last_error_summary,
                "allowed_plan_slugs": m.allowed_plan_slugs,
                "api_keys": model_key_map.get(m.id, []),
            }
            for m in models
        ],
        "failed_provider_tests": test_errors,
    }


@router.post("/providers", status_code=status.HTTP_201_CREATED)
def admin_create_global_provider(
    body: AdminGlobalProviderCreate,
    request: Request,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    provider = create_provider(
        db,
        user_id=admin.user_id,
        provider_type=body.provider_type,
        display_name=body.display_name,
        base_url=body.base_url,
        is_enabled=True,
        is_global_admin_managed=True,
        allowed_plan_slugs=body.allowed_plan_slugs,
    )
    if body.api_key:
        upsert_credential(
            db,
            user_id=admin.user_id,
            provider_id=provider.id,
            label="Admin Global Key",
            raw_api_key=body.api_key,
        )
    record_admin_audit(
        db,
        admin_user_id=admin.user_id,
        action="ADMIN_GLOBAL_PROVIDER_CREATED",
        target_type="ai_providers",
        target_id=provider.id,
        details={"provider_type": body.provider_type},
        ip_address=request.client.host if request.client else None,
    )
    return {"id": provider.id, "display_name": provider.display_name}


class AdminGlobalCredentialCreate(BaseModel):
    label: str = Field(default="Platform API Key", min_length=1, max_length=120)
    api_key: str = Field(min_length=8, max_length=512)


class AdminGlobalCredentialUpdate(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=120)
    api_key: str | None = Field(default=None, min_length=8, max_length=512)
    is_enabled: bool | None = None


class AdminProviderUpdateRequest(BaseModel):
    is_enabled: bool | None = None
    allowed_plan_slugs: list[str] | None = None


@router.post("/providers/{provider_id}/credentials", status_code=status.HTTP_201_CREATED)
def admin_add_global_provider_credential(
    provider_id: str,
    body: AdminGlobalCredentialCreate,
    request: Request,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    provider = db.get(AIProvider, provider_id)
    if provider is None or not provider.is_global_admin_managed or provider.user_id != admin.user_id:
        raise NotFoundError("Global AI provider not found.")
    credential = upsert_credential(
        db,
        user_id=admin.user_id,
        provider_id=provider.id,
        label=body.label,
        raw_api_key=body.api_key,
    )
    record_admin_audit(
        db,
        admin_user_id=admin.user_id,
        action="ADMIN_GLOBAL_PROVIDER_CREDENTIAL_ADDED",
        target_type="api_credentials",
        target_id=credential.id,
        details={"provider_id": provider.id, "label": credential.label},
        ip_address=request.client.host if request.client else None,
    )
    return CredentialOut.model_validate(credential)


@router.patch("/providers/{provider_id}/credentials/{credential_id}")
def admin_update_global_provider_credential(
    provider_id: str,
    credential_id: str,
    body: AdminGlobalCredentialUpdate,
    request: Request,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    provider = db.get(AIProvider, provider_id)
    if provider is None or not provider.is_global_admin_managed or provider.user_id != admin.user_id:
        raise NotFoundError("Global AI provider not found.")
    credential = (
        db.query(ApiCredential)
        .filter(
            ApiCredential.id == credential_id,
            ApiCredential.provider_id == provider.id,
            ApiCredential.user_id == admin.user_id,
        )
        .first()
    )
    if credential is None:
        raise NotFoundError("Global provider API key not found.")

    if body.label is not None:
        credential.label = body.label.strip()
    if body.api_key is not None:
        encrypted = encrypt_api_key(body.api_key, admin.user_id, provider.id)
        credential.encrypted_key = encrypted.ciphertext_b64
        credential.nonce = encrypted.nonce_b64
        credential.key_version = encrypted.key_version
        credential.key_prefix = encrypted.key_prefix
        credential.key_last4 = encrypted.key_last4
        credential.validation_status = "unvalidated"
        credential.last_validated_at = None
        credential.last_error_summary = None
        db.query(ApiKeyModelAccess).filter(
            ApiKeyModelAccess.credential_id == credential.id
        ).update(
            {"is_accessible": False, "last_error_summary": "API key was rotated; re-test model access."},
            synchronize_session=False,
        )
    if body.is_enabled is not None:
        credential.is_enabled = body.is_enabled
        if not body.is_enabled:
            db.query(ApiKeyModelAccess).filter(
                ApiKeyModelAccess.credential_id == credential.id
            ).update(
                {"is_accessible": False, "last_error_summary": "API key disabled by administrator."},
                synchronize_session=False,
            )
    db.commit()
    db.refresh(credential)
    record_admin_audit(
        db,
        admin_user_id=admin.user_id,
        action="ADMIN_GLOBAL_PROVIDER_CREDENTIAL_UPDATED",
        target_type="api_credentials",
        target_id=credential.id,
        details=body.model_dump(exclude_unset=True, exclude={"api_key"}),
        ip_address=request.client.host if request.client else None,
    )
    return CredentialOut.model_validate(credential)


@router.delete("/providers/{provider_id}/credentials/{credential_id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_delete_global_provider_credential(
    provider_id: str,
    credential_id: str,
    request: Request,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    provider = db.get(AIProvider, provider_id)
    if provider is None or not provider.is_global_admin_managed or provider.user_id != admin.user_id:
        raise NotFoundError("Global AI provider not found.")
    credential = (
        db.query(ApiCredential)
        .filter(
            ApiCredential.id == credential_id,
            ApiCredential.provider_id == provider.id,
            ApiCredential.user_id == admin.user_id,
        )
        .first()
    )
    if credential is None:
        raise NotFoundError("Global provider API key not found.")
    record_admin_audit(
        db,
        admin_user_id=admin.user_id,
        action="ADMIN_GLOBAL_PROVIDER_CREDENTIAL_DELETED",
        target_type="api_credentials",
        target_id=credential.id,
        details={"provider_id": provider.id, "key_last4": credential.key_last4},
        ip_address=request.client.host if request.client else None,
    )
    db.query(ApiKeyModelAccess).filter(
        ApiKeyModelAccess.credential_id == credential.id
    ).delete(synchronize_session=False)
    db.delete(credential)
    db.commit()


@router.patch("/providers/{provider_id}")
def admin_update_provider(
    provider_id: str,
    body: AdminProviderUpdateRequest,
    request: Request,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    provider = db.get(AIProvider, provider_id)
    if provider is None:
        raise NotFoundError("Provider not found.")
    if body.is_enabled is not None:
        provider.is_enabled = body.is_enabled
    if body.allowed_plan_slugs is not None:
        provider.allowed_plan_slugs = body.allowed_plan_slugs
    db.commit()
    record_admin_audit(
        db,
        admin_user_id=admin.user_id,
        action="ADMIN_PROVIDER_UPDATED",
        target_type="ai_providers",
        target_id=provider.id,
        details=body.model_dump(exclude_unset=True),
        ip_address=request.client.host if request.client else None,
    )
    return {"id": provider.id, "is_enabled": provider.is_enabled}


@router.patch("/models/{model_id}")
def admin_update_model_access(
    model_id: str,
    body: AdminModelAccessUpdate,
    request: Request,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    model = db.get(AIModel, model_id)
    if model is None:
        raise NotFoundError("Model not found.")
    if body.is_enabled is not None:
        model.is_enabled = body.is_enabled
    if body.is_default is not None:
        model.is_default = body.is_default
    if body.allowed_plan_slugs is not None:
        model.allowed_plan_slugs = body.allowed_plan_slugs
    db.commit()
    record_admin_audit(
        db,
        admin_user_id=admin.user_id,
        action="ADMIN_MODEL_ACCESS_UPDATED",
        target_type="ai_models",
        target_id=model.id,
        details=body.model_dump(exclude_unset=True),
        ip_address=request.client.host if request.client else None,
    )
    return {"id": model.id, "is_enabled": model.is_enabled, "allowed_plan_slugs": model.allowed_plan_slugs}


@router.post("/providers/{provider_id}/test")
async def admin_test_global_provider(
    provider_id: str,
    credential_id: str | None = Query(default=None),
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Test an admin-managed provider using only credentials owned by this administrator."""
    provider = db.get(AIProvider, provider_id)
    if provider is None or not provider.is_global_admin_managed or provider.user_id != admin.user_id:
        raise NotFoundError("Global AI provider not found.")
    log = await run_provider_connection_test(
        db,
        user_id=admin.user_id,
        provider_id=provider.id,
        credential_id=credential_id,
    )
    return {
        "id": log.id,
        "provider_id": log.provider_id,
        "credential_id": log.credential_id,
        "status": log.status,
        "summary": log.error_summary or log.response_preview or "Provider test completed.",
        "error_category": log.error_category,
        "latency_ms": log.latency_ms,
        "created_at": log.created_at,
    }


@router.post("/providers/{provider_id}/models/discover")
async def admin_discover_global_provider_models(
    provider_id: str,
    credential_id: str | None = Query(default=None),
    enable_discovered: bool = False,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Discover models using an administrator-owned key for an admin-managed provider."""
    provider = db.get(AIProvider, provider_id)
    if provider is None or not provider.is_global_admin_managed or provider.user_id != admin.user_id:
        raise NotFoundError("Global AI provider not found.")
    log, models = await discover_provider_models(
        db,
        user_id=admin.user_id,
        provider_id=provider.id,
        credential_id=credential_id,
        enable_discovered=enable_discovered,
    )
    return {
        "discovered": len(models),
        "status": log.status,
        "models": serialize_models_with_access(db, models),
    }


@router.post("/models/{model_id}/test")
async def admin_test_global_model(
    model_id: str,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Run a live model test using the enabled API key mapped to this global model."""
    model = db.get(AIModel, model_id)
    if model is None:
        raise NotFoundError("Global AI model not found.")
    provider = db.get(AIProvider, model.provider_id)
    if provider is None or not provider.is_global_admin_managed or provider.user_id != admin.user_id:
        raise NotFoundError("Global AI model not found.")
    if not provider.is_enabled:
        raise AppError("PROVIDER_DISABLED", "Enable the provider before testing its models.", status_code=409)
    log = await run_provider_connection_test(
        db,
        user_id=admin.user_id,
        provider_id=provider.id,
        model_identifier=model.model_identifier,
        model_id=model.id,
    )
    return {
        "id": log.id,
        "model_id": model.id,
        "model_identifier": model.model_identifier,
        "status": log.status,
        "summary": log.error_summary or log.response_preview or "Model test completed.",
        "error_category": log.error_category,
        "latency_ms": log.latency_ms,
        "created_at": log.created_at,
    }


@router.get("/analytics")
def admin_usage_analytics(
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Return user-wise, model-wise, and daily usage/token/cost analytics without private chat content."""
    now = datetime.now(timezone.utc)
    profiles = {p.id: p for p in db.query(Profile).all()}
    usage_rows = db.query(UsageLog).order_by(UsageLog.created_at.desc()).limit(2000).all()

    user_buckets: dict[str, dict] = {}
    model_buckets: dict[str, dict] = {}
    daily_buckets: dict[str, dict] = {}

    for u in usage_rows:
        in_t = u.input_tokens or 0
        out_t = u.output_tokens or 0
        tot_t = u.tokens_reported if u.tokens_reported is not None else (in_t + out_t)
        cost = float(u.estimated_cost_usd or 0.0)
        is_failed = u.status != "success"

        prof = profiles.get(u.user_id)
        u_entry = user_buckets.setdefault(
            u.user_id,
            {
                "user_id": u.user_id,
                "email": prof.email if prof else u.user_id,
                "requests": 0,
                "failed_requests": 0,
                "input_tokens": 0,
                "output_tokens": 0,
                "total_tokens": 0,
                "estimated_cost_usd": 0.0,
            },
        )
        u_entry["requests"] += 1
        if is_failed:
            u_entry["failed_requests"] += 1
        u_entry["input_tokens"] += in_t
        u_entry["output_tokens"] += out_t
        u_entry["total_tokens"] += tot_t
        u_entry["estimated_cost_usd"] = round(u_entry["estimated_cost_usd"] + cost, 6)

        mod_key = u.model_identifier or "unspecified"
        m_entry = model_buckets.setdefault(
            mod_key,
            {
                "model_identifier": mod_key,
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
        if is_failed:
            m_entry["failed_requests"] += 1
        m_entry["input_tokens"] += in_t
        m_entry["output_tokens"] += out_t
        m_entry["total_tokens"] += tot_t
        m_entry["estimated_cost_usd"] = round(m_entry["estimated_cost_usd"] + cost, 6)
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
            if is_failed:
                d_entry["failed"] += 1
            d_entry["tokens"] += tot_t
            d_entry["estimated_cost_usd"] = round(d_entry["estimated_cost_usd"] + cost, 6)

    model_summary = [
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
    ]

    return {
        "total_requests": len(usage_rows),
        "total_input_tokens": sum(u["input_tokens"] for u in user_buckets.values()),
        "total_output_tokens": sum(u["output_tokens"] for u in user_buckets.values()),
        "total_tokens": sum(u["total_tokens"] for u in user_buckets.values()),
        "total_estimated_cost_usd": round(sum(u["estimated_cost_usd"] for u in user_buckets.values()), 6),
        "user_usage": sorted(user_buckets.values(), key=lambda x: x["requests"], reverse=True),
        "model_usage": model_summary,
        "daily_usage": sorted(daily_buckets.values(), key=lambda x: x["date"]),
    }


# --- App Control Center ---
@router.get("/app-controls")
def admin_get_app_controls(
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    seed_platform_defaults(db)
    ctrl = db.get(GlobalAppControl, "global")
    assert ctrl is not None
    return {
        "maintenance_mode": ctrl.maintenance_mode,
        "maintenance_message": ctrl.maintenance_message,
        "emergency_ai_stop": ctrl.emergency_ai_stop,
        "min_supported_app_version": ctrl.min_supported_app_version,
        "trial_duration_days": ctrl.trial_duration_days,
        "announcement_title": ctrl.announcement_title,
        "announcement_body": ctrl.announcement_body,
        "announcement_active": ctrl.announcement_active,
        "enabled_features": ctrl.enabled_features,
        "provider_availability": ctrl.provider_availability,
    }


@router.patch("/app-controls")
def admin_update_app_controls(
    body: AppControlsUpdateRequest,
    request: Request,
    admin: AuthenticatedUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    seed_platform_defaults(db)
    ctrl = db.get(GlobalAppControl, "global")
    assert ctrl is not None
    updates = body.model_dump(exclude_unset=True)
    for k, v in updates.items():
        setattr(ctrl, k, v)
    db.commit()
    db.refresh(ctrl)
    record_admin_audit(
        db,
        admin_user_id=admin.user_id,
        action="APP_CONTROLS_UPDATED",
        target_type="global_app_controls",
        target_id="global",
        details=updates,
        ip_address=request.client.host if request.client else None,
    )
    return admin_get_app_controls(db=db)


@router.get("/audit-logs")
def admin_list_audit_logs(db: Session = Depends(get_db)):
    rows = db.query(AdminAuditLog).order_by(AdminAuditLog.created_at.desc()).limit(100).all()
    return [
        {
            "id": a.id,
            "admin_user_id": a.admin_user_id,
            "action": a.action,
            "target_type": a.target_type,
            "target_id": a.target_id,
            "details": a.details,
            "ip_address": a.ip_address,
            "created_at": a.created_at,
        }
        for a in rows
    ]
