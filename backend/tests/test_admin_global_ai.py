"""Admin-only integration tests for global AI provider keys and model workflows."""

from app.integrations.base import (
    DiscoveredModelInfo,
    ModelDiscoveryResult,
    ProviderTestResult,
)


class _AdminProviderAdapter:
    async def test_connection(self, api_key: str, model_identifier: str | None = None) -> ProviderTestResult:
        assert api_key == "AIza-admin-global-key-1234"
        return ProviderTestResult(
            success=True,
            latency_ms=25,
            status_code=200,
            summary=f"Validated {model_identifier or 'provider'} successfully.",
            response_preview="OK",
        )

    async def list_models(self, api_key: str) -> ModelDiscoveryResult:
        assert api_key == "AIza-admin-global-key-1234"
        return ModelDiscoveryResult(
            success=True,
            supports_discovery=True,
            latency_ms=30,
            models=[
                DiscoveredModelInfo(
                    model_identifier="gemini-2.5-flash",
                    display_name="Gemini 2.5 Flash",
                    capabilities=["chat", "streaming", "vision"],
                )
            ],
            summary="Discovered one model.",
        )


def test_admin_global_provider_key_discovery_and_model_test(
    client, auth_headers_admin, monkeypatch
):
    monkeypatch.setattr(
        "app.services.provider_service.get_provider_adapter",
        lambda *_args, **_kwargs: _AdminProviderAdapter(),
    )

    created = client.post(
        "/api/v1/admin/providers",
        headers=auth_headers_admin,
        json={
            "provider_type": "gemini",
            "display_name": "Platform Gemini",
            "api_key": "AIza-admin-global-key-1234",
            "allowed_plan_slugs": ["free", "pro", "premium"],
        },
    )
    assert created.status_code == 201
    provider_id = created.json()["id"]

    listed = client.get("/api/v1/admin/providers", headers=auth_headers_admin)
    assert listed.status_code == 200
    provider = next(p for p in listed.json()["providers"] if p["id"] == provider_id)
    assert len(provider["credentials"]) == 1
    credential = provider["credentials"][0]
    assert credential["key_last4"] == "1234"
    assert "AIza-admin-global-key-1234" not in listed.text

    provider_test = client.post(
        f"/api/v1/admin/providers/{provider_id}/test?credential_id={credential['id']}",
        headers=auth_headers_admin,
    )
    assert provider_test.status_code == 200
    assert provider_test.json()["status"] == "success"

    discovery = client.post(
        f"/api/v1/admin/providers/{provider_id}/models/discover?credential_id={credential['id']}",
        headers=auth_headers_admin,
    )
    assert discovery.status_code == 200
    assert discovery.json()["discovered"] == 1
    model = discovery.json()["models"][0]
    assert model["is_enabled"] is False

    refreshed = client.get("/api/v1/admin/providers", headers=auth_headers_admin).json()
    admin_model = next(m for m in refreshed["models"] if m["id"] == model["id"])
    assert admin_model["api_keys"][0]["id"] == credential["id"]

    model_test = client.post(
        f"/api/v1/admin/models/{model['id']}/test",
        headers=auth_headers_admin,
    )
    assert model_test.status_code == 200
    assert model_test.json()["status"] == "success"
