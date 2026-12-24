"""Audit logging and user notification helpers."""

from fastapi import Request
from sqlalchemy.orm import Session
from app.core.logging import redact_secrets
from app.models.entities import AuditLog, NotificationItem


def record_audit_log(
    db: Session,
    *,
    user_id: str,
    action: str,
    resource_type: str,
    resource_id: str | None = None,
    status: str = "success",
    metadata: dict | None = None,
    request: Request | None = None,
) -> AuditLog:
    """Persist an audit log entry after scrubbing any secret strings."""
    safe_meta = {
        k: redact_secrets(str(v)) if isinstance(v, str) else v
        for k, v in (metadata or {}).items()
    }
    entry = AuditLog(
        user_id=user_id,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        status=status,
        ip_address=request.client.host if request and request.client else None,
        user_agent=request.headers.get("user-agent") if request else None,
        metadata_json=safe_meta,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


def create_notification(
    db: Session,
    *,
    user_id: str,
    category: str,
    severity: str,
    title: str,
    message: str,
) -> NotificationItem:
    """Create a persistent notification item for the user."""
    item = NotificationItem(
        user_id=user_id,
        category=category,
        severity=severity,
        title=redact_secrets(title),
        message=redact_secrets(message),
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item
