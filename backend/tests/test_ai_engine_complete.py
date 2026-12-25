"""End-to-end integration tests for the complete 4-page AI Engine & Chat pipeline."""

from app.integrations.base import (
    ChatCompletionResult,
    DiscoveredModelInfo,
    ModelDiscoveryResult,
    ProviderTestResult,
)


class _MultiKeyEngineAdapter:
    """Adapter double that distinguishes Key 1 vs Key 2 and tracks exact keys passed."""

    calls: list[tuple[str, str, str | None]] = []

    def __init__(self, provider_type: str = "gemini") -> None:
        self.provider_type = provider_type

    async def test_connection(self, api_key: str, model_identifier: str | None = None) -> ProviderTestResult:
        _MultiKeyEngineAdapter.calls.append(("test_connection", api_key, model_identifier))
        if api_key == "AIza-invalid-key-0000":
            return ProviderTestResult(
                success=False,
                latency_ms=19,
                status_code=401,
                error_category="invalid_api_key",
                summary="Provider rejected API key as invalid.",
            )
        return ProviderTestResult(
            success=True,
            latency_ms=28,
            status_code=200,
            summary=f"Validated {self.provider_type} key cleanly.",
        )

    async def list_models(self, api_key: str) -> ModelDiscoveryResult:
        _MultiKeyEngineAdapter.calls.append(("list_models", api_key, None))
        if api_key == "AIza-key-one-1111":
            models = [
                DiscoveredModelInfo(
                    model_identifier="gemini-2.5-pro",
                    display_name="Gemini 2.5 Pro",
                    capabilities=["chat", "streaming"],
                ),
                DiscoveredModelInfo(
                    model_identifier="gemini-2.5-flash",
                    display_name="Gemini 2.5 Flash",
                    capabilities=["chat", "streaming"],
                ),
            ]
        elif api_key == "AIza-key-two-2222":
            models = [
                DiscoveredModelInfo(
                    model_identifier="gemini-2.5-flash",
                    display_name="Gemini 2.5 Flash",
                    capabilities=["chat", "streaming"],
                ),
            ]
        else:
            return ModelDiscoveryResult(
                success=False,
                supports_discovery=True,
                latency_ms=15,
                error_category="invalid_api_key",
                summary="Unauthorized key during discovery.",
            )

        return ModelDiscoveryResult(
            success=True,
            supports_discovery=True,
            latency_ms=32,
            models=models,
            summary=f"Discovered {len(models)} models for key.",
        )

    async def generate_chat(self, api_key: str, payload) -> ChatCompletionResult:
        _MultiKeyEngineAdapter.calls.append(("generate_chat", api_key, payload.model_identifier))
        if api_key == "AIza-invalid-key-0000":
            return ChatCompletionResult(
                success=False,
                content="",
                latency_ms=22,
                error_category="invalid_api_key",
                error_summary="Invalid API key rejected by upstream provider.",
            )
        return ChatCompletionResult(
            success=True,
            content=f"[{self.provider_type}:{payload.model_identifier}] {payload.messages[-1]['content']}",
            latency_ms=64,
            usage_metadata={"input_tokens": 12, "output_tokens": 18, "total_tokens": 30},
            usage_source="provider_reported",
        )


