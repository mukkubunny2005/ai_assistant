# Database Schema Design (Supabase PostgreSQL)

> **Status:** Migrations `001`–`005` implemented and applied to Supabase PostgreSQL (`db.zhqbyriokafxtbpyvway.supabase.co`).

## 1. Design Principles

- **Identity Source:** `auth.users` managed by Supabase Auth (`UUID` primary keys).
- **Ownership & Isolation:** Every user-owned table includes `user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE` and Row Level Security (RLS) policies enforcing `auth.uid() = user_id`.
- **Auditability & Integrity:** Standard `created_at TIMESTAMPTZ NOT NULL DEFAULT now()` and `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()` triggers, foreign keys, unique constraints, and performance indexes.
- **No Plaintext Secrets:** `api_credentials` stores only AES-256-GCM ciphertext (`encrypted_key`), nonce/IV (`nonce`), key version (`key_version`), and safe display metadata (`key_prefix`, `key_last4`).

## 2. Planned Tables

| Table | Purpose | Key Columns & Relationships |
| --- | --- | --- |
| `profiles` | User profile & display metadata | `id (PK, FK auth.users)`, `email`, `full_name`, `avatar_url`, `timezone`, `language` |
| `ai_providers` | Configured AI providers per user | `id (PK)`, `user_id`, `provider_type` (14 built-in presets + custom slugs `1..64` chars), `display_name`, `base_url`, `is_enabled`, `is_default`, `is_fallback`, `connection_status`, `last_tested_at`, `last_error_summary` |
| `api_credentials` | Encrypted provider API keys | `id (PK)`, `user_id`, `provider_id (FK ai_providers)`, `label`, `encrypted_key`, `nonce`, `key_version`, `key_prefix`, `key_last4`, `is_enabled`, `validation_status`, `last_validated_at`, `last_used_at`, `last_error_summary`, `usage_count` |
| `ai_models` | Discovered or manually added models | `id (PK)`, `user_id`, `provider_id (FK ai_providers)`, `model_identifier`, `display_name`, `source` (`discovered`\|`manual`), `capabilities (JSONB)`, `context_window`, `is_enabled`, `is_default`, `is_fallback`, `discovered_by_credential_id`, `last_discovered_at`, `last_tested_at`, `last_error_summary` |
| `api_key_model_access` | Per-key model access mapping | `id (PK)`, `user_id`, `provider_id`, `credential_id (FK api_credentials)`, `model_id (FK ai_models)`, `is_accessible`, `last_discovered_at`, `last_error_summary` |
| `model_test_sessions` | Playground test chat threads | `id (PK)`, `user_id`, `title`, `provider_id`, `credential_id`, `model_id` |
| `model_test_messages` | Playground test chat messages | `id (PK)`, `user_id`, `session_id (FK model_test_sessions)`, `role`, `content`, `provider_id`, `credential_id`, `model_identifier`, `status`, `latency_ms`, `usage_metadata (JSONB)`, `usage_source`, `error_category`, `error_message` |
| `model_configs` | Per-model generation defaults | `id (PK)`, `user_id`, `model_id (FK ai_models)`, `temperature`, `max_output_tokens`, `top_p`, `system_instructions`, `extra_params (JSONB)` |
| `app_settings` | User-wide AI & UI preferences | `id (PK)`, `user_id (UNIQUE)`, `ai_enabled`, `theme`, `language`, `default_provider_id`, `default_credential_id`, `default_model_id`, `fallback_provider_id`, `fallback_credential_id`, `fallback_model_id`, `system_instructions`, `temperature`, `max_output_tokens`, `chat_retention_days`, `finished_task_retention_days`, `notification_prefs (JSONB)`, `sync_prefs (JSONB)` |
| `conversations` | Chat threads | `id (PK)`, `user_id`, `title`, `provider_id`, `model_id`, `system_instructions_override`, `is_archived`, `last_message_at` |
| `chat_messages` | Individual messages in threads | `id (PK)`, `user_id`, `conversation_id (FK conversations)`, `role` (`system`\|`user`\|`assistant`), `content`, `provider_id`, `model_identifier`, `status` (`completed`\|`error`\|`streaming`), `latency_ms`, `usage_metadata (JSONB)`, `usage_source` (`provider_reported`\|`unavailable`), `error_message` |
| `tasks` | User tasks (pending & finished) | `id (PK)`, `user_id`, `title`, `description`, `status` (`pending`\|`in_progress`\|`scheduled`\|`completed`\|`cancelled`), `priority`, `due_at`, `scheduled_for`, `completed_at` |
| `automations` | User-defined automation rules | `id (PK)`, `user_id`, `name`, `description`, `trigger_type`, `trigger_config (JSONB)`, `action_type`, `action_config (JSONB)`, `requires_confirmation`, `is_authorized`, `is_enabled`, `last_run_at` |
| `automation_logs` | Automation execution history | `id (PK)`, `user_id`, `automation_id (FK automations)`, `status` (`success`\|`failed`\|`skipped`), `started_at`, `finished_at`, `summary`, `error_details` |
| `devices` | Future device management prep | `id (PK)`, `user_id`, `device_name`, `device_type`, `platform`, `status` (`pending`\|`authorized`\|`revoked`), `last_sync_at`, `device_settings (JSONB)`, `app_version`, `device_token_hash` |
| `uploaded_files` | Private uploaded docs & images | `id (PK)`, `user_id`, `filename`, `file_ext`, `mime_type`, `size_bytes`, `sha256_hash`, `extracted_text`, `summary_preview`, `metadata (JSONB)`, `image_b64`, `retention_days` |
| `file_analyses` | AI Q&A history on uploaded files | `id (PK)`, `user_id`, `file_id (FK uploaded_files)`, `provider_id`, `model_identifier`, `prompt`, `response`, `status`, `latency_ms`, `usage_metadata (JSONB)` |
| `permissions` | Consent & feature permissions | `id (PK)`, `user_id`, `permission_key`, `granted`, `granted_at`, `revoked_at`, `notes` |
| `audit_logs` | Security & sensitive action trail | `id (PK)`, `user_id`, `action`, `resource_type`, `resource_id`, `status`, `ip_address`, `user_agent`, `metadata (JSONB)` |
| `notifications` | User alerts & system notices | `id (PK)`, `user_id`, `category` (`provider`\|`api_key`\|`task`\|`automation`\|`security`\|`system`), `severity`, `title`, `message`, `is_read`, `read_at` |
| `provider_test_logs` | Playground & health test records | `id (PK)`, `user_id`, `provider_id`, `model_identifier`, `test_type` (`connection`\|`model_discovery`\|`prompt`), `status` (`success`\|`failed`), `latency_ms`, `error_category`, `error_summary` |
| `subscription_plans` | Dynamic Free/Pro/Premium plans | `id (PK)`, `slug (UNIQUE)`, `name`, `price_cents`, `billing_period`, `daily_ai_requests_limit`, `monthly_ai_requests_limit`, `max_memories`, `feature_permissions (JSONB)`, `is_active` |
| `user_subscriptions` | Active/trial/downgraded subscriptions | `id (PK)`, `user_id`, `plan_id (FK subscription_plans)`, `status`, `started_at`, `expires_at`, `trial_started_at`, `trial_expires_at`, `auto_downgraded_at`, `assigned_by_admin` |
| `trial_history` | Repeat-trial prevention ledger | `id (PK)`, `user_id`, `email_normalized`, `trial_days`, `started_at`, `expires_at`, `outcome` |
| `payments` | Idempotent billing & refund ledger | `id (PK)`, `user_id`, `plan_id`, `subscription_id`, `external_payment_id (UNIQUE)`, `provider`, `amount_cents`, `currency`, `status`, `paid_at` |
| `feature_permissions` | Plan feature capability overrides | `id (PK)`, `plan_id (FK subscription_plans)`, `feature_key`, `is_enabled` |
| `user_memory` | Strictly isolated user AI memory | `id (PK)`, `user_id`, `memory_key`, `content`, `category`, `importance` |
| `usage_logs` | Per-user AI quota, token & cost log | `id (PK)`, `user_id`, `provider_id`, `model_identifier`, `status`, `latency_ms`, `tokens_reported`, `input_tokens`, `output_tokens`, `estimated_cost_usd`, `cost_source` |
| `global_app_controls` | Maintenance, AI stop & trial config | `id ('global')`, `maintenance_mode`, `emergency_ai_stop`, `min_supported_app_version`, `trial_duration_days`, `announcement_*`, `enabled_features`, `provider_availability` |
| `admin_audit_logs` | Immutable administrator action log | `id (PK)`, `admin_user_id`, `action`, `target_type`, `target_id`, `details (JSONB)`, `ip_address` |

## 3. Planned RLS Policy Pattern

```sql
ALTER TABLE <table_name> ENABLE ROW LEVEL SECURITY;

CREATE POLICY "<table_name>_select_own" ON <table_name>
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "<table_name>_insert_own" ON <table_name>
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "<table_name>_update_own" ON <table_name>
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "<table_name>_delete_own" ON <table_name>
  FOR DELETE USING (auth.uid() = user_id);
```

Cross-user access tests will verify in Phase 3 and Phase 9 that User A cannot read, insert, update, or delete User B's rows.
