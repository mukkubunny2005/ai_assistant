"""Provider catalog and adapter factory registry supporting 14+ official & custom providers."""

from app.core.errors import AppError
from app.integrations.anthropic_adapter import AnthropicAdapter
from app.integrations.base import BaseAIProviderAdapter
from app.integrations.cohere_adapter import CohereAdapter
from app.integrations.gemini_adapter import GeminiAdapter
from app.integrations.openai_compatible_adapter import (
    DEFAULT_BASE_URLS,
    OpenAICompatibleAdapter,
)

PROVIDER_CATALOG: list[dict] = [
    {
        "provider_type": "gemini",
        "label": "Google Gemini",
        "default_base_url": "https://generativelanguage.googleapis.com/v1beta",
        "supports_discovery": True,
        "requires_base_url": False,
        "auth_header": "x-goog-api-key",
    },
    {
        "provider_type": "openai",
        "label": "OpenAI",
        "default_base_url": "https://api.openai.com/v1",
        "supports_discovery": True,
        "requires_base_url": False,
        "auth_header": "Bearer",
    },
    {
        "provider_type": "anthropic",
        "label": "Anthropic Claude",
        "default_base_url": "https://api.anthropic.com/v1",
        "supports_discovery": True,
        "requires_base_url": False,
        "auth_header": "x-api-key",
    },
    {
        "provider_type": "groq",
        "label": "Groq",
        "default_base_url": "https://api.groq.com/openai/v1",
        "supports_discovery": True,
        "requires_base_url": False,
        "auth_header": "Bearer",
    },
    {
        "provider_type": "deepseek",
        "label": "DeepSeek",
        "default_base_url": "https://api.deepseek.com/v1",
        "supports_discovery": True,
        "requires_base_url": False,
        "auth_header": "Bearer",
    },
    {
        "provider_type": "xai",
        "label": "xAI",
        "default_base_url": "https://api.x.ai/v1",
        "supports_discovery": True,
        "requires_base_url": False,
        "auth_header": "Bearer",
    },
    {
        "provider_type": "mistral",
        "label": "Mistral",
        "default_base_url": "https://api.mistral.ai/v1",
        "supports_discovery": True,
        "requires_base_url": False,
        "auth_header": "Bearer",
    },
    {
        "provider_type": "cohere",
        "label": "Cohere",
        "default_base_url": "https://api.cohere.com/v2",
        "supports_discovery": True,
        "requires_base_url": False,
        "auth_header": "Bearer",
    },
    {
        "provider_type": "perplexity",
        "label": "Perplexity",
        "default_base_url": "https://api.perplexity.ai",
        "supports_discovery": False,
        "requires_base_url": False,
        "auth_header": "Bearer",
    },
    {
        "provider_type": "together",
        "label": "Together AI",
        "default_base_url": "https://api.together.xyz/v1",
        "supports_discovery": True,
        "requires_base_url": False,
        "auth_header": "Bearer",
    },
    {
        "provider_type": "fireworks",
        "label": "Fireworks AI",
        "default_base_url": "https://api.fireworks.ai/inference/v1",
        "supports_discovery": True,
        "requires_base_url": False,
        "auth_header": "Bearer",
    },
    {
        "provider_type": "cerebras",
        "label": "Cerebras",
        "default_base_url": "https://api.cerebras.ai/v1",
        "supports_discovery": True,
        "requires_base_url": False,
        "auth_header": "Bearer",
    },
    {
        "provider_type": "openrouter",
        "label": "OpenRouter",
        "default_base_url": "https://openrouter.ai/api/v1",
        "supports_discovery": True,
        "requires_base_url": False,
        "auth_header": "Bearer",
    },
    {
        "provider_type": "custom",
        "label": "Custom OpenAI-Compatible Provider",
        "default_base_url": None,
        "supports_discovery": True,
        "requires_base_url": True,
        "auth_header": "Bearer",
    },
]

_CATALOG_MAP = {entry["provider_type"]: entry for entry in PROVIDER_CATALOG}


def provider_supports_discovery(provider_type: str) -> bool:
    entry = _CATALOG_MAP.get(provider_type.strip().lower())
    return bool(entry["supports_discovery"]) if entry else True


def get_provider_adapter(provider_type: str, base_url: str | None = None) -> BaseAIProviderAdapter:
    """Return the modular adapter instance for built-in or future OpenAI-compatible providers."""
    normalized = provider_type.strip().lower()
    if normalized == "gemini":
        return GeminiAdapter()
    if normalized == "anthropic":
        return AnthropicAdapter()
    if normalized == "cohere" and not base_url:
        return CohereAdapter()
    if normalized in DEFAULT_BASE_URLS or normalized == "custom":
        return OpenAICompatibleAdapter(provider_type=normalized, base_url=base_url)
    if base_url:
        # Allows administrators to register future OpenAI-compatible providers without backend deploys.
        return OpenAICompatibleAdapter(provider_type=normalized, base_url=base_url)
    raise AppError(
        "UNSUPPORTED_PROVIDER",
        f"Provider type '{provider_type}' requires a valid base_url.",
        status_code=422,
    )
