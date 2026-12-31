"""SQLAlchemy ORM entities for Master Project Blueprint tables (Migration 007)."""

from datetime import datetime
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column
from app.db.session import Base
from app.models.entities import GUID, new_uuid, utcnow


# ---------------------------------------------------------------------------
# 1. Single Super Admin & Sessions
# ---------------------------------------------------------------------------
class AdminAccount(Base):
    __tablename__ = "admin_account"
    __table_args__ = (CheckConstraint("singleton_id = 1", name="ck_admin_account_singleton"),)

    singleton_id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    user_id: Mapped[str] = mapped_column(GUID(), unique=True, nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    display_name: Mapped[str] = mapped_column(String(160), default="Super Admin")
    mfa_enforced: Mapped[bool] = mapped_column(Boolean, default=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    bootstrapped_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class AdminMfa(Base):
    __tablename__ = "admin_mfa"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    admin_user_id: Mapped[str] = mapped_column(GUID(), unique=True, nullable=False)
    method: Mapped[str] = mapped_column(String(24), default="totp")
    encrypted_secret: Mapped[str] = mapped_column(Text, nullable=False)
    nonce: Mapped[str] = mapped_column(String(64), nullable=False)
    key_version: Mapped[int] = mapped_column(Integer, default=1)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    backup_codes_hashes: Mapped[list] = mapped_column(JSON, default=list)
    last_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class AdminSession(Base):
    __tablename__ = "admin_sessions"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    admin_user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    session_token_hash: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    user_agent: Mapped[str | None] = mapped_column(Text, nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    mfa_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    mfa_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AdminLoginEvent(Base):
    __tablename__ = "admin_login_events"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    admin_user_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    outcome: Mapped[str] = mapped_column(String(32), nullable=False)
    reason_category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(Text, nullable=True)
    mfa_used: Mapped[bool] = mapped_column(Boolean, default=False)
    correlation_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class UserSession(Base):
    __tablename__ = "user_sessions"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    device_label: Mapped[str] = mapped_column(String(160), default="Unknown Device")
    platform: Mapped[str] = mapped_column(String(48), default="unknown")
    session_token_hash: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class UserVerificationEvent(Base):
    __tablename__ = "user_verification_events"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    channel: Mapped[str] = mapped_column(String(24), nullable=False)
    event_type: Mapped[str] = mapped_column(String(48), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class UserConsentRecord(Base):
    __tablename__ = "user_consents"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    policy_type: Mapped[str] = mapped_column(String(48), nullable=False)
    policy_version: Mapped[str] = mapped_column(String(32), nullable=False)
    accepted: Mapped[bool] = mapped_column(Boolean, default=False)
    analytics_opt_in: Mapped[bool] = mapped_column(Boolean, default=False)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class UserDataRequest(Base):
    __tablename__ = "user_data_requests"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    request_type: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="requested")
    opaque_artifact_ref: Mapped[str | None] = mapped_column(String(128), nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


# ---------------------------------------------------------------------------
# 2. AI Engine, Requests & Private Feedback
# ---------------------------------------------------------------------------
class ModelTestRun(Base):
    __tablename__ = "model_test_runs"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    admin_user_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    provider_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    model_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    model_identifier: Mapped[str] = mapped_column(String(160), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error_category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    capabilities_verified: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class UserModelPreference(Base):
    __tablename__ = "user_model_preferences"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), unique=True, nullable=False)
    default_model_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    response_style: Mapped[str] = mapped_column(String(32), default="balanced")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class AIRequestMetric(Base):
    __tablename__ = "ai_requests"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    provider_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    model_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    model_identifier: Mapped[str | None] = mapped_column(String(160), nullable=True)
    request_kind: Mapped[str] = mapped_column(String(32), default="chat")
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    input_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    output_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error_category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    correlation_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AIUsageDaily(Base):
    __tablename__ = "ai_usage_daily"
    __table_args__ = (UniqueConstraint("usage_date", "model_identifier", name="uq_usage_date_model"),)

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    usage_date: Mapped[str] = mapped_column(String(16), nullable=False)
    model_identifier: Mapped[str] = mapped_column(String(160), nullable=False)
    request_count: Mapped[int] = mapped_column(Integer, default=0)
    error_count: Mapped[int] = mapped_column(Integer, default=0)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0)
    avg_latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ChatFeedback(Base):
    __tablename__ = "chat_feedback"
    __table_args__ = (UniqueConstraint("user_id", "message_id", name="uq_user_msg_feedback"),)

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    message_id: Mapped[str] = mapped_column(GUID(), nullable=False)
    rating: Mapped[str] = mapped_column(String(8), nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


# ---------------------------------------------------------------------------
# 3. Plans, Agents, Payments, Invoices & Refunds
# ---------------------------------------------------------------------------
class PlanModelAccess(Base):
    __tablename__ = "plan_model_access"
    __table_args__ = (UniqueConstraint("plan_id", "model_id", name="uq_plan_model_access"),)

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    plan_id: Mapped[str] = mapped_column(GUID(), ForeignKey("subscription_plans.id", ondelete="CASCADE"), nullable=False)
    model_id: Mapped[str] = mapped_column(GUID(), ForeignKey("ai_models.id", ondelete="CASCADE"), nullable=False)
    is_allowed: Mapped[bool] = mapped_column(Boolean, default=True)
    daily_limit_override: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AIAgent(Base):
    __tablename__ = "ai_agents"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    slug: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    purpose: Mapped[str] = mapped_column(Text, default="")
    required_permissions: Mapped[list] = mapped_column(JSON, default=list)
    capabilities: Mapped[list] = mapped_column(JSON, default=list)
    stop_behavior: Mapped[str] = mapped_column(Text, default="Stops immediately on Stop, revocation, or logout.")
    default_timeout_seconds: Mapped[int] = mapped_column(Integer, default=120)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    min_plan_slug: Mapped[str] = mapped_column(String(32), default="pro")
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class PlanAgentAccess(Base):
    __tablename__ = "plan_agent_access"
    __table_args__ = (UniqueConstraint("plan_id", "agent_id", name="uq_plan_agent_access"),)

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    plan_id: Mapped[str] = mapped_column(GUID(), ForeignKey("subscription_plans.id", ondelete="CASCADE"), nullable=False)
    agent_id: Mapped[str] = mapped_column(GUID(), ForeignKey("ai_agents.id", ondelete="CASCADE"), nullable=False)
    is_allowed: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SubscriptionHistory(Base):
    __tablename__ = "subscription_history"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    plan_id: Mapped[str] = mapped_column(GUID(), nullable=False)
    event_type: Mapped[str] = mapped_column(String(48), nullable=False)
    previous_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    new_status: Mapped[str] = mapped_column(String(32), nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SubscriptionEvent(Base):
    __tablename__ = "subscription_events"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    subscription_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    event_name: Mapped[str] = mapped_column(String(64), nullable=False)
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class FreeTrialSettings(Base):
    __tablename__ = "free_trial_settings"
    __table_args__ = (CheckConstraint("singleton_id = 1", name="ck_free_trial_singleton"),)

    singleton_id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    duration_days: Mapped[int] = mapped_column(Integer, default=7)
    trial_plan_slug: Mapped[str] = mapped_column(String(32), default="pro")
    prevent_repeat_by_email: Mapped[bool] = mapped_column(Boolean, default=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class PaymentGatewayOrder(Base):
    __tablename__ = "payment_gateway_orders"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    plan_id: Mapped[str] = mapped_column(GUID(), ForeignKey("subscription_plans.id", ondelete="RESTRICT"), nullable=False)
    gateway: Mapped[str] = mapped_column(String(32), default="sandbox")
    gateway_order_ref: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), default="USD")
    tax_cents: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(24), default="created")
    checkout_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class PaymentGatewayEvent(Base):
    __tablename__ = "payment_gateway_events"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    gateway: Mapped[str] = mapped_column(String(32), nullable=False)
    event_id: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    order_ref: Mapped[str | None] = mapped_column(String(160), nullable=True)
    signature_valid: Mapped[bool] = mapped_column(Boolean, default=False)
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class RefundRequest(Base):
    __tablename__ = "refund_requests"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    payment_id: Mapped[str] = mapped_column(GUID(), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="pending")
    admin_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class InvoiceRecord(Base):
    __tablename__ = "invoices"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    invoice_number: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    payment_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    plan_name: Mapped[str] = mapped_column(String(80), nullable=False)
    subtotal_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    tax_cents: Mapped[int] = mapped_column(Integer, default=0)
    total_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), default="USD")
    status: Mapped[str] = mapped_column(String(24), default="issued")
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class BillingHistory(Base):
    __tablename__ = "billing_history"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    entry_type: Mapped[str] = mapped_column(String(32), nullable=False)
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), default="USD")
    reference_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


