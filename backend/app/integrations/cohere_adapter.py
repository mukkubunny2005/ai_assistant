"""Cohere v2 REST API adapter (supports /v1/models discovery and /v2/chat)."""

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
)

COHERE_MODELS_URL = "https://api.cohere.com/v1/models"
COHERE_CHAT_URL = "https://api.cohere.com/v2/chat"


class CohereAdapter(BaseAIProviderAdapter):
    """Official Cohere REST API adapter."""

    provider_type = "cohere"
    supports_discovery = True

    def _headers(self, api_key: str) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }

    def _build_messages(self, payload: ChatRequestPayload) -> list[dict[str, str]]:
        msgs: list[dict[str, str]] = []
        if payload.system_instructions:
            msgs.append({"role": "system", "content": payload.system_instructions})
        msgs.extend(payload.messages)
        return msgs

    async def test_connection(
        self, api_key: str, model_identifier: str | None = None
    ) -> ProviderTestResult:
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                if model_identifier:
                    resp = await client.post(
                        COHERE_CHAT_URL,
                        headers=self._headers(api_key),
                        json={
                            "model": model_identifier,
                            "messages": [{"role": "user", "content": "hello"}],
                            "max_tokens": 32,
                            "temperature": 0,
                        },
                    )
                    latency = int((time.perf_counter() - started) * 1000)
                    if resp.is_success:
                        data = resp.json()
                        blocks = data.get("message", {}).get("content", [])
                        text = "".join(str(b.get("text", "")) for b in blocks if isinstance(b, dict)).strip()
                        return ProviderTestResult(
                            success=True,
                            latency_ms=latency,
                            status_code=resp.status_code,
                            summary=f"Connected — replied to 'hello': {text[:80]}" if text else "Connected (empty reply received).",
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

                resp = await client.get(COHERE_MODELS_URL, headers=self._headers(api_key))
                latency = int((time.perf_counter() - started) * 1000)
                if resp.is_success:
                    count = len(resp.json().get("models", []))
                    return ProviderTestResult(
                        success=True,
                        latency_ms=latency,
                        status_code=resp.status_code,
                        summary=f"Connected to Cohere ({count} models listed).",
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
            return ProviderTestResult(
                success=False, latency_ms=latency, error_category=cat, summary=msg
            )

    async def list_models(self, api_key: str) -> ModelDiscoveryResult:
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.get(COHERE_MODELS_URL, headers=self._headers(api_key))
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
            models: list[DiscoveredModelInfo] = []
            for item in resp.json().get("models", []):
                name = item.get("name")
                if not name:
                    continue
                endpoints = item.get("endpoints") or []
                if endpoints and "chat" not in endpoints:
                    continue
                models.append(
                    DiscoveredModelInfo(
                        model_identifier=str(name),
                        display_name=str(name),
                        capabilities=["chat", "streaming", "tools"],
                        context_window=int(item.get("context_length") or 128000),
                        max_output_limit=4096,
                    )
                )
            return ModelDiscoveryResult(
                success=True,
                supports_discovery=True,
                models=models,
                latency_ms=latency,
                summary=f"Discovered {len(models)} Cohere chat models.",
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

    async def generate_chat(
        self, api_key: str, payload: ChatRequestPayload
    ) -> ChatCompletionResult:
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                resp = await client.post(
                    COHERE_CHAT_URL,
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
            blocks = data.get("message", {}).get("content", [])
            text = "".join(str(b.get("text", "")) for b in blocks if isinstance(b, dict))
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

    async def stream_chat(
        self, api_key: str, payload: ChatRequestPayload
    ) -> AsyncIterator[str]:
        async with httpx.AsyncClient(timeout=90.0) as client:
            async with client.stream(
                "POST",
                COHERE_CHAT_URL,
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
                    raw = line[5:].strip()
                    if not raw or raw == "[DONE]":
                        continue
                    try:
                        evt = json.loads(raw)
                        if evt.get("type") == "content-delta":
                            text = evt.get("delta", {}).get("message", {}).get("content", {}).get("text")
                            if text:
                                yield str(text)
                    except json.JSONDecodeError:
                        continue
