# Flutter Integration Roadmap (Future Scope Only)

> **Important Constraint:** Do **NOT** connect or modify the existing Flutter projects (`E:\aictrl`, `E:\ai_assist`) or the existing GitHub backend repository during this standalone web project.

## 1. Current Scope (Website Preparation Only)

During Phases 0–10 of **AI Controller – Web Control Center**:
- The web application operates 100% independently.
- **Database Preparation (Phase 3):** The `devices` table and `permissions` table are created with user ownership and RLS policies.
- **UI & API Preparation (Phase 7):** A **Device Management** section in the web control center allows viewing device records, status (`pending` / `authorized` / `revoked`), authorization status, last synchronization timestamp, device-specific settings, and revoking devices—clearly labeled as **Future Capability (Flutter Integration Not Connected)**.

## 2. Planned Future Integration Contract (Post-Phase 10)

When Flutter integration is explicitly approved in a future phase:
1. Both clients will share the same Supabase Auth user identity (`auth.users.id`).
2. Mobile devices will register via an explicit pairing/authorization flow into `devices` without ever downloading provider API keys to the mobile device.
3. All mobile AI requests will proxy through the backend `/api/v1/` API or share synchronized settings/tasks via authenticated Supabase/FastAPI endpoints.
4. Revoking a device from the Web Control Center will immediately invalidate its synchronization capability.
