"""Tests for health, JWT authentication, AES-256-GCM encryption, cross-user isolation, and rate limiting."""

from app.core.config import get_settings
from app.core.crypto import decrypt_api_key, encrypt_api_key
from app.core.errors import AppError
from app.core.rate_limit import rate_limiter
import pytest
from tests.conftest import make_test_jwt


def test_health_and_readiness(client):
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    ready = client.get("/api/v1/health/ready")
    assert ready.status_code == 200
    assert ready.json()["ready"] is True


def test_unauthenticated_and_expired_jwt_rejected(client):
    assert client.get("/api/v1/providers").status_code == 401

    expired_token = make_test_jwt("user-a", expired=True)
    res = client.get("/api/v1/providers", headers={"Authorization": f"Bearer {expired_token}"})
    assert res.status_code == 401


def test_aes_256_gcm_roundtrip_and_aad_isolation():
    secret = "sk-test-super-secret-value-123456"
    enc = encrypt_api_key(secret, user_id="user-1", provider_id="prov-1")
    assert enc.key_prefix == "sk-t"
    assert enc.key_last4 == "3456"
    assert secret not in enc.ciphertext_b64

    decrypted = decrypt_api_key(enc.ciphertext_b64, enc.nonce_b64, "user-1", "prov-1")
    assert decrypted == secret

    # Cross-user or cross-provider decryption must fail integrity check
    with pytest.raises(AppError):
        decrypt_api_key(enc.ciphertext_b64, enc.nonce_b64, "user-2", "prov-1")
    with pytest.raises(AppError):
        decrypt_api_key(enc.ciphertext_b64, enc.nonce_b64, "user-1", "prov-2")


def test_cross_user_ownership_isolation(client, auth_headers_user_a, auth_headers_user_b):
    created = client.post(
        "/api/v1/providers",
        headers=auth_headers_user_a,
        json={"provider_type": "openai", "display_name": "User A OpenAI"},
    )
    assert created.status_code == 201
    prov_id = created.json()["id"]

    # User A can store masked credential and never receives plaintext back
    cred = client.post(
        "/api/v1/credentials",
        headers=auth_headers_user_a,
        json={"provider_id": prov_id, "label": "A Key", "api_key": "sk-proj-secret9876"},
    )
    assert cred.status_code == 201
    body = cred.json()
    assert "api_key" not in body
    assert "encrypted_key" not in body
    assert body["key_last4"] == "9876"

    # User B cannot see or mutate User A's provider or credentials
    assert client.get("/api/v1/providers", headers=auth_headers_user_b).json() == []
    assert client.delete(f"/api/v1/providers/{prov_id}", headers=auth_headers_user_b).status_code == 404


def test_rate_limit_enforced():
    rate_limiter.reset()
    for _ in range(3):
        rate_limiter.check("test-key", limit_per_minute=3)
    with pytest.raises(AppError) as exc_info:
        rate_limiter.check("test-key", limit_per_minute=3)
    assert exc_info.value.status_code == 429
    assert get_settings().app_env == "test"


def test_direct_registration_auto_confirms_without_email_verification(client, monkeypatch):
    import httpx
    from types import SimpleNamespace

    captured_payloads = []

    class _FakeResp:
        def __init__(self, status_code: int, data: dict):
            self.status_code = status_code
            self._data = data
            self.content = b"{}"

        def json(self):
            return self._data

    class _FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            captured_payloads.append((url, json))
            if url.endswith("/admin/users"):
                return _FakeResp(201, {"id": "u-new", "email": json["email"]})
            return _FakeResp(
                200,
                {
                    "access_token": "tok-123",
                    "refresh_token": "ref-123",
                    "expires_in": 3600,
                    "user": {"id": "u-new", "email": "direct@example.com"},
                },
            )

    monkeypatch.setattr(httpx, "AsyncClient", _FakeClient)
    monkeypatch.setattr(
        "app.api.v1.governance.get_settings",
        lambda: SimpleNamespace(
            supabase_url="https://example.supabase.co",
            supabase_service_role_key="srv-key",
            supabase_anon_key="anon-key",
        ),
    )

    res = client.post(
        "/api/v1/auth/register",
        json={"email": "direct@example.com", "password": "Password123!", "full_name": "Direct User"},
    )
    assert res.status_code == 200
    assert res.json()["access_token"] == "tok-123"
    assert captured_payloads[0][1]["email_confirm"] is True
