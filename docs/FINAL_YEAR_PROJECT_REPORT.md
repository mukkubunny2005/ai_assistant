# AI Controller — Final Year Capstone Project Report

> **Project Title:** AI Controller — Privacy-First Personal AI Assistant & Single-Super-Admin Platform  
> **Version:** 1.0 (Aligned to Master Project Blueprint, 29 December 2026)  
> **Stack:** Flutter / Dart • React 19 + TypeScript + Vite + Tailwind v4 • FastAPI / Python • PostgreSQL / Supabase

---

## 1. Abstract
**AI Controller** is a privacy-first Personal AI Assistant platform uniting a **Flutter mobile application** for end users, a **dedicated 16-section Single-Super-Admin web console** for platform operations, and a **modular FastAPI backend** connected to PostgreSQL/Supabase. Unlike conventional AI apps where administrators or mobile packages hold unrestricted access to user prompts, personal files, or provider API keys, AI Controller enforces cryptographic key encryption (`AES-256-GCM`), singleton Super Admin access with RFC 6238 TOTP MFA, server-side subscription entitlements, opaque file processing metadata, and local consent-based mobile agents.

---

## 2. Problem Statement & Objectives
1. **Zero Secret Leakage:** Keep all upstream AI provider API keys exclusively on the server, encrypted with AES-256-GCM and masked in every UI/log.
2. **Strict Admin-to-User Privacy Isolation:** Prevent administrators from ever viewing private chat messages, personal memories, filenames, file contents, OTPs, PINs, card data, or phone screens.
3. **Unified Multi-Provider AI Engine:** Support **14 predefined AI providers** plus custom OpenAI-compatible endpoints, with a Draft → Bounded Test → Enable → Plan Mapping workflow.
4. **Consent-Based Local Mobile Agents:** Execute device actions strictly on the Android device via genuine OS permissions and explicit confirmation—no hidden surveillance or remote inspection.
5. **Server-Verified Monetization:** Manage Free/Pro/Premium subscriptions, trial anti-repeat checks, quota enforcement, idempotent payment orders, invoices, refunds, and cryptographically signed webhook verification.

---

## 3. System Architecture

```mermaid
flowchart LR
  Mobile["Flutter Mobile App (Home, Chat, Tools, Agents, Profile)"] -->|"HTTPS + JWT + X-Correlation-ID"| API["FastAPI Backend (/api/v1)"]
  Admin["React 19 Single Super Admin Console (16 Sections)"] -->|"HTTPS + JWT + MFA Policy"| API
  Mobile -->|"Explicit OS Consent"| LocalAgent["Local Android Bridge (Kotlin MethodChannel)"]
  API --> DB["PostgreSQL / Supabase (Migrations 001–007 + RLS)"]
  API --> Crypto["AES-256-GCM Key Vault + TOTP MFA"]
  API --> Providers["14 Predefined AI Providers + Custom"]
  API --> Payments["Signed Payment Webhook Verifier"]
```

---

## 4. Predefined AI Providers (14 Built-In Engines)
Loaded dynamically from `GET /api/v1/providers/catalog` ([registry.py](../backend/app/integrations/registry.py)):
1. Google Gemini (`gemini`)
2. OpenAI (`openai`)
3. Anthropic Claude (`anthropic`)
4. Groq (`groq`)
5. DeepSeek (`deepseek`)
6. xAI (`xai`)
7. Mistral (`mistral`)
8. Cohere (`cohere`)
9. Perplexity (`perplexity` — manual model ID)
10. Together AI (`together`)
11. Fireworks AI (`fireworks`)
12. Cerebras (`cerebras`)
13. OpenRouter (`openrouter`)
14. Custom OpenAI-Compatible (`custom` — user-supplied `base_url`)

---

## 5. Pure 16-Section Super Admin Console (`frontend/`)
Zero public Admin signup (`Register` removed from `/auth`). `/` routes straight to `/admin`:
1. Dashboard (`/admin`) — Hero banner, KPIs, SVG Plan Donut Chart, AI Reliability Bars, Provider Health, Recent Audit
2. User Management (`/admin/users`) — Search/filter/paginate, suspend/reactivate, plan assignment, safe usage logs (private chats redacted)
3. AI Engine (`/admin/providers`) — 14-provider visual catalog, Add Provider, Add Model (Draft → Test → Enable), Plan mapping
4. Subscription Management (`/admin/subscriptions`) — Dynamic Free/Pro/Premium plans, pricing, quotas, expiry policy
5. Payments & Billing (`/admin/billing`) — Gateway orders, invoices, refund review queue (zero card storage)
6. Security & Permissions (`/admin/security`) — Live privacy boundary self-check, MFA policy, agent permission catalogue
7. Tasks & Automation (`/admin/tasks`) — Workers, queues, retries, opaque `ft_*` file task metadata (zero filenames)
8. Analytics & Reports (`/admin/analytics`) — Aggregate usage & latency with minimum cohort privacy (`k ≥ 5`)
9. Notifications (`/admin/notifications`) — Templates, broadcasts, delivery status
10. Support Management (`/admin/support`) — Tickets, replies, internal notes, status workflow
11. System Settings (`/admin/controls`) — Maintenance mode, emergency AI stop, feature flags, config versions
12. Admin Profile (`/admin/profile`) — Singleton `1/1` Super Admin, TOTP MFA enroll/verify, backup codes, session revocation
13. Activity & Audit Logs (`/admin/audit`) — Admin audit trail, security events, sanitized system errors
14. Integrations (`/admin/integrations`) — AES-256-GCM encrypted connectors & signed webhooks
15. Help & Documentation (`/admin/docs`) — Operational runbooks, API notes & mobile FAQ sync
16. System Health (`/admin/health`) — API/DB latency, workers, incidents & backup ledger