def test_complete_ai_engine_four_page_and_chat_workflow(client, auth_headers_user_a, monkeypatch):
    _MultiKeyEngineAdapter.calls.clear()

    def _adapter_factory(provider_type: str, *_args, **_kwargs):
        return _MultiKeyEngineAdapter(provider_type)

    monkeypatch.setattr("app.services.provider_service.get_provider_adapter", _adapter_factory)
    monkeypatch.setattr("app.services.chat_service.get_provider_adapter", _adapter_factory)

    # 1. Provider Catalog includes all 14+ built-in presets
    catalog_res = client.get("/api/v1/providers/catalog", headers=auth_headers_user_a)
    assert catalog_res.status_code == 200
    catalog_types = {item["provider_type"] for item in catalog_res.json()}
    for expected in {
        "gemini",
        "openai",
        "anthropic",
        "groq",
        "deepseek",
        "xai",
        "mistral",
        "cohere",
        "perplexity",
        "together",
        "fireworks",
        "cerebras",
        "openrouter",
        "custom",
    }:
        assert expected in catalog_types

    # 2. Add Google Gemini provider + Custom provider
    gemini_res = client.post(
        "/api/v1/providers",
        headers=auth_headers_user_a,
        json={"provider_type": "gemini", "display_name": "Google Gemini"},
    )
    assert gemini_res.status_code == 201
    gemini_id = gemini_res.json()["id"]

    custom_res = client.post(
        "/api/v1/providers",
        headers=auth_headers_user_a,
        json={
            "provider_type": "my-local-vllm",
            "display_name": "My Local vLLM",
            "base_url": "https://api.example.com/v1",
        },
    )
    assert custom_res.status_code == 201

    # 3. Add multiple API keys for Gemini and verify plaintext secret is never returned
    k1_res = client.post(
        "/api/v1/credentials",
        headers=auth_headers_user_a,
        json={"provider_id": gemini_id, "label": "Gemini Key 01", "api_key": "AIza-key-one-1111"},
    )
    assert k1_res.status_code == 201
    k1 = k1_res.json()
    assert "AIza-key-one-1111" not in str(k1)
    assert k1["key_last4"] == "1111"

    k2_res = client.post(
        "/api/v1/credentials",
        headers=auth_headers_user_a,
        json={"provider_id": gemini_id, "label": "Gemini Key 02", "api_key": "AIza-key-two-2222"},
    )
    assert k2_res.status_code == 201
    k2 = k2_res.json()

    k_bad_res = client.post(
        "/api/v1/credentials",
        headers=auth_headers_user_a,
        json={"provider_id": gemini_id, "label": "Gemini Bad Key", "api_key": "AIza-invalid-key-0000"},
    )
    assert k_bad_res.status_code == 201
    k_bad = k_bad_res.json()

    # 4. Validate individual keys against upstream adapter
    val1 = client.post(f"/api/v1/credentials/{k1['id']}/validate", headers=auth_headers_user_a)
    assert val1.status_code == 200
    assert val1.json()["status"] == "success"

    val_bad = client.post(f"/api/v1/credentials/{k_bad['id']}/validate", headers=auth_headers_user_a)
    assert val_bad.status_code == 200
    assert val_bad.json()["status"] == "failed"
    assert val_bad.json()["error_category"] == "invalid_api_key"

    # 5. Fetch models per key with enable_discovered=False -> discovered models must start disabled
    disc1 = client.post(
        f"/api/v1/models/discover/{gemini_id}",
        headers=auth_headers_user_a,
        json={"credential_id": k1["id"], "enable_discovered": False},
    )
    assert disc1.status_code == 200
    assert len(disc1.json()["models"]) == 2
    assert all(m["is_enabled"] is False for m in disc1.json()["models"])

    disc2 = client.post(
        f"/api/v1/models/discover/{gemini_id}",
        headers=auth_headers_user_a,
        json={"credential_id": k2["id"], "enable_discovered": False},
    )
    assert disc2.status_code == 200

    # Verify per-key access differences in GET /models
    all_models = client.get("/api/v1/models", headers=auth_headers_user_a).json()
    by_ident = {m["model_identifier"]: m for m in all_models}
    pro_model = by_ident["gemini-2.5-pro"]
    flash_model = by_ident["gemini-2.5-flash"]

    assert k1["id"] in pro_model["accessible_credential_ids"]
    assert k2["id"] not in pro_model["accessible_credential_ids"]
    assert k1["id"] in flash_model["accessible_credential_ids"]
    assert k2["id"] in flash_model["accessible_credential_ids"]

    # 6. Playground: strict (provider, credential, model) chat without auto-switching keys
    pg_sess = client.post(
        "/api/v1/playground/sessions",
        headers=auth_headers_user_a,
        json={
            "title": "Gemini Pro Playground",
            "provider_id": gemini_id,
            "credential_id": k1["id"],
            "model_id": pro_model["id"],
        },
    )
    assert pg_sess.status_code == 201
    pg_id = pg_sess.json()["id"]

    pg_msg = client.post(
        f"/api/v1/playground/sessions/{pg_id}/messages",
        headers=auth_headers_user_a,
        json={
            "prompt": "Hello Playground",
            "provider_id": gemini_id,
            "credential_id": k1["id"],
            "model_id": pro_model["id"],
        },
    )
    assert pg_msg.status_code == 200
    assert pg_msg.json()["assistant_message"]["status"] == "completed"
    assert pg_msg.json()["assistant_message"]["content"] == "[gemini:gemini-2.5-pro] Hello Playground"
    assert ("generate_chat", "AIza-key-one-1111", "gemini-2.5-pro") in _MultiKeyEngineAdapter.calls

    # Bad key in Playground MUST fail without silently switching to k1!
    pg_bad_msg = client.post(
        f"/api/v1/playground/sessions/{pg_id}/messages",
        headers=auth_headers_user_a,
        json={
            "prompt": "Should fail on bad key",
            "provider_id": gemini_id,
            "credential_id": k_bad["id"],
            "model_id": pro_model["id"],
        },
    )
    assert pg_bad_msg.status_code == 200
    assert pg_bad_msg.json()["assistant_message"]["status"] == "error"
    assert "Invalid API key" in pg_bad_msg.json()["assistant_message"]["error_message"]

    # 7. AI Config Hierarchy validation: cannot set disabled model as default
    cfg_disabled = client.patch(
        "/api/v1/settings",
        headers=auth_headers_user_a,
        json={
            "default_provider_id": gemini_id,
            "default_credential_id": k1["id"],
            "default_model_id": pro_model["id"],
        },
    )
    assert cfg_disabled.status_code == 422

    # Enable both Gemini models in Model Manager
    assert client.patch(f"/api/v1/models/{pro_model['id']}", headers=auth_headers_user_a, json={"is_enabled": True}).status_code == 200
    assert client.patch(f"/api/v1/models/{flash_model['id']}", headers=auth_headers_user_a, json={"is_enabled": True}).status_code == 200

    # Key 2 does NOT have access to gemini-2.5-pro -> AI Config must block mismatch
    cfg_key_mismatch = client.patch(
        "/api/v1/settings",
        headers=auth_headers_user_a,
        json={
            "default_provider_id": gemini_id,
            "default_credential_id": k2["id"],
            "default_model_id": pro_model["id"],
        },
    )
    assert cfg_key_mismatch.status_code == 422

    # Valid hierarchy (Gemini -> Key 1 -> Gemini 2.5 Pro) succeeds and persists
    cfg_ok = client.patch(
        "/api/v1/settings",
        headers=auth_headers_user_a,
        json={
            "default_provider_id": gemini_id,
            "default_credential_id": k1["id"],
            "default_model_id": pro_model["id"],
        },
    )
    assert cfg_ok.status_code == 200
    assert cfg_ok.json()["settings"]["default_credential_id"] == k1["id"]
    assert cfg_ok.json()["settings"]["default_model_id"] == pro_model["id"]

    # 8. AI Chat uses saved default model & rejects disabled models
    chat_conv = client.post(
        "/api/v1/conversations",
        headers=auth_headers_user_a,
        json={"title": "Default Model Chat"},
    ).json()

    chat_ok = client.post(
        "/api/v1/chat/completions",
        headers=auth_headers_user_a,
        json={"conversation_id": chat_conv["id"], "prompt": "Test default"},
    )
    assert chat_ok.status_code == 200
    assert chat_ok.json()["assistant_message"]["content"] == "[gemini:gemini-2.5-pro] Test default"

    # Switch explicitly to another enabled model (gemini-2.5-flash)
    chat_flash = client.post(
        "/api/v1/chat/completions",
        headers=auth_headers_user_a,
        json={
            "conversation_id": chat_conv["id"],
            "provider_id": gemini_id,
            "model_id": flash_model["id"],
            "prompt": "Test flash",
        },
    )
    assert chat_flash.status_code == 200
    assert chat_flash.json()["assistant_message"]["content"] == "[gemini:gemini-2.5-flash] Test flash"

    # A provider's default key may not be authorized for every model. When the
    # selected model has its own mapped key, chat must use that exact model key.
    cfg_flash_key_two = client.patch(
        "/api/v1/settings",
        headers=auth_headers_user_a,
        json={
            "default_provider_id": gemini_id,
            "default_credential_id": k2["id"],
            "default_model_id": flash_model["id"],
        },
    )
    assert cfg_flash_key_two.status_code == 200
    _MultiKeyEngineAdapter.calls.clear()
    chat_pro_uses_its_mapped_key = client.post(
        "/api/v1/chat/completions",
        headers=auth_headers_user_a,
        json={
            "conversation_id": chat_conv["id"],
            "provider_id": gemini_id,
            "model_id": pro_model["id"],
            "prompt": "Verify model-specific key",
        },
    )
    assert chat_pro_uses_its_mapped_key.status_code == 200
    assert ("generate_chat", "AIza-key-one-1111", "gemini-2.5-pro") in _MultiKeyEngineAdapter.calls

    # Restore the original default hierarchy for the remaining assertions.
    cfg_restore = client.patch(
        "/api/v1/settings",
        headers=auth_headers_user_a,
        json={
            "default_provider_id": gemini_id,
            "default_credential_id": k1["id"],
            "default_model_id": pro_model["id"],
        },
    )
    assert cfg_restore.status_code == 200

    # Disable flash model in Model Manager -> user can no longer access it via Chat
    assert client.patch(f"/api/v1/models/{flash_model['id']}", headers=auth_headers_user_a, json={"is_enabled": False}).status_code == 200
    chat_blocked = client.post(
        "/api/v1/chat/completions",
        headers=auth_headers_user_a,
        json={
            "conversation_id": chat_conv["id"],
            "provider_id": gemini_id,
            "model_id": flash_model["id"],
            "prompt": "Should be blocked",
        },
    )
    assert chat_blocked.status_code == 409

    # Remove model cleanly
    del_model = client.delete(f"/api/v1/models/{flash_model['id']}", headers=auth_headers_user_a)
    assert del_model.status_code == 204
