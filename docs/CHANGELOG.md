# Changelog

All notable changes to **AI Controller – Web Control Center** are documented here after each phase.

## [1.4.0] - 2026-12-24 (Complete System Audit, AI File Analysis Center, Advanced Analytics, Latency & Lazy Splitting)
### Added & Fixed
- **Database Migration 005 ([005_files_analytics_mobile.sql](../backend/migrations/005_files_analytics_mobile.sql)):** Applied cleanly to live Supabase PostgreSQL (`db.zhqbyriokafxtbpyvway.supabase.co:5432/postgres`), adding `uploaded_files` & `file_analyses` with strict RLS, extending `usage_logs` (`input_tokens`, `output_tokens`, `estimated_cost_usd`, `cost_source`), `chat_messages.attachment_ids`, and `devices.app_version`.
- **AI File Analysis Center (`/files`, `file_service.py`, `files.py`):** Added validated multi-format uploads (`PDF` via `pypdf>=7.4.2`, `DOCX`, `PPTX`, `XLSX`, `CSV`, `TXT/MD/JSON`, `PNG/JPG/JPEG/WEBP`), AI Q&A/summarization, retention policies, purge, deletion, and Chat attachment integration (`attachment_ids`).
- **Advanced Token & Cost Analytics (`/analytics`, `/api/v1/analytics/overview`, `/api/v1/admin/analytics`):** Added input/output token breakdown, public reference cost estimation solely on reported tokens, model-wise latency/error reports, 30-day trend chart, and user-wise admin analytics.
- **Performance, Retry & Security Hardening:** Added single-request `/api/v1/bootstrap`, `run_parallel_queries`, auth TTL cache + throttled `last_active_at` commits, `AdminRoute` loading guard, `React.lazy` route code splitting, transient `5xx`/network retry (`call_with_transient_retry`), `list_users` N+1 fix, `POST /api/v1/auth/register` direct signup without email verification, and `/devices/register` + `/devices/{id}/sync` mobile sync endpoints.

## [1.3.0] - 2026-12-24 (Complete Interconnected AI Engine & Multi-Key Discovery)
### Added
- **Database Migration 004 ([004_ai_engine_complete.sql](../backend/migrations/004_ai_engine_complete.sql)):** Applied cleanly to live Supabase PostgreSQL (`db.zhqbyriokafxtbpyvway.supabase.co:5432/postgres`), adding `api_key_model_access`, `model_test_sessions`, `model_test_messages`, expanded `ai_providers.provider_type` (`1..64` chars), per-key usage/error columns, and `default_credential_id` / `fallback_credential_id` on `app_settings`.
- **14+ Provider Adapters & Catalog (`app/integrations/`):** Added official `CohereAdapter` (`/v1/models`, `/v2/chat`), expanded `OpenAICompatibleAdapter` (`deepseek`, `xai`, `mistral`, `perplexity`, `together`, `fireworks`, `cerebras`, `openrouter`), added `GET /api/v1/providers/catalog`, and supported future custom providers with `base_url`.
- **Multi-Key Discovery & Playground Service (`provider_service.py`, `playground_service.py`, `providers.py`):** Added per-key validation (`POST /credentials/{id}/validate`), key-scoped `api_key_model_access` tracking, `enable_discovered=False` workflow so discovered models must be explicitly enabled before user chat, persistent Playground test chat sessions (`/playground/sessions`), strict `422` hierarchy validation on `PATCH /settings`, and `DELETE /models/{id}`.
- **Frontend AI Engine & Chat Integration:** Rebuilt `ProvidersPage.tsx`, `ModelsPage.tsx`, `PlaygroundPage.tsx`, `AiConfigPage.tsx`, and updated `ChatPage.tsx` with provider-grouped enabled model selection, default model badge, and disabled-model enforcement.
- **Verification:** Expanded backend suite to 29 passing `pytest` tests and frontend suite to 9 passing `vitest` tests with `tsc -b && vite build` and `oxlint` passing.

