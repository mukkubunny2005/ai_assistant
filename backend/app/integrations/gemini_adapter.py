"""Google Gemini REST API adapter."""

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

GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta"


class GeminiAdapter(BaseAIProviderAdapter):
    """Adapter for Google Gemini REST API using x-goog-api-key header."""

    provider_type = "gemini"
    supports_discovery = True
    supports_vision = True

    def _headers(self, api_key: str) -> dict[str, str]:
        return {
            "x-goog-api-key": api_key,
            "Content-Type": "application/json",
        }

    def _build_body(self, payload: ChatRequestPayload) -> dict:
        contents = []
        for index, msg in enumerate(payload.messages):
            if msg["role"] == "system":
                continue
            parts: list[dict] = [{"text": msg["content"]}]
            if msg["role"] == "user" and index == len(payload.messages) - 1:
                parts.extend(
                    {
                        "inlineData": {
                            "mimeType": image["mime_type"],
                            "data": image["data_b64"],
                        }
                    }
                    for image in payload.images
                )
            contents.append(
                {
                    "role": "model" if msg["role"] == "assistant" else "user",
                    "parts": parts,
                }
            )
        body: dict = {
            "contents": contents,
            "generationConfig": {
                "temperature": payload.temperature,
                "maxOutputTokens": payload.max_output_tokens,
            },
        }
        if payload.system_instructions:
            body["systemInstruction"] = {"parts": [{"text": payload.system_instructions}]}
        return body

    async def test_connection(self, api_key: str, model_identifier: str | None = None) -> ProviderTestResult:
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                if model_identifier:
                    model_path = model_identifier.removeprefix("models/")
                    resp = await client.post(
                        f"{GEMINI_BASE_URL}/models/{model_path}:generateContent",
                        headers=self._headers(api_key),
                        json={
                            "contents": [{"role": "user", "parts": [{"text": "Reply with OK"}]}],
                            "generationConfig": {"maxOutputTokens": 12, "temperature": 0},
                        },
                    )
                    latency = int((time.perf_counter() - started) * 1000)
                    if resp.is_success:
                        data = resp.json()
                        parts = (
                            data.get("candidates", [{}])[0]
                            .get("content", {})
                            .get("parts", [{}])
                        )
                        text = parts[0].get("text", "") if parts else ""
                        return ProviderTestResult(
                            success=True,
                            latency_ms=latency,
                            status_code=resp.status_code,
                            summary="Gemini live prompt verification succeeded.",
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

                resp = await client.get(f"{GEMINI_BASE_URL}/models", headers=self._headers(api_key))
                latency = int((time.perf_counter() - started) * 1000)
                if resp.is_success:
                    count = len(resp.json().get("models", []))
                    return ProviderTestResult(
                        success=True,
                        latency_ms=latency,
                        status_code=resp.status_code,
                        summary=f"Connected to Gemini ({count} models listed).",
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
                resp = await client.get(f"{GEMINI_BASE_URL}/models", headers=self._headers(api_key))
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
                methods = item.get("supportedGenerationMethods", [])
                if "generateContent" not in methods:
                    continue
                identifier = str(item.get("name", "")).removeprefix("models/")
                if not identifier:
                    continue
                models.append(
                    DiscoveredModelInfo(
                        model_identifier=identifier,
                        display_name=str(item.get("displayName") or identifier),
                        capabilities=["chat", "streaming", "vision", "json"],
                        context_window=int(item.get("inputTokenLimit") or 32768),
                        max_output_limit=int(item.get("outputTokenLimit") or 8192),
                    )
                )
            return ModelDiscoveryResult(
                success=True,
                supports_discovery=True,
                models=models,
                latency_ms=latency,
                summary=f"Discovered {len(models)} Gemini generative models.",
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
        model_path = payload.model_identifier.removeprefix("models/")
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                resp = await client.post(
                    f"{GEMINI_BASE_URL}/models/{model_path}:generateContent",
                    headers=self._headers(api_key),
                    json=self._build_body(payload),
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
            parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            text = "".join(str(p.get("text", "")) for p in parts)
            usage = data.get("usageMetadata")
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
        model_path = payload.model_identifier.removeprefix("models/")
        async with httpx.AsyncClient(timeout=90.0) as client:
            async with client.stream(
                "POST",
                f"{GEMINI_BASE_URL}/models/{model_path}:streamGenerateContent?alt=sse",
                headers=self._headers(api_key),
                json=self._build_body(payload),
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
                        data = json.loads(raw)
                        parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                        for part in parts:
                            if part.get("text"):
                                yield str(part["text"])
                    except json.JSONDecodeError:
                        continue
