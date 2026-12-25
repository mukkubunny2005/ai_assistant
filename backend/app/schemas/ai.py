"""Pydantic schemas for AI providers, multi-key credentials, discovery, models, and playground."""

from datetime import datetime
from pydantic import BaseModel, Field

ProviderType = str


class ProviderCreate(BaseModel):
    provider_type: str = Field(min_length=2, max_length=64, pattern="^[a-z0-9_-]+$")
    display_name: str = Field(min_length=1, max_length=120)
    base_url: str | None = None
    is_enabled: bool = True


class ProviderUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=120)
    base_url: str | None = None
    is_enabled: bool | None = None


class ProviderOut(BaseModel):
    id: str
    provider_type: str
    display_name: str
    base_url: str | None = None
    is_enabled: bool
    is_default: bool
    is_fallback: bool
    is_global_admin_managed: bool = False
    allowed_plan_slugs: list[str] = Field(default_factory=lambda: ["free", "pro", "premium"])
    connection_status: str
    last_tested_at: datetime | None = None
    last_error_summary: str | None = None
    supports_model_discovery: bool

    model_config = {"from_attributes": True}


class CredentialCreate(BaseModel):
    provider_id: str
    label: str = Field(default="Primary API Key", min_length=1, max_length=120)
    api_key: str = Field(min_length=8, max_length=512)


class CredentialUpdate(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=120)
    api_key: str | None = Field(default=None, min_length=8, max_length=512)
    is_enabled: bool | None = None


class CredentialOut(BaseModel):
    """Masked credential response — NEVER exposes encrypted_key, nonce, or plaintext."""

    id: str
    provider_id: str
    label: str
    key_prefix: str
    key_last4: str
    is_enabled: bool
    validation_status: str
    last_validated_at: datetime | None = None
    last_used_at: datetime | None = None
    last_error_summary: str | None = None
    usage_count: int = 0
    created_at: datetime | None = None

    model_config = {"from_attributes": True}


class DiscoverModelsRequest(BaseModel):
    credential_id: str | None = None
    enable_discovered: bool = False


class ManualModelCreate(BaseModel):
    provider_id: str
    credential_id: str | None = None
    model_identifier: str = Field(min_length=1, max_length=160)
    display_name: str = Field(min_length=1, max_length=160)
    capabilities: list[str] = Field(default_factory=lambda: ["chat"])
    context_window: int = Field(default=32768, ge=1024, le=10000000)
    max_output_limit: int = Field(default=8192, ge=64, le=1000000)
    is_enabled: bool = True
    notes: str | None = None


class ModelUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=160)
    is_enabled: bool | None = None
    is_default: bool | None = None
    is_fallback: bool | None = None
    notes: str | None = None


class ModelOut(BaseModel):
    id: str
    provider_id: str
    is_global_admin_managed: bool = False
    model_identifier: str
    display_name: str
    source: str
    capabilities: list[str]
    allowed_plan_slugs: list[str] = Field(default_factory=lambda: ["free", "pro", "premium"])
    context_window: int
    max_output_limit: int
    is_enabled: bool
    is_default: bool
    is_fallback: bool
    discovered_by_credential_id: str | None = None
    last_discovered_at: datetime | None = None
    last_tested_at: datetime | None = None
    last_error_summary: str | None = None
    accessible_credential_ids: list[str] = Field(default_factory=list)
    notes: str | None = None

    model_config = {"from_attributes": True}


class PlaygroundConnectionRequest(BaseModel):
    provider_id: str
    credential_id: str | None = None
    model_identifier: str | None = None


class PlaygroundPromptRequest(BaseModel):
    provider_id: str
    credential_id: str | None = None
    model_identifier: str = Field(min_length=1, max_length=160)
    prompt: str = Field(min_length=1, max_length=8000)


class ProviderTestLogOut(BaseModel):
    id: str
    provider_id: str | None = None
    credential_id: str | None = None
    model_identifier: str | None = None
    test_type: str
    status: str
    latency_ms: int | None = None
    error_category: str | None = None
    error_summary: str | None = None
    response_preview: str | None = None
    usage_metadata: dict | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class PlaygroundSessionCreate(BaseModel):
    title: str = Field(default="Playground Test Session", min_length=1, max_length=200)
    provider_id: str
    credential_id: str
    model_id: str


class PlaygroundChatSendRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=8000)
    provider_id: str | None = None
    credential_id: str | None = None
    model_id: str | None = None
    temperature: float = Field(default=0.3, ge=0.0, le=2.0)
    max_output_tokens: int = Field(default=1024, ge=64, le=16384)


class PlaygroundSessionOut(BaseModel):
    id: str
    title: str
    provider_id: str | None = None
    credential_id: str | None = None
    model_id: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class PlaygroundMessageOut(BaseModel):
    id: str
    session_id: str
    role: str
    content: str
    provider_id: str | None = None
    credential_id: str | None = None
    model_identifier: str | None = None
    status: str
    latency_ms: int | None = None
    usage_metadata: dict | None = None
    usage_source: str
    error_category: str | None = None
    error_message: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}
