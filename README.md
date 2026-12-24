# AI Controller – Web Control Center

Standalone full-stack web control center for managing AI providers, AES-256-GCM encrypted API keys, AI models, real-time AI chat, tasks, authorized automations, analytics, privacy/security governance, and OpenPyXL Excel import/export workflows.

> **Project Root:** `E:\ai_assist_web`  
> **Scope Note:** Standalone local web application. Existing Flutter repositories (`E:\aictrl`, `E:\ai_assist`) and external backend repositories are untouched. Deployment is out of scope.

## Repository Structure

```text
E:\ai_assist_web\
├── frontend/          # React 19 + TypeScript + Vite + Tailwind v4 SPA (Verified)
├── backend/           # Modular FastAPI backend + Supabase SQL migrations + Pytest suite
├── docs/              # Full documentation suite (20 documents)
├── scripts/           # Local utility scripts
├── .gitignore         # Root ignore rules (secrets, venv, node_modules, logs)
└── README.md
```

## Quick Commands (Windows 11 PowerShell)

### Frontend (Verified)
```powershell
cd E:\ai_assist_web\frontend
npm.cmd run build
npm.cmd run lint
npm.cmd test
npm.cmd run dev
```

### Backend (Requires Python 3.11 / 3.12)
```powershell
cd E:\ai_assist_web\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest -v
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

## Key Documentation

- [Project Overview](./docs/PROJECT_OVERVIEW.md)
- [System Architecture](./docs/SYSTEM_ARCHITECTURE.md)
- [Database Schema](./docs/DATABASE_SCHEMA.md)
- [API Documentation](./docs/API_DOCUMENTATION.md)
- [Security](./docs/SECURITY.md)
- [Project Roadmap](./docs/PROJECT_ROADMAP.md)
- [Feature Status](./docs/FEATURE_STATUS.md)
- [Local Run Guide](./docs/LOCAL_RUN_GUIDE.md)
