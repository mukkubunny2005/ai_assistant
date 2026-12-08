"""Pydantic v2 request/response schemas for the Personal AI Assistant backend."""

from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

TaskStatus = Literal["Pending", "Finished"]
ChatSender = Literal["user", "assistant"]


class TaskCreate(BaseModel):
    """Payload to create a new task in the OneDrive `Tasks` worksheet."""

    title: str = Field(..., min_length=1, max_length=500, description="Task title")
    due_datetime: str = Field(
        default="",
        max_length=100,
        description="Due date/time string (e.g. ISO 8601 or formatted schedule)",
    )
    status: TaskStatus = Field(
        default="Pending",
        description="Initial task status (`Pending` or `Finished`)",
    )
    task_id: str | None = Field(
        default=None,
        max_length=100,
        description="Optional client-provided task ID; UUID is generated if omitted",
    )
    created_at: str | None = Field(
        default=None,
        max_length=100,
        description="Optional ISO 8601 creation timestamp; UTC now is used if omitted",
    )

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Task title cannot be empty or whitespace.")
        return cleaned

    @field_validator("due_datetime")
    @classmethod
    def normalize_due_datetime(cls, value: str) -> str:
        return value.strip()


class TaskUpdate(BaseModel):
    """Partial update payload for `PATCH /tasks/{task_id}`."""

    title: str | None = Field(default=None, max_length=500)
    due_datetime: str | None = Field(default=None, max_length=100)
    status: TaskStatus | None = Field(default=None)

    @field_validator("title")
    @classmethod
    def validate_optional_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Task title cannot be empty or whitespace.")
        return cleaned

    @field_validator("due_datetime")
    @classmethod
    def normalize_optional_due(cls, value: str | None) -> str | None:
        return None if value is None else value.strip()

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> "TaskUpdate":
        if self.title is None and self.due_datetime is None and self.status is None:
            raise ValueError(
                "At least one field (`title`, `due_datetime`, or `status`) must be provided."
            )
        return self


class TaskResponse(BaseModel):
    """Task record mapped from the `Tasks` worksheet."""

    task_id: str
    title: str
    due_datetime: str
    status: TaskStatus
    created_at: str


class DeleteTaskResponse(BaseModel):
    """Response returned when a task row is deleted."""

    deleted: bool = True
    task_id: str


class ChatMessageCreate(BaseModel):
    """Payload to append a chat message to the `ChatHistory` worksheet."""

    sender: ChatSender = Field(
        default="user",
        description="Message author (`user` or `assistant`)",
    )
    message: str = Field(..., min_length=1, max_length=10000)
    message_id: str | None = Field(default=None, max_length=100)
    timestamp: str | None = Field(default=None, max_length=100)

    @field_validator("message")
    @classmethod
    def validate_message(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Chat message cannot be empty or whitespace.")
        return cleaned


class ChatMessageResponse(BaseModel):
    """Chat message record mapped from the `ChatHistory` worksheet."""

    message_id: str
    sender: ChatSender
    message: str
    timestamp: str


class SettingsUpdate(BaseModel):
    """Payload for `PUT /settings` to update profile and preference toggles."""

    user_name: str | None = Field(default=None, max_length=200)
    email: str | None = Field(default=None, max_length=254)
    ai_model: str | None = Field(default=None, max_length=100)
    screen_read: bool | None = Field(default=None)
    dark_theme: bool | None = Field(default=None)

    @field_validator("user_name", "email", "ai_model")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        return None if value is None else value.strip()

    @model_validator(mode="after")
    def require_at_least_one_setting(self) -> "SettingsUpdate":
        if all(
            v is None
            for v in (
                self.user_name,
                self.email,
                self.ai_model,
                self.screen_read,
                self.dark_theme,
            )
        ):
            raise ValueError("At least one setting field must be provided.")
        return self


class SettingsResponse(BaseModel):
    """Settings record mapped from the `Settings` worksheet."""

    user_name: str
    email: str
    ai_model: str
    screen_read: bool
    dark_theme: bool


class HealthResponse(BaseModel):
    """Service health and workbook readiness response."""

    status: Literal["ok", "degraded"]
    auth_mode: str
    share_id: str
    workbook_initialized: bool
    worksheets: list[str] = Field(default_factory=list)
    detail: str | None = None


class ErrorResponse(BaseModel):
    """Consistent error envelope returned for Graph/API failures."""

    detail: str
    error_code: str
    retry_after: int | None = None
