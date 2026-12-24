# Architecture Decision Records (DECISIONS.md)

## ADR-001: Project Root Directory (`E:\ai_assist_web`)
- **Context:** The master prompt referenced `E:\ai_controller_web`, which does not exist on disk, while the active workspace `E:\ai_assist_web` already contained a freshly initialized Vite + React + TypeScript `frontend/` directory.
- **Decision:** Confirmed with the user on 2026-12-11 to use `E:\ai_assist_web` as the project root and preserve the existing `frontend/` scaffold.
- **Consequences:** All documentation, `backend/`, `scripts/`, `.gitignore`, and `.env.example` files reside under `E:\ai_assist_web`, while `E:\aictrl` and `E:\ai_assist` remain completely untouched.

## ADR-002: Modular FastAPI Backend + REST/SSE (`/api/v1/`)
- **Context:** All AI provider calls, API key encryption/decryption, Excel processing, and audit logging must execute server-side without exposing secrets to the browser.
- **Decision:** Use Python + FastAPI with `/api/v1/` REST endpoints and Server-Sent Events (SSE) for chat streaming rather than raw WebSockets, keeping transport simple, stateless, and compatible with standard HTTP auth headers.
- **Consequences:** Clean separation of concerns across `api/`, `core/`, `db/`, `models/`, `schemas/`, `services/`, and `integrations/`.

## ADR-003: Server-Side AES-256-GCM Credential Encryption
- **Context:** Provider API keys must be stored persistently per user while remaining unreadable in database dumps, frontend bundles, browser storage, and logs.
- **Decision:** Encrypt keys server-side with `AES-256-GCM` using per-record 96-bit nonces, AAD bound to `(user_id, provider_id)`, and an environment-supplied `CREDENTIALS_ENCRYPTION_MASTER_KEY`.
- **Consequences:** Keys can be decrypted only by the FastAPI backend process; frontend only receives masked metadata (`key_prefix`, `key_last4`).

## ADR-004: Supabase Auth + PostgreSQL + RLS
- **Context:** Multi-user isolation and secure authentication (email verification, password recovery, MFA) are required.
- **Decision:** Use Supabase Auth for identity and Supabase PostgreSQL with Row Level Security (`auth.uid() = user_id`) on every user-owned table, paired with FastAPI JWT verification.
- **Consequences:** Dual-layer authorization (API layer + DB layer).

## ADR-005: Separate Flutter Integration Scope
- **Context:** Existing Flutter repositories (`E:\aictrl`, `E:\ai_assist`) must not be modified or connected now.
- **Decision:** Prepare `devices` schema and Device Management UI clearly marked as a future capability, with zero runtime dependency on Flutter.
