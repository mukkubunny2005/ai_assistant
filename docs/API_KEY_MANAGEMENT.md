# API Key Management Specification

> **Status:** Cryptographic and lifecycle design defined in Phase 0. Implemented in **Phases 4 & 5**.

## 1. Lifecycle Operations

- **Add Credential:** Accepts provider ID, optional label, and plaintext API key over HTTPS/local TLS-or-localhost POST. Immediately encrypts server-side and discards plaintext from memory after encryption.
- **Masking:** Stored `key_prefix` (e.g., first 3–4 chars if safe) and `key_last4` render as `sk-••••••1234`. Full keys are **never** returned by any `GET` endpoint.
- **Update / Replace Key:** Rotates ciphertext and resets `validation_status` until re-validated.
- **Enable / Disable:** Temporarily disables a credential without deleting it.
- **Validate Key:** Sends a real lightweight provider API call via the corresponding adapter and updates `validation_status` and `last_validated_at`.
- **Delete Key:** Permanently removes the encrypted row and records an audit log entry.

## 2. Encryption Scheme

- **Algorithm:** `AES-256-GCM` (authenticated encryption with associated data — AEAD).
- **Per-Record Nonce:** Fresh cryptographically random 96-bit (12-byte) nonce generated per encryption (`os.urandom(12)`), stored alongside ciphertext.
- **Associated Data (AAD):** Bound to `user_id` and `provider_id` so ciphertext cannot be transplanted across users or providers.
- **Master Key Storage:** `CREDENTIALS_ENCRYPTION_MASTER_KEY` (base64-encoded 32-byte key) loaded strictly from backend environment variables, never stored in Supabase PostgreSQL or committed to Git.
- **Key Rotation Readiness:** `key_version` integer column allows future re-encryption migrations without downtime.
