# Local Run Guide (Windows 11)

## 1. Frontend (`E:\ai_assist_web\frontend`)

```powershell
# Copy env template and fill VITE_SUPABASE_ANON_KEY from your Supabase dashboard
Copy-Item E:\ai_assist_web\frontend\.env.example E:\ai_assist_web\frontend\.env

cd E:\ai_assist_web\frontend
npm.cmd run build
npm.cmd run lint
npm.cmd test
npm.cmd run dev
```

*(Note: If `node` is missing in an older shell, prepend `D:\Program Files\nodejs` to `$env:Path`. Use `npm.cmd` in PowerShell if execution policy blocks `npm.ps1`.)*

## 2. Backend (`E:\ai_assist_web\backend`)

1. Ensure **Python 3.11 or 3.12** is installed (`python --version`).
2. Create and activate the virtual environment and install pinned dependencies:
   ```powershell
   cd E:\ai_assist_web\backend
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```
3. Configure `backend/.env` and `frontend/.env` (or run `powershell -ExecutionPolicy Bypass -File E:\ai_assist_web\scripts\setup_local.ps1` to copy templates and auto-generate `CREDENTIALS_ENCRYPTION_MASTER_KEY`):
   ```powershell
   Copy-Item .env.example .env
   # Generate a 32-byte base64 master key for AES-256-GCM:
   python -c "import os, base64; print(base64.b64encode(os.urandom(32)).decode())"
   ```
   In `backend/.env`, set:
   - `CREDENTIALS_ENCRYPTION_MASTER_KEY=<generated key>`
   - `SUPABASE_ANON_KEY=<your anon key>`
   - `SUPABASE_SERVICE_ROLE_KEY=<your service role key>`
   - `SUPABASE_JWT_SECRET=<your JWT secret>`
   - `DATABASE_URL=postgresql://postgres:[YOUR-DATABASE-PASSWORD]@db.zhqbyriokafxtbpyvway.supabase.co:5432/postgres` (replace `[YOUR-DATABASE-PASSWORD]` with your real DB password)

4. Run SQL migrations in Supabase SQL Editor (or via `E:\ai_assist_web\backend\.venv\Scripts\python.exe E:\ai_assist_web\scripts\apply_migrations.py`):
   - `backend/migrations/001_initial_schema.sql`
   - `backend/migrations/002_rls_policies.sql`

5. Run all automated verification checks:
   ```powershell
   powershell -ExecutionPolicy Bypass -File E:\ai_assist_web\scripts\verify_all.ps1
   ```

5. Run backend tests & start FastAPI server:
   ```powershell
   cd E:\ai_assist_web\backend
   .\.venv\Scripts\Activate.ps1
   pytest -v
   uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
   ```