---

## 6. Flutter Mobile App (`flutter_app/`)
5-tab bottom navigation (`Home`, `Chat`, `Tools`, `Agents`, `Profile`) + Neon Purple Dark/Light theme + 12 newly generated original AI illustrations + 3 splash PNGs:
- **Launch Flow:** Splash → 4-slide Onboarding → Language & Timestamped Consent (separate analytics opt-in) → Sign In / Create Account / Forgot Password → MainShell
- **Global Search:** Searches only user's own chats and public FAQs
- **Tools Hub:** PDF, Image & Office analysis (consent sheet + system picker), Web Research, Data Analysis, Tool History, Voice Assistant (explicit mic permission + visible indicator)
- **Agents Hub:** Backend agent catalog, purpose/permissions/consent dialog, Stop & release resources, safe activity history, battery-aware settings, native Kotlin `PhoneControllerScreen`
- **Profile Hub:** Edit Profile, Notifications/Preferences, Security/Sessions revoke, Privacy Dashboard (export/delete requests), Subscription (orders, cancel, invoices, refunds), Support Tickets & searchable FAQ

---

## 7. Security & Privacy Matrix (Verified by Tests)
| Threat | Mitigation |
| --- | --- |
| Secret leakage | AES-256-GCM at rest + AAD binding + masked API responses |
| Admin overreach | Singleton `admin_account`, `func.count()` only in command center, opaque `ft_*` file refs, zero filenames in `audit_logs` |
| Broken object authorization | Server-side `user_id` ownership checks + PostgreSQL RLS |
| Admin takeover | Single Super Admin + RFC 6238 TOTP MFA (`aal2`/TOTP enforced in production) |
| Payment forgery/replay | Server-calculated order pricing, `Idempotency-Key`, HMAC-SHA256 webhook verification |
| Hidden device surveillance | Local-only agents, OS permission handoff, explicit confirmation, Stop button |

---

## 8. Quick Viva Q&A Summary
- **Q: Why can't the Admin read user chat history?**  
  A: Privacy-by-design is enforced at API, ORM, and SQL role levels (`aictrl_admin_api`). Admin only sees aggregate counts and sanitized operational metadata (`model_identifier`, `status`, `latency_ms`).
- **Q: How are provider API keys protected?**  
  A: Encrypted server-side with `AES-256-GCM` bound to `(user_id, provider_id)` as AAD, with key rotation support (`CREDENTIALS_ENCRYPTION_PREVIOUS_KEYS`), never sent to Flutter or returned after save.
- **Q: How is Single Super Admin enforced?**  
  A: Both in backend configuration (`single_super_admin_email`) and in PostgreSQL/SQLite via `admin_account.singleton_id PRIMARY KEY CHECK (singleton_id = 1)`.
- **Q: Why are 14 providers predefined without API keys?**  
  A: Predefining adapter metadata (base URLs, auth headers, discovery capability) enables zero-code setup while keeping secrets strictly user/admin-supplied.
- **Q: What happens when a user's Pro plan expires?**  
  A: Backend auto-downgrades to Free preserving all user chats/files/memories; core AI Chat continues while plan-restricted Agents pause automatically.

---

## 9. Deployment Notes & External Prerequisites
1. Apply SQL migrations `001`–`007` to live Supabase PostgreSQL via `scripts/apply_migrations.py`.
2. Configure `.env` keys (`DATABASE_URL`, `SUPABASE_JWT_SECRET`, `CREDENTIALS_ENCRYPTION_MASTER_KEY`, `BOOTSTRAP_ADMIN_EMAIL`, `ADMIN_MFA_REQUIRED=true`, `PAYMENT_WEBHOOK_SECRET`).
3. Supply live AI provider API keys inside Admin → AI Engine (`/admin/providers`).
4. Build Flutter Android APK (`flutter build apk --release --dart-define=API_BASE_URL=https://...`).
5. **Known Environment Notes:** Remote DB migrations, live provider/gateway keys, and physical Android hardware execution require external credentials/devices. Three optional art slots reuse existing generated Neon Purple assets after the upstream image API returned HTTP 429 quota exhaustion (13 new illustrations generated, 0 broken references).
