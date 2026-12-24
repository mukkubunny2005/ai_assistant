# Known Issues & Environment Notes

> **Updated:** 2026-12-16

## Environment & Setup Notes

1. **PowerShell Script Execution Policy for `npm.ps1`:**
   - Running `npm` directly in PowerShell fails with `PSSecurityException` (`running scripts is disabled on this system`) on `D:\Program Files\nodejs\npm.ps1`.
   - **Workaround:** Use `npm.cmd` (e.g., `npm.cmd run dev`, `npm.cmd run build`, `npm.cmd run lint`, `npm.cmd test`) or run in `cmd.exe`.
2. **Current Session PATH Refresh:**
   - `D:\Program Files\nodejs\` is registered in the Windows Machine `Path`; if an older shell session does not resolve `node`, refresh `$env:Path` from Machine/User environment variables.
3. **Database & Auth Secrets Pending User `.env` Configuration:**
   - `backend/.env` and `frontend/.env` are intentionally not committed or created with real passwords.
   - Until you create `backend/.env` and replace `[YOUR-DATABASE-PASSWORD]` in `DATABASE_URL`, the backend safely uses `local_sqlite_fallback.db` and `/api/v1/health/ready` reports `"supabase_configured": false`.
4. **Target Directory Alignment:**
   - `E:\ai_controller_web` did not exist; per user confirmation, the project lives in `E:\ai_assist_web` alongside the pre-initialized `frontend/`.
