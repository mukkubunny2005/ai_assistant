"""API v1 routes for subscription plans, user entitlements, payments, webhooks, app config, and memory."""

from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, Header, Request, status
from sqlalchemy.orm import Session
from app.core.errors import AppError, ConflictError, ForbiddenError, NotFoundError
from app.core.rate_limit import enforce_rate_limit
from app.core.security import AuthenticatedUser, get_current_user
from app.db.session import get_db, seed_platform_defaults
from app.models.entities import (
    GlobalAppControl,
    PaymentRecord,
    SubscriptionPlan,
    UserMemory,
    UserSubscription,
)
from app.services.audit_service import create_notification, record_audit_log
from app.services.subscription_service import (
    activate_paid_subscription,
    get_plan_by_slug,
    resolve_effective_entitlements,
    verify_webhook_signature,
)

router = APIRouter(tags=["subscriptions"], dependencies=[Depends(enforce_rate_limit)])


class CheckoutRequest(BaseModel):
    plan_slug: str = Field(min_length=1, max_length=48)
    external_payment_id: str = Field(min_length=4, max_length=160)
    provider: str = Field(default="manual", max_length=32)


class MemoryCreateRequest(BaseModel):
    memory_key: str = Field(min_length=1, max_length=120)
    content: str = Field(min_length=1, max_length=4000)
    category: str = Field(default="general", max_length=48)
    importance: int = Field(default=1, ge=1, le=5)


class MemoryUpdateRequest(BaseModel):
    content: str | None = Field(default=None, min_length=1, max_length=4000)
    category: str | None = Field(default=None, max_length=48)
    importance: int | None = Field(default=None, ge=1, le=5)


@router.get("/plans")
def list_subscription_plans(db: Session = Depends(get_db)):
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


@router.get("/app-config")
def get_public_app_config(db: Session = Depends(get_db)):
    seed_platform_defaults(db)
    ctrl = db.get(GlobalAppControl, "global")
    assert ctrl is not None
    return {
        "maintenance_mode": ctrl.maintenance_mode,
        "maintenance_message": ctrl.maintenance_message,
        "emergency_ai_stop": ctrl.emergency_ai_stop,
        "min_supported_app_version": ctrl.min_supported_app_version,
        "trial_duration_days": ctrl.trial_duration_days,
        "announcement": {
            "active": ctrl.announcement_active,
            "title": ctrl.announcement_title,
            "body": ctrl.announcement_body,
        },
        "enabled_features": ctrl.enabled_features,
        "provider_availability": ctrl.provider_availability,
    }


