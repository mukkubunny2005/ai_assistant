"""Subscription, Free Trial, UTC Expiry Auto-Downgrade, Quota, and Payment service."""

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
from sqlalchemy import case, func
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.core.errors import AppError, ConflictError, ForbiddenError, NotFoundError
from app.db.session import seed_platform_defaults
from app.models.entities import (
    AdminAuditLog,
    GlobalAppControl,
    PaymentRecord,
    SubscriptionPlan,
    TrialHistory,
    UsageLog,
    UserSubscription,
)
from app.services.audit_service import create_notification


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _get_controls(db: Session) -> GlobalAppControl:
    ctrl = db.get(GlobalAppControl, "global")
    if ctrl is None:
        seed_platform_defaults(db)
        ctrl = db.get(GlobalAppControl, "global")
    assert ctrl is not None
    return ctrl


def get_plan_by_slug(db: Session, slug: str) -> SubscriptionPlan:
    plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.slug == slug).first()
    if plan is None:
        seed_platform_defaults(db)
        plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.slug == slug).first()
    if plan is None:
        raise NotFoundError(f"Subscription plan '{slug}' not found.")
    return plan


def ensure_initial_trial_or_free(db: Session, *, user_id: str, email: str) -> UserSubscription:
    """Provision initial 7-day (configurable) Free Trial on signup, preventing repeat trials."""
    existing = (
        db.query(UserSubscription)
        .filter(UserSubscription.user_id == user_id)
        .order_by(UserSubscription.created_at.desc())
        .first()
    )
    if existing is not None:
        return existing

    controls = _get_controls(db)
    trial_days = controls.trial_duration_days
    normalized_email = (email or f"{user_id}@user.local").strip().lower()
    prior_trial = (
        db.query(TrialHistory)
        .filter(TrialHistory.email_normalized == normalized_email)
        .first()
    )

    now = datetime.now(timezone.utc)
    if trial_days > 0 and prior_trial is None:
        trial_plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.slug == "pro", SubscriptionPlan.is_active.is_(True)).first()
        if trial_plan is None:
            trial_plan = get_plan_by_slug(db, "free")

        expires = now + timedelta(days=trial_days)
        sub = UserSubscription(
            user_id=user_id,
            plan_id=trial_plan.id,
            status="trial",
            started_at=now,
            expires_at=expires,
            trial_started_at=now,
            trial_expires_at=expires,
        )
        db.add(sub)
        db.add(
            TrialHistory(
                user_id=user_id,
                email_normalized=normalized_email,
                trial_days=trial_days,
                started_at=now,
                expires_at=expires,
                outcome="active",
            )
        )
        db.commit()
        db.refresh(sub)
        return sub

    free_plan = get_plan_by_slug(db, "free")
    sub = UserSubscription(
        user_id=user_id,
        plan_id=free_plan.id,
        status="active",
        started_at=now,
        expires_at=None,
    )
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return sub


@dataclass
class EffectiveEntitlements:
    subscription: UserSubscription
    plan: SubscriptionPlan
    controls: GlobalAppControl
    is_trial: bool
    is_downgraded_to_free: bool
    trial_seconds_remaining: int
    daily_ai_used: int
    monthly_ai_used: int
    effective_features: dict