# ---------------------------------------------------------------------------
# 4. Mobile Agents & Permissions
# ---------------------------------------------------------------------------
class AgentCapability(Base):
    __tablename__ = "agent_capabilities"
    __table_args__ = (UniqueConstraint("agent_id", "capability_key", name="uq_agent_capability"),)

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    agent_id: Mapped[str] = mapped_column(GUID(), ForeignKey("ai_agents.id", ondelete="CASCADE"), nullable=False)
    capability_key: Mapped[str] = mapped_column(String(64), nullable=False)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    requires_confirmation: Mapped[bool] = mapped_column(Boolean, default=True)


class AgentConsent(Base):
    __tablename__ = "agent_consents"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    agent_id: Mapped[str] = mapped_column(GUID(), ForeignKey("ai_agents.id", ondelete="CASCADE"), nullable=False)
    scope_summary: Mapped[str] = mapped_column(Text, nullable=False)
    consent_version: Mapped[str] = mapped_column(String(24), default="1.0")
    granted: Mapped[bool] = mapped_column(Boolean, default=True)
    granted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class DevicePermission(Base):
    __tablename__ = "device_permissions"
    __table_args__ = (UniqueConstraint("user_id", "permission_key", name="uq_user_device_perm"),)

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    device_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    permission_key: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="not_requested")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class AgentActionRequest(Base):
    __tablename__ = "agent_action_requests"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    agent_id: Mapped[str | None] = mapped_column(GUID(), ForeignKey("ai_agents.id", ondelete="SET NULL"), nullable=True)
    action_category: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="pending")
    requires_confirmation: Mapped[bool] = mapped_column(Boolean, default=True)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error_category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class UserAgentPreference(Base):
    __tablename__ = "user_agent_preferences"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), unique=True, nullable=False)
    battery_aware_mode: Mapped[bool] = mapped_column(Boolean, default=True)
    max_task_timeout_seconds: Mapped[int] = mapped_column(Integer, default=120)
    notify_on_complete: Mapped[bool] = mapped_column(Boolean, default=True)
    notify_on_confirmation: Mapped[bool] = mapped_column(Boolean, default=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


# ---------------------------------------------------------------------------
# 5. Workers, Background Tasks & Opaque File Processing
# ---------------------------------------------------------------------------
class BackgroundWorker(Base):
    __tablename__ = "background_workers"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    worker_name: Mapped[str] = mapped_column(String(96), unique=True, nullable=False)
    queue_name: Mapped[str] = mapped_column(String(64), default="default")
    status: Mapped[str] = mapped_column(String(24), default="idle")
    last_heartbeat_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    active_jobs: Mapped[int] = mapped_column(Integer, default=0)
    version: Mapped[str] = mapped_column(String(32), default="1.0.0")


class BackgroundTask(Base):
    __tablename__ = "background_tasks"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    task_type: Mapped[str] = mapped_column(String(64), nullable=False)
    queue_name: Mapped[str] = mapped_column(String(64), default="default")
    status: Mapped[str] = mapped_column(String(24), default="queued")
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    max_attempts: Mapped[int] = mapped_column(Integer, default=3)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error_category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    correlation_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class TaskExecutionLog(Base):
    __tablename__ = "task_execution_logs"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    task_id: Mapped[str] = mapped_column(GUID(), ForeignKey("background_tasks.id", ondelete="CASCADE"), nullable=False)
    level: Mapped[str] = mapped_column(String(16), default="info")
    message_code: Mapped[str] = mapped_column(String(96), nullable=False)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class TaskRetryHistory(Base):
    __tablename__ = "task_retry_history"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    task_id: Mapped[str] = mapped_column(GUID(), ForeignKey("background_tasks.id", ondelete="CASCADE"), nullable=False)
    attempt_number: Mapped[int] = mapped_column(Integer, nullable=False)
    error_category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class FileProcessingTask(Base):
    """Admin-safe opaque file processing metadata (NO filename, path, URL, or content!)."""

    __tablename__ = "file_processing_tasks"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    opaque_task_ref: Mapped[str] = mapped_column(String(96), unique=True, nullable=False)
    mime_category: Mapped[str] = mapped_column(String(32), default="document")
    size_band: Mapped[str] = mapped_column(String(24), default="small")
    status: Mapped[str] = mapped_column(String(24), default="pending_upload")
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error_category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    consent_accepted: Mapped[bool] = mapped_column(Boolean, default=False)
    consent_version: Mapped[str | None] = mapped_column(String(24), nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class TemporaryObjectRef(Base):
    __tablename__ = "temporary_object_refs"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    task_id: Mapped[str] = mapped_column(GUID(), ForeignKey("file_processing_tasks.id", ondelete="CASCADE"), nullable=False)
    opaque_object_key: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ToolExecutionRecord(Base):
    __tablename__ = "tool_execution_records"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    tool_type: Mapped[str] = mapped_column(String(48), nullable=False)
    input_summary: Mapped[str] = mapped_column(Text, default="")
    result_payload: Mapped[dict] = mapped_column(JSON, default=dict)
    model_identifier: Mapped[str | None] = mapped_column(String(160), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="completed")
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


# ---------------------------------------------------------------------------
# 6. Notifications & Support
# ---------------------------------------------------------------------------
class NotificationTemplate(Base):
    __tablename__ = "notification_templates"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    category: Mapped[str] = mapped_column(String(32), default="system")
    title_template: Mapped[str] = mapped_column(String(160), nullable=False)
    body_template: Mapped[str] = mapped_column(Text, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class NotificationRecipient(Base):
    __tablename__ = "notification_recipients"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    notification_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    template_id: Mapped[str | None] = mapped_column(GUID(), ForeignKey("notification_templates.id", ondelete="SET NULL"), nullable=True)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    channel: Mapped[str] = mapped_column(String(24), default="in_app")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class NotificationDeliveryLog(Base):
    __tablename__ = "notification_delivery_logs"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    recipient_id: Mapped[str | None] = mapped_column(GUID(), ForeignKey("notification_recipients.id", ondelete="SET NULL"), nullable=True)
    channel: Mapped[str] = mapped_column(String(24), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    error_category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    delivered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class NotificationPreference(Base):
    __tablename__ = "notification_preferences"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), unique=True, nullable=False)
    essential_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    billing_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    product_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    promotional_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    push_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class SupportTicket(Base):
    __tablename__ = "support_tickets"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    ticket_number: Mapped[str] = mapped_column(String(48), unique=True, nullable=False)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    category: Mapped[str] = mapped_column(String(48), default="general")
    subject: Mapped[str] = mapped_column(String(180), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="open")
    priority: Mapped[str] = mapped_column(String(16), default="normal")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class SupportMessage(Base):
    __tablename__ = "support_messages"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    ticket_id: Mapped[str] = mapped_column(GUID(), ForeignKey("support_tickets.id", ondelete="CASCADE"), index=True, nullable=False)
    sender_role: Mapped[str] = mapped_column(String(16), nullable=False)
    sender_id: Mapped[str] = mapped_column(GUID(), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SupportInternalNote(Base):
    __tablename__ = "support_internal_notes"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    ticket_id: Mapped[str] = mapped_column(GUID(), ForeignKey("support_tickets.id", ondelete="CASCADE"), index=True, nullable=False)
    admin_user_id: Mapped[str] = mapped_column(GUID(), nullable=False)
    note: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SupportAttachment(Base):
    __tablename__ = "support_attachments"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    ticket_id: Mapped[str] = mapped_column(GUID(), ForeignKey("support_tickets.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[str] = mapped_column(GUID(), nullable=False)
    opaque_ref: Mapped[str] = mapped_column(String(128), nullable=False)
    mime_category: Mapped[str] = mapped_column(String(32), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    explicit_user_submit: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


# ---------------------------------------------------------------------------
# 7. Integrations, Webhooks, Health, Incidents, Flags & Docs
# ---------------------------------------------------------------------------
class IntegrationRecord(Base):
    __tablename__ = "integrations"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(24), default="unconfigured")
    config_json: Mapped[dict] = mapped_column(JSON, default=dict)
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class IntegrationCredential(Base):
    __tablename__ = "integration_credentials"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    integration_id: Mapped[str] = mapped_column(GUID(), ForeignKey("integrations.id", ondelete="CASCADE"), nullable=False)
    label: Mapped[str] = mapped_column(String(120), default="Primary Secret")
    encrypted_value: Mapped[str] = mapped_column(Text, nullable=False)
    nonce: Mapped[str] = mapped_column(String(64), nullable=False)
    key_version: Mapped[int] = mapped_column(Integer, default=1)
    masked_prefix: Mapped[str] = mapped_column(String(16), default="***")
    masked_last4: Mapped[str] = mapped_column(String(8), default="****")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class WebhookConfig(Base):
    __tablename__ = "webhooks"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    target_url: Mapped[str] = mapped_column(Text, nullable=False)
    event_types: Mapped[list] = mapped_column(JSON, default=list)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    masked_secret_last4: Mapped[str | None] = mapped_column(String(8), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class WebhookDelivery(Base):
    __tablename__ = "webhook_deliveries"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    webhook_id: Mapped[str] = mapped_column(GUID(), ForeignKey("webhooks.id", ondelete="CASCADE"), nullable=False)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    status_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SystemHealthCheck(Base):
    __tablename__ = "system_health_checks"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    component: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SystemIncident(Base):
    __tablename__ = "system_incidents"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    severity: Mapped[str] = mapped_column(String(16), default="warning")
    status: Mapped[str] = mapped_column(String(24), default="investigating")
    summary: Mapped[str] = mapped_column(Text, default="")
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class SecurityEvent(Base):
    __tablename__ = "security_events"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    severity: Mapped[str] = mapped_column(String(16), default="info")
    actor_role: Mapped[str | None] = mapped_column(String(24), nullable=True)
    correlation_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SystemErrorLog(Base):
    __tablename__ = "system_error_logs"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    correlation_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    error_code: Mapped[str] = mapped_column(String(64), nullable=False)
    component: Mapped[str] = mapped_column(String(48), default="api")
    sanitized_message: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AnalyticsDailySummary(Base):
    __tablename__ = "analytics_daily_summary"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    metric_date: Mapped[str] = mapped_column(String(16), unique=True, nullable=False)
    active_users: Mapped[int] = mapped_column(Integer, default=0)
    total_requests: Mapped[int] = mapped_column(Integer, default=0)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0)
    error_count: Mapped[int] = mapped_column(Integer, default=0)
    new_subscriptions: Mapped[int] = mapped_column(Integer, default=0)
    revenue_cents: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SystemSettingKV(Base):
    __tablename__ = "system_settings"

    key: Mapped[str] = mapped_column(String(96), primary_key=True)
    value_json: Mapped[dict] = mapped_column(JSON, default=dict)
    description: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class FeatureFlag(Base):
    __tablename__ = "feature_flags"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    flag_key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    rollout_percent: Mapped[int] = mapped_column(Integer, default=100)
    description: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class SystemBackup(Base):
    __tablename__ = "system_backups"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    backup_ref: Mapped[str] = mapped_column(String(128), nullable=False)
    backup_type: Mapped[str] = mapped_column(String(24), default="automated")
    status: Mapped[str] = mapped_column(String(24), default="verified")
    size_band: Mapped[str] = mapped_column(String(24), default="standard")
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class DocumentationArticle(Base):
    __tablename__ = "documentation_articles"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    slug: Mapped[str] = mapped_column(String(96), unique=True, nullable=False)
    category: Mapped[str] = mapped_column(String(32), default="runbook")
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    content_markdown: Mapped[str] = mapped_column(Text, nullable=False)
    is_public_faq: Mapped[bool] = mapped_column(Boolean, default=False)
    version: Mapped[int] = mapped_column(Integer, default=1)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class AppConfigVersion(Base):
    __tablename__ = "app_config_versions"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    version_label: Mapped[str] = mapped_column(String(48), unique=True, nullable=False)
    terms_version: Mapped[str] = mapped_column(String(24), default="1.0")
    privacy_version: Mapped[str] = mapped_column(String(24), default="1.0")
    min_supported_version: Mapped[str] = mapped_column(String(24), default="1.0.0")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class DevicePushToken(Base):
    __tablename__ = "device_push_tokens"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    platform: Mapped[str] = mapped_column(String(24), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
