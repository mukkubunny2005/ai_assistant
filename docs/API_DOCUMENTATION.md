# API Documentation (`/api/v1/`)

> **Status:** API contract planned in Phase 0. Endpoints will be implemented starting in **Phase 2** and integrated across **Phases 3–8**.

## 1. Conventions

- **Base URL (Local):** `http://127.0.0.1:8000/api/v1`
- **Authentication:** `Authorization: Bearer <supabase_access_token>` required on all protected endpoints.
- **Content-Type:** `application/json` (except SSE streaming chat `text/event-stream` and Excel upload/download `multipart/form-data` / `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`).
- **Standard Error Envelope:**
  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Human-readable error description without secrets",
      "details": {}
    }
  }
  ```

## 2. Planned Endpoint Groups

| Group | Prefix | Planned Endpoints | Target Phase |
| --- | --- | --- | --- |
| Health & Meta | `/api/v1/health` | `GET /` (liveness), `GET /ready` (DB connectivity) | Phase 2 |
| Auth & Profile | `/api/v1/auth`, `/api/v1/bootstrap` | `POST /auth/register` (confirmed signup without email verification), `GET /bootstrap` (single-request hydration) | Implemented |
| Dashboard | `/api/v1/dashboard` | `GET /summary` | Implemented |
| Providers | `/api/v1/providers` | `GET /catalog`, `GET /`, `POST /`, `PATCH /{id}`, `DELETE /{id}`, `POST /{id}/test`, `POST /{id}/set-default`, `POST /{id}/set-fallback` | Implemented |
| API Keys | `/api/v1/credentials` | `GET /` (masked only), `POST /`, `PATCH /{id}`, `DELETE /{id}`, `POST /{id}/validate` | Implemented |
| Models | `/api/v1/models` | `GET /` (with `accessible_credential_ids`), `POST /discover/{provider_id}`, `POST /manual`, `PATCH /{id}`, `DELETE /{id}`, `POST /{id}/test` | Implemented |
| AI Config & Settings | `/api/v1/settings` | `GET /`, `PATCH /` (`default_credential_id` & key-model hierarchy validation), `POST /reset` | Implemented |
| Playground | `/api/v1/playground` | `POST /test-connection`, `POST /test-prompt`, `GET /logs`, `GET/POST /sessions`, `GET/POST/DELETE /sessions/{id}/messages`, `DELETE /sessions/{id}` | Implemented |
| Conversations & Chat | `/api/v1/conversations`, `/api/v1/chat` | `GET/POST/PATCH/DELETE /conversations`, `DELETE /conversations/{id}/messages`, `POST /chat/completions` (supports `attachment_ids`), `POST /chat/stream`, `POST /chat/regenerate` | Implemented |
| File Analysis Center | `/api/v1/files` | `GET /`, `POST /upload`, `GET /{id}`, `POST /{id}/analyze`, `PATCH /{id}/retention`, `POST /purge-expired`, `DELETE /{id}` | Implemented |
| Tasks | `/api/v1/tasks` | `GET /`, `POST /`, `PATCH /{id}`, `POST /{id}/complete`, `POST /{id}/cancel`, `DELETE /{id}` | Implemented |
| Automations | `/api/v1/automations` | `GET /`, `POST /`, `PATCH /{id}`, `DELETE /{id}`, `POST /{id}/toggle`, `POST /{id}/run`, `GET /{id}/logs` | Implemented |
| Devices & Mobile Sync Prep | `/api/v1/devices` | `GET /`, `POST /register`, `POST /{id}/sync`, `PATCH /{id}`, `POST /{id}/revoke` | Implemented |
| Privacy & Security | `/api/v1/privacy`, `/api/v1/security` | `GET /privacy/export`, `POST /privacy/delete-data`, `POST /privacy/delete-account`, `GET /security/audit-logs`, `GET /security/events` | Phase 4 & 7 |
| Notifications | `/api/v1/notifications` | `GET /`, `PATCH /{id}/read`, `POST /read-all` | Phase 7 |
| Analytics | `/api/v1/analytics` | `GET /overview`, `GET /provider-tests`, `GET /errors` | Implemented |
| Excel Center | `/api/v1/excel` | `GET /export/{dataset}`, `POST /import/validate`, `POST /import/confirm` | Implemented |
| Subscriptions & App Config | `/api/v1` | `GET /plans`, `GET /app-config`, `GET /me/entitlements`, `GET /me/subscription`, `POST /payments/checkout`, `POST /payments/webhook` | Implemented |
| Personal AI Memory | `/api/v1/memory` | `GET /`, `POST /` (upsert), `PATCH /{id}`, `DELETE /{id}` | Implemented |
| Admin Control Center | `/api/v1/admin` | `GET /dashboard`, `GET /command-center`, `GET /analytics`, `GET /users`, `GET /users/{id}`, `POST /users/{id}/suspend`, `POST /users/{id}/reactivate`, `POST /users/{id}/subscription`, `GET/POST /plans`, `PATCH /plans/{id}`, `GET /payments`, `POST /payments/{id}/refund`, `GET/POST /providers`, `PATCH /models/{id}`, `GET/PATCH /app-controls`, `POST /notifications/broadcast`, `GET /audit-logs` | Implemented |