def resolve_effective_entitlements(
    db: Session,
    *,
    user_id: str,
    email: str = "",
) -> EffectiveEntitlements:
    """Single source of truth for subscription expiry detection, Free downgrade, and usage limits."""
    sub = ensure_initial_trial_or_free(db, user_id=user_id, email=email)
    controls = _get_controls(db)
    free_plan = get_plan_by_slug(db, "free")
    now = datetime.now(timezone.utc)
    downgraded = False

    expires_at = _as_utc(sub.expires_at)
    if sub.status in {"trial", "active"} and expires_at is not None and expires_at <= now:
        sub.status = "expired"
        sub.auto_downgraded_at = now
        if sub.trial_expires_at is not None:
            th = db.query(TrialHistory).filter(TrialHistory.user_id == user_id).first()
            if th and th.outcome == "active":
                th.outcome = "expired"

        free_sub = UserSubscription(
            user_id=user_id,
            plan_id=free_plan.id,
            status="active",
            started_at=now,
            expires_at=None,
            auto_downgraded_at=now,
            notes="Automatic Free-tier downgrade after subscription/trial expiry.",
        )
        db.add(free_sub)
        db.commit()
        db.refresh(free_sub)
        create_notification(
            db,
            user_id=user_id,
            category="system",
            severity="warning",
            title="Subscription Expired — Free Plan Active",
            message="Your trial or paid plan expired. Your account remains active on the Free Plan with all conversations, tasks, and memories preserved.",
        )
        sub = free_sub
        downgraded = True

    if sub.status in {"expired", "cancelled"}:
        plan = free_plan
        downgraded = True
    else:
        plan = db.get(SubscriptionPlan, sub.plan_id) or free_plan
        if sub.auto_downgraded_at is not None and plan.slug == "free":
            downgraded = True

    trial_seconds = 0
    if sub.status == "trial" and expires_at is not None and expires_at > now:
        trial_seconds = int((expires_at - now).total_seconds())

    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    usage_row = (
        db.query(
            func.coalesce(
                func.sum(case((UsageLog.created_at >= day_start, 1), else_=0)),
                0,
            ),
            func.count(UsageLog.id),
        )
        .filter(
            UsageLog.user_id == user_id,
            UsageLog.status == "success",
            UsageLog.created_at >= month_start,
        )
        .first()
    )
    daily_used = int(usage_row[0] or 0) if usage_row else 0
    monthly_used = int(usage_row[1] or 0) if usage_row else 0

    global_flags = controls.enabled_features or {}
    plan_flags = plan.feature_permissions or {}
    effective_features = {
        key: bool(global_flags.get(key, True)) and bool(plan_flags.get(key, False))
        for key in {
            "ai_chat",
            "tasks",
            "personal_memory",
            "streaming",
            "automations",
            "excel_export",
            "priority_models",
            "file_analysis",
            "voice_assistant",
            "phone_control",
        }
    }

    return EffectiveEntitlements(
        subscription=sub,
        plan=plan,
        controls=controls,
        is_trial=sub.status == "trial",
        is_downgraded_to_free=downgraded,
        trial_seconds_remaining=trial_seconds,
        daily_ai_used=daily_used,
        monthly_ai_used=monthly_used,
        effective_features=effective_features,
    )


def enforce_ai_request_allowed(
    db: Session,
    *,
    user_id: str,
    email: str,
    user_role: str,
    provider_type: str,
    model_allowed_plans: list[str] | None,
    streaming: bool = False,
) -> EffectiveEntitlements:
    """Enforce global maintenance, emergency AI stop, provider availability, plan permissions, and quotas."""
    ent = resolve_effective_entitlements(db, user_id=user_id, email=email)

    if ent.controls.maintenance_mode and user_role != "admin":
        raise AppError(
            "MAINTENANCE_MODE",
            ent.controls.maintenance_message or "System is currently in maintenance mode.",
            status_code=503,
        )

    if ent.controls.emergency_ai_stop:
        raise AppError(
            "EMERGENCY_AI_STOP",
            "AI execution is temporarily halted by system administrators.",
            status_code=503,
        )

    if not ent.controls.provider_availability.get(provider_type, True):
        raise ForbiddenError(f"AI provider '{provider_type}' is currently disabled by administrator controls.")

    if not ent.effective_features.get("ai_chat", True):
        raise ForbiddenError("AI chat is not enabled on your current plan or global controls.")

    if streaming and not ent.effective_features.get("streaming", False):
        raise ForbiddenError("Streaming responses require a Pro or Premium subscription.")

    allowed_slugs = model_allowed_plans or ["free", "pro", "premium"]
    if ent.plan.slug not in allowed_slugs and user_role != "admin":
        raise ForbiddenError(
            f"Selected model requires one of: {', '.join(allowed_slugs)}. Your current plan is {ent.plan.name}."
        )

    if ent.daily_ai_used >= ent.plan.daily_ai_requests_limit:
        raise AppError(
            "DAILY_QUOTA_REACHED",
            f"Daily AI request limit ({ent.plan.daily_ai_requests_limit}) reached on {ent.plan.name} plan.",
            status_code=429,
        )

    if ent.monthly_ai_used >= ent.plan.monthly_ai_requests_limit:
        raise AppError(
            "MONTHLY_QUOTA_REACHED",
            f"Monthly AI request limit ({ent.plan.monthly_ai_requests_limit}) reached on {ent.plan.name} plan.",
            status_code=429,
        )

    return ent


