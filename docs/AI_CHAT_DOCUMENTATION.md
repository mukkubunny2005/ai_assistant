# AI Chat Documentation

> **Status:** Chat architecture specified in Phase 0. UI built in **Phase 1** (labeled preview); real FastAPI + provider integration implemented in **Phase 6**.

## 1. Chat Experience Features

- **Conversation Sidebar:** Search conversations, group by date (Today, Yesterday, Last 7 Days, Older), create new chat, rename, clear messages, delete conversation, export permitted thread.
- **Message Workspace:**
  - Provider and model selectors (filtered to enabled providers/models)
  - Per-chat or default system instructions, temperature, and max output tokens drawer
  - Rich Markdown rendering with syntax-highlighted code blocks and one-click code copy
  - Message timestamps, loading/thinking indicator, copy AI response, regenerate response, and retry failed requests
  - Streaming responses (SSE) where supported by the selected provider

## 2. End-to-End Request Flow (Phase 6 Target)

1. User submits prompt in React UI -> `POST /api/v1/chat/completions` (or `/api/v1/chat/stream`) with Bearer JWT.
2. FastAPI validates JWT and checks `conversation_id` / `provider_id` / `model_id` ownership.
3. FastAPI checks global `ai_enabled` setting (blocks cleanly if AI is paused).
4. FastAPI loads and decrypts the active credential for the chosen provider server-side.
5. FastAPI builds context window from persisted `chat_messages` + `system_instructions` and validates provider-specific parameters.
6. Provider adapter dispatches the real API request, measures latency, and captures provider-reported usage (if returned).
7. FastAPI persists user and assistant messages (respecting retention settings) and returns/streams the response.
8. Errors (rate limit, invalid key, network failure) are saved/returned safely with a retry path—never replaced by fake AI text.
