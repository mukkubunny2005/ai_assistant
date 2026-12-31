# AI Controller — Master Project Blueprint Implementation Checklist

> **Single Source of Truth:** `AI Controller — Master Project Blueprint` (Version 1.0, 29 December 2026, 18 pages)  
> **Updated:** 2026-12-29  
> **Legend:** `[x]` Implemented & Verified | `[~]` Consolidated / Implemented as Shared Screen Flow | `[!]` External Credential / Hardware / API Quota Limitation Documented

---

## 1. Core Architecture, Privacy & Security
- [x] Flutter Mobile App (`flutter_app/`) — 5 bottom tabs: `Home`, `Chat`, `Tools`, `Agents`, `Profile` (`flutter analyze`: 0 issues; `flutter test`: 6/6 passed)
- [x] React 19 + TypeScript + Vite Admin Website (`frontend/`) — All **16 top-level Admin Console sections** + preserved user workspace routes (`tsc -b && vite build`: green; `oxlint`: 0 errors; `vitest`: 9/9 passed)
- [x] FastAPI Backend (`backend/`) — Modular API v1 + `blueprint_mobile.py` + `blueprint_admin.py` + `X-Correlation-ID` middleware (`pytest -v`: 37/37 passed)
- [x] Database migration [007_blueprint_complete.sql](../backend/migrations/007_blueprint_complete.sql) + ORM models [blueprint_entities.py](../backend/app/models/blueprint_entities.py) (resolves duplicate `model_plan_access` → canonical `plan_model_access`)
- [x] Single Super Admin singleton (`admin_account`, `CHECK (singleton_id = 1)`); no public Admin signup or Add Admin route
- [x] RFC 6238 TOTP MFA (`backend/app/core/totp.py`, `admin_mfa` encrypted via AES-256-GCM; enforced automatically in production or `ADMIN_MFA_REQUIRED=true`)
- [x] Strict Admin privacy boundary verified by automated tests:
  - [x] `admin_command_service.py` uses aggregate `func.count(Conversation.id)` only (never loads raw conversation rows)
  - [x] `files.py` records opaque `size_band` and `mime_category` only (zero raw filenames in `audit_logs`)
  - [x] `file_processing_tasks` stores opaque `ft_*` task refs only (zero filenames, paths, URLs, or contents)
  - [x] `/api/v1/admin/security/privacy-check` passes all checks
- [!] Live Supabase PostgreSQL application of `007_blueprint_complete.sql` & `aictrl_admin_api` / `aictrl_app_api` / `aictrl_worker` roles requires running `scripts/apply_migrations.py` against a live Postgres host with superuser role privileges (not executed automatically against remote production DB).
- [!] Live upstream AI provider keys (Gemini/OpenAI/Anthropic/etc.), live payment gateway credentials (Stripe/Razorpay), FCM push keys, and SMTP credentials require user-supplied environment configuration.
- [!] Physical Android emulator/device runtime testing (real OS permission prompts, Camera Torch, Dialer intent, speech-to-text hardware mic) was not run in this headless shell environment.

---

## 2. Admin Website — 16 Top-Level Sections (Verified in `navigation.ts` & `App.tsx`)
- [x] 01 Dashboard (`/admin`) — `AdminDashboardPage.tsx`
- [x] 02 User Management (`/admin/users`) — `AdminUsersPage.tsx`
- [x] 03 AI Engine (`/admin/providers`, `/admin/ai-engine`) — `AdminProvidersPage.tsx` (includes **Add Model Draft → Test → Enable** workflow)
- [x] 04 Subscription Management (`/admin/subscriptions`) — `AdminSubscriptionsPage.tsx` (with `subscription_plans.jpg`)
- [x] 05 Payments & Billing (`/admin/billing`) — `AdminBillingPage.tsx` (orders, invoices, refund review queue, zero card storage)
- [x] 06 Security & Permissions (`/admin/security`) — `AdminSecurityPage.tsx` (live privacy verifier + agent permission catalogue)
- [x] 07 Tasks & Automation (`/admin/tasks`) — `AdminTasksPage.tsx` (workers, queues, opaque file tasks)
- [x] 08 Analytics & Reports (`/admin/analytics`) — `AdminAnalyticsPage.tsx` (cohort privacy threshold `k ≥ 5` + `ai_assistant_hero.jpg`)
- [x] 09 Notifications (`/admin/notifications`) — `AdminNotificationsPage.tsx` (templates, broadcasts, delivery logs)
- [x] 10 Support Management (`/admin/support`) — `AdminSupportPage.tsx` (tickets, replies, internal notes, status transitions)
- [x] 11 System Settings (`/admin/controls`, `/admin/settings`) — `AdminAppControlsPage.tsx`
- [x] 12 Admin Profile (`/admin/profile`) — `AdminProfilePage.tsx` (Single Super Admin, TOTP enroll/verify, backup codes, session revoke)
- [x] 13 Activity & Audit Logs (`/admin/audit`) — `AdminAuditPage.tsx` (audit trail, security events, sanitized system errors)
- [x] 14 Integrations (`/admin/integrations`) — `AdminIntegrationsPage.tsx` (AES-256-GCM encrypted connectors + signed webhooks)
- [x] 15 Help & Documentation (`/admin/docs`) — `AdminDocsPage.tsx` (runbooks, API notes, release notes, mobile FAQ sync)
- [x] 16 System Health (`/admin/health`) — `AdminHealthPage.tsx` (API/DB latency, workers, incidents, backups)

