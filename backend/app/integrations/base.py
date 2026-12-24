"""Base contracts, dataclasses, URL validation, and error normalization for AI providers."""

from abc import ABC, abstractmethod
import asyncio
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass, field
from urllib.parse import urlparse
import httpx
from app.core.errors import AppError
from app.core.logging import redact_secrets


@dataclass(frozen=True)
class ProviderTestResult:
    success: bool
    latency_ms: int
    status_code: int | None = None
    error_category: str | None = None
    summary: str = ""
    response_preview: str | None = None


@dataclass(frozen=True)
class DiscoveredModelInfo:
    model_identifier: str
    display_name: str
    capabilities: list[str] = field(default_factory=lambda: ["chat", "streaming"])
    context_window: int = 32768
    max_output_limit: int = 8192


@dataclass(frozen=True)
class ModelDiscoveryResult:
    success: bool
    supports_discovery: bool
    models: list[DiscoveredModelInfo] = field(default_factory=list)
    latency_ms: int = 0
    error_category: str | None = None
    summary: str = ""


@dataclass(frozen=True)
class ChatRequestPayload:
    model_identifier: str
    messages: list[dict[str, str]]
    system_instructions: str | None = None
    temperature: float = 0.4
    max_output_tokens: int = 2048
    # Optional base64 image inputs for providers/models with vision capability.
    images: list[dict[str, str]] = field(default_factory=list)


@dataclass(frozen=True)
class ChatCompletionResult:
    success: bool
    content: str
    latency_ms: int
    usage_metadata: dict | None = None
    usage_source: str = "unavailable"
    error_category: str | None = None
    error_summary: str | None = None


def validate_base_url(base_url: str | None) -> str | None:
    """Validate optional custom OpenAI-compatible base URL."""
    if base_url is None:
        return None
    cleaned = base_url.strip().rstrip("/")
    if not cleaned:
        return None
    parsed = urlparse(cleaned)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise AppError(
            "INVALID_BASE_URL",
            "Custom provider base_url must be a valid http:// or https:// URL.",
            status_code=422,
        )
    return cleaned


def classify_http_error(status_code: int, raw_body: str) -> tuple[str, str]:
    """Map upstream HTTP errors to safe standardized categories without exposing secrets."""
    lowered = raw_body.lower()
    if status_code == 401:
        if any(
            phrase in lowered
            for phrase in ("invalid_api_key", "invalid api key", "incorrect api key", "api_key_invalid", "api key not valid")
        ) or ("invalid" in lowered and "key" in lowered):
            return "invalid_api_key", "Provider rejected the API key as invalid."
        return "unauthorized", "Provider rejected authorization for this credential."
    if status_code == 403:
        return "unauthorized", "Credential lacks permission for the requested resource."
    if status_code == 404:
        return "model_not_found", "Requested model or endpoint was not found at provider."
    if status_code == 429:
        if "quota" in lowered or "insufficient_quota" in lowered or "billing" in lowered:
            return "insufficient_quota", "Provider reported insufficient quota or billing limit."
        return "rate_limit", "Provider rate limit reached. Try again shortly."
    if status_code in {500, 502, 503, 504}:
        return "provider_unavailable", f"Provider service temporarily unavailable (HTTP {status_code})."
    if status_code == 400 and ("api key" in lowered or "api_key" in lowered):
        return "invalid_api_key", "Provider rejected the API key."
    snippet = redact_secrets(raw_body.strip())[:240]
    return "provider_unavailable", f"Provider returned HTTP {status_code}: {snippet or 'Unknown error'}"


def classify_exception(exc: Exception) -> tuple[str, str]:
    """Classify transport exceptions safely."""
    if isinstance(exc, httpx.TimeoutException):
        return "network_error", "Request to AI provider timed out."
    if isinstance(exc, httpx.RequestError):
        return "network_error", f"Network error connecting to AI provider: {redact_secrets(str(exc))[:160]}"
    return "provider_unavailable", redact_secrets(str(exc))[:200]


async def call_with_transient_retry(
    operation: Callable[[], Awaitable[ChatCompletionResult]],
    *,
    max_retries: int = 1,
) -> ChatCompletionResult:
    """Retry transient provider 5xx/network errors once without retrying auth or quota errors."""
    attempt = 0
    while True:
        result = await operation()
        if result.success or attempt >= max_retries:
            return result
        if result.error_category not in {"provider_unavailable", "network_error"}:
            return result
        attempt += 1
        await asyncio.sleep(0.25 * attempt)


class BaseAIProviderAdapter(ABC):
    """Unified interface for all supported AI providers."""

    provider_type: str
    supports_discovery: bool = True
    supports_vision: bool = False

    @abstractmethod
    async def test_connection(self, api_key: str, model_identifier: str | None = None) -> ProviderTestResult:
        """Execute a real authenticated upstream check."""

    @abstractmethod
    async def list_models(self, api_key: str) -> ModelDiscoveryResult:
        """Discover available models if supported by the provider."""

    @abstractmethod
    async def generate_chat(self, api_key: str, payload: ChatRequestPayload) -> ChatCompletionResult:
        """Execute a non-streaming chat completion."""

    @abstractmethod
    async def stream_chat(self, api_key: str, payload: ChatRequestPayload) -> AsyncIterator[str]:
        """Yield text delta chunks from streaming upstream API."""
