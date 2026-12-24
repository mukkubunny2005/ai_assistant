"""Additional end-to-end backend tests for streaming chat, privacy, security, analytics, and devices."""

from app.core.logging import redact_secrets
from app.integrations.base import ChatCompletionResult, ProviderTestResult, classify_http_error


class _StreamingFakeAdapter:
    async def test_connection(self, api_key: str, model_identifier: str | None = None) -> ProviderTestResult:
        return ProviderTestResult(success=True, latency_ms=20, status_code=200, summary="OK")

    async def list_models(self, api_key: str):
        raise NotImplementedError

    async def generate_chat(self, api_key: str, payload) -> ChatCompletionResult:
        return ChatCompletionResult(
            success=True,
            content="Regenerated reply",
            latency_ms=33,
            usage_source="unavailable",
        )

    async def stream_chat(self, api_key: str, payload):
        for token in ["Chunk1 ", "Chunk2"]:
            yield token


def test_secret_redaction_and_error_classification():
    raw_err = "Invalid key sk-abc1234567890xyz and Bearer tokensecret12345"
    scrubbed = redact_secrets(raw_err)
    assert "sk-abc1234567890xyz" not in scrubbed
    assert "tokensecret12345" not in scrubbed

    cat, msg = classify_http_error(401, "Incorrect API key provided: sk-secret123456789")
    assert cat == "invalid_api_key"
    assert "sk-secret123456789" not in msg

    cat_quota, _ = classify_http_error(429, "You exceeded your current quota, insufficient_quota")
    assert cat_quota == "insufficient_quota"


def test_chat_streaming_and_regenerate(client, auth_headers_user_a, monkeypatch):
    monkeypatch.setattr(
        "app.services.chat_service.get_provider_adapter",
        lambda *_args, **_kwargs: _StreamingFakeAdapter(),
    )

    prov = client.post(
        "/api/v1/providers",
        headers=auth_headers_user_a,
        json={"provider_type": "gemini", "display_name": "Gemini"},
    ).json()
    client.post(
        "/api/v1/credentials",
        headers=auth_headers_user_a,
        json={"provider_id": prov["id"], "label": "GemKey", "api_key": "AIzaTestKey12345678"},
    )
    model = client.post(
        "/api/v1/models/manual",
        headers=auth_headers_user_a,
        json={
            "provider_id": prov["id"],
            "model_identifier": "gemini-2.5-flash",
            "display_name": "Gemini 2.5 Flash",
        },
    ).json()
    conv = client.post(
        "/api/v1/conversations",
        headers=auth_headers_user_a,
        json={"title": "Stream Chat", "provider_id": prov["id"], "model_id": model["id"]},
    ).json()

    stream_res = client.post(
        "/api/v1/chat/stream",
        headers=auth_headers_user_a,
        json={"conversation_id": conv["id"], "prompt": "Stream hello"},
    )
    assert stream_res.status_code == 200
    assert "Chunk1 " in stream_res.text
    assert "Chunk2" in stream_res.text

    regen_res = client.post(
        "/api/v1/chat/regenerate",
        headers=auth_headers_user_a,
        json={"conversation_id": conv["id"]},
    )
    assert regen_res.status_code == 200
    assert regen_res.json()["assistant_message"]["content"] == "Regenerated reply"
    assert regen_res.json()["assistant_message"]["usage_source"] == "unavailable"


def test_privacy_security_analytics_dashboard_and_devices(client, auth_headers_user_a):
    # Consent + export
    c_res = client.post(
        "/api/v1/privacy/consents",
        headers=auth_headers_user_a,
        json={"permission_key": "conversation_history", "granted": True},
    )
    assert c_res.status_code == 200
    exp_res = client.get("/api/v1/privacy/export", headers=auth_headers_user_a)
    assert exp_res.status_code == 200
    assert exp_res.json()["secrets_excluded"] is True

    # Toggle AI Engine pause/resume -> recorded in dashboard summary activity
    pause_res = client.patch(
        "/api/v1/settings",
        headers=auth_headers_user_a,
        json={"ai_enabled": False},
    )
    assert pause_res.status_code == 200
    assert pause_res.json()["settings"]["ai_enabled"] is False

    # Dashboard, analytics, security, devices
    dash = client.get("/api/v1/dashboard/summary", headers=auth_headers_user_a)
    assert dash.status_code == 200
    dash_body = dash.json()
    assert dash_body["ai_enabled"] is False
    assert "conversations_count" in dash_body
    assert "completed_tasks" in dash_body
    assert "models_enabled" in dash_body
    assert "api_usage" in dash_body
    assert "provider_statuses" in dash_body
    assert any(item["title"] == "AI_ENGINE_PAUSED" for item in dash_body["recent_activity"])

    analytics = client.get("/api/v1/analytics/overview", headers=auth_headers_user_a)
    assert analytics.status_code == 200
    assert analytics.json()["provider_reported_messages"] == 0

    sec = client.get("/api/v1/security/overview", headers=auth_headers_user_a)
    assert sec.status_code == 200
    assert sec.json()["credential_encryption"] == "AES-256-GCM"

    dev = client.get("/api/v1/devices", headers=auth_headers_user_a)
    assert dev.status_code == 200
    assert dev.json()["future_capability_only"] is True
    assert dev.json()["flutter_connected"] is False

    # Account deletion requires exact phrase
    bad_del = client.post(
        "/api/v1/privacy/delete-account",
        headers=auth_headers_user_a,
        json={"confirmation_phrase": "wrong"},
    )
    assert bad_del.status_code == 422

    ok_del = client.post(
        "/api/v1/privacy/delete-account",
        headers=auth_headers_user_a,
        json={"confirmation_phrase": "DELETE MY ACCOUNT"},
    )
    assert ok_del.status_code == 200
    assert ok_del.json()["status"] == "purged"
