"""Pydantic schemas for conversations and AI chat completions."""

from datetime import datetime
from pydantic import BaseModel, Field


class ConversationCreate(BaseModel):
    title: str = Field(default="New Conversation", min_length=1, max_length=240)
    provider_id: str | None = None
    model_id: str | None = None
    system_instructions_override: str | None = None


class ConversationUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=240)
    provider_id: str | None = None
    model_id: str | None = None
    system_instructions_override: str | None = None
    is_archived: bool | None = None


class ChatMessageOut(BaseModel):
    id: str
    conversation_id: str
    role: str
    content: str
    provider_id: str | None = None
    model_identifier: str | None = None
    status: str
    latency_ms: int | None = None
    usage_metadata: dict | None = None
    usage_source: str
    attachment_ids: list[str] = Field(default_factory=list)
    error_message: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ConversationOut(BaseModel):
    id: str
    title: str
    provider_id: str | None = None
    model_id: str | None = None
    system_instructions_override: str | None = None
    is_archived: bool
    last_message_at: datetime
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ChatCompletionRequest(BaseModel):
    conversation_id: str
    prompt: str = Field(min_length=1, max_length=32000)
    provider_id: str | None = None
    model_id: str | None = None
    temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    max_output_tokens: int | None = Field(default=None, ge=16, le=200000)
    system_instructions: str | None = None
    attachment_ids: list[str] = Field(default_factory=list)


class ChatRegenerateRequest(BaseModel):
    conversation_id: str
    provider_id: str | None = None
    model_id: str | None = None
