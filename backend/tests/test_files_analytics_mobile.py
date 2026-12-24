"""Tests for AI File Analysis Center, Advanced Token/Cost Analytics, Chat Attachments, and Mobile Sync Prep."""

import io
import zipfile
from openpyxl import Workbook
from app.integrations.base import ChatCompletionResult


class _FileAnalyticsAdapter:
    last_prompt: str = ""

    async def generate_chat(self, api_key: str, payload) -> ChatCompletionResult:
        _FileAnalyticsAdapter.last_prompt = payload.messages[-1]["content"]
        return ChatCompletionResult(
            success=True,
            content=f"Analyzed with {payload.model_identifier}",
            latency_ms=48,
            usage_metadata={"input_tokens": 120, "output_tokens": 80, "total_tokens": 200},
            usage_source="provider_reported",
        )


def _make_sample_xlsx_bytes() -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Metrics"
    ws.append(["Department", "Budget"])
    ws.append(["AI Engineering", "42000"])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _make_sample_docx_bytes() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr(
            "word/document.xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            "<w:body><w:p><w:r><w:t>Quarterly AI Controller Report</w:t></w:r></w:p></w:body>"
            "</w:document>",
        )
    return buf.getvalue()


def test_file_analysis_chat_attachments_analytics_and_mobile_sync(
    client, auth_headers_user_a, auth_headers_user_b, monkeypatch
):
    monkeypatch.setattr(
        "app.services.provider_service.get_provider_adapter",
        lambda *_args, **_kwargs: _FileAnalyticsAdapter(),
    )
    monkeypatch.setattr(
        "app.services.file_service.get_provider_adapter",
        lambda *_args, **_kwargs: _FileAnalyticsAdapter(),
    )
    monkeypatch.setattr(
        "app.services.chat_service.get_provider_adapter",
        lambda *_args, **_kwargs: _FileAnalyticsAdapter(),
    )

    # Setup provider, key, and enabled model for User A
    prov = client.post(
        "/api/v1/providers",
        headers=auth_headers_user_a,
        json={"provider_type": "openai", "display_name": "OpenAI Files"},
    ).json()
    client.post(
        "/api/v1/credentials",
        headers=auth_headers_user_a,
        json={"provider_id": prov["id"], "label": "Key", "api_key": "sk-test-files-9999"},
    )
    model = client.post(
        "/api/v1/models/manual",
        headers=auth_headers_user_a,
        json={
            "provider_id": prov["id"],
            "model_identifier": "gpt-4o-mini",
            "display_name": "GPT-4o mini",
            "is_enabled": True,
        },
    ).json()
    client.patch(
        "/api/v1/settings",
        headers=auth_headers_user_a,
        json={"default_provider_id": prov["id"], "default_model_id": model["id"]},
    )

    # 1. Invalid PNG signature rejected cleanly
    bad_png = client.post(
        "/api/v1/files/upload",
        headers=auth_headers_user_a,
        files={"file": ("fake.png", b"NOT_A_PNG", "image/png")},
    )
    assert bad_png.status_code == 422

    # 2. Valid XLSX & DOCX extraction succeeds and respects user isolation
    xlsx_res = client.post(
        "/api/v1/files/upload",
        headers=auth_headers_user_a,
        files={
            "file": (
                "metrics.xlsx",
                _make_sample_xlsx_bytes(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert xlsx_res.status_code == 201
    xlsx_file = xlsx_res.json()
    assert "AI Engineering" in (xlsx_file["extracted_text"] or "")

    docx_res = client.post(
        "/api/v1/files/upload",
        headers=auth_headers_user_a,
        files={
            "file": (
                "report.docx",
                _make_sample_docx_bytes(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert docx_res.status_code == 201
    docx_file = docx_res.json()
    assert "Quarterly AI Controller Report" in (docx_file["extracted_text"] or "")

    # User B cannot access or analyze User A's file
    assert client.get(f"/api/v1/files/{xlsx_file['id']}", headers=auth_headers_user_b).status_code == 404
    assert (
        client.post(
            f"/api/v1/files/{xlsx_file['id']}/analyze",
            headers=auth_headers_user_b,
            json={"prompt": "Steal summary"},
        ).status_code
        == 404
    )

    # 3. AI File Analysis runs and stores result + token/cost analytics
    ana_res = client.post(
        f"/api/v1/files/{xlsx_file['id']}/analyze",
        headers=auth_headers_user_a,
        json={"prompt": "What is the AI Engineering budget?"},
    )
    assert ana_res.status_code == 200
    assert ana_res.json()["status"] == "completed"
    assert "AI Engineering | 42000" in _FileAnalyticsAdapter.last_prompt

    # 4. AI Chat with attached file IDs injects document context cleanly
    conv = client.post(
        "/api/v1/conversations",
        headers=auth_headers_user_a,
        json={"title": "Doc Chat", "provider_id": prov["id"], "model_id": model["id"]},
    ).json()
    chat_res = client.post(
        "/api/v1/chat/completions",
        headers=auth_headers_user_a,
        json={
            "conversation_id": conv["id"],
            "prompt": "Summarize attached doc",
            "attachment_ids": [docx_file["id"]],
        },
    )
    assert chat_res.status_code == 200
    assert "Quarterly AI Controller Report" in _FileAnalyticsAdapter.last_prompt
    assert chat_res.json()["user_message"]["attachment_ids"] == [docx_file["id"]]

    # 5. Advanced Analytics reports exact input/output tokens, model stats, and reference cost
    analytics = client.get("/api/v1/analytics/overview", headers=auth_headers_user_a)
    assert analytics.status_code == 200
    a_data = analytics.json()
    assert a_data["token_usage"]["total_input_tokens"] == 240
    assert a_data["token_usage"]["total_output_tokens"] == 160
    assert a_data["token_usage"]["total_tokens"] == 400
    assert a_data["token_usage"]["cost_source"] == "estimated"
    assert a_data["token_usage"]["estimated_cost_usd"] > 0
    assert len(a_data["model_usage"]) >= 1

    # 6. Mobile device registration & sync prep endpoint returns entitlements + allowed models
    dev_reg = client.post(
        "/api/v1/devices/register",
        headers=auth_headers_user_a,
        json={"device_name": "Pixel Test", "platform": "android", "app_version": "1.2.0"},
    )
    assert dev_reg.status_code == 201
    dev_id = dev_reg.json()["id"]

    dev_sync = client.post(f"/api/v1/devices/{dev_id}/sync", headers=auth_headers_user_a)
    assert dev_sync.status_code == 200
    assert dev_sync.json()["default_model_id"] == model["id"]
    assert any(m["model_identifier"] == "gpt-4o-mini" for m in dev_sync.json()["allowed_models"])

    # Clean up file
    assert client.delete(f"/api/v1/files/{xlsx_file['id']}", headers=auth_headers_user_a).status_code == 204
