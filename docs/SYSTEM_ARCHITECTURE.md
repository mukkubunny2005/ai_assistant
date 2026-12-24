# System Architecture

> **Status:** Target architecture designed in Phase 0. Currently only the `frontend/` Vite + React scaffold and `backend/` directory layout exist.

## 1. High-Level Component Architecture

```text
+-------------------------------------------------------------------+
|                     Browser (React + Vite + TS)                   |
|  - Supabase Auth Client (anon key, session JWT in memory/SDK)     |
|  - Design System (Dark/Light Neon-Violet Theme, Responsive)       |
|  - Modules: Chat, Providers, Playground, Models, Tasks,           |
|    Automation, Analytics, Privacy, Security, Excel, Settings      |
+---------------------------------+---------------------------------+
                                  | HTTPS / REST (+ SSE for streaming)
                                  | Authorization: Bearer <Supabase JWT>
                                  v
+-------------------------------------------------------------------+
|                   FastAPI Backend (/api/v1/...)                   |
|  - Auth Middleware / Dependencies (Verify Supabase JWT & User ID) |
|  - Rate Limiter & Strict CORS                                     |
|  - Service Layer: Chat, Providers, Keys, Models, Tasks,           |
|    Automations, Analytics, Notifications, Privacy, Security,      |
|    Excel (OpenPyXL)                                               |
|  - Crypto Utility: AES-256-GCM (Master Key from Environment)      |
|  - Modular Provider Adapters: Gemini, OpenAI, Claude, Groq, Custom|
+---------------+---------------------------------+-----------------+
                | Parameterized SQL / PostgREST   | HTTPS (Server-side
                | (Service Role / DB Connection)  | decrypted API keys)
                v                                 v
+-------------------------------+   +-------------------------------+
|    Supabase (PostgreSQL +     |   |   External AI Provider APIs   |
|    Auth + RLS Policies)       |   |  Gemini / OpenAI / Claude /   |
|  - User-owned tables with RLS |   |  Groq / Custom OpenAI-Compat  |
+-------------------------------+   +-------------------------------+
```

## 2. Directory Structure (`E:\ai_assist_web`)

```text
E:\ai_assist_web\
├── frontend/                   # React + TypeScript + Vite SPA (Initialized)
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/         # Planned (Phase 1): Reusable UI primitives
│   │   ├── layouts/            # Planned (Phase 1): Shell, Sidebar, Topbar
│   │   ├── pages/              # Planned (Phase 1): Route-level pages
│   │   ├── features/           # Planned (Phase 1): Domain modules
│   │   ├── hooks/              # Planned (Phase 1): Custom React hooks
│   │   ├── services/           # Planned (Phase 1-6): Typed API client
│   │   ├── types/              # Planned (Phase 1): Shared TS interfaces
│   │   ├── utils/              # Planned (Phase 1): Formatters & helpers
│   │   └── styles/             # Planned (Phase 1): Theme tokens & CSS
│   ├── .env.example
│   ├── .gitignore
│   ├── package.json
│   └── vite.config.ts
│
├── backend/                    # FastAPI Modular Backend (Skeleton prepared in Phase 0)
│   ├── app/
│   │   ├── api/v1/             # Versioned REST & SSE route handlers
│   │   ├── core/               # Config, security, rate limiting, logging
│   │   ├── db/                 # Database engine, session, Supabase helpers
│   │   ├── models/             # ORM / domain models
│   │   ├── schemas/            # Pydantic request/response schemas
│   │   ├── services/           # Business logic services
│   │   └── integrations/       # AI provider adapters
│   ├── migrations/             # SQL migrations for Supabase PostgreSQL
│   ├── tests/                  # Pytest unit, API, security & RLS tests
│   ├── .env.example
│   └── README.md
│
├── docs/                       # Project documentation (20 required documents)
├── scripts/                    # Local helper scripts (Phase 2+)
├── .gitignore                  # Root repository ignore rules
└── README.md                   # Root project documentation
```

## 3. Key Architectural Principles

1. **Zero Secret Exposure to Browser:** Provider API keys, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL`, and `CREDENTIALS_ENCRYPTION_MASTER_KEY` exist exclusively on the backend.
2. **Adapter Pattern for AI Providers:** All provider integrations implement a common interface (`validate_credentials`, `list_models`, `generate_chat`, `stream_chat`, `map_error`) so adding new providers never leaks vendor-specific logic into routes.
3. **Defense in Depth:** Frontend route guards improve UX; FastAPI JWT verification, ownership checks, and PostgreSQL RLS enforce security boundaries.
4. **Honest Telemetry & States:** Demo/mock data in Phase 1 is explicitly labeled and replaced module-by-module in Phases 5–8. Usage analytics report only observed counts, latency, and provider-returned usage fields.
5. **Independent Local Processes:** Frontend (`vite` dev server) and backend (`uvicorn`) start independently on Windows 11 without requiring Docker or cloud deployment.
