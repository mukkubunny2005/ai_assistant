"""Admin Command Center telemetry aggregator built strictly from live PostgreSQL/SQLite rows."""

from collections import defaultdict
from datetime import datetime, timedelta, timezone
import time
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.db.session import check_database_ready, run_parallel_queries, seed_platform_defaults
from app.models.entities import (
    AIModel,
    AIProvider,
    AdminAuditLog,
    ApiCredential,
    AppSetting,
    AuditLog,
    Conversation,
    DeviceRecord,
    GlobalAppControl,
    PaymentRecord,
    Profile,
    ProviderTestLog,
    SubscriptionPlan,
    TaskItem,
    TrialHistory,
    UsageLog,
    UserSubscription,
)
from app.services.subscription_service import resolve_effective_entitlements

_RANGE_DAYS: dict[str, int] = {
    "today": 1,
    "7d": 7,
    "30d": 30,
    "90d": 90,
    "12m": 365,
}


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def build_command_center_telemetry(
    db: Session,
    *,
    admin_user_id: str,
    range_key: str = "30d",
    uptime_seconds: float = 0.0,
) -> dict:
    """Aggregate real multi-tenant user, subscription, AI, revenue, device, and security metrics."""
    seed_platform_defaults(db)
    now = datetime.now(timezone.utc)
    days = _RANGE_DAYS.get(range_key, 30)
    normalized_range = range_key if range_key in _RANGE_DAYS else "30d"

    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    year_start = now.replace(month=1, day=1, hour=0, minute=0, second=0, microsecond=0)
    window_start = today_start if days == 1 else (now - timedelta(days=days))
    prev_window_start = window_start - timedelta(days=days)

    t_db = time.perf_counter()
    res = run_parallel_queries(
        db,
        {
            "db_check": lambda s: check_database_ready(s),
            "profiles": lambda s: s.query(Profile).all(),
            "plans": lambda s: {p.id: p for p in s.query(SubscriptionPlan).all()},
            "subscriptions": lambda s: s.query(UserSubscription).order_by(UserSubscription.created_at.desc()).all(),
            "trial_rows": lambda s: s.query(TrialHistory).all(),
            "payments": lambda s: s.query(PaymentRecord).order_by(PaymentRecord.created_at.desc()).all(),
            "providers": lambda s: s.query(AIProvider).order_by(AIProvider.created_at.desc()).all(),
            "credentials": lambda s: s.query(ApiCredential).all(),
            "models": lambda s: s.query(AIModel).all(),
            "usage_logs": lambda s: s.query(UsageLog).order_by(UsageLog.created_at.desc()).all(),
            "test_logs": lambda s: s.query(ProviderTestLog).order_by(ProviderTestLog.created_at.desc()).all(),
            "conversation_counts": lambda s: (
                s.query(func.count(Conversation.id)).scalar() or 0,
                s.query(func.count(Conversation.id)).filter(Conversation.updated_at >= window_start).scalar() or 0,
            ),
            "tasks": lambda s: s.query(TaskItem).all(),
            "devices": lambda s: s.query(DeviceRecord).all(),
            "audit_logs": lambda s: s.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(60).all(),
            "admin_audits": lambda s: s.query(AdminAuditLog).order_by(AdminAuditLog.created_at.desc()).limit(30).all(),
            "controls": lambda s: s.get(GlobalAppControl, "global"),
            "admin_setting": lambda s: s.query(AppSetting).filter(AppSetting.user_id == admin_user_id).first(),
        },
    )
    db_ready, db_mode = res["db_check"]
    db_latency_ms = round((time.perf_counter() - t_db) * 1000, 2) if db_ready else None

    profiles = res["profiles"]
    plans = res["plans"]
    subscriptions = res["subscriptions"]
    trial_rows = res["trial_rows"]
    payments = res["payments"]
    providers = res["providers"]
    credentials = res["credentials"]
    models = res["models"]
    usage_logs = res["usage_logs"]
    test_logs = res["test_logs"]
    total_conversations, active_conversations = res["conversation_counts"]
    tasks = res["tasks"]
    devices = res["devices"]
    audit_logs = res["audit_logs"]
    admin_audits = res["admin_audits"]
    controls = res["controls"]
    admin_setting = res["admin_setting"]

    # --- User & Subscription Stats ---
    active_users = sum(1 for p in profiles if p.account_status == "active")
    inactive_or_suspended = len(profiles) - active_users
    new_today = sum(1 for p in profiles if (_as_utc(p.created_at) or now) >= today_start)
    new_in_range = sum(1 for p in profiles if (_as_utc(p.created_at) or now) >= window_start)
    new_prev_range = sum(
        1
        for p in profiles
        if prev_window_start <= (_as_utc(p.created_at) or now) < window_start
    )
    user_growth_pct: float | None = (
        round(((new_in_range - new_prev_range) / new_prev_range) * 100, 1)
        if new_prev_range > 0
        else None
    )

    free_users = 0
    trial_users = 0
    paid_users = 0
    expired_users = 0
    cancelled_users = sum(1 for s in subscriptions if s.status == "cancelled")
    plan_counts: dict[str, int] = defaultdict(int)
    expiring_soon: list[dict] = []

    free_plan = next((pl for pl in plans.values() if pl.slug == "free"), None)
    latest_sub_by_user: dict[str, UserSubscription] = {}
    for s in subscriptions:
        if s.user_id not in latest_sub_by_user:
            latest_sub_by_user[s.user_id] = s

    for p in profiles:
        sub = latest_sub_by_user.get(p.id)
        if sub is None:
            ent = resolve_effective_entitlements(db, user_id=p.id, email=p.email)
            plan_obj = ent.plan
            sub_status = ent.subscription.status
            exp_dt = _as_utc(ent.subscription.expires_at)
            is_trial = ent.is_trial
            is_downgraded = ent.is_downgraded_to_free
        else:
            exp_dt = _as_utc(sub.expires_at)
            is_expired_now = sub.status in {"trial", "active"} and exp_dt is not None and exp_dt <= now
            if is_expired_now:
                ent = resolve_effective_entitlements(db, user_id=p.id, email=p.email)
                plan_obj = ent.plan
                sub_status = ent.subscription.status
                exp_dt = _as_utc(ent.subscription.expires_at)
                is_trial = ent.is_trial
                is_downgraded = ent.is_downgraded_to_free
            else:
                plan_obj = plans.get(sub.plan_id) or free_plan
                sub_status = sub.status
                is_trial = sub.status == "trial" and (exp_dt is None or exp_dt > now)
                is_downgraded = sub.status == "expired" or sub.auto_downgraded_at is not None

        plan_name = plan_obj.name if plan_obj else "Free"
        plan_slug = plan_obj.slug if plan_obj else "free"
        plan_counts[plan_name] += 1
        if is_trial:
            trial_users += 1
        elif plan_slug in {"pro", "premium"} and sub_status == "active":
            paid_users += 1
        else:
            free_users += 1
        if is_downgraded:
            expired_users += 1
        if exp_dt is not None and now <= exp_dt <= (now + timedelta(days=7)):
            expiring_soon.append(
                {
                    "user_email": p.email,
                    "plan_name": plan_name,
                    "status": sub_status,
                    "expires_at": exp_dt.isoformat(),
                }
            )

    converted_trials = sum(1 for t in trial_rows if t.outcome == "converted")
    conversion_rate_pct = (
        round((converted_trials / len(trial_rows)) * 100, 1) if trial_rows else None
    )
    renewals_count = sum(
        1 for p in payments if p.status == "paid" and not str(p.provider) == "admin_grant"
    )

    # --- AI Usage & Performance Stats ---
    usage_in_range = [u for u in usage_logs if (_as_utc(u.created_at) or now) >= window_start]
    usage_today = [u for u in usage_logs if (_as_utc(u.created_at) or now) >= today_start]
    succ_logs = [u for u in usage_logs if u.status == "success"]
    fail_logs = [u for u in usage_logs if u.status in {"failed", "blocked"}]
    latencies = [u.latency_ms for u in usage_logs if u.latency_ms is not None]
    avg_latency_ms = round(sum(latencies) / len(latencies)) if latencies else None
    error_rate_pct = (
        round((len(fail_logs) / len(usage_logs)) * 100, 1) if usage_logs else 0.0
    )
    last_success_at = succ_logs[0].created_at.isoformat() if succ_logs and succ_logs[0].created_at else None

    # --- Time Series (bucket by date for charts) ---
    bucket_count = min(days, 14) if days <= 30 else 12
    bucket_labels: list[str] = []
    users_series: list[int] = []
    requests_series: list[int] = []
    revenue_series_cents: list[int] = []

    if days <= 30:
        for i in range(bucket_count - 1, -1, -1):
            d_start = (today_start - timedelta(days=i))
            d_end = d_start + timedelta(days=1)
            bucket_labels.append(d_start.strftime("%b %d"))
            users_series.append(
                sum(1 for p in profiles if d_start <= (_as_utc(p.created_at) or now) < d_end)
            )
            requests_series.append(
                sum(1 for u in usage_logs if d_start <= (_as_utc(u.created_at) or now) < d_end)
            )
            revenue_series_cents.append(
                sum(
                    pay.amount_cents
                    for pay in payments
                    if pay.status == "paid" and d_start <= (_as_utc(pay.created_at) or now) < d_end
                )
            )
    else:
        step_days = max(7, days // bucket_count)
        for i in range(bucket_count - 1, -1, -1):
            b_end = now - timedelta(days=i * step_days)
            b_start = b_end - timedelta(days=step_days)
            bucket_labels.append(b_start.strftime("%b %d"))
            users_series.append(
                sum(1 for p in profiles if b_start <= (_as_utc(p.created_at) or now) < b_end)
            )
            requests_series.append(
                sum(1 for u in usage_logs if b_start <= (_as_utc(u.created_at) or now) < b_end)
            )
            revenue_series_cents.append(
                sum(
                    pay.amount_cents
                    for pay in payments
                    if pay.status == "paid" and b_start <= (_as_utc(pay.created_at) or now) < b_end
                )
            )

    # --- Provider & Model Monitoring (strictly NO secrets/API keys) ---
    cred_provider_ids = {c.provider_id for c in credentials if c.is_enabled}
    provider_rows = []
    provider_breakdown = []
    for pr in providers:
        p_models = [m for m in models if m.provider_id == pr.id]
        p_usage = [u for u in usage_logs if u.provider_id == pr.id]
        p_errors = sum(1 for u in p_usage if u.status in {"failed", "blocked"})
        p_test_err = sum(1 for t in test_logs if t.provider_id == pr.id and t.status == "failed")
        provider_rows.append(
            {
                "id": pr.id,
                "display_name": pr.display_name,
                "provider_type": pr.provider_type,
                "connection_status": pr.connection_status,
                "is_enabled": pr.is_enabled,
                "is_default": pr.is_default,
                "is_global_admin_managed": pr.is_global_admin_managed,
                "configured_models_count": len(p_models),
                "has_api_key": pr.id in cred_provider_ids,
                "request_count": len(p_usage),
                "error_count": p_errors + p_test_err,
                "last_tested_at": pr.last_tested_at.isoformat() if pr.last_tested_at else None,
                "last_error_summary": pr.last_error_summary,
            }
        )
        provider_breakdown.append(
            {
                "label": pr.display_name,
                "requests": len(p_usage),
                "errors": p_errors,
            }
        )

    model_rows = []
    for m in models:
        m_usage = [u for u in usage_logs if u.model_identifier == m.model_identifier]
        m_lat = [u.latency_ms for u in m_usage if u.latency_ms is not None]
        model_rows.append(
            {
                "id": m.id,
                "display_name": m.display_name,
                "model_identifier": m.model_identifier,
                "provider_id": m.provider_id,
                "is_enabled": m.is_enabled,
                "is_default": m.is_default,
                "allowed_plan_slugs": m.allowed_plan_slugs,
                "usage_count": len(m_usage),
                "avg_latency_ms": round(sum(m_lat) / len(m_lat)) if m_lat else None,
                "error_count": sum(1 for u in m_usage if u.status in {"failed", "blocked"}),
            }
        )

    default_provider_obj = next(
        (p for p in providers if admin_setting and p.id == admin_setting.default_provider_id),
        next((p for p in providers if p.is_default), None),
    )
    default_model_obj = next(
        (m for m in models if admin_setting and m.id == admin_setting.default_model_id),
        next((m for m in models if m.is_default), None),
    )

    # --- Revenue Stats ---
    paid_list = [p for p in payments if p.status == "paid"]
    total_revenue_cents = sum(p.amount_cents for p in paid_list)
    revenue_today_cents = sum(
        p.amount_cents for p in paid_list if (_as_utc(p.created_at) or now) >= today_start
    )
    revenue_month_cents = sum(
        p.amount_cents for p in paid_list if (_as_utc(p.created_at) or now) >= month_start
    )
    revenue_year_cents = sum(
        p.amount_cents for p in paid_list if (_as_utc(p.created_at) or now) >= year_start
    )

    # --- Devices / Mobile Control Stats ---
    online_cutoff = now - timedelta(minutes=15)
    online_devices = sum(
        1
        for d in devices
        if d.status == "authorized" and d.last_sync_at and (_as_utc(d.last_sync_at) or now) >= online_cutoff
    )
    authorized_devices = sum(1 for d in devices if d.status == "authorized")
    offline_devices = len(devices) - online_devices
    last_device_sync = max(
        (d.last_sync_at for d in devices if d.last_sync_at is not None),
        default=None,
    )

    # --- Security & Activity Timeline ---
    failed_logins = sum(
        1 for a in audit_logs if "LOGIN" in a.action.upper() and a.status in {"blocked", "failed"}
    )
    provider_disconnections = sum(
        1 for p in providers if p.connection_status == "error" or not p.is_enabled
    )
    security_events = [
        {
            "id": a.id,
            "action": a.action,
            "resource_type": a.resource_type,
            "status": a.status,
            "ip_address": a.ip_address,
            "created_at": a.created_at.isoformat() if a.created_at else None,
        }
        for a in audit_logs[:8]
    ]

    timeline: list[dict] = []
    for p in profiles[:5]:
        timeline.append(
            {
                "id": f"reg-{p.id}",
                "category": "registration",
                "title": "USER_REGISTERED",
                "description": f"{p.email} ({p.role})",
                "status": p.account_status,
                "timestamp": p.created_at.isoformat() if p.created_at else now.isoformat(),
            }
        )
    for pay in payments[:5]:
        plan_obj = plans.get(pay.plan_id)
        timeline.append(
            {
                "id": f"pay-{pay.id}",
                "category": "payment",
                "title": f"PAYMENT_{pay.status.upper()}",
                "description": f"{plan_obj.name if plan_obj else 'Plan'} · ${(pay.amount_cents / 100):.2f} ({pay.provider})",
                "status": pay.status,
                "timestamp": pay.created_at.isoformat() if pay.created_at else now.isoformat(),
            }
        )
    for ad in admin_audits[:8]:
        timeline.append(
            {
                "id": f"adm-{ad.id}",
                "category": "admin",
                "title": ad.action,
                "description": f"{ad.target_type}{':' + ad.target_id if ad.target_id else ''}",
                "status": "success",
                "timestamp": ad.created_at.isoformat() if ad.created_at else now.isoformat(),
            }
        )
    for t in test_logs[:5]:
        timeline.append(
            {
                "id": f"tst-{t.id}",
                "category": "provider",
                "title": f"PROVIDER_{t.test_type.upper()}",
                "description": t.error_summary or (t.model_identifier or "Connection verification"),
                "status": t.status,
                "timestamp": t.created_at.isoformat() if t.created_at else now.isoformat(),
            }
        )
    timeline.sort(key=lambda item: item["timestamp"], reverse=True)

    settings_obj = get_settings()

    return {
        "range": normalized_range,
        "generated_at": now.isoformat(),
        "system_health": {
            "frontend_status": "connected",
            "backend_status": "connected",
            "database_ready": db_ready,
            "database_mode": db_mode,
            "supabase_configured": settings_obj.is_database_configured,
            "auth_service_configured": bool(settings_obj.supabase_url and settings_obj.supabase_jwt_secret),
            "db_latency_ms": db_latency_ms,
            "server_uptime_seconds": round(uptime_seconds, 1),
            "api_error_rate_pct": error_rate_pct,
        },
        "user_stats": {
            "total_registered": len(profiles),
            "active": active_users,
            "inactive_or_suspended": inactive_or_suspended,
            "new_today": new_today,
            "new_in_range": new_in_range,
            "growth_pct": user_growth_pct,
        },
        "subscription_stats": {
            "free": free_users,
            "trial": trial_users,
            "paid": paid_users,
            "expired": expired_users,
            "cancelled": cancelled_users,
            "renewals": renewals_count,
            "conversion_rate_pct": conversion_rate_pct,
            "plan_distribution": [{"plan": k, "users": v} for k, v in plan_counts.items()],
            "expiring_soon": expiring_soon[:6],
        },
        "ai_stats": {
            "ai_enabled": admin_setting.ai_enabled if admin_setting else True,
            "current_provider": default_provider_obj.display_name if default_provider_obj else None,
            "current_model": default_model_obj.model_identifier if default_model_obj else None,
            "default_model": default_model_obj.display_name if default_model_obj else None,
            "total_requests": len(usage_logs),
            "requests_today": len(usage_today),
            "requests_in_range": len(usage_in_range),
            "successful_requests": len(succ_logs),
            "failed_requests": len(fail_logs),
            "error_rate_pct": error_rate_pct,
            "avg_latency_ms": avg_latency_ms,
            "last_successful_at": last_success_at,
            "provider_breakdown": provider_breakdown,
        },
        "device_stats": {
            "total_devices": len(devices),
            "online_devices": online_devices,
            "offline_devices": offline_devices,
            "authorized_installations": authorized_devices,
            "min_supported_version": controls.min_supported_app_version if controls else "1.0.0",
            "last_sync_at": last_device_sync.isoformat() if last_device_sync else None,
        },
        "task_and_chat_stats": {
            "total_conversations": int(total_conversations),
            "active_conversations": int(active_conversations),
            "total_tasks": len(tasks),
            "pending_tasks": sum(
                1 for t in tasks if t.status in {"pending", "in_progress", "scheduled"}
            ),
            "completed_tasks": sum(1 for t in tasks if t.status == "completed"),
            "cancelled_tasks": sum(1 for t in tasks if t.status == "cancelled"),
        },
        "revenue_stats": {
            "total_revenue_cents": total_revenue_cents,
            "revenue_today_cents": revenue_today_cents,
            "revenue_month_cents": revenue_month_cents,
            "revenue_year_cents": revenue_year_cents,
            "successful_transactions": len(paid_list),
            "failed_transactions": sum(1 for p in payments if p.status == "failed"),
            "pending_transactions": sum(1 for p in payments if p.status == "pending"),
            "refunded_transactions": sum(1 for p in payments if p.status == "refunded"),
            "recent_payments": [
                {
                    "id": p.id,
                    "plan_name": plans[p.plan_id].name if p.plan_id in plans else "Plan",
                    "external_payment_id": p.external_payment_id,
                    "provider": p.provider,
                    "amount_cents": p.amount_cents,
                    "currency": p.currency,
                    "status": p.status,
                    "created_at": p.created_at.isoformat() if p.created_at else None,
                }
                for p in payments[:8]
            ],
        },
        "charts": {
            "labels": bucket_labels,
            "user_growth": users_series,
            "ai_requests": requests_series,
            "revenue_cents": revenue_series_cents,
        },
        "providers_monitoring": provider_rows,
        "models_monitoring": {
            "total_models": len(models),
            "enabled_models": sum(1 for m in models if m.is_enabled),
            "disabled_models": sum(1 for m in models if not m.is_enabled),
            "default_model": default_model_obj.model_identifier if default_model_obj else None,
            "items": model_rows,
        },
        "security_alerts": {
            "failed_logins": failed_logins,
            "provider_disconnections": provider_disconnections,
            "api_errors": len(fail_logs),
            "database_errors": 0 if db_ready else 1,
            "subscription_expiry_alerts": len(expiring_soon),
            "recent_events": security_events,
        },
        "activity_timeline": timeline[:15],
        "app_controls": {
            "maintenance_mode": controls.maintenance_mode if controls else False,
            "maintenance_message": controls.maintenance_message if controls else "",
            "emergency_ai_stop": controls.emergency_ai_stop if controls else False,
            "min_supported_app_version": controls.min_supported_app_version if controls else "1.0.0",
            "trial_duration_days": controls.trial_duration_days if controls else 7,
            "announcement_active": controls.announcement_active if controls else False,
            "announcement_title": controls.announcement_title if controls else "",
            "announcement_body": controls.announcement_body if controls else "",
            "enabled_features": controls.enabled_features if controls else {},
            "provider_availability": controls.provider_availability if controls else {},
        },
    }
