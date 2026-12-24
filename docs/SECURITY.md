# Security Architecture & Controls

> **Status:** Security requirements and design defined in Phase 0. Backend JWT, encryption, rate limiting, and RLS controls will be implemented and tested in **Phases 3–4 & 9**.

## 1. Threat Model & Core Principles

1. **Never Trust the Frontend:** All authorization, ownership checks, rate limits, and validation happen server-side in FastAPI and PostgreSQL RLS.
2. **Secret Isolation:**
   - Provider API keys are encrypted server-side with **AES-256-GCM** before storage.
   - `CREDENTIALS_ENCRYPTION_MASTER_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, and `DATABASE_URL` live only in backend `.env` (gitignored), never in source code or `frontend/`.
   - Frontend never stores provider API keys in `localStorage`, `sessionStorage`, or React state beyond the transient form input at creation/replacement time.
3. **Authentication & Ownership:**
   - Supabase Auth handles registration, login, email verification, password recovery, and MFA.
   - FastAPI verifies the Supabase JWT (`Authorization: Bearer <token>`) on every protected `/api/v1/*` route and extracts `user_id`.
   - Every database query filters by authenticated `user_id` and verifies ownership; PostgreSQL RLS provides a second enforcement layer.
4. **Sanitized Logging & Errors:**
   - Request/error loggers scrub `Authorization`, `api_key`, `token`, and `secret` fields.
   - Provider error responses are normalized and truncated/redacted before returning to the UI so echoed keys or upstream headers cannot leak.
5. **Network & Input Hardening:**
   - Strict CORS allowlist (`http://localhost:5173`, `http://127.0.0.1:5173` for local dev).
   - Pydantic strict schema validation on all payloads.
   - Rate limiting on auth-adjacent, playground, and chat endpoints.
   - Parameterized SQL queries only (SQLAlchemy / bound parameters).
   - Safe Excel import/export: OpenPyXL cell sanitization (formula-injection awareness) and strict exclusion of all credentials/tokens/secrets.
   - Safe automation/tasks: no arbitrary shell or OS command execution.

## 2. Audit Logging

Sensitive actions recorded to `audit_logs`:
- Credential added, updated, validated, disabled, or deleted
- Provider added, modified, or removed
- Password/MFA/session revocation changes
- Privacy data export or deletion requests
- Excel configuration imports applied
