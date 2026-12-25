"""Comprehensive tests for Subscription Engine, Free Trial, Auto-Downgrade, Admin RBAC, Key Rotation, and Security."""

import base64
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
from app.core.config import get_settings
from app.core.crypto import decrypt_api_key, encrypt_api_key, reencrypt_api_key
from app.db.session import SessionLocal
from app.models.entities import Profile, UserSubscription


def test_trial_creation_anti_repeat_and_utc_expiry_downgrade(client, auth_headers_user_a):
    # First authenticated call provisions 7-day Pro trial
    ent = client.get("/api/v1/me/entitlements", headers=auth_headers_user_a)
    assert ent.status_code == 200
    body = ent.json()
    assert body["is_trial"] is True
    assert body["plan"]["slug"] == "pro"
    assert body["trial_seconds_remaining"] > 0

    # User creates conversation & memory during trial
    mem = client.post(
        "/api/v1/memory",
        headers=auth_headers_user_a,
        json={"memory_key": "pref_lang", "content": "Python and Dart"},
    )
    assert mem.status_code == 201
    conv = client.post(
        "/api/v1/conversations",
        headers=auth_headers_user_a,
        json={"title": "Preserved Thread"},
    )
    assert conv.status_code == 201

    # Simulate UTC expiry in DB
    with SessionLocal() as db:
        sub = (
            db.query(UserSubscription)
            .filter(UserSubscription.user_id == "user-a-uuid")
            .order_by(UserSubscription.created_at.desc())
            .first()
        )
        assert sub is not None
        sub.expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
        db.commit()

    # Next entitlement check detects expiry and auto-downgrades to Free while preserving data
    after = client.get("/api/v1/me/entitlements", headers=auth_headers_user_a)
    assert after.status_code == 200
    after_body = after.json()
    assert after_body["plan"]["slug"] == "free"
    assert after_body["is_trial"] is False
    assert after_body["is_downgraded_to_free"] is True
    assert after_body["effective_features"]["ai_chat"] is True
    assert after_body["effective_features"]["phone_control"] is False
    assert after_body["effective_features"]["file_analysis"] is False
    assert after_body["effective_features"]["voice_assistant"] is False
    assert after_body["effective_features"]["automations"] is False
    assert after_body["effective_features"]["excel_export"] is False

    # Preserved data remains accessible on Free plan
    assert len(client.get("/api/v1/conversations", headers=auth_headers_user_a).json()) == 1
    assert len(client.get("/api/v1/memory", headers=auth_headers_user_a).json()) == 1

    # Pro-only features (automations, excel export) are restricted cleanly on Free
    auto_blocked = client.post(
        "/api/v1/automations",
        headers=auth_headers_user_a,
        json={"name": "Pro Only", "trigger_type": "manual", "action_type": "notify"},
    )
    assert auto_blocked.status_code == 403
    excel_blocked = client.get("/api/v1/excel/export/tasks", headers=auth_headers_user_a)
    assert excel_blocked.status_code == 403

    # Re-creating a different user_id with the SAME email must NOT grant a second trial
    from tests.conftest import make_test_jwt

    recreated_headers = {"Authorization": f"Bearer {make_test_jwt('user-a-recreated', 'a@test.local')}"}
    recreated_ent = client.get("/api/v1/me/entitlements", headers=recreated_headers).json()
    assert recreated_ent["is_trial"] is False
    assert recreated_ent["plan"]["slug"] == "free"


def test_free_plan_must_keep_chat_and_phone_control_disabled(client, auth_headers_admin):
    plans = client.get("/api/v1/admin/plans", headers=auth_headers_admin)
    assert plans.status_code == 200
    free_plan = next(plan for plan in plans.json() if plan["slug"] == "free")

    disable_chat = client.patch(
        f"/api/v1/admin/plans/{free_plan['id']}",
        headers=auth_headers_admin,
        json={"feature_permissions": {"ai_chat": False}},
    )
    assert disable_chat.status_code == 422
    assert disable_chat.json()["error"]["code"] == "FREE_CHAT_REQUIRED"

    enable_phone_control = client.patch(
        f"/api/v1/admin/plans/{free_plan['id']}",
        headers=auth_headers_admin,
        json={"feature_permissions": {"phone_control": True}},
    )
    assert enable_phone_control.status_code == 422
    assert enable_phone_control.json()["error"]["code"] == "FREE_PHONE_CONTROL_DISABLED"


def test_checkout_reference_cannot_disclose_another_users_payment(client, auth_headers_user_a, auth_headers_user_b):
    client.get("/api/v1/me/entitlements", headers=auth_headers_user_a)
    client.get("/api/v1/me/entitlements", headers=auth_headers_user_b)

    created = client.post(
        "/api/v1/payments/checkout",
        headers=auth_headers_user_a,
        json={
            "plan_slug": "pro",
            "external_payment_id": "shared-payment-reference-001",
            "provider": "test",
        },
    )
    assert created.status_code == 200

    reused = client.post(
        "/api/v1/payments/checkout",
        headers=auth_headers_user_b,
        json={
            "plan_slug": "pro",
            "external_payment_id": "shared-payment-reference-001",
            "provider": "test",
        },
    )
    assert reused.status_code == 409
    assert created.json()["payment_id"] not in reused.text


def test_payment_webhook_idempotency_and_refund_downgrade(client, auth_headers_user_a, monkeypatch):
    monkeypatch.setenv("PAYMENT_WEBHOOK_SECRET", "whsec_test_secret_123456")
    get_settings.cache_clear()

    # Initialize user
    client.get("/api/v1/me/entitlements", headers=auth_headers_user_a)

    payload = {
        "event_type": "payment.succeeded",
        "external_payment_id": "pay_ext_001",
        "user_id": "user-a-uuid",
        "plan_slug": "premium",
        "provider": "stripe",
    }
    raw = json.dumps(payload).encode("utf-8")
    sig = hmac.new(b"whsec_test_secret_123456", raw, hashlib.sha256).hexdigest()

    # Invalid signature rejected
    bad = client.post(
        "/api/v1/payments/webhook",
        content=raw,
        headers={"x-webhook-signature": "bad", "Content-Type": "application/json"},
    )
    assert bad.status_code == 403

    # Valid webhook activates Premium
    ok = client.post(
        "/api/v1/payments/webhook",
        content=raw,
        headers={"x-webhook-signature": sig, "Content-Type": "application/json"},
    )
    assert ok.status_code == 200
    assert client.get("/api/v1/me/entitlements", headers=auth_headers_user_a).json()["plan"]["slug"] == "premium"

    # Duplicate payment event is idempotently ignored
    dup = client.post(
        "/api/v1/payments/webhook",
        content=raw,
        headers={"x-webhook-signature": sig, "Content-Type": "application/json"},
    )
    assert dup.status_code == 200
    assert dup.json()["status"] == "duplicate_ignored"

    # Refund downgrades back to Free
    refund_raw = json.dumps({"event_type": "payment.refunded", "external_payment_id": "pay_ext_001", "user_id": "user-a-uuid"}).encode("utf-8")
    refund_sig = hmac.new(b"whsec_test_secret_123456", refund_raw, hashlib.sha256).hexdigest()
    refund_res = client.post(
        "/api/v1/payments/webhook",
        content=refund_raw,
        headers={"x-webhook-signature": refund_sig, "Content-Type": "application/json"},
    )
    assert refund_res.status_code == 200
    assert client.get("/api/v1/me/entitlements", headers=auth_headers_user_a).json()["plan"]["slug"] == "free"


def test_admin_rbac_privacy_suspension_and_emergency_ai_stop(client, auth_headers_user_a, auth_headers_user_b):
    # Initialize both users
    client.get("/api/v1/me/entitlements", headers=auth_headers_user_a)
    client.get("/api/v1/me/entitlements", headers=auth_headers_user_b)

    # Non-admin blocked from admin endpoints
    assert client.get("/api/v1/admin/dashboard", headers=auth_headers_user_a).status_code == 403
    assert client.get("/api/v1/admin/users", headers=auth_headers_user_a).status_code == 403
    assert client.get("/api/v1/admin/users/user-b-uuid", headers=auth_headers_user_a).status_code == 403
    assert client.get("/api/v1/admin/plans", headers=auth_headers_user_a).status_code == 403
    assert client.get("/api/v1/admin/payments", headers=auth_headers_user_a).status_code == 403
    assert client.get("/api/v1/admin/analytics", headers=auth_headers_user_a).status_code == 403
    assert client.get("/api/v1/admin/app-controls", headers=auth_headers_user_a).status_code == 403

    # Promote user-a to admin in DB
    with SessionLocal() as db:
        prof = db.get(Profile, "user-a-uuid")
        assert prof is not None
        prof.role = "admin"
        db.commit()

    # User B creates private memory and conversation
    client.post(
        "/api/v1/memory",
        headers=auth_headers_user_b,
        json={"memory_key": "secret_note", "content": "Private personal memory content"},
    )
    client.post(
        "/api/v1/conversations",
        headers=auth_headers_user_b,
        json={"title": "Private B Chat"},
    )

    # Admin inspects dashboard and user B detail — private conversation/memory content must NEVER appear
    dash = client.get("/api/v1/admin/dashboard", headers=auth_headers_user_a)
    assert dash.status_code == 200
    assert dash.json()["users"]["total_registered"] == 2

    detail = client.get("/api/v1/admin/users/user-b-uuid", headers=auth_headers_user_a)
    assert detail.status_code == 200
    assert detail.json()["private_conversations_and_memories_redacted"] is True
    assert "Private personal memory content" not in detail.text
    assert "Private B Chat" not in detail.text

    # Admin suspends User B -> User B requests fail with 403
    susp = client.post(
        "/api/v1/admin/users/user-b-uuid/suspend",
        headers=auth_headers_user_a,
        json={"reason": "Policy check"},
    )
    assert susp.status_code == 200
    assert client.get("/api/v1/me/entitlements", headers=auth_headers_user_b).status_code == 403

    # Reactivate User B
    assert client.post("/api/v1/admin/users/user-b-uuid/reactivate", headers=auth_headers_user_a).status_code == 200
    assert client.get("/api/v1/me/entitlements", headers=auth_headers_user_b).status_code == 200

    # Admin enables Emergency AI Stop -> recorded in admin audit logs
    ctrl = client.patch(
        "/api/v1/admin/app-controls",
        headers=auth_headers_user_a,
        json={"emergency_ai_stop": True, "trial_duration_days": 14},
    )
    assert ctrl.status_code == 200
    assert ctrl.json()["emergency_ai_stop"] is True
    assert ctrl.json()["trial_duration_days"] == 14
    audits = client.get("/api/v1/admin/audit-logs", headers=auth_headers_user_a).json()
    assert any(a["action"] == "APP_CONTROLS_UPDATED" for a in audits)


def test_key_rotation_preserves_existing_encrypted_credentials(monkeypatch):
    old_key = base64.b64encode(b"A" * 32).decode()
    new_key = base64.b64encode(b"B" * 32).decode()

    monkeypatch.setenv("CREDENTIALS_ENCRYPTION_MASTER_KEY", old_key)
    monkeypatch.setenv("CREDENTIALS_ENCRYPTION_PREVIOUS_KEYS", "")
    get_settings.cache_clear()
    enc_under_old = encrypt_api_key("sk-rotate-test-9999", "user-rot", "prov-rot")

    # Rotate active key while keeping old key in CREDENTIALS_ENCRYPTION_PREVIOUS_KEYS
    monkeypatch.setenv("CREDENTIALS_ENCRYPTION_MASTER_KEY", new_key)
    monkeypatch.setenv("CREDENTIALS_ENCRYPTION_PREVIOUS_KEYS", old_key)
    get_settings.cache_clear()

    assert decrypt_api_key(enc_under_old.ciphertext_b64, enc_under_old.nonce_b64, "user-rot", "prov-rot") == "sk-rotate-test-9999"
    reenc = reencrypt_api_key(enc_under_old.ciphertext_b64, enc_under_old.nonce_b64, "user-rot", "prov-rot")

    # Remove old key after re-encryption -> still decrypts under new active key
    monkeypatch.setenv("CREDENTIALS_ENCRYPTION_PREVIOUS_KEYS", "")
    get_settings.cache_clear()
    assert decrypt_api_key(reenc.ciphertext_b64, reenc.nonce_b64, "user-rot", "prov-rot") == "sk-rotate-test-9999"


def test_admin_command_center_telemetry_and_broadcast(client, auth_headers_user_a, auth_headers_user_b):
    client.get("/api/v1/me/entitlements", headers=auth_headers_user_a)
    client.get("/api/v1/me/entitlements", headers=auth_headers_user_b)

    # Non-admin user blocked from command-center telemetry and broadcast
    assert client.get("/api/v1/admin/command-center", headers=auth_headers_user_a).status_code == 403

    with SessionLocal() as db:
        prof = db.get(Profile, "user-a-uuid")
        assert prof is not None
        prof.role = "admin"
        db.commit()

    # Create global provider and broadcast notification
    gp = client.post(
        "/api/v1/admin/providers",
        headers=auth_headers_user_a,
        json={"provider_type": "openai", "display_name": "Admin OpenAI", "api_key": "sk-admin-key-1234"},
    )
    assert gp.status_code == 201
    pid = gp.json()["id"]

    toggled = client.patch(
        f"/api/v1/admin/providers/{pid}",
        headers=auth_headers_user_a,
        json={"is_enabled": False},
    )
    assert toggled.status_code == 200
    assert toggled.json()["is_enabled"] is False

    bc = client.post(
        "/api/v1/admin/notifications/broadcast",
        headers=auth_headers_user_a,
        json={"title": "Maintenance Window", "message": "System upgrade scheduled.", "severity": "info"},
    )
    assert bc.status_code == 201
    assert bc.json()["sent_count"] == 2

    cmd = client.get("/api/v1/admin/command-center?range=7d", headers=auth_headers_user_a)
    assert cmd.status_code == 200
    body = cmd.json()
    assert body["range"] == "7d"
    assert body["user_stats"]["total_registered"] == 2
    assert len(body["providers_monitoring"]) == 1
    assert body["providers_monitoring"][0]["has_api_key"] is True
    assert "sk-admin-key-1234" not in cmd.text
    assert len(body["charts"]["labels"]) == 7


def test_payment_webhook_must_match_pending_checkout_owner_and_plan(client, auth_headers_user_a, monkeypatch):
    monkeypatch.setenv("PAYMENT_WEBHOOK_SECRET", "whsec_test_secret_123456")
    get_settings.cache_clear()
    client.get("/api/v1/me/entitlements", headers=auth_headers_user_a)

    checkout = client.post(
        "/api/v1/payments/checkout",
        headers=auth_headers_user_a,
        json={
            "plan_slug": "premium",
            "external_payment_id": "checkout-bound-reference-001",
            "provider": "stripe",
        },
    )
    assert checkout.status_code == 200
    payment_id = checkout.json()["payment_id"]

    mismatched_payload = {
        "event_type": "payment.succeeded",
        "external_payment_id": "checkout-bound-reference-001",
        "user_id": "user-b-uuid",
        "plan_slug": "premium",
        "provider": "stripe",
    }
    raw = json.dumps(mismatched_payload).encode("utf-8")
    signature = hmac.new(b"whsec_test_secret_123456", raw, hashlib.sha256).hexdigest()
    rejected = client.post(
        "/api/v1/payments/webhook",
        content=raw,
        headers={"x-webhook-signature": signature, "Content-Type": "application/json"},
    )
    assert rejected.status_code == 409
    assert client.get("/api/v1/me/entitlements", headers=auth_headers_user_a).json()["plan"]["slug"] == "pro"

    valid_payload = {**mismatched_payload, "user_id": "user-a-uuid"}
    valid_raw = json.dumps(valid_payload).encode("utf-8")
    valid_signature = hmac.new(b"whsec_test_secret_123456", valid_raw, hashlib.sha256).hexdigest()
    accepted = client.post(
        "/api/v1/payments/webhook",
        content=valid_raw,
        headers={"x-webhook-signature": valid_signature, "Content-Type": "application/json"},
    )
    assert accepted.status_code == 200
    assert accepted.json()["status"] == "processed"
    with SessionLocal() as db:
        from app.models.entities import PaymentRecord

        payment = db.get(PaymentRecord, payment_id)
        assert payment is not None
        assert payment.status == "paid"
        assert payment.user_id == "user-a-uuid"

