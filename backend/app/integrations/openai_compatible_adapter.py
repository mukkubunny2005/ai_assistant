"""Shared adapter for OpenAI, Groq, and Custom OpenAI-compatible APIs."""

from collections.abc import AsyncIterator
import json
import time
import httpx
from app.integrations.base import (
    BaseAIProviderAdapter,
    ChatCompletionResult,
    ChatRequestPayload,
    DiscoveredModelInfo,
    ModelDiscoveryResult,
    ProviderTestResult,
    classify_exception,
    classify_http_error,
    validate_base_url,
)

DEFAULT_BASE_URLS = {
    "openai": "https://api.openai.com/v1",
    "groq": "https://api.groq.com/openai/v1",
    "deepseek": "https://api.deepseek.com/v1",
    "xai": "https://api.x.ai/v1",
    "mistral": "https://api.mistral.ai/v1",
    "perplexity": "https://api.perplexity.ai",
    "together": "https://api.together.xyz/v1",
    "fireworks": "https://api.fireworks.ai/inference/v1",
    "cerebras": "https://api.cerebras.ai/v1",
    "openrouter": "https://openrouter.ai/api/v1",
}

_NO_DISCOVERY_PROVIDERS = {"perplexity"}


class OpenAICompatibleAdapter(BaseAIProviderAdapter):
    """Parameterizable adapter for OpenAI-compatible provider APIs."""

    def __init__(self, provider_type: str, base_url: str | None = None) -> None:
        self.provider_type = provider_type
        resolved = validate_base_url(base_url) or DEFAULT_BASE_URLS.get(provider_type)
        if not resolved:
            raise ValueError(f"Provider '{provider_type}' requires a valid base_url.")
        self.base_url = resolved.rstrip("/")
        self.supports_discovery = provider_type not in _NO_DISCOVERY_PROVIDERS
        self.supports_vision = True

    def _headers(self, api_key: str) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }

    def _build_messages(self, payload: ChatRequestPayload) -> list[dict]:
        msgs: list[dict] = []
        if payload.system_instructions:
            msgs.append({"role": "system", "content": payload.system_instructions})
        for index, message in enumerate(payload.messages):
            content: str | list[dict] = message["content"]
            if message["role"] == "user" and index == len(payload.messages) - 1 and payload.images:
                content = [{"type": "text", "text": message["content"]}]
                content.extend(
                    {
                        "type": "image_url",
                        "image_url": {
                            "url": f"data:{image['mime_type']};base64,{image['data_b64']}"
                        },
                    }
                    for image in payload.images
                )
            msgs.append({"role": message["role"], "content": content})
        return msgs

    async def test_connection(self, api_key: str, model_identifier: str | None = None) -> ProviderTestResult:
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                if model_identifier:
                    resp = await client.post(
                        f"{self.base_url}/chat/completions",
                        headers=self._headers(api_key),
                        json={
                            "model": model_identifier,
                            "messages": [{"role": "user", "content": "Reply with OK"}],
                            "max_tokens": 8,
                            "temperature": 0,
                        },
                    )
                    latency = int((time.perf_counter() - started) * 1000)
                    if resp.is_success:
                        data = resp.json()
                        text = data.get("choices", [{}])[0].get("message", {}).get("content", "")
                        return ProviderTestResult(
                            success=True,
                            latency_ms=latency,
                            status_code=resp.status_code,
                            summary="Live prompt verification succeeded.",
                            response_preview=text[:200],
                        )
                    cat, msg = classify_http_error(resp.status_code, resp.text)
                    return ProviderTestResult(
                        success=False,
                        latency_ms=latency,
                        status_code=resp.status_code,
                        error_category=cat,
                        summary=msg,
                    )

                if not self.supports_discovery:
                    # Providers like Perplexity lack GET /models; verify via minimal /chat/completions.
                    probe_model = model_identifier or "sonar"
                    resp = await client.post(
                        f"{self.base_url}/chat/completions",
                        headers=self._headers(api_key),
                        json={
                            "model": probe_model,
                            "messages": [{"role": "user", "content": "OK"}],
                            "max_tokens": 4,
                            "temperature": 0,
                        },
                    )
                    latency = int((time.perf_counter() - started) * 1000)
                    if resp.is_success:
                        return ProviderTestResult(
                            success=True,
                            latency_ms=latency,
                            status_code=resp.status_code,
                            summary=f"Connected to {self.provider_type} ({probe_model}).",
                        )
                    cat, msg = classify_http_error(resp.status_code, resp.text)
                    return ProviderTestResult(
                        success=False,
                        latency_ms=latency,
                        status_code=resp.status_code,
                        error_category=cat,
                        summary=msg,
                    )

                resp = await client.get(f"{self.base_url}/models", headers=self._headers(api_key))
                latency = int((time.perf_counter() - started) * 1000)
                if resp.is_success:
                    payload = resp.json()
                    raw_items = payload if isinstance(payload, list) else payload.get("data", [])
                    count = len(raw_items) if isinstance(raw_items, list) else 0
                    return ProviderTestResult(
                        success=True,
                        latency_ms=latency,
                        status_code=resp.status_code,
                        summary=f"Connected successfully ({count} models listed).",
                    )
                cat, msg = classify_http_error(resp.status_code, resp.text)
                return ProviderTestResult(
                    success=False,
                    latency_ms=latency,
                    status_code=resp.status_code,
                    error_category=cat,
                    summary=msg,
                )
        except Exception as exc:
            latency = int((time.perf_counter() - started) * 1000)
            cat, msg = classify_exception(exc)
            return ProviderTestResult(success=False, latency_ms=latency, error_category=cat, summary=msg)

    async def list_models(self, api_key: str) -> ModelDiscoveryResult:
        if not self.supports_discovery:
            return ModelDiscoveryResult(
                success=False,
                supports_discovery=False,
                latency_ms=0,
                error_category="unsupported_operation",
                summary=(
                    f"{self.provider_type} does not expose a model discovery endpoint. "
                    "Add models manually in Model Manager."
                ),
            )
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.get(f"{self.base_url}/models", headers=self._headers(api_key))
            latency = int((time.perf_counter() - started) * 1000)
            if not resp.is_success:
                cat, msg = classify_http_error(resp.status_code, resp.text)
                return ModelDiscoveryResult(
                    success=False,
                    supports_discovery=True,
                    latency_ms=latency,
                    error_category=cat,
                    summary=msg,
                )
            raw_payload = resp.json()
            items = raw_payload if isinstance(raw_payload, list) else raw_payload.get("data", [])
            models: list[DiscoveredModelInfo] = []
            for item in items:
                if not isinstance(item, dict) or not item.get("id"):
                    continue
                model_id = str(item.get("id"))
                display = str(item.get("display_name") or item.get("name") or model_id)
                ctx = int(item.get("context_length") or item.get("context_window") or 32768)
                normalized_id = model_id.lower()
                capabilities = ["chat", "streaming"]
                if (
                    "vision" in normalized_id
                    or "llava" in normalized_id
                    or "pixtral" in normalized_id
                    or (
                        self.provider_type == "openai"
                        and any(token in normalized_id for token in ("gpt-4o", "gpt-4.1", "gpt-4.5", "o1", "o3", "o4"))
                    )
                ):
                    capabilities.append("vision")
                models.append(
                    DiscoveredModelInfo(
                        model_identifier=model_id,
                        display_name=display,
                        capabilities=capabilities,
                        context_window=ctx,
                    )
                )
            return ModelDiscoveryResult(
                success=True,
                supports_discovery=True,
                models=models,
                latency_ms=latency,
                summary=f"Discovered {len(models)} models from {self.provider_type}.",
            )
        except Exception as exc:
            latency = int((time.perf_counter() - started) * 1000)
            cat, msg = classify_exception(exc)
            return ModelDiscoveryResult(
                success=False,
                supports_discovery=True,
                latency_ms=latency,
                error_category=cat,
                summary=msg,
            )

    async def generate_chat(self, api_key: str, payload: ChatRequestPayload) -> ChatCompletionResult:
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                resp = await client.post(
                    f"{self.base_url}/chat/completions",
                    headers=self._headers(api_key),
                    json={
                        "model": payload.model_identifier,
                        "messages": self._build_messages(payload),
                        "temperature": payload.temperature,
                        "max_tokens": payload.max_output_tokens,
                    },
                )
            latency = int((time.perf_counter() - started) * 1000)
            if not resp.is_success:
                cat, msg = classify_http_error(resp.status_code, resp.text)
                return ChatCompletionResult(
                    success=False,
                    content="",
                    latency_ms=latency,
                    error_category=cat,
                    error_summary=msg,
                )
            data = resp.json()
            text = data.get("choices", [{}])[0].get("message", {}).get("content", "")
            usage = data.get("usage")
            return ChatCompletionResult(
                success=True,
                content=text,
                latency_ms=latency,
                usage_metadata=usage if isinstance(usage, dict) else None,
                usage_source="provider_reported" if isinstance(usage, dict) else "unavailable",
            )
        except Exception as exc:
            latency = int((time.perf_counter() - started) * 1000)
            cat, msg = classify_exception(exc)
            return ChatCompletionResult(
                success=False,
                content="",
                latency_ms=latency,
                error_category=cat,
                error_summary=msg,
            )

    async def stream_chat(self, api_key: str, payload: ChatRequestPayload) -> AsyncIterator[str]:
        async with httpx.AsyncClient(timeout=90.0) as client:
            async with client.stream(
                "POST",
                f"{self.base_url}/chat/completions",
                headers=self._headers(api_key),
                json={
                    "model": payload.model_identifier,
                    "messages": self._build_messages(payload),
                    "temperature": payload.temperature,
                    "max_tokens": payload.max_output_tokens,
                    "stream": True,
                },
            ) as resp:
                if not resp.is_success:
                    body = (await resp.aread()).decode("utf-8", errors="replace")
                    _cat, msg = classify_http_error(resp.status_code, body)
                    raise RuntimeError(msg)
                async for line in resp.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    chunk_raw = line[5:].strip()
                    if chunk_raw == "[DONE]":
                        break
                    try:
                        parsed = json.loads(chunk_raw)
                        delta = parsed.get("choices", [{}])[0].get("delta", {}).get("content")
                        if delta:
                            yield str(delta)
                    except json.JSONDecodeError:
                        continue
