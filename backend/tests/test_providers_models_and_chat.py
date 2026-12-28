"""Tests for provider connection tests, model discovery/manual entry, and real AI chat flows."""

from app.integrations.base import (
    ChatCompletionResult,
    DiscoveredModelInfo,
    ModelDiscoveryResult,
    ProviderTestResult,
)


class _FakeAdapter:
    def __init__(self, succeed: bool = True) -> None:
        self.succeed = succeed

    async def test_connection(self, api_key: str, model_identifier: str | None = None) -> ProviderTestResult:
        assert api_key == "sk-real-key-9999"
        return ProviderTestResult(
            success=self.succeed,
            latency_ms=42,
            status_code=200 if self.succeed else 401,
            error_category=None if self.succeed else "invalid_api_key",
            summary="Connected OK" if self.succeed else "Provider rejected the API key as invalid.",
        )

    async def list_models(self, api_key: str) -> ModelDiscoveryResult:
        return ModelDiscoveryResult(
            success=True,
            supports_discovery=True,
            latency_ms=35,
            models=[
                DiscoveredModelInfo(
                    model_identifier="gpt-4o-mini",
                    display_name="GPT-4o mini",
                    capabilities=["chat", "streaming"],
                )
            ],
            summary="Discovered 1 model.",
        )

    async def generate_chat(self, api_key: str, payload) -> ChatCompletionResult:
        return ChatCompletionResult(
            success=True,
            content=f"Echo from adapter: {payload.messages[-1]['content']}",
            latency_ms=85,
            usage_metadata={"total_tokens": 18},
            usage_source="provider_reported",
        )

    async def stream_chat(self, api_key: str, payload):
        for chunk in ["Hello ", "streaming ", "world"]:
            yield chunk


def test_provider_test_discovery_and_chat_flow(client, auth_headers_user_a, monkeypatch):
    monkeypatch.setattr(
        "app.services.provider_service.get_provider_adapter",
        lambda *_args, **_kwargs: _FakeAdapter(True),
    )
    monkeypatch.setattr(
        "app.services.chat_service.get_provider_adapter",
        lambda *_args, **_kwargs: _FakeAdapter(True),
    )

    prov = client.post(
        "/api/v1/providers",
        headers=auth_headers_user_a,
        json={"provider_type": "openai", "display_name": "OpenAI Test"},
    ).json()

    credential = client.post(
        "/api/v1/credentials",
        headers=auth_headers_user_a,
        json={"provider_id": prov["id"], "label": "Test Key", "api_key": "sk-real-key-9999"},
    ).json()

    test_res = client.post(f"/api/v1/providers/{prov['id']}/test", headers=auth_headers_user_a)
    assert test_res.status_code == 200
    assert test_res.json()["status"] == "success"
    assert test_res.json()["latency_ms"] == 42

    disc_res = client.post(f"/api/v1/models/discover/{prov['id']}", headers=auth_headers_user_a)
    assert disc_res.status_code == 200
    assert len(disc_res.json()["models"]) == 1
    model_id = disc_res.json()["models"][0]["id"]

    # Manual model addition also works
    manual = client.post(
        "/api/v1/models/manual",
        headers=auth_headers_user_a,
        json={
            "provider_id": prov["id"],
            "credential_id": credential["id"],
            "model_identifier": "custom-model-v1",
            "display_name": "Custom Model V1",
        },
    )
    assert manual.status_code == 201

    # Conversation + real adapter completion
    conv = client.post(
        "/api/v1/conversations",
        headers=auth_headers_user_a,
        json={"title": "Test Thread", "provider_id": prov["id"], "model_id": model_id},
    ).json()

    comp = client.post(
        "/api/v1/chat/completions",
        headers=auth_headers_user_a,
        json={"conversation_id": conv["id"], "prompt": "Ping"},
    )
    assert comp.status_code == 200
    assistant = comp.json()["assistant_message"]
    assert assistant["content"] == "Echo from adapter: Ping"
    assert assistant["usage_source"] == "provider_reported"

    # A new conversation without explicit provider/model IDs should resolve the
    # user's enabled default provider and its enabled model automatically.
    default_conv = client.post(
        "/api/v1/conversations",
        headers=auth_headers_user_a,
        json={"title": "Default configuration thread"},
    ).json()
    default_completion = client.post(
        "/api/v1/chat/completions",
        headers=auth_headers_user_a,
        json={"conversation_id": default_conv["id"], "prompt": "Use my configured model"},
    )
    assert default_completion.status_code == 200
    assert default_completion.json()["assistant_message"]["content"] == (
        "Echo from adapter: Use my configured model"
    )

    # Pausing AI blocks new completions cleanly
    client.patch("/api/v1/settings", headers=auth_headers_user_a, json={"ai_enabled": False})
    paused = client.post(
        "/api/v1/chat/completions",
        headers=auth_headers_user_a,
        json={"conversation_id": conv["id"], "prompt": "Should fail while paused"},
    )
    assert paused.status_code == 409
