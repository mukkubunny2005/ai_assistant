"""Anthropic Claude Messages API adapter."""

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

ANTHROPIC_BASE_URL = "https://api.anthropic.com/v1"


class AnthropicAdapter(BaseAIProviderAdapter):
    """Adapter for Anthropic Claude Messages API."""

    provider_type = "anthropic"
    supports_discovery = True
    supports_vision = True

    def _headers(self, api_key: str) -> dict[str, str]:
        return {
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
        }

    def _build_body(self, payload: ChatRequestPayload, stream: bool = False) -> dict:
        messages = []
        for index, message in enumerate(payload.messages):
            if message["role"] not in {"user", "assistant"}:
                continue
            content: str | list[dict] = message["content"]
            if message["role"] == "user" and index == len(payload.messages) - 1 and payload.images:
                content = [{"type": "text", "text": message["content"]}]
                content.extend(
                    {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": image["mime_type"],
                            "data": image["data_b64"],
                        },
                    }
                    for image in payload.images
                )
            messages.append({"role": message["role"], "content": content})
        body: dict = {
            "model": payload.model_identifier,
            "messages": messages,
            "max_tokens": payload.max_output_tokens,
            "temperature": payload.temperature,
            "stream": stream,
        }
        if payload.system_instructions:
            body["system"] = payload.system_instructions
        return body

    async def test_connection(self, api_key: str, model_identifier: str | None = None) -> ProviderTestResult:
        started = time.perf_counter()
        target_model = model_identifier or "claude-3-5-haiku-latest"
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                if model_identifier:
                    resp = await client.post(
                        f"{ANTHROPIC_BASE_URL}/messages",
                        headers=self._headers(api_key),
                        json={
                            "model": target_model,
                            "max_tokens": 12,
                            "messages": [{"role": "user", "content": "Reply with OK"}],
                        },
                    )
                    latency = int((time.perf_counter() - started) * 1000)
                    if resp.is_success:
                        blocks = resp.json().get("content", [])
                        text = blocks[0].get("text", "") if blocks else ""
                        return ProviderTestResult(
                            success=True,
                            latency_ms=latency,
                            status_code=resp.status_code,
                            summary="Anthropic live prompt verification succeeded.",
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

                resp = await client.get(f"{ANTHROPIC_BASE_URL}/models", headers=self._headers(api_key))
                latency = int((time.perf_counter() - started) * 1000)
                if resp.is_success:
                    count = len(resp.json().get("data", []))
                    return ProviderTestResult(
                        success=True,
                        latency_ms=latency,
                        status_code=resp.status_code,
                        summary=f"Connected to Anthropic ({count} models listed).",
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
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.get(f"{ANTHROPIC_BASE_URL}/models", headers=self._headers(api_key))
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
            models = [
                DiscoveredModelInfo(
                    model_identifier=str(item.get("id")),
                    display_name=str(item.get("display_name") or item.get("id")),
                    capabilities=["chat", "streaming", "vision", "tools"],
                    context_window=200000,
                    max_output_limit=8192,
                )
                for item in resp.json().get("data", [])
                if item.get("id")
            ]
            return ModelDiscoveryResult(
                success=True,
                supports_discovery=True,
                models=models,
                latency_ms=latency,
                summary=f"Discovered {len(models)} Anthropic models.",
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
                    f"{ANTHROPIC_BASE_URL}/messages",
                    headers=self._headers(api_key),
                    json=self._build_body(payload, stream=False),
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
            blocks = data.get("content", [])
            text = "".join(str(b.get("text", "")) for b in blocks if b.get("type") == "text")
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
                f"{ANTHROPIC_BASE_URL}/messages",
                headers=self._headers(api_key),
                json=self._build_body(payload, stream=True),
            ) as resp:
                if not resp.is_success:
                    body = (await resp.aread()).decode("utf-8", errors="replace")
                    _cat, msg = classify_http_error(resp.status_code, body)
                    raise RuntimeError(msg)
                async for line in resp.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    raw = line[5:].strip()
                    if not raw:
                        continue
                    try:
                        evt = json.loads(raw)
                        if evt.get("type") == "content_block_delta":
                            delta = evt.get("delta", {}).get("text")
                            if delta:
                                yield str(delta)
                    except json.JSONDecodeError:
                        continue
