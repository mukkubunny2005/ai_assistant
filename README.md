# AI Controller — Master Project Blueprint Implementation

Privacy-first Personal AI Assistant platform built with **Flutter / Dart** (mobile app), **React 19 + TypeScript + Vite + Tailwind v4** (16-section Single-Super-Admin console + workspace), **FastAPI / Python** (backend API), and **PostgreSQL / Supabase** (database migrations `001`–`007` with strict RLS and SQLite test support).

> **Project Root:** `E:\ai_assist_web`  
> **Primary Blueprint:** `AI Controller — Master Project Blueprint` (Version 1.0, 29 December 2026)

## Repository Structure

```text
E:\ai_assist_web\
├── flutter_app/       # Flutter mobile app (Home, Chat, Tools, Agents, Profile + Neon Purple assets)
├── frontend/          # React 19 + TypeScript + Vite Admin Console (all 16 blueprint sections + Dark/Light mode)
├── backend/           # FastAPI backend + migrations 001–007 + TOTP MFA + privacy tests
├── docs/              # Full documentation suite + BLUEPRINT_CHECKLIST.md
├── scripts/           # Local setup & migration utility scripts
└── README.md
```

## Key Security & Privacy Controls
- **Single Super Admin (`admin_account` singleton CHECK constraint)** — No public Admin signup, no Add Admin, no multi-admin role management.
- **RFC 6238 TOTP MFA** (`backend/app/core/totp.py` + `admin_mfa` encrypted at rest via AES-256-GCM; enforced automatically in production via `ADMIN_MFA_REQUIRED` / `APP_ENV=production`).
- **Strict Admin Privacy Boundary** — Admin APIs never expose private chats, memories, OTPs, card numbers, or personal filenames/paths/URLs/contents. `files.py` records opaque `size_band` and `mime_category` only. `admin_command_service.py` uses aggregate `COUNT(*)` only.
- **Local Consent-Based Mobile Agents** — Dormant when idle; explicit user consent and genuine Android OS permissions required; immediate Stop & resource release.
- **Correlation IDs & Redacted Logs** — Every request carries `X-Correlation-ID`.

## Quick Commands (Windows PowerShell)

### Backend (FastAPI + Pytest)
```powershell
cd E:\ai_assist_web\backend
.\.venv\Scripts\python.exe -m pytest -v
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000
```

### React Admin Website
```powershell
cd E:\ai_assist_web\frontend
npm.cmd run build
npm.cmd run lint
npm.cmd test
npm.cmd run dev
```

### Flutter Mobile App
```powershell
cd E:\ai_assist_web\flutter_app
flutter analyze
flutter test
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8000/api/v1
```

## Key Documentation
- [Blueprint Checklist (110 Mobile Screens + 16 Admin Sections)](./docs/BLUEPRINT_CHECKLIST.md)
- [System Architecture](./docs/SYSTEM_ARCHITECTURE.md)
- [Database Schema](./docs/DATABASE_SCHEMA.md)
- [API Documentation](./docs/API_DOCUMENTATION.md)
- [Security](./docs/SECURITY.md)
- [Feature Status](./docs/FEATURE_STATUS.md)
- [Local Run Guide](./docs/LOCAL_RUN_GUIDE.md)