---

## 3. Mobile Application — 110 Blueprint Screen Coverage
- [x] **A. Launch & Onboarding (01–08):** Splash (`splash_screen.dart`), 4 Onboarding slides with generated illustrations (`onboarding_screen.dart`), Language & Theme selectors, Terms/Privacy Consent API (`POST /consents`), Maintenance/Force Update gates (`SystemStateScreen`)
- [x] **B. Auth & Account Access (09–17):** Create Account, Sign In, Forgot Password (non-enumerating), Server Config, Session Revocation (`SessionsSecurityScreen`), Logout Confirmation dialog; `[~]` Contact Verification OTP/Reset Password/MFA delegate to Supabase Auth identity provider endpoints documented in `blueprint_mobile.py`
- [x] **C. Home & Navigation (18–20):** `HomeScreen` (with `ai_assistant_hero.jpg`), 5-tab `MainShell` (`Home`, `Chat`, `Tools`, `Agents`, `Profile`), `GlobalSearchScreen` (`GET /chat/search` + `/faq`)
- [x] **D. Chat & Model Selection (21–34):** Existing streaming `ChatScreen` + plan-filtered models (`GET /models/available`), model details (`GET /models/{id}`), chat search & user-initiated export APIs, `VoiceAssistantScreen` (with `voice_assistant.jpg`, explicit mic permission & visible recording state)
- [x] **E. AI Tools & File Processing (35–49):** `ToolsHubScreen` (`pdf_analysis.jpg`, `image_analysis.jpg`, `file_analysis.jpg`, `onboarding_tools.jpg`), Consent bottom sheet (`POST /files/tasks`), `FilesScreen` (system picker only, instant delete, retention), `WebResearchScreen`, `DataAnalysisScreen`, `ToolHistoryScreen`, accepted format/size constraint dialog
- [x] **F. Agents & Device Control (50–63):** `AgentsHubScreen` (with `ai_agents_hub.jpg`), `AgentDetailScreen` (purpose, required OS perms, consent dialog, activation, stop/release), `AgentHistoryScreen`, `AgentSettingsScreen` (battery-aware mode & timeouts), plan-restricted state, existing native Kotlin `PhoneControllerScreen`
- [x] **G. Subscription & Payments (64–81):** `SubscriptionScreen` (with `subscription_plans.jpg`), live entitlements, available plans, Checkout Order review (`POST /payments/orders` pending webhook verification), Cancel subscription, Invoices & Refunds display
- [x] **H. Notifications (82–85):** `NotificationsCenterScreen` (inbox, essential vs optional preferences `PATCH /notification-preferences`, Android OS push settings handoff)
- [x] **I. Profile, Privacy & Support (86–101):** `ProfileHubScreen`, `EditProfileScreen`, `SessionsSecurityScreen`, `PrivacyDashboardScreen` (Export My Data & Delete Account request endpoints), `SupportCenterScreen` (tickets + searchable FAQ), About/Licences, Personal Memory
- [x] **J. Reusable System States (102–110):** `SystemStateScreen.offline`, `.maintenance`, `.forceUpdate`, `.permissionDenied`, `.planRestricted`, `.rateLimited`, generic error with correlation ID, `NeonEmptyState` (with `empty_state.jpg`), `NeonSkeletonList`

---

## 4. Original Neon-Purple Image Assets Generated
- **13 newly generated AI illustrations** (plus 3 existing splash PNGs = **16 image files on disk, 0 unused**):
  - `flutter_app/assets/images/`: `ai_assistant_hero.jpg`, `onboarding_chat.jpg`, `onboarding_privacy.jpg`, `onboarding_agents.jpg`, `onboarding_tools.jpg`, `ai_agents_hub.jpg`, `file_analysis.jpg`, `pdf_analysis.jpg`, `image_analysis.jpg`, `voice_assistant.jpg`, `subscription_plans.jpg`, `empty_state.jpg`, plus existing `ai_orbit.png`, `background.png`, `robot.png`.
  - `frontend/src/assets/images/`: `admin_login_hero.jpg`, `ai_assistant_hero.jpg`, `empty_state.jpg`, `file_analysis.jpg`, `subscription_plans.jpg`.
- [!] The remaining 3 optional standalone art slots (`ai_research`, `ai_intelligence`, `ai_tools_hub`) hit an upstream image-generation quota limit (`HTTP 429 ResourceExhausted`, resets ~4h41m). Those 3 cards cleanly reuse existing generated Neon Purple assets (`onboarding_chat.jpg`, `ai_assistant_hero.jpg`, `onboarding_tools.jpg`) so there are **zero broken paths or missing images**.
