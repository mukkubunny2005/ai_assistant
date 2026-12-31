"""API v1 routes for dashboard, tasks, automations, notifications, and device preparation."""

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, Request, status
from sqlalchemy import or_
from sqlalchemy.orm import Session
from app.core.errors import ForbiddenError, NotFoundError
from app.core.rate_limit import enforce_rate_limit
from app.core.security import AuthenticatedUser, get_current_user
from app.db.session import get_db, run_parallel_queries
from app.models.entities import (
    AIModel,
    AIProvider,
    AdminAuditLog,
    AppSetting,
    AuditLog,
    AutomationLog,
    AutomationRule,
    ChatMessage,
    Conversation,
    DeviceRecord,
    NotificationItem,
    ProviderTestLog,
    TaskItem,
    UsageLog,
)
from app.schemas.operations import (
    AutomationCreate,
    AutomationLogOut,
    AutomationOut,
    AutomationUpdate,
    DeviceUpdate,
    TaskCreate,
    TaskOut,
    TaskUpdate,
)
from app.services.audit_service import create_notification, record_audit_log
from app.services.subscription_service import resolve_effective_entitlements

router = APIRouter(tags=["operations"], dependencies=[Depends(enforce_rate_limit)])


@router.get("/dashboard/summary")
def dashboard_summary(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    uid = user.user_id

    def _get_models_for_user(s: Session):
        return (
            s.query(AIModel)
            .join(AIProvider, AIModel.provider_id == AIProvider.id)
            .filter(or_(AIModel.user_id == uid, AIProvider.is_global_admin_managed.is_(True)))
            .all()
        )

    res = run_parallel_queries(
        db,
        {
            "ent": lambda s: resolve_effective_entitlements(s, user_id=uid, email=user.email),
            "settings_row": lambda s: s.query(AppSetting).filter(AppSetting.user_id == uid).first(),
            "providers": lambda s: (
                s.query(AIProvider)
                .filter(or_(AIProvider.user_id == uid, AIProvider.is_global_admin_managed.is_(True)))
                .order_by(AIProvider.created_at.desc())
                .all()
            ),
            "models": _get_models_for_user,
            "conversations": lambda s: (
                s.query(Conversation)
                .filter(Conversation.user_id == uid)
                .order_by(Conversation.updated_at.desc())
                .all()
            ),
            "messages_count": lambda s: s.query(ChatMessage).filter(ChatMessage.user_id == uid).count(),
            "tasks": lambda s: (
                s.query(TaskItem)
                .filter(TaskItem.user_id == uid)
                .order_by(TaskItem.updated_at.desc())
                .all()
            ),
            "total_api_usage": lambda s: s.query(UsageLog).filter(UsageLog.user_id == uid).count(),
            "recent_tests": lambda s: (
                s.query(ProviderTestLog)
                .filter(ProviderTestLog.user_id == uid)
                .order_by(ProviderTestLog.created_at.desc())
                .limit(6)
                .all()
            ),
            "audit_rows": lambda s: (
                s.query(AuditLog)
                .filter(AuditLog.user_id == uid)
                .order_by(AuditLog.created_at.desc())
                .limit(8)
                .all()
            ),
        },
    )
    ent = res["ent"]
    settings_row = res["settings_row"]
    providers = res["providers"]
    models = res["models"]
    conversations = res["conversations"]
    messages_count = res["messages_count"]
    tasks = res["tasks"]
    pending_tasks = sum(1 for t in tasks if t.status in {"pending", "in_progress", "scheduled"})
    completed_tasks = sum(1 for t in tasks if t.status == "completed")
    finished_tasks = sum(1 for t in tasks if t.status in {"completed", "cancelled"})
    total_api_usage = res["total_api_usage"]
    recent_tests = res["recent_tests"]
    audit_rows = res["audit_rows"]

    provider_map = {p.id: p.display_name for p in providers}
    provider_statuses = []
    for p in providers:
        p_models = [m for m in models if m.provider_id == p.id]
        provider_statuses.append(
            {
                "id": p.id,
                "display_name": p.display_name,
                "provider_type": p.provider_type,
                "is_enabled": p.is_enabled,
                "is_default": p.is_default,
                "is_fallback": p.is_fallback,
                "connection_status": p.connection_status,
                "models_count": len(p_models),
                "enabled_models_count": sum(1 for m in p_models if m.is_enabled),
                "model_names": [m.display_name for m in p_models if m.is_enabled][:4],
                "last_tested_at": p.last_tested_at,
                "last_error_summary": p.last_error_summary,
            }
        )

    activity_feed: list[dict] = []
    for a in audit_rows:
        activity_feed.append(
            {
                "id": f"audit-{a.id}",
                "category": "audit",
                "title": a.action,
                "description": f"{a.resource_type} ({a.status})",
                "status": a.status,
                "timestamp": a.created_at,
            }
        )
    for c in conversations[:4]:
        activity_feed.append(
            {
                "id": f"conv-{c.id}",
                "category": "conversation",
                "title": "Conversation Active",
                "description": c.title,
                "status": "active",
                "timestamp": c.updated_at or c.created_at,
            }
        )
    for t in tasks[:4]:
        activity_feed.append(
            {
                "id": f"task-{t.id}",
                "category": "task",
                "title": "Task Completed" if t.status == "completed" else f"Task ({t.status})",
                "description": t.title,
                "status": t.status,
                "timestamp": t.completed_at or t.updated_at or t.created_at,
            }
        )
    if user.role == "admin":
        admin_rows = (
            db.query(AdminAuditLog)
            .order_by(AdminAuditLog.created_at.desc())
            .limit(4)
            .all()
        )
        for ad in admin_rows:
            activity_feed.append(
                {
                    "id": f"admin-{ad.id}",
                    "category": "admin",
                    "title": ad.action,
                    "description": f"Admin target: {ad.target_type}",
                    "status": "success",
                    "timestamp": ad.created_at,
                }
            )

    def _ts_key(item: dict) -> float:
        ts = item.get("timestamp")
        if isinstance(ts, datetime):
            if ts.tzinfo is None:
                ts = ts.replace(tzinfo=timezone.utc)
            return ts.timestamp()
        return 0.0

    activity_feed.sort(key=_ts_key, reverse=True)

    return {
        "ai_enabled": settings_row.ai_enabled if settings_row else True,
        "default_provider_id": settings_row.default_provider_id if settings_row else None,
        "default_model_id": settings_row.default_model_id if settings_row else None,
        "providers_total": len(providers),
        "providers_enabled": sum(1 for p in providers if p.is_enabled),
        "models_total": len(models),
        "models_enabled": sum(1 for m in models if m.is_enabled),
        "conversations_count": len(conversations),
        "messages_count": messages_count,
        "pending_tasks": pending_tasks,
        "completed_tasks": completed_tasks,
        "finished_tasks": finished_tasks,
        "api_usage": {
            "daily_requests": ent.daily_ai_used,
            "daily_limit": ent.plan.daily_ai_requests_limit,
            "monthly_requests": ent.monthly_ai_used,
            "monthly_limit": ent.plan.monthly_ai_requests_limit,
            "total_requests": total_api_usage,
        },
        "provider_statuses": provider_statuses,
        "recent_tests": [
            {
                "id": t.id,
                "provider_id": t.provider_id,
                "provider_name": provider_map.get(t.provider_id or "", "Provider"),
                "model_identifier": t.model_identifier,
                "test_type": t.test_type,
                "status": t.status,
                "latency_ms": t.latency_ms,
                "error_summary": t.error_summary,
                "created_at": t.created_at,
            }
            for t in recent_tests
        ],
        "recent_activity": activity_feed[:10],
    }


# --- Tasks ---
@router.get("/tasks", response_model=list[TaskOut])
def list_tasks(
    bucket: str | None = None,
    task_status: str | None = None,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(TaskItem).filter(TaskItem.user_id == user.user_id)
    if bucket == "pending":
        query = query.filter(TaskItem.status.in_(["pending", "in_progress", "scheduled"]))
    elif bucket == "finished":
        query = query.filter(TaskItem.status.in_(["completed", "cancelled"]))
    if task_status:
        query = query.filter(TaskItem.status == task_status)
    return query.order_by(TaskItem.created_at.desc()).all()


@router.post("/tasks", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
def create_task(
    body: TaskCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolved_status = "scheduled" if body.scheduled_for and body.status == "pending" else body.status
    task = TaskItem(
        user_id=user.user_id,
        title=body.title.strip(),
        description=body.description.strip(),
        status=resolved_status,
        priority=body.priority,
        due_at=body.due_at,
        scheduled_for=body.scheduled_for,
        completed_at=datetime.now(timezone.utc) if resolved_status in {"completed", "cancelled"} else None,
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return task


@router.patch("/tasks/{task_id}", response_model=TaskOut)
def update_task(
    task_id: str,
    body: TaskUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = db.query(TaskItem).filter(TaskItem.id == task_id, TaskItem.user_id == user.user_id).first()
    if task is None:
        raise NotFoundError("Task not found.")
    if body.title is not None:
        task.title = body.title.strip()
    if body.description is not None:
        task.description = body.description.strip()
    if body.priority is not None:
        task.priority = body.priority
    if body.due_at is not None:
        task.due_at = body.due_at
    if body.scheduled_for is not None:
        task.scheduled_for = body.scheduled_for
    if body.status is not None:
        task.status = body.status
        task.completed_at = datetime.now(timezone.utc) if body.status in {"completed", "cancelled"} else None
    db.commit()
    db.refresh(task)
    return task


@router.post("/tasks/{task_id}/complete", response_model=TaskOut)
def complete_task(
    task_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = db.query(TaskItem).filter(TaskItem.id == task_id, TaskItem.user_id == user.user_id).first()
    if task is None:
        raise NotFoundError("Task not found.")
    task.status = "completed"
    task.completed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(task)
    return task


@router.post("/tasks/{task_id}/cancel", response_model=TaskOut)
def cancel_task(
    task_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = db.query(TaskItem).filter(TaskItem.id == task_id, TaskItem.user_id == user.user_id).first()
    if task is None:
        raise NotFoundError("Task not found.")
    task.status = "cancelled"
    task.completed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(task)
    return task


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(
    task_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = db.query(TaskItem).filter(TaskItem.id == task_id, TaskItem.user_id == user.user_id).first()
    if task is None:
        raise NotFoundError("Task not found.")
    db.delete(task)
    db.commit()


# --- Automations (Safe, explicitly authorized actions only) ---
@router.get("/automations", response_model=list[AutomationOut])
def list_automations(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(AutomationRule)
        .filter(AutomationRule.user_id == user.user_id)
        .order_by(AutomationRule.created_at.desc())
        .all()
    )


@router.post("/automations", response_model=AutomationOut, status_code=status.HTTP_201_CREATED)
def create_automation(
    body: AutomationCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ent = resolve_effective_entitlements(db, user_id=user.user_id, email=user.email)
    if not ent.effective_features.get("automations", False) and user.role != "admin":
        raise ForbiddenError("Automations require a Pro or Premium subscription.")
    rule = AutomationRule(
        user_id=user.user_id,
        name=body.name.strip(),
        description=body.description.strip(),
        trigger_type=body.trigger_type,
        trigger_config=body.trigger_config,
        action_type=body.action_type,
        action_config=body.action_config,
        requires_authorization=body.requires_authorization,
        is_authorized=not body.requires_authorization,
        is_enabled=not body.requires_authorization,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return rule


@router.patch("/automations/{automation_id}", response_model=AutomationOut)
def update_automation(
    automation_id: str,
    body: AutomationUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rule = (
        db.query(AutomationRule)
        .filter(AutomationRule.id == automation_id, AutomationRule.user_id == user.user_id)
        .first()
    )
    if rule is None:
        raise NotFoundError("Automation rule not found.")
    if body.name is not None:
        rule.name = body.name.strip()
    if body.description is not None:
        rule.description = body.description.strip()
    if body.is_authorized is not None:
        rule.is_authorized = body.is_authorized
    if body.is_enabled is not None:
        if body.is_enabled and rule.requires_authorization and not rule.is_authorized:
            raise ForbiddenError("Automation requires explicit user authorization before enabling.")
        rule.is_enabled = body.is_enabled
    if body.trigger_config is not None:
        rule.trigger_config = body.trigger_config
    if body.action_config is not None:
        rule.action_config = body.action_config
    db.commit()
    db.refresh(rule)
    return rule


@router.post("/automations/{automation_id}/run", response_model=AutomationLogOut)
def run_automation(
    automation_id: str,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rule = (
        db.query(AutomationRule)
        .filter(AutomationRule.id == automation_id, AutomationRule.user_id == user.user_id)
        .first()
    )
    if rule is None:
        raise NotFoundError("Automation rule not found.")
    if rule.requires_authorization and not rule.is_authorized:
        raise ForbiddenError("Automation requires explicit user authorization before execution.")

    now = datetime.now(timezone.utc)
    summary = f"Executed safe action '{rule.action_type}'."
    if rule.action_type == "summarize_tasks":
        pending = (
            db.query(TaskItem)
            .filter(TaskItem.user_id == user.user_id, TaskItem.status.in_(["pending", "in_progress", "scheduled"]))
            .count()
        )
        summary = f"Task summary: {pending} pending/scheduled tasks."
    elif rule.action_type == "notify":
        create_notification(
            db,
            user_id=user.user_id,
            category="automation",
            severity="info",
            title=f"Automation: {rule.name}",
            message=rule.description or "Triggered authorized notification.",
        )

    rule.last_run_at = now
    log = AutomationLog(
        user_id=user.user_id,
        automation_id=rule.id,
        status="success",
        started_at=now,
        finished_at=datetime.now(timezone.utc),
        summary=summary,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    record_audit_log(
        db,
        user_id=user.user_id,
        action="AUTOMATION_EXECUTED",
        resource_type="automations",
        resource_id=rule.id,
        metadata={"action_type": rule.action_type},
        request=request,
    )
    return log


@router.get("/automations/{automation_id}/logs", response_model=list[AutomationLogOut])
def get_automation_logs(
    automation_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(AutomationLog)
        .filter(AutomationLog.automation_id == automation_id, AutomationLog.user_id == user.user_id)
        .order_by(AutomationLog.started_at.desc())
        .all()
    )


@router.delete("/automations/{automation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_automation(
    automation_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rule = (
        db.query(AutomationRule)
        .filter(AutomationRule.id == automation_id, AutomationRule.user_id == user.user_id)
        .first()
    )
    if rule is None:
        raise NotFoundError("Automation rule not found.")
    db.delete(rule)
    db.commit()


# --- Notifications ---
@router.get("/notifications")
def list_notifications(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(NotificationItem)
        .filter(NotificationItem.user_id == user.user_id)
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


@router.patch("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: str,
    is_read: bool = True,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = (
        db.query(NotificationItem)
        .filter(NotificationItem.id == notification_id, NotificationItem.user_id == user.user_id)
        .first()
    )
    if item is None:
        raise NotFoundError("Notification not found.")
    item.is_read = is_read
    item.read_at = datetime.now(timezone.utc) if is_read else None
    db.commit()
    return {"id": item.id, "is_read": item.is_read}


@router.post("/notifications/read-all")
def mark_all_notifications_read(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    db.query(NotificationItem).filter(
        NotificationItem.user_id == user.user_id, NotificationItem.is_read.is_(False)
    ).update({"is_read": True, "read_at": now})
    db.commit()
    return {"status": "ok"}


# --- Devices (Future Flutter Preparation Only) ---
@router.get("/devices")
def list_devices(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.query(DeviceRecord).filter(DeviceRecord.user_id == user.user_id).all()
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


@router.patch("/devices/{device_id}")
def update_device(
    device_id: str,
    body: DeviceUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    device = (
        db.query(DeviceRecord)
        .filter(DeviceRecord.id == device_id, DeviceRecord.user_id == user.user_id)
        .first()
    )
    if device is None:
        raise NotFoundError("Device record not found.")
    if body.device_name is not None:
        device.device_name = body.device_name.strip()
    if body.device_settings is not None:
        device.device_settings = body.device_settings
    db.commit()
    return {"id": device.id, "device_name": device.device_name, "device_settings": device.device_settings}


@router.post("/devices/{device_id}/revoke")
def revoke_device(
    device_id: str,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    device = (
        db.query(DeviceRecord)
        .filter(DeviceRecord.id == device_id, DeviceRecord.user_id == user.user_id)
        .first()
    )
    if device is None:
        raise NotFoundError("Device record not found.")
    device.status = "revoked"
    db.commit()
    record_audit_log(
        db,
        user_id=user.user_id,
        action="DEVICE_REVOKED",
        resource_type="devices",
        resource_id=device.id,
        request=request,
    )
    return {"id": device.id, "status": device.status}


@router.post("/devices/register", status_code=status.HTTP_201_CREATED)
def register_mobile_device(
    body: dict,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Register or update a Flutter mobile client slot for future synchronization (device control remains local on mobile)."""
    device_name = str(body.get("device_name") or "Mobile Device").strip()[:160]
    device_type = str(body.get("device_type") or "mobile").strip()[:48]
    platform = str(body.get("platform") or "android").strip()[:64]
    app_version = str(body.get("app_version") or "1.0.0").strip()[:32]
    row = DeviceRecord(
        user_id=user.user_id,
        device_name=device_name,
        device_type=device_type,
        platform=platform,
        status="authorized",
        app_version=app_version,
        last_sync_at=datetime.now(timezone.utc),
        device_settings={"syncNotifications": True, "allowRemoteTasks": False},
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    record_audit_log(
        db,
        user_id=user.user_id,
        action="DEVICE_REGISTERED",
        resource_type="devices",
        resource_id=row.id,
        metadata={"platform": platform, "app_version": app_version},
        request=request,
    )
    return {
        "id": row.id,
        "device_name": row.device_name,
        "device_type": row.device_type,
        "platform": row.platform,
        "status": row.status,
        "app_version": row.app_version,
        "last_sync_at": row.last_sync_at,
    }


@router.post("/devices/{device_id}/sync")
def sync_mobile_device(
    device_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return synchronized user entitlements, enabled models, and app controls for Flutter mobile."""
    device = (
        db.query(DeviceRecord)
        .filter(DeviceRecord.id == device_id, DeviceRecord.user_id == user.user_id)
        .first()
    )
    if device is None:
        raise NotFoundError("Device record not found.")
    if device.status == "revoked":
        raise ForbiddenError("Device authorization has been revoked.")
    device.last_sync_at = datetime.now(timezone.utc)
    db.commit()

    ent = resolve_effective_entitlements(db, user_id=user.user_id, email=user.email)
    settings_row = db.query(AppSetting).filter(AppSetting.user_id == user.user_id).first()
    enabled_models = (
        db.query(AIModel)
        .join(AIProvider, AIModel.provider_id == AIProvider.id)
        .filter(
            AIModel.is_enabled.is_(True),
            AIProvider.is_enabled.is_(True),
            or_(AIModel.user_id == user.user_id, AIProvider.is_global_admin_managed.is_(True)),
        )
        .all()
    )
    allowed_models = [
        {
            "id": m.id,
            "provider_id": m.provider_id,
            "model_identifier": m.model_identifier,
            "display_name": m.display_name,
            "capabilities": m.capabilities,
        }
        for m in enabled_models
        if ent.plan.slug in (m.allowed_plan_slugs or ["free", "pro", "premium"])
    ]
    return {
        "device_id": device.id,
        "synced_at": device.last_sync_at,
        "local_execution_only_note": "Device control execution remains inside the Flutter mobile client; server syncs entitlements & AI config only.",
        "plan_slug": ent.plan.slug,
        "subscription_status": ent.subscription.status,
        "effective_features": ent.effective_features,
        "default_provider_id": settings_row.default_provider_id if settings_row else None,
        "default_model_id": settings_row.default_model_id if settings_row else None,
        "allowed_models": allowed_models,
    }


@router.post("/phone-control/authorize")
def authorize_phone_control_action(
    body: dict,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Server-side entitlement gate before mobile executes any local Android phone-control action."""
    ent = resolve_effective_entitlements(db, user_id=user.user_id, email=user.email)
    if ent.controls.maintenance_mode and user.role != "admin":
        raise ForbiddenError(ent.controls.maintenance_message or "System is in maintenance mode.")
    if not ent.effective_features.get("phone_control", False) and user.role != "admin":
        raise ForbiddenError(
            "Android Phone Controller requires an active Pro, Premium, or Free Trial subscription. Normal AI chat remains available on the Free Plan."
        )
    action_type = str(body.get("action_type") or "unknown").strip()[:64]
    target = str(body.get("target") or "").strip()[:160]
    record_audit_log(
        db,
        user_id=user.user_id,
        action="PHONE_CONTROL_AUTHORIZED",
        resource_type="phone_control",
        metadata={"action_type": action_type, "target": target, "plan": ent.plan.slug},
        request=request,
    )
    return {
        "authorized": True,
        "action_type": action_type,
        "plan_slug": ent.plan.slug,
        "execution_note": "Action must be executed locally by the Android Kotlin bridge with explicit user permission.",
    }
