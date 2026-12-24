# AI Controller – Web Control Center: Project Overview

> **Current Phase:** Phase 0 – Project Inspection and Planning (Completed)  
> **Project Root:** `E:\ai_assist_web` (active workspace chosen over non-existent `E:\ai_controller_web`; existing `frontend/` preserved)

## 1. Vision and Purpose

**AI Controller – Web Control Center** is a standalone, local-first full-stack web platform for centrally managing multiple AI providers, encrypted API credentials, AI models, real-time AI chat conversations, tasks, automations, analytics, privacy/security controls, and Excel import/export workflows.

The web application operates completely independently of the separate Flutter projects (`E:\aictrl` and `E:\ai_assist`) and does not modify any existing Flutter application or external backend repository. Device management tables and UI scaffolding are prepared in the web platform for future integration only.

## 2. Core Capabilities (Target Architecture)

| Area | Planned Capability | Current Status (Phase 0) |
| --- | --- | --- |
| Authentication | Supabase Auth (register, login, logout, email verification, password recovery, MFA, protected routes) | Planned (Phase 1 & 3) |
| Dashboard | Real-time status of AI, active provider/model, conversations, tasks, health, recent provider tests | Planned (Phase 1 & 7) |
| AI Providers | Adapters for Google Gemini, OpenAI, Anthropic Claude, Groq, and Custom OpenAI-compatible APIs | Planned (Phase 5) |
| API Key Security | Server-side AES-256-GCM encryption, masked display, never returned or stored in browser storage | Planned (Phase 4 & 5) |
| AI Model Manager | Dynamic discovery where supported + safe manual model registration, active/default/fallback selection | Planned (Phase 5) |
| AI Chat Interface | Multi-conversation ChatGPT-style interface with markdown/code rendering, streaming, retry, regenerate | Planned (Phase 1 & 6) |
| Provider Playground | Dedicated testing center for live credential validation, latency measurement, and safe error reporting | Planned (Phase 5) |
| Tasks & Automations | Pending vs. finished tasks, scheduled/authorized automation rules, execution & failure logs | Planned (Phase 7) |
| Privacy & Security Center | Consent records, data retention/deletion, MFA, active sessions, audit logs, RLS enforcement | Planned (Phase 3, 4 & 7) |
| Analytics & Notifications | Real usage counts, latency/test/error metrics (no fabricated token/cost metrics), alert center | Planned (Phase 7) |
| Excel Center | OpenPyXL import/export for tasks, permitted chats, reports, and safe settings (secrets strictly excluded) | Planned (Phase 8) |
| Device Management Prep | Database schema and UI placeholder marked as future capability (no Flutter connection) | Planned (Phase 3 & 7) |

## 3. Observed Environment Baseline (Phase 0)

- **Operating System:** Windows 11
- **Project Root:** `E:\ai_assist_web`
- **Frontend Directory:** `E:\ai_assist_web\frontend` (React `19.3.1`, Vite `8.4.2`, TypeScript `~7.0.2`, Oxlint `^1.94.0`)
- **Node.js:** `v26.15.0` (at `D:\Program Files\nodejs\`)
- **npm:** `11.21.3` (PowerShell note: run via `npm.cmd` when script execution policy restricts `npm.ps1`)
- **Git:** `2.56.1.windows.2`
- **Python:** Not yet installed in the environment (required starting Phase 2 for FastAPI backend)

## 4. Non-Goals & Strict Constraints

- No modification to `E:\aictrl`, `E:\ai_assist`, or any existing GitHub backend repository.
- No cloud deployment, domain setup, or production release.
- No hardcoded secrets, no plaintext API keys returned to frontend, and no fake AI/provider responses.