# Public per-1M token reference rates (USD) used ONLY when real tokens are reported by upstream provider.
_REFERENCE_PRICING_PER_1M: tuple[tuple[str, float, float], ...] = (
    ("gemini-2.5-pro", 1.25, 10.00),
    ("gemini-2.5-flash", 0.15, 0.60),
    ("gemini-2.0-flash", 0.10, 0.40),
    ("gemini-1.5-pro", 1.25, 5.00),
    ("gemini-1.5-flash", 0.075, 0.30),
    ("gpt-4o-mini", 0.15, 0.60),
    ("gpt-4o", 2.50, 10.00),
    ("gpt-4.1-mini", 0.40, 1.60),
    ("gpt-4.1", 2.00, 8.00),
    ("claude-3-5-haiku", 0.80, 4.00),
    ("claude-3-5-sonnet", 3.00, 15.00),
    ("claude-3-7-sonnet", 3.00, 15.00),
    ("deepseek-chat", 0.27, 1.10),
    ("deepseek-reasoner", 0.55, 2.19),
    ("llama-3.3-70b", 0.59, 0.79),
    ("llama-3.1-8b", 0.05, 0.08),
)


def extract_token_metrics(
    usage_metadata: dict | None, model_identifier: str | None = None
) -> tuple[int | None, int | None, int | None, float | None, str]:
    """Extract provider-reported input/output/total tokens and compute reference estimate only when present."""
    if not isinstance(usage_metadata, dict):
        return None, None, None, None, "unavailable"

    tokens_nested = usage_metadata.get("tokens") if isinstance(usage_metadata.get("tokens"), dict) else {}
    in_tok = next(
        (
            usage_metadata.get(k)
            for k in ("input_tokens", "prompt_tokens", "promptTokenCount")
            if isinstance(usage_metadata.get(k), int)
        ),
        tokens_nested.get("input_tokens") if isinstance(tokens_nested.get("input_tokens"), int) else None,
    )
    out_tok = next(
        (
            usage_metadata.get(k)
            for k in ("output_tokens", "completion_tokens", "candidatesTokenCount")
            if isinstance(usage_metadata.get(k), int)
        ),
        tokens_nested.get("output_tokens") if isinstance(tokens_nested.get("output_tokens"), int) else None,
    )
    tot_tok = next(
        (
            usage_metadata.get(k)
            for k in ("total_tokens", "totalTokenCount", "total")
            if isinstance(usage_metadata.get(k), int)
        ),
        None,
    )
    if tot_tok is None and in_tok is not None and out_tok is not None:
        tot_tok = in_tok + out_tok

    if in_tok is not None and out_tok is not None and model_identifier:
        lowered = model_identifier.lower()
        for prefix, in_rate, out_rate in _REFERENCE_PRICING_PER_1M:
            if prefix in lowered:
                est = round((in_tok * in_rate + out_tok * out_rate) / 1_000_000, 6)
                return in_tok, out_tok, tot_tok, est, "estimated"

    return in_tok, out_tok, tot_tok, None, "unavailable"


def record_usage_log(
    db: Session,
    *,
    user_id: str,
    provider_id: str | None,
    model_identifier: str | None,
    request_type: str,
    status: str,
    latency_ms: int | None = None,
    tokens_reported: int | None = None,
    input_tokens: int | None = None,
    output_tokens: int | None = None,
    estimated_cost_usd: float | None = None,
    cost_source: str = "unavailable",
) -> UsageLog:
    row = UsageLog(
        user_id=user_id,
        provider_id=provider_id,
        model_identifier=model_identifier,
        request_type=request_type,
        status=status,
        latency_ms=latency_ms,
        tokens_reported=tokens_reported,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        estimated_cost_usd=estimated_cost_usd,
        cost_source=cost_source,
    )
    db.add(row)
    db.commit()
    return row


