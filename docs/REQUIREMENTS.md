# Requirements Specification

> **Status:** Baseline requirements captured in Phase 0. Implementation status is tracked in [FEATURE_STATUS.md](./FEATURE_STATUS.md).

## 1. Functional Requirements

### FR-01: Authentication & Session Management
- Registration, login, logout, email verification, password recovery, MFA enrollment/verification, user profile management, protected frontend routes, and JWT-verified backend sessions via Supabase Auth.

### FR-02: Main Dashboard
- Display AI active/paused state, active provider and model, provider connection status, conversation count, task summary, measurable usage metrics, recent activity, system health, and recent provider test logs using live database/backend data once integrated.

### FR-03: AI Provider Management
- Support Google Gemini, OpenAI, Anthropic Claude, Groq, and Custom OpenAI-compatible HTTP endpoints.
- Add, edit, test, enable/disable, remove providers; configure default and fallback provider; record last tested timestamp, connection status, and sanitized error summary.

### FR-04: API Key Management
- Add, update, replace, validate, mask, enable/disable, and delete provider API keys.
- Encrypt keys server-side using AES-256-GCM with an external master key (`CREDENTIALS_ENCRYPTION_MASTER_KEY`).

### FR-05: AI Model Manager
- Dynamically fetch models from provider APIs where supported; support safe manual model entry where providers lack a standard list endpoint.
- Support enabling/disabling models, setting active/default/fallback models, inspecting model metadata/capabilities, and running model-level connection tests.

### FR-06: AI Configuration
- Global AI enable/pause toggle, system instructions, temperature, max output tokens, context window settings, response preferences, default/fallback provider & model, save and reset actions, and provider-specific parameter validation.

### FR-07: Complete AI Chat Interface
- Sidebar conversation list with search, date grouping, new chat, rename, clear, and delete.
- Main chat workspace with provider/model selectors, generation settings drawer, timestamps, loading/thinking state, error + retry, copy response, regenerate response, markdown + syntax-highlighted code blocks with copy button, and streaming responses where supported.
- All chat requests must route through FastAPI, authenticate the user, verify provider ownership, decrypt credentials server-side, call the real provider, and persist messages per retention rules.

### FR-08: AI Provider Playground / API Testing Center
- Dedicated testing workspace to add/select a credential, run a real provider validation request, discover models, select a model, send a custom test prompt, inspect real response, HTTP/provider status, measurable latency (ms), sanitized error category (invalid key, unauthorized, rate limit, insufficient quota, model not found, unavailable, network error, unsupported operation), and record last successful test.

### FR-09: Chat Management
- Conversation search, rename, delete, clear history, details view, date grouping, configurable data retention, and optional export.

### FR-10: Task Management
- Create, edit, delete, schedule, cancel, and complete tasks; status filters; due dates; task history; strict separation of pending vs. finished tasks; configurable finished-task retention; no unsafe/arbitrary OS command execution.

### FR-11: Automation Management
- Create automation rules with triggers, authorized actions, scheduling, enable/pause toggle, execution logs, failure details, and safe retry. Explicit user authorization required for sensitive actions; no unrestricted shell execution.

### FR-12: System & Account Settings
- Profile, account, password/security, dark/light theme, language preference, default provider/model, AI behavior, notifications, data retention, and synchronization preferences.

### FR-13: Device Management (Website Preparation Only)
- Database schema and UI structure for device records, status, authorization status, last sync timestamp, device revocation, and device-specific settings—explicitly labeled as a future capability without connecting Flutter.

### FR-14: Privacy & Security Center
- Privacy Center: policy explanation, consent records, data access, data export, retention settings, selective deletion, and account deletion workflow.
- Security Center: MFA setup, login history, active sessions & revocation, audit logs, credential overview, security events, and overall account security status.

### FR-15: Notification Center & Analytics
- Notification Center: provider alerts, API key errors, task/automation alerts, security alerts, system notices, preferences, read/unread state.
- Analytics: conversation/message counts, provider/model usage, task stats, test/error history, and measurable latency. Clearly distinguish provider-reported usage from local counts; never fabricate token/cost numbers.

### FR-16: Excel Center (OpenPyXL)
- Export task records, permitted conversations, reports, and supported settings.
- Import supported configuration workbooks with structural validation, clear row/column error reporting, and explicit user confirmation before applying changes.
- Strictly exclude secrets (API keys, passwords, tokens, encryption keys, database credentials).

## 2. Non-Functional Requirements

- **Security:** Supabase JWT verification on every protected FastAPI endpoint; PostgreSQL Row Level Security (RLS); strict CORS; rate limiting; parameterized queries; AES-256-GCM credential encryption; secret-free logs and errors.
- **UI/UX:** Deep dark purple / neon violet theme + clean light theme; responsive across desktop, tablet, and mobile; accessible loading, empty, and error states; no fake success toasts.
- **Local Execution:** Independently startable frontend and backend on Windows 11 with PowerShell instructions; no deployment scripts required.
