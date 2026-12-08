# Personal AI Assistant — FastAPI + OneDrive Excel Backend

Production-ready Python FastAPI backend that stores **Tasks**, **ChatHistory**, and **Settings** directly inside your OneDrive Excel workbook using the Microsoft Graph API (`/shares/{shareId}/driveItem/workbook`).

---

## Workbook Schema (Auto-Created on Startup / First Request)

The service converts your `1drv.ms` sharing link into a URL-safe Graph `shareId` (`u!` prefix + unpadded Base64url encoding) and ensures these 3 worksheets exist:

1. **`Tasks`** — Columns: `task_id`, `title`, `due_datetime`, `status` (`Pending` | `Finished`), `created_at`
2. **`ChatHistory`** — Columns: `message_id`, `sender` (`user` | `assistant`), `message`, `timestamp`
3. **`Settings`** — Columns: `user_name`, `email`, `ai_model`, `screen_read`, `dark_theme`

---

## Step-by-Step Setup Instructions

### 1. Prerequisites
- Python **3.10+** installed (`python --version`)
- A Microsoft Azure App Registration (free in [Azure Portal -> App registrations](https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade))

### 2. Configure Microsoft Entra / Azure App Registration
Because your target workbook URL (`https://1drv.ms/...`) is hosted on OneDrive, create an app registration to obtain Graph API permissions:
1. Go to **Azure Portal -> Microsoft Entra ID -> App registrations -> New registration**.
2. Name: `Personal AI Assistant Backend`.
3. **Supported account types:** Choose **Accounts in any organizational directory and personal Microsoft accounts** (`common` — required for `1drv.ms` personal accounts).
4. Enable **Allow public client flows = Yes** under **Authentication -> Advanced settings** (needed for `get_token.py` device-code login).
5. Under **API permissions -> Add a permission -> Microsoft Graph -> Delegated permissions**, add:
   - `Files.ReadWrite`
   - `User.Read`
   *(For OneDrive for Business / SharePoint app-only access, also add Application permission `Files.ReadWrite.All` or `Sites.ReadWrite.All`, create a Client Secret under **Certificates & secrets**, and grant admin consent.)*
6. Copy the **Application (client) ID** (and **Directory (tenant) ID** if using a single-tenant org account).

### 3. Create Virtual Environment & Install Dependencies
Open a terminal in `backend/`:

```powershell
cd E:\aictrl\backend
python -m venv .venv
.venv\Scripts\Activate.ps1        # On macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
```

### 4. Configure Environment Variables (`.env`)
Copy `.env.example` to `.env`:

```powershell
Copy-Item .env.example .env
```

Edit `.env` and set `AZURE_CLIENT_ID` (keeping `ONEDRIVE_SHARE_URL` set to your Excel link).

- **Option A — Personal OneDrive (`1drv.ms` link, Recommended):**
  Run the included MSAL device-code helper once to sign in and get an auto-refreshing `MS_REFRESH_TOKEN`:
  ```powershell
  python get_token.py
  ```
  Paste the printed `MS_REFRESH_TOKEN=...` into `.env`.

- **Option B — Quick Test with a Temporary Bearer Token:**
  Obtain a delegated Graph token with `Files.ReadWrite` from [Microsoft Graph Explorer](https://developer.microsoft.com/en-us/graph/graph-explorer) and paste it as `MS_GRAPH_ACCESS_TOKEN=...` in `.env`.

- **Option C — Organizational OneDrive / SharePoint (App-Only):**
  Set `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, and `TENANT_ID=<your-tenant-guid>` in `.env`.

### 5. Run the FastAPI Server
```powershell
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

Interactive Swagger UI will be available at:
- **Swagger Docs:** `http://127.0.0.1:8000/docs`
- **Health Check:** `http://127.0.0.1:8000/health?verify_graph=true`

### 6. Run Offline Unit Tests
```powershell
pytest -v
```

---

## API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/tasks` | Fetch all tasks (optional `?status=Pending` or `?status=Finished`) |
| `POST` | `/tasks` | Create a new task row in `Tasks` |
| `PATCH` | `/tasks/{task_id}` | Update title, due datetime, or mark `Finished`/`Pending` |
| `DELETE` | `/tasks/{task_id}` | Delete task row from `Tasks` |
| `GET` | `/chat` | Fetch chat messages from `ChatHistory` (optional `?limit=50`) |
| `POST` | `/chat` | Append a `user` or `assistant` message to `ChatHistory` |
| `GET` | `/settings` | Read user profile & toggles (`ai_model`, `screen_read`, `dark_theme`) |
| `PUT` | `/settings` | Update profile & toggle settings in `Settings` |
| `GET` | `/health` | Service & Graph readiness check |
| `POST` | `/workbook/init` | Manually ensure all 3 worksheets & header rows exist |