## [1.2.0] - 2026-12-18 (System Audit, Subscription Engine, Personal Memory & Admin Control Website)
### Added
- **Database Migration 003 ([003_platform_subscriptions_admin.sql](../backend/migrations/003_platform_subscriptions_admin.sql)):** Added `subscription_plans`, `user_subscriptions`, `trial_history`, `payments`, `feature_permissions`, `user_memory`, `usage_logs`, `global_app_controls`, and `admin_audit_logs`, plus RBAC/privacy extensions to `profiles`, `ai_providers`, and `ai_models` with strict RLS policies.
- **Subscription & Trial Engine (`app/services/subscription_service.py`):** 7-day configurable Free Trial on signup, repeat-trial prevention via `trial_history`, UTC expiry detection with automatic non-destructive Free downgrade, HMAC-SHA256 webhook verification with payment idempotency & refunds, quota checks, and emergency AI stop / maintenance enforcement.
- **Key Rotation Support (`app/core/crypto.py`):** Added `CREDENTIALS_ENCRYPTION_PREVIOUS_KEYS` keyring fallback and `reencrypt_api_key()` while banning startup key auto-generation.
- **User & Admin APIs (`app/api/v1/subscriptions.py`, `admin.py`):** Implemented `/plans`, `/app-config`, `/me/entitlements`, `/me/subscription`, `/payments/checkout`, `/payments/webhook`, `/memory`, and full `/admin/*` endpoints with RBAC (`require_admin`), self-suspension protection, and strict redaction of private user chats & memories.
- **Frontend User & Admin Modules:** Created `SubscriptionPage.tsx`, `MemoryPage.tsx`, and 5 Admin Control Website pages (`AdminDashboardPage`, `AdminUsersPage`, `AdminSubscriptionsPage`, `AdminProvidersPage`, `AdminAppControlsPage`), wired `AppShell.tsx` / `navigation.ts` / `App.tsx`, and removed unused Vite starter files.
- **Tests:** Expanded backend tests to 15 passing tests and frontend Vitest suite to 6 passing tests.

## [1.1.0] - 2026-12-16 (Strict Real-Data Mode & Local Helper Scripts)
### Changed
- Removed `frontend/src/data/demoData.ts` and `DemoBanner` so the frontend displays zero fake/demo records and loads exclusively from FastAPI `/api/v1/*` endpoints.
- Added `frontend/src/data/defaults.ts` (configuration defaults & consent definitions only) and `BackendStatusBanner` to surface real backend/database readiness.
- Enforced real Supabase Auth (including TOTP MFA enrollment/verification in `supabaseAuth.ts` and `SecurityPage.tsx`) with unauthenticated routes redirecting to `/auth`.
- Added local setup, migration, and verification scripts in `scripts/` (`setup_local.ps1`, `apply_migrations.py`, `verify_all.ps1`).

## [1.0.0] - 2026-12-11 (Phases 2–9 Code Implementation & Frontend Integration)
### Added
- **Phase 2 (FastAPI Backend):** Created `backend/requirements.txt`, `app/core/config.py`, `app/core/logging.py` (with secret redaction filter), `app/core/errors.py`, `app/api/v1/health.py`, `app/api/v1/router.py`, and `app/main.py` with strict CORS.
- **Phase 3 (Supabase & Database):** Created PostgreSQL migrations [001_initial_schema.sql](../backend/migrations/001_initial_schema.sql) (16 normalized tables + triggers) and [002_rls_policies.sql](../backend/migrations/002_rls_policies.sql) (Row Level Security on every table), plus SQLAlchemy entities and automatic SQLite local fallback when `DATABASE_URL` retains `[YOUR-DATABASE-PASSWORD]`.
- **Phase 4 (Security):** Implemented AES-256-GCM server-side credential encryption bound to `user_id:provider_id` (`app/core/crypto.py`), Supabase JWT verification (`HS256` & JWKS in `app/core/security.py`), sliding-window rate limiter (`app/core/rate_limit.py`), and audit logging (`app/services/audit_service.py`).
- **Phase 5 (AI Providers & Models):** Implemented modular adapters (`GeminiAdapter`, `AnthropicAdapter`, `OpenAICompatibleAdapter` for OpenAI/Groq/Custom), real connection/model discovery/prompt testing, and manual model registration.
- **Phase 6 (AI Chat):** Implemented `/api/v1/conversations`, `/api/v1/chat/completions`, `/api/v1/chat/stream` (SSE), and `/api/v1/chat/regenerate` with DB persistence and optional fallback routing.
- **Phase 7 (Operations & Governance):** Implemented Dashboard summary, Tasks, explicitly authorized Automations, Notifications, Devices (Future Prep), Settings, Privacy Center (consents, JSON export, selective/account deletion), Security Center, and honest Analytics.
- **Phase 8 (Excel Center):** Implemented OpenPyXL exports (`tasks`, `conversations`, `reports`, `settings`) with formula-injection sanitization and strict secret exclusion, plus validated two-step `.xlsx` imports.
- **Frontend Integration:** Added `supabaseAuth.ts` (REST GoTrue client) and `apiClient.ts` (REST + SSE + Blob downloads) connecting UI modules to `/api/v1/*` when backend & Supabase `.env` are configured.
- **Phase 9 (Tests):** Added `backend/tests/` pytest suite covering security, AES-256-GCM, cross-user isolation, rate limiting, provider/chat flows, tasks/automations, and Excel secret exclusion.

## [0.2.0] - 2026-12-11 (Phase 1 – Complete Frontend UI)
### Added
- Built deep dark purple / neon violet + light theme design system, reusable UI primitives, responsive `AppShell`, and all 16 module UIs in `frontend/src/`.

## [0.1.0] - 2026-12-11 (Phase 0 – Project Inspection and Planning)
### Added
- Created `docs/` documentation suite (20 files), `.gitignore`, `.env.example` templates, and `backend/` directory layout.