def activate_paid_subscription(
    db: Session,
    *,
    user_id: str,
    plan: SubscriptionPlan,
    external_payment_id: str,
    provider: str = "manual",
    assigned_by_admin: bool = False,
    notes: str | None = None,
) -> tuple[UserSubscription, PaymentRecord | None]:
    """Activate or renew a paid plan idempotently."""
    existing_payment = (
        db.query(PaymentRecord)
        .filter(PaymentRecord.external_payment_id == external_payment_id)
        .first()
    )
    if existing_payment is not None:
        if existing_payment.user_id != user_id or existing_payment.plan_id != plan.id:
            raise ConflictError("Payment reference does not match this user and subscription plan.")
        if existing_payment.status == "paid":
            current_sub = (
                db.query(UserSubscription)
                .filter(UserSubscription.user_id == user_id)
                .order_by(UserSubscription.created_at.desc())
                .first()
            )
            if current_sub is None:
                raise ConflictError("Duplicate payment detected without active subscription.")
            return current_sub, existing_payment
        if existing_payment.status != "pending":
            raise ConflictError("Only a pending payment can be activated.")
        if existing_payment.provider != provider:
            raise ConflictError("Payment provider does not match the pending checkout.")

    now = datetime.now(timezone.utc)
    days = 365 if plan.billing_period == "yearly" else 30
    expires = None if plan.billing_period in {"free", "lifetime"} else now + timedelta(days=days)

    # Mark active/trial subscriptions superseded
    for old_sub in (
        db.query(UserSubscription)
        .filter(UserSubscription.user_id == user_id, UserSubscription.status.in_(["trial", "active"]))
        .all()
    ):
        old_sub.status = "cancelled"

    sub = UserSubscription(
        user_id=user_id,
        plan_id=plan.id,
        status="active",
        started_at=now,
        expires_at=expires,
        assigned_by_admin=assigned_by_admin,
        notes=notes,
    )
    db.add(sub)
    db.flush()

    th = db.query(TrialHistory).filter(TrialHistory.user_id == user_id).first()
    if th and th.outcome == "active":
        th.outcome = "converted"

    if existing_payment is not None:
        payment = existing_payment
        payment.subscription_id = sub.id
        payment.status = "paid"
        payment.paid_at = now
    else:
        payment = PaymentRecord(
            user_id=user_id,
            subscription_id=sub.id,
            plan_id=plan.id,
            external_payment_id=external_payment_id,
            provider=provider,
            amount_cents=plan.price_cents,
            currency=plan.currency,
            status="paid",
            paid_at=now,
        )
        db.add(payment)
    db.commit()
    db.refresh(sub)
    db.refresh(payment)
    return sub, payment


def verify_webhook_signature(raw_body: bytes, signature_header: str | None) -> None:
    """Verify HMAC-SHA256 webhook signature using PAYMENT_WEBHOOK_SECRET."""
    secret = get_settings().payment_webhook_secret.strip()
    if not secret or secret.startswith("replace-with"):
        raise AppError(
            "WEBHOOK_SECRET_NOT_CONFIGURED",
            "Payment webhook secret is not configured on backend.",
            status_code=500,
        )
    if not signature_header:
        raise ForbiddenError("Missing webhook signature header.")
    expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    supplied = signature_header.removeprefix("sha256=").strip()
    if not hmac.compare_digest(expected, supplied):
        raise ForbiddenError("Invalid payment webhook signature.")


def record_admin_audit(
    db: Session,
    *,
    admin_user_id: str,
    action: str,
    target_type: str,
    target_id: str | None = None,
    details: dict | None = None,
    ip_address: str | None = None,
) -> AdminAuditLog:
    entry = AdminAuditLog(
        admin_user_id=admin_user_id,
        action=action,
        target_type=target_type,
        target_id=target_id,
        details=details or {},
        ip_address=ip_address,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry
