"""Comprehensive tests for Master Project Blueprint backend APIs, privacy & security boundaries."""

import time
import pytest
from app.core.config import get_settings
from app.core.crypto import decrypt_api_key
from app.core.security import invalidate_user_cache
from app.core.totp import _compute_hotp, verify_totp_code
from app.db.session import SessionLocal
from app.models.blueprint_entities import AdminAccount, AdminMfa, FileProcessingTask
from app.models.entities import AuditLog, ChatMessage, Conversation, Profile


def _promote_user_a_to_admin(client, headers):
    # Ensure user profile exists
    res = client.get("/api/v1/me", headers=headers)
    assert res.status_code == 200
    with SessionLocal() as db:
        prof = db.get(Profile, "user-a-uuid")
        assert prof is not None
        prof.role = "admin"
        db.commit()
    invalidate_user_cache("user-a-uuid")


def test_public_app_config_and_faq(client):
    res = client.get("/api/v1/app/config")
    assert res.status_code == 200
    body = res.json()
    assert "terms_version" in body
    assert "privacy_version" in body
    assert "X-Correlation-ID" in res.headers

    faq = client.get("/api/v1/faq")
    assert faq.status_code == 200
    assert len(faq.json()) >= 3


def test_single_super_admin_and_totp_mfa_flow(client, auth_headers_user_a, auth_headers_user_b):
    _promote_user_a_to_admin(client, auth_headers_user_a)

    # Admin routes work for the single bootstrapped Super Admin
    prof = client.get("/api/v1/admin/profile", headers=auth_headers_user_a)
    assert prof.status_code == 200
    data = prof.json()
    assert data["singleton_id"] == 1
    assert data["single_account_enforced"] is True
    assert data["add_admin_disabled"] is True

    # Non-admin user B is blocked
    assert client.get("/api/v1/admin/profile", headers=auth_headers_user_b).status_code == 403

    # Enroll TOTP MFA & verify with real RFC 6238 code
    enroll = client.post("/api/v1/admin/mfa/enroll", headers=auth_headers_user_a)
    assert enroll.status_code == 200
    uri = enroll.json()["otpauth_uri"]
    assert uri.startswith("otpauth://totp/")
    assert len(enroll.json()["backup_codes_once"]) == 8

    # Extract encrypted secret from DB and verify decryption + TOTP validation
    with SessionLocal() as db:
        mfa_row = db.query(AdminMfa).first()
        assert mfa_row is not None
        secret = decrypt_api_key(mfa_row.encrypted_secret, mfa_row.nonce, mfa_row.admin_user_id, "admin_totp_mfa")
    valid_code = _compute_hotp(secret, int(time.time()) // 30)
    assert verify_totp_code(secret, valid_code) is True

    ver = client.post("/api/v1/admin/mfa/verify", json={"code": valid_code}, headers=auth_headers_user_a)
    assert ver.status_code == 200
    assert ver.json()["verified"] is True

    # Ensure strictly 1 row in admin_account
    with SessionLocal() as db:
        assert db.query(AdminAccount).count() == 1


def test_admin_mfa_enforced_blocks_unverified_admin(client, auth_headers_user_a, monkeypatch):
    _promote_user_a_to_admin(client, auth_headers_user_a)
    settings = get_settings()
    monkeypatch.setattr(settings, "admin_mfa_required", True)
    res = client.get("/api/v1/admin/profile", headers=auth_headers_user_a)
    assert res.status_code == 403


def test_admin_privacy_boundary_blocks_chats_and_filenames(client, auth_headers_user_a):
    _promote_user_a_to_admin(client, auth_headers_user_a)
    with SessionLocal() as db:
        conv = Conversation(user_id="00000000-0000-0000-0000-000000000099", title="ULTRA_SECRET_CHAT_TITLE")
        db.add(conv)
        db.flush()
        msg = ChatMessage(
            user_id="00000000-0000-0000-0000-000000000099",
            conversation_id=conv.id,
            role="user",
            content="ULTRA_SECRET_PROMPT_CONTENT_12345",
        )
        db.add(msg)
        db.commit()

    check = client.get("/api/v1/admin/security/privacy-check", headers=auth_headers_user_a)
    assert check.status_code == 200
    assert check.json()["all_passed"] is True

    cc = client.get("/api/v1/admin/command-center", headers=auth_headers_user_a)
    assert cc.status_code == 200
    raw = cc.text
    assert "ULTRA_SECRET_CHAT_TITLE" not in raw
    assert "ULTRA_SECRET_PROMPT_CONTENT_12345" not in raw

    ft = client.post(
        "/api/v1/files/tasks",
        json={"mime_category": "pdf", "size_bytes": 120000, "consent_accepted": True, "consent_version": "1.0"},
        headers=auth_headers_user_a,
    )
    assert ft.status_code == 201
    task_id = ft.json()["id"]
    assert ft.json()["opaque_task_ref"].startswith("ft_")

    sess = client.post(f"/api/v1/files/tasks/{task_id}/upload-session", headers=auth_headers_user_a)
    assert sess.status_code == 200
    assert sess.json()["opaque_object_key"].startswith("tmp_")

    tasks_admin = client.get("/api/v1/admin/tasks/overview", headers=auth_headers_user_a)
    assert tasks_admin.status_code == 200
    for row in tasks_admin.json()["opaque_file_tasks"]:
        assert "filename" not in row
        assert "path" not in row
        assert "url" not in row

    dl = client.delete(f"/api/v1/files/tasks/{task_id}", headers=auth_headers_user_a)
    assert dl.status_code == 204
    with SessionLocal() as db:
        reloaded = db.get(FileProcessingTask, task_id)
        assert reloaded is not None and reloaded.deleted_at is not None


def test_file_upload_audit_log_omits_raw_filename(client, auth_headers_user_a):
    res = client.post(
        "/api/v1/files/upload",
        files={"file": ("PRIVATE_SALARY_SLIP_2026.txt", b"confidential content", "text/plain")},
        headers=auth_headers_user_a,
    )
    assert res.status_code == 201
    with SessionLocal() as db:
        logs = db.query(AuditLog).filter(AuditLog.action == "FILE_UPLOADED").all()
        assert len(logs) >= 1
        for log in logs:
            assert "PRIVATE_SALARY_SLIP_2026" not in str(log.metadata_json)
            assert "filename" not in (log.metadata_json or {})


def test_agents_tools_support_billing_and_admin_sections(client, auth_headers_user_a):
    _promote_user_a_to_admin(client, auth_headers_user_a)
    agents = client.get("/api/v1/agents", headers=auth_headers_user_a)
    assert agents.status_code == 200
    agent_list = agents.json()
    assert len(agent_list) >= 4
    first_agent = agent_list[0]

    consent = client.post(
        f"/api/v1/agents/{first_agent['id']}/consents",
        json={"scope_summary": "User approved local app launcher scope only.", "granted": True},
        headers=auth_headers_user_a,
    )
    assert consent.status_code == 201

    task = client.post(
        "/api/v1/agents/tasks",
        json={"agent_id": first_agent["id"], "action_category": "open_app", "confirmed": True},
        headers=auth_headers_user_a,
    )
    assert task.status_code == 201
    stopped = client.post(f"/api/v1/agents/tasks/{task.json()['id']}/stop", headers=auth_headers_user_a)
    assert stopped.status_code == 200
    assert stopped.json()["status"] == "cancelled"

    da = client.post(
        "/api/v1/tools/data-analysis",
        json={"query": "Compute summary stats", "data_payload": "10, 20, 30, 40"},
        headers=auth_headers_user_a,
    )
    assert da.status_code == 200
    assert da.json()["result"]["mean"] == 25.0

    tkt = client.post(
        "/api/v1/support/tickets",
        json={"category": "billing", "subject": "Receipt question", "description": "Where can I download my invoice?"},
        headers=auth_headers_user_a,
    )
    assert tkt.status_code == 201
    tid = tkt.json()["id"]
    rep = client.post(
        f"/api/v1/admin/support/tickets/{tid}/reply",
        json={"body": "Your invoices appear under Profile -> Invoices & Receipts."},
        headers=auth_headers_user_a,
    )
    assert rep.status_code == 201

    ord1 = client.post(
        "/api/v1/payments/orders",
        json={"plan_slug": "pro", "gateway": "sandbox"},
        headers={**auth_headers_user_a, "Idempotency-Key": "idem-test-001"},
    )
    ord2 = client.post(
        "/api/v1/payments/orders",
        json={"plan_slug": "pro", "gateway": "sandbox"},
        headers={**auth_headers_user_a, "Idempotency-Key": "idem-test-001"},
    )
    assert ord1.status_code == 201
    assert ord1.json()["gateway_order_ref"] == ord2.json()["gateway_order_ref"]

    for path in [
        "/api/v1/admin/billing/orders",
        "/api/v1/admin/security/overview",
        "/api/v1/admin/analytics/cohorts?min_cohort=5",
        "/api/v1/admin/notification-templates",
        "/api/v1/admin/feature-flags",
        "/api/v1/admin/security-events",
        "/api/v1/admin/integrations",
        "/api/v1/admin/docs",
        "/api/v1/admin/system-health",
    ]:
        r = client.get(path, headers=auth_headers_user_a)
        assert r.status_code == 200, f"Expected 200 for {path}, got {r.status_code}: {r.text}"
