# AI Controller – Web Control Center (Backend)

FastAPI backend providing `/api/v1/` REST & SSE endpoints, Supabase JWT authentication, AES-256-GCM credential encryption, modular AI provider adapters, tasks/automations, governance, and OpenPyXL Excel import/export.

## Structure

- `app/main.py` — FastAPI entry point, strict CORS, exception handlers
- `app/core/` — `config.py`, `crypto.py` (AES-256-GCM), `security.py` (Supabase JWT), `rate_limit.py`, `logging.py`, `errors.py`
- `app/db/session.py` — SQLAlchemy engine (supports Supabase PostgreSQL and local SQLite fallback when placeholder DB password is kept)
- `app/models/entities.py` — ORM models for all 16 tables
- `app/schemas/` — Pydantic v2 schemas (`ai.py`, `chat.py`, `operations.py`)
- `app/integrations/` — `GeminiAdapter`, `AnthropicAdapter`, `OpenAICompatibleAdapter` (OpenAI, Groq, Custom), `registry.py`
- `app/services/` — `provider_service.py`, `chat_service.py`, `excel_service.py`, `audit_service.py`
- `app/api/v1/` — `health.py`, `providers.py`, `chat.py`, `operations.py`, `governance.py`, `router.py`
- `migrations/` — `001_initial_schema.sql` & `002_rls_policies.sql`
- `tests/` — Pytest suite (`test_security_and_crypto.py`, `test_providers_models_and_chat.py`, `test_operations_governance_and_excel.py`)

## Setup & Test Commands (PowerShell)

```powershell
cd E:\ai_assist_web\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest -v
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```