@router.get("/me/entitlements")
def get_my_entitlements(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ent = resolve_effective_entitlements(db, user_id=user.user_id, email=user.email)
    return {
        "user": {
            "id": user.user_id,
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


@router.get("/me/subscription")
def get_my_subscription_details(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    entitlements = get_my_entitlements(user=user, db=db)
    history = (
        db.query(UserSubscription)
        .filter(UserSubscription.user_id == user.user_id)
        .order_by(UserSubscription.created_at.desc())
        .all()
    )
    payments = (
        db.query(PaymentRecord)
        .filter(PaymentRecord.user_id == user.user_id)
        .order_by(PaymentRecord.created_at.desc())
        .all()
    )
    return {
        **entitlements,
        "available_plans": list_subscription_plans(db=db),
        "subscription_history": [
            {
                "id": h.id,
                "plan_id": h.plan_id,
                "status": h.status,
                "started_at": h.started_at,
                "expires_at": h.expires_at,
                "auto_downgraded_at": h.auto_downgraded_at,
            }
            for h in history
        ],
        "payment_history": [
            {
                "id": p.id,
                "plan_id": p.plan_id,
                "external_payment_id": p.external_payment_id,
                "provider": p.provider,
                "amount_cents": p.amount_cents,
                "currency": p.currency,
                "status": p.status,
                "paid_at": p.paid_at,
                "created_at": p.created_at,
            }
            for p in payments
        ],
    }


@router.post("/payments/checkout")
def create_checkout_intent(
    body: CheckoutRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a pending checkout record; paid activation happens only via verified webhook or admin."""
    plan = get_plan_by_slug(db, body.plan_slug)
    if not plan.is_active:
        raise ForbiddenError("Selected plan is currently disabled.")
    if plan.slug == "free":
        raise AppError("FREE_PLAN_NO_PAYMENT", "Free plan requires no checkout.", status_code=422)

    existing = (
        db.query(PaymentRecord)
        .filter(PaymentRecord.external_payment_id == body.external_payment_id)
        .first()
    )
    if existing is not None:
        if existing.user_id != user.user_id:
            raise ConflictError("This external payment reference is already in use.")
        return {
            "payment_id": existing.id,
            "external_payment_id": existing.external_payment_id,
            "status": existing.status,
            "amount_cents": existing.amount_cents,
        }

    payment = PaymentRecord(
        user_id=user.user_id,
        plan_id=plan.id,
        external_payment_id=body.external_payment_id.strip(),
        provider=body.provider.strip(),
        amount_cents=plan.price_cents,
        currency=plan.currency,
        status="pending",
    )
    db.add(payment)
    db.commit()
    db.refresh(payment)
    return {
        "payment_id": payment.id,
        "external_payment_id": payment.external_payment_id,
        "status": payment.status,
        "amount_cents": payment.amount_cents,
        "note": "Pending payment provider confirmation webhook.",
    }


@router.post("/payments/webhook")
async def handle_payment_webhook(
    request: Request,
    x_webhook_signature: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    """HMAC-SHA256 verified webhook handler supporting succeeded, failed, and refunded events."""
    raw_body = await request.body()
    verify_webhook_signature(raw_body, x_webhook_signature)
    payload = await request.json()

    event_type = str(payload.get("event_type") or "")
    external_id = str(payload.get("external_payment_id") or "").strip()
    user_id = str(payload.get("user_id") or "").strip()
    plan_slug = str(payload.get("plan_slug") or "").strip()
    provider = str(payload.get("provider") or "webhook")

    if not external_id or not user_id:
        raise AppError("INVALID_WEBHOOK_PAYLOAD", "Missing external_payment_id or user_id.", status_code=422)

    if event_type == "payment.succeeded":
        plan = get_plan_by_slug(db, plan_slug)
        existing = db.query(PaymentRecord).filter(PaymentRecord.external_payment_id == external_id).first()
        if existing and existing.status == "paid":
            if existing.user_id != user_id or existing.plan_id != plan.id:
                raise ConflictError("Payment reference does not match this user and subscription plan.")
            return {"status": "duplicate_ignored", "payment_id": existing.id}
        if existing is not None:
            if existing.status != "pending":
                raise ConflictError("Only a pending checkout can be marked as paid.")
            if existing.user_id != user_id or existing.plan_id != plan.id:
                raise ConflictError("Payment reference does not match this user and subscription plan.")
            if existing.provider != provider:
                raise ConflictError("Payment provider does not match the pending checkout.")
            reported_amount = payload.get("amount_cents")
            if reported_amount is not None and int(reported_amount) != existing.amount_cents:
                raise ConflictError("Payment amount does not match the pending checkout.")
            reported_currency = payload.get("currency")
            if reported_currency is not None and str(reported_currency).upper() != existing.currency.upper():
                raise ConflictError("Payment currency does not match the pending checkout.")

        sub, payment = activate_paid_subscription(
            db,
            user_id=user_id,
            plan=plan,
            external_payment_id=external_id,
            provider=provider,
            notes="Activated via verified payment webhook.",
        )
        create_notification(
            db,
            user_id=user_id,
            category="system",
            severity="success",
            title=f"{plan.name} Plan Activated",
            message=f"Payment verified. Your {plan.name} subscription is now active.",
        )
        return {"status": "processed", "subscription_id": sub.id, "payment_id": payment.id if payment else None}

    if event_type == "payment.failed":
        payment = db.query(PaymentRecord).filter(PaymentRecord.external_payment_id == external_id).first()
        if payment:
            if payment.user_id != user_id:
                raise ConflictError("Payment reference does not belong to this user.")
            if payment.status == "paid":
                raise ConflictError("A paid transaction cannot be marked as failed.")
            if payment.status == "pending":
                payment.status = "failed"
                db.commit()
        return {"status": "recorded_failure"}

    if event_type == "payment.refunded":
        payment = db.query(PaymentRecord).filter(PaymentRecord.external_payment_id == external_id).first()
        if payment is None:
            raise NotFoundError("Payment record not found for refund.")
        if payment.user_id != user_id:
            raise ConflictError("Payment reference does not belong to this user.")
        if payment.status != "paid":
            raise ConflictError("Only a paid transaction can be refunded.")
        payment.status = "refunded"
        if payment.subscription_id:
            sub = db.get(UserSubscription, payment.subscription_id)
            if sub:
                sub.status = "cancelled"
        db.commit()
        resolve_effective_entitlements(db, user_id=payment.user_id)
        return {"status": "refunded_and_downgraded"}

    raise AppError("UNSUPPORTED_WEBHOOK_EVENT", f"Unsupported event_type: {event_type}", status_code=422)


# --- User Personal Memory (strictly isolated per user) ---
@router.get("/memory")
def list_my_memories(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(UserMemory)
        .filter(UserMemory.user_id == user.user_id)
        .order_by(UserMemory.importance.desc(), UserMemory.updated_at.desc())
        .all()
    )
    return [
        {
            "id": m.id,
            "memory_key": m.memory_key,
            "content": m.content,
            "category": m.category,
            "importance": m.importance,
            "created_at": m.created_at,
            "updated_at": m.updated_at,
        }
        for m in rows
    ]


@router.post("/memory", status_code=status.HTTP_201_CREATED)
def upsert_my_memory(
    body: MemoryCreateRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ent = resolve_effective_entitlements(db, user_id=user.user_id, email=user.email)
    if not ent.effective_features.get("personal_memory", True):
        raise ForbiddenError("Personal memory is disabled on your current plan.")

    existing = (
        db.query(UserMemory)
        .filter(UserMemory.user_id == user.user_id, UserMemory.memory_key == body.memory_key.strip())
        .first()
    )
    if existing:
        existing.content = body.content.strip()
        existing.category = body.category.strip()
        existing.importance = body.importance
        db.commit()
        db.refresh(existing)
        return {
            "id": existing.id,
            "memory_key": existing.memory_key,
            "content": existing.content,
            "category": existing.category,
            "importance": existing.importance,
        }

    current_count = db.query(UserMemory).filter(UserMemory.user_id == user.user_id).count()
    if current_count >= ent.plan.max_memories:
        raise ForbiddenError(
            f"Memory limit ({ent.plan.max_memories}) reached on {ent.plan.name} plan."
        )

    mem = UserMemory(
        user_id=user.user_id,
        memory_key=body.memory_key.strip(),
        content=body.content.strip(),
        category=body.category.strip(),
        importance=body.importance,
    )
    db.add(mem)
    db.commit()
    db.refresh(mem)
    record_audit_log(
        db,
        user_id=user.user_id,
        action="USER_MEMORY_SAVED",
        resource_type="user_memory",
        resource_id=mem.id,
    )
    return {
        "id": mem.id,
        "memory_key": mem.memory_key,
        "content": mem.content,
        "category": mem.category,
        "importance": mem.importance,
    }


@router.patch("/memory/{memory_id}")
def update_my_memory(
    memory_id: str,
    body: MemoryUpdateRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    mem = (
        db.query(UserMemory)
        .filter(UserMemory.id == memory_id, UserMemory.user_id == user.user_id)
        .first()
    )
    if mem is None:
        raise NotFoundError("Memory item not found.")
    if body.content is not None:
        mem.content = body.content.strip()
    if body.category is not None:
        mem.category = body.category.strip()
    if body.importance is not None:
        mem.importance = body.importance
    db.commit()
    db.refresh(mem)
    return {"id": mem.id, "memory_key": mem.memory_key, "content": mem.content}


@router.delete("/memory/{memory_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_memory(
    memory_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    mem = (
        db.query(UserMemory)
        .filter(UserMemory.id == memory_id, UserMemory.user_id == user.user_id)
        .first()
    )
    if mem is None:
        raise NotFoundError("Memory item not found.")
    db.delete(mem)
    db.commit()
