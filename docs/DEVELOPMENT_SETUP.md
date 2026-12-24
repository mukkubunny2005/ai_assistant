# Development Setup (Windows 11 Local Environment)

> **Updated:** 2026-12-16 with exact verified runtime and package versions.

## 1. Verified Toolchain

| Tool | Status | Exact Verified Version |
| --- | --- | --- |
| OS | Installed | Windows 11 |
| Node.js | Installed | `v26.15.0` (`D:\Program Files\nodejs\node.exe`) |
| npm | Installed | `11.21.3` (use `npm.cmd` in PowerShell) |
| Python | Installed | `3.14.11` (64-bit) |
| Git | Installed | `2.56.1.windows.2` |

## 2. Exact Frontend Package Versions (`E:\ai_assist_web\frontend\package.json`)

- `react`: `^19.3.1`, `react-dom`: `^19.3.1`
- `react-router-dom`: `^7.18.7`
- `lucide-react`: `^1.90.0`
- `tailwindcss`: `^4.3.5`, `@tailwindcss/vite`: `^4.3.5`
- `vite`: `^8.4.0`, `@vitejs/plugin-react`: `^6.3.0`, `typescript`: `~7.0.2`, `oxlint`: `^1.94.0`
- `vitest`: `^5.1.2`, `@testing-library/react`: `^16.3.3`, `@testing-library/jest-dom`: `^8.0.0`, `jsdom`: `^31.2.0`

## 3. Exact Backend Package Versions (`E:\ai_assist_web\backend\.venv`)

Installed and verified in `backend\.venv`:
- `fastapi==0.168.1`, `starlette==1.10.0`, `uvicorn==0.57.0`
- `pydantic==2.14.4`, `pydantic_core==2.50.5`, `pydantic-settings==2.16.4`, `email-validator==2.4.0`
- `SQLAlchemy==2.1.10`, `psycopg==3.3.10`, `psycopg-binary==3.3.10`
- `httpx==0.29.0`, `cryptography==51.0.1`, `PyJWT==2.15.1`
- `openpyxl==3.1.5`, `python-multipart==0.0.34`, `python-dotenv==1.2.4`
- `pytest==9.2.0`, `pytest-asyncio==1.5.0`
