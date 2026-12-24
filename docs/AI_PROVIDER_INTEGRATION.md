# AI Provider Integration Guide

> **Status:** Adapter design specified in Phase 0. Implemented in **Phase 5 (AI Provider and Model Management)**.

## 1. Supported Providers

1. **Google Gemini** (`gemini`)
2. **OpenAI** (`openai`)
3. **Anthropic Claude** (`anthropic`)
4. **Groq** (`groq`)
5. **Custom OpenAI-Compatible APIs** (`custom`) — configurable `base_url` with SSRF/URL validation

## 2. Modular Adapter Contract

Every adapter in `backend/app/integrations/` implements a shared base interface:

- `test_connection(api_key, base_url=None) -> ProviderTestResult`
  - Executes a lightweight real authenticated request (e.g., models list or minimal validation call).
  - Never marks a provider connected without a real upstream `2xx` verification.
- `list_models(api_key, base_url=None) -> ModelDiscoveryResult`
  - Queries provider model discovery endpoint when supported.
  - Returns `supports_discovery: false` cleanly where unsupported so the UI offers manual model entry.
- `generate_chat(request, api_key) -> ChatCompletionResult`
  - Maps normalized parameters (`messages`, `model`, `system_instructions`, `temperature`, `max_output_tokens`) and validates provider-specific limits.
- `stream_chat(request, api_key) -> AsyncIterator[ChatStreamChunk]`
  - Streams incremental text chunks over SSE where supported, falling back cleanly when streaming is disabled or unsupported.
- `normalize_error(exc) -> SanitizedProviderError`
  - Maps HTTP/SDK errors into standardized categories:
    - `invalid_api_key`
    - `unauthorized`
    - `rate_limit`
    - `insufficient_quota`
    - `model_not_found`
    - `provider_unavailable`
    - `network_error`
    - `unsupported_operation`

## 3. Fallback Behavior

If configured by the user, fallback routing uses the designated fallback provider/model only when explicitly enabled, and records which provider/model actually served the response.
