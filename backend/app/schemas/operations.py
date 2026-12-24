"""Pydantic schemas for tasks, automations, settings, privacy, security, devices, and excel."""

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field

TaskStatus = Literal["pending", "in_progress", "scheduled", "completed", "cancelled"]
TaskPriority = Literal["low", "medium", "high"]


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=240)
    description: str = ""
    status: TaskStatus = "pending"
    priority: TaskPriority = "medium"
    due_at: datetime | None = None
    scheduled_for: datetime | None = None


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=240)
    description: str | None = None
    status: TaskStatus | None = None
    priority: TaskPriority | None = None
    due_at: datetime | None = None
    scheduled_for: datetime | None = None


class TaskOut(BaseModel):
    id: str
    title: str
    description: str
    status: str
    priority: str
    due_at: datetime | None = None
    scheduled_for: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class AutomationCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str = ""
    trigger_type: Literal["schedule", "provider_error", "task_due", "manual"]
    trigger_config: dict = Field(default_factory=dict)
    action_type: Literal["notify", "summarize_tasks", "health_check", "export_report"]
    action_config: dict = Field(default_factory=dict)
    requires_authorization: bool = True


class AutomationUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = None
    is_authorized: bool | None = None
    is_enabled: bool | None = None
    trigger_config: dict | None = None
    action_config: dict | None = None


class AutomationOut(BaseModel):
    id: str
    name: str
    description: str
    trigger_type: str
    trigger_config: dict
    action_type: str
    action_config: dict
    requires_authorization: bool
    is_authorized: bool
    is_enabled: bool
    last_run_at: datetime | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class AutomationLogOut(BaseModel):
    id: str
    automation_id: str
    status: str
    started_at: datetime
    finished_at: datetime | None = None
    summary: str
    error_details: str | None = None

    model_config = {"from_attributes": True}


class AppSettingsUpdate(BaseModel):
    ai_enabled: bool | None = None
    theme: Literal["dark", "light"] | None = None
    language: str | None = None
    default_provider_id: str | None = None
    default_credential_id: str | None = None
    default_model_id: str | None = None
    fallback_provider_id: str | None = None
    fallback_credential_id: str | None = None
    fallback_model_id: str | None = None
    system_instructions: str | None = None
    temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    max_output_tokens: int | None = Field(default=None, ge=64, le=200000)
    context_turns: int | None = Field(default=None, ge=1, le=100)
    stream_responses: bool | None = None
    markdown_formatting: bool | None = None
    concise_mode: bool | None = None
    chat_retention_days: int | None = Field(default=None, ge=1, le=3650)
    finished_task_retention_days: int | None = Field(default=None, ge=1, le=3650)
    notification_prefs: dict | None = None
    sync_prefs: dict | None = None
    full_name: str | None = None
    timezone: str | None = None


class DeviceUpdate(BaseModel):
    device_name: str | None = Field(default=None, min_length=1, max_length=160)
    device_settings: dict | None = None


class ConsentUpdate(BaseModel):
    permission_key: str = Field(min_length=1, max_length=64)
    granted: bool
    notes: str | None = None


class SelectiveDeleteRequest(BaseModel):
    delete_conversations: bool = False
    delete_finished_tasks: bool = False
    delete_test_logs: bool = False


class AccountDeletionRequest(BaseModel):
    confirmation_phrase: str


class ExcelConfirmImportRequest(BaseModel):
    token: str
