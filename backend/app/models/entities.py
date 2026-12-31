"""SQLAlchemy ORM entities mirroring the Supabase PostgreSQL schema."""

from datetime import datetime, timezone
import uuid
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import TypeDecorator
from app.db.session import Base


class GUID(TypeDecorator):
    """Use native PostgreSQL UUID while staying compatible with String(36) in SQLite tests."""

    impl = String(36)
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(PG_UUID(as_uuid=False))
        return dialect.type_descriptor(String(36))


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class Profile(Base):
    __tablename__ = "profiles"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    full_name: Mapped[str] = mapped_column(String(160), default="Administrator")
    avatar_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC")
    language: Mapped[str] = mapped_column(String(16), default="en-US")
    role: Mapped[str] = mapped_column(String(16), default="user")
    account_status: Mapped[str] = mapped_column(String(16), default="active")
    suspended_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_active_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class AIProvider(Base):
    __tablename__ = "ai_providers"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    provider_type: Mapped[str] = mapped_column(String(32), nullable=False)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    base_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)
    is_fallback: Mapped[bool] = mapped_column(Boolean, default=False)
    is_global_admin_managed: Mapped[bool] = mapped_column(Boolean, default=False)
    allowed_plan_slugs: Mapped[list] = mapped_column(
        JSON, default=lambda: ["free", "pro", "premium"]
    )
    connection_status: Mapped[str] = mapped_column(String(32), default="untested")
    last_tested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    supports_model_discovery: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class ApiCredential(Base):
    __tablename__ = "api_credentials"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    provider_id: Mapped[str] = mapped_column(GUID(), ForeignKey("ai_providers.id", ondelete="CASCADE"), nullable=False)
    label: Mapped[str] = mapped_column(String(120), default="Primary API Key")
    encrypted_key: Mapped[str] = mapped_column(Text, nullable=False)
    nonce: Mapped[str] = mapped_column(String(64), nullable=False)
    key_version: Mapped[int] = mapped_column(Integer, default=1)
    key_prefix: Mapped[str] = mapped_column(String(16), nullable=False)
    key_last4: Mapped[str] = mapped_column(String(8), nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    validation_status: Mapped[str] = mapped_column(String(32), default="unvalidated")
    last_validated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    usage_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class AIModel(Base):
    __tablename__ = "ai_models"
    __table_args__ = (UniqueConstraint("user_id", "provider_id", "model_identifier", name="uq_user_provider_model"),)

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    provider_id: Mapped[str] = mapped_column(GUID(), ForeignKey("ai_providers.id", ondelete="CASCADE"), nullable=False)
    model_identifier: Mapped[str] = mapped_column(String(160), nullable=False)
    display_name: Mapped[str] = mapped_column(String(160), nullable=False)
    source: Mapped[str] = mapped_column(String(24), default="discovered")
    capabilities: Mapped[list] = mapped_column(JSON, default=lambda: ["chat"])
    allowed_plan_slugs: Mapped[list] = mapped_column(
        JSON, default=lambda: ["free", "pro", "premium"]
    )
    context_window: Mapped[int] = mapped_column(Integer, default=32768)
    max_output_limit: Mapped[int] = mapped_column(Integer, default=8192)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)
    is_fallback: Mapped[bool] = mapped_column(Boolean, default=False)
    discovered_by_credential_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    last_discovered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_tested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class ApiKeyModelAccess(Base):
    __tablename__ = "api_key_model_access"
    __table_args__ = (UniqueConstraint("credential_id", "model_id", name="uq_api_key_model_access"),)

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    provider_id: Mapped[str] = mapped_column(GUID(), ForeignKey("ai_providers.id", ondelete="CASCADE"), nullable=False)
    credential_id: Mapped[str] = mapped_column(GUID(), ForeignKey("api_credentials.id", ondelete="CASCADE"), index=True, nullable=False)
    model_id: Mapped[str] = mapped_column(GUID(), ForeignKey("ai_models.id", ondelete="CASCADE"), index=True, nullable=False)
    is_accessible: Mapped[bool] = mapped_column(Boolean, default=True)
    last_discovered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_tested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class AppSetting(Base):
    __tablename__ = "app_settings"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), unique=True, index=True, nullable=False)
    ai_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    theme: Mapped[str] = mapped_column(String(16), default="dark")
    language: Mapped[str] = mapped_column(String(16), default="en-US")
    default_provider_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    default_credential_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    default_model_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    fallback_provider_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    fallback_credential_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    fallback_model_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    system_instructions: Mapped[str] = mapped_column(
        Text,
        default="You are AI Controller Assistant. Provide accurate, structured, helpful responses.",
    )
    temperature: Mapped[float] = mapped_column(Float, default=0.4)
    max_output_tokens: Mapped[int] = mapped_column(Integer, default=2048)
    context_turns: Mapped[int] = mapped_column(Integer, default=12)
    stream_responses: Mapped[bool] = mapped_column(Boolean, default=True)
    markdown_formatting: Mapped[bool] = mapped_column(Boolean, default=True)
    concise_mode: Mapped[bool] = mapped_column(Boolean, default=False)
    chat_retention_days: Mapped[int] = mapped_column(Integer, default=90)
    finished_task_retention_days: Mapped[int] = mapped_column(Integer, default=30)
    notification_prefs: Mapped[dict] = mapped_column(
        JSON, default=lambda: {"provider": True, "api_key": True, "task": True, "security": True}
    )
    sync_prefs: Mapped[dict] = mapped_column(JSON, default=lambda: {"enabled": False})
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class SubscriptionPlan(Base):
    __tablename__ = "subscription_plans"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    slug: Mapped[str] = mapped_column(String(48), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    price_cents: Mapped[int] = mapped_column(Integer, default=0)
    currency: Mapped[str] = mapped_column(String(8), default="USD")
    billing_period: Mapped[str] = mapped_column(String(16), default="monthly")
    daily_ai_requests_limit: Mapped[int] = mapped_column(Integer, default=25)
    monthly_ai_requests_limit: Mapped[int] = mapped_column(Integer, default=300)
    max_memories: Mapped[int] = mapped_column(Integer, default=25)
    feature_permissions: Mapped[dict] = mapped_column(JSON, default=dict)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class UserSubscription(Base):
    __tablename__ = "user_subscriptions"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    plan_id: Mapped[str] = mapped_column(GUID(), ForeignKey("subscription_plans.id", ondelete="RESTRICT"), nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="trial", index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    trial_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    trial_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    auto_downgraded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    assigned_by_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class TrialHistory(Base):
    __tablename__ = "trial_history"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    email_normalized: Mapped[str] = mapped_column(String(320), unique=True, nullable=False)
    trial_days: Mapped[int] = mapped_column(Integer, default=7)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    outcome: Mapped[str] = mapped_column(String(24), default="active")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PaymentRecord(Base):
    __tablename__ = "payments"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    subscription_id: Mapped[str | None] = mapped_column(GUID(), ForeignKey("user_subscriptions.id", ondelete="SET NULL"), nullable=True)
    plan_id: Mapped[str] = mapped_column(GUID(), ForeignKey("subscription_plans.id", ondelete="RESTRICT"), nullable=False)
    external_payment_id: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    provider: Mapped[str] = mapped_column(String(32), default="manual")
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), default="USD")
    status: Mapped[str] = mapped_column(String(24), default="pending")
    metadata_json: Mapped[dict] = mapped_column("metadata", JSON, default=dict)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class FeaturePermission(Base):
    __tablename__ = "feature_permissions"
    __table_args__ = (UniqueConstraint("plan_id", "feature_key", name="uq_plan_feature_key"),)

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    plan_id: Mapped[str] = mapped_column(GUID(), ForeignKey("subscription_plans.id", ondelete="CASCADE"), nullable=False)
    feature_key: Mapped[str] = mapped_column(String(64), nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    limits: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class UserMemory(Base):
    __tablename__ = "user_memory"
    __table_args__ = (UniqueConstraint("user_id", "memory_key", name="uq_user_memory_key"),)

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    memory_key: Mapped[str] = mapped_column(String(120), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(48), default="general")
    importance: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class UsageLog(Base):
    __tablename__ = "usage_logs"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    provider_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    credential_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    model_identifier: Mapped[str | None] = mapped_column(String(160), nullable=True)
    request_type: Mapped[str] = mapped_column(String(32), default="chat")
    status: Mapped[str] = mapped_column(String(24), default="success")
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    tokens_reported: Mapped[int | None] = mapped_column(Integer, nullable=True)
    input_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    output_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    estimated_cost_usd: Mapped[float | None] = mapped_column(Float, nullable=True)
    cost_source: Mapped[str] = mapped_column(String(24), default="unavailable")
    error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ModelTestSession(Base):
    __tablename__ = "model_test_sessions"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(240), default="Playground Test Session")
    provider_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    credential_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    model_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class ModelTestMessage(Base):
    __tablename__ = "model_test_messages"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    session_id: Mapped[str] = mapped_column(GUID(), ForeignKey("model_test_sessions.id", ondelete="CASCADE"), index=True, nullable=False)
    role: Mapped[str] = mapped_column(String(24), nullable=False)
    content: Mapped[str] = mapped_column(Text, default="")
    provider_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    credential_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    model_identifier: Mapped[str | None] = mapped_column(String(160), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="completed")
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    usage_metadata: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    usage_source: Mapped[str] = mapped_column(String(32), default="unavailable")
    error_category: Mapped[str | None] = mapped_column(String(48), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class GlobalAppControl(Base):
    __tablename__ = "global_app_controls"

    id: Mapped[str] = mapped_column(String(24), primary_key=True, default="global")
    maintenance_mode: Mapped[bool] = mapped_column(Boolean, default=False)
    maintenance_message: Mapped[str] = mapped_column(
        Text, default="System maintenance in progress. Please try again shortly."
    )
    emergency_ai_stop: Mapped[bool] = mapped_column(Boolean, default=False)
    min_supported_app_version: Mapped[str] = mapped_column(String(32), default="1.0.0")
    trial_duration_days: Mapped[int] = mapped_column(Integer, default=7)
    announcement_title: Mapped[str | None] = mapped_column(String(160), nullable=True)
    announcement_body: Mapped[str | None] = mapped_column(Text, nullable=True)
    announcement_active: Mapped[bool] = mapped_column(Boolean, default=False)
    enabled_features: Mapped[dict] = mapped_column(
        JSON,
        default=lambda: {
            "ai_chat": True,
            "tasks": True,
            "personal_memory": True,
            "automations": True,
            "excel_export": True,
            "phone_control": True,
        },
    )
    provider_availability: Mapped[dict] = mapped_column(
        JSON,
        default=lambda: {
            "gemini": True,
            "openai": True,
            "anthropic": True,
            "groq": True,
            "custom": True,
        },
    )
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class AdminAuditLog(Base):
    __tablename__ = "admin_audit_logs"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    admin_user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    action: Mapped[str] = mapped_column(String(96), nullable=False)
    target_type: Mapped[str] = mapped_column(String(64), nullable=False)
    target_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Conversation(Base):
    __tablename__ = "conversations"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(240), default="New Conversation")
    provider_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    model_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    system_instructions_override: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False)
    last_message_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    conversation_id: Mapped[str] = mapped_column(GUID(), ForeignKey("conversations.id", ondelete="CASCADE"), index=True, nullable=False)
    role: Mapped[str] = mapped_column(String(24), nullable=False)
    content: Mapped[str] = mapped_column(Text, default="")
    provider_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    model_identifier: Mapped[str | None] = mapped_column(String(160), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="completed")
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    usage_metadata: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    usage_source: Mapped[str] = mapped_column(String(32), default="unavailable")
    attachment_ids: Mapped[list] = mapped_column(JSON, default=list)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class TaskItem(Base):
    __tablename__ = "tasks"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(32), default="pending", index=True)
    priority: Mapped[str] = mapped_column(String(16), default="medium")
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    scheduled_for: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class AutomationRule(Base):
    __tablename__ = "automations"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    trigger_type: Mapped[str] = mapped_column(String(32), nullable=False)
    trigger_config: Mapped[dict] = mapped_column(JSON, default=dict)
    action_type: Mapped[str] = mapped_column(String(32), nullable=False)
    action_config: Mapped[dict] = mapped_column(JSON, default=dict)
    requires_authorization: Mapped[bool] = mapped_column(Boolean, default=True)
    is_authorized: Mapped[bool] = mapped_column(Boolean, default=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class AutomationLog(Base):
    __tablename__ = "automation_logs"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    automation_id: Mapped[str] = mapped_column(GUID(), ForeignKey("automations.id", ondelete="CASCADE"), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    summary: Mapped[str] = mapped_column(Text, default="")
    error_details: Mapped[str | None] = mapped_column(Text, nullable=True)


class DeviceRecord(Base):
    __tablename__ = "devices"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    device_name: Mapped[str] = mapped_column(String(160), nullable=False)
    device_type: Mapped[str] = mapped_column(String(48), default="mobile")
    platform: Mapped[str] = mapped_column(String(64), default="flutter_unconnected")
    status: Mapped[str] = mapped_column(String(24), default="pending")
    last_sync_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    device_settings: Mapped[dict] = mapped_column(JSON, default=dict)
    app_version: Mapped[str | None] = mapped_column(String(32), nullable=True)
    device_token_hash: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class UploadedFile(Base):
    __tablename__ = "uploaded_files"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    file_ext: Mapped[str] = mapped_column(String(24), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(128), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    sha256_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    extracted_text: Mapped[str] = mapped_column(Text, default="")
    summary_preview: Mapped[str | None] = mapped_column(Text, nullable=True)
    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)
    image_b64: Mapped[str | None] = mapped_column(Text, nullable=True)
    retention_days: Mapped[int] = mapped_column(Integer, default=30)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class FileAnalysis(Base):
    __tablename__ = "file_analyses"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    file_id: Mapped[str] = mapped_column(GUID(), ForeignKey("uploaded_files.id", ondelete="CASCADE"), index=True, nullable=False)
    provider_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    model_identifier: Mapped[str | None] = mapped_column(String(160), nullable=True)
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    response: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(24), default="completed")
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    usage_metadata: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PermissionRecord(Base):
    __tablename__ = "permissions"
    __table_args__ = (UniqueConstraint("user_id", "permission_key", name="uq_user_permission_key"),)

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    permission_key: Mapped[str] = mapped_column(String(64), nullable=False)
    granted: Mapped[bool] = mapped_column(Boolean, default=False)
    granted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    action: Mapped[str] = mapped_column(String(96), nullable=False)
    resource_type: Mapped[str] = mapped_column(String(64), nullable=False)
    resource_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="success")
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(Text, nullable=True)
    metadata_json: Mapped[dict] = mapped_column("metadata", JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class NotificationItem(Base):
    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    severity: Mapped[str] = mapped_column(String(16), default="info")
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ProviderTestLog(Base):
    __tablename__ = "provider_test_logs"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(GUID(), index=True, nullable=False)
    provider_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    credential_id: Mapped[str | None] = mapped_column(GUID(), nullable=True)
    model_identifier: Mapped[str | None] = mapped_column(String(160), nullable=True)
    test_type: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error_category: Mapped[str | None] = mapped_column(String(48), nullable=True)
    error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    response_preview: Mapped[str | None] = mapped_column(Text, nullable=True)
    usage_metadata: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
