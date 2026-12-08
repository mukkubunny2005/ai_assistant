"""Automated test suite for the Personal AI Assistant OneDrive Excel FastAPI backend."""

from __future__ import annotations

import json
import re
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from auth import AuthConfig, GraphAuthManager
from graph_excel import OneDriveExcelService, encode_onedrive_share_url
from main import DEFAULT_ONEDRIVE_SHARE_URL, create_app


class FakeWorkbookTransport:
    """In-memory Microsoft Graph Workbook simulator for offline FastAPI tests."""

    def __init__(
        self,
        *,
        initial_sheets: dict[str, list[list[Any]]] | None = None,
        fail_401_once: bool = False,
        rate_limit_once: bool = False,
    ) -> None:
        self.sheets: dict[str, list[list[Any]]] = (
            initial_sheets if initial_sheets is not None else {"Sheet1": [[""]]}
        )
        self.fail_401_once = fail_401_once
        self.rate_limit_once = rate_limit_once
        self.requests: list[tuple[str, str]] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.requests.append((request.method, str(request.url)))

        if self.fail_401_once:
            self.fail_401_once = False
            return httpx.Response(
                401,
                json={"error": {"code": "InvalidAuthenticationToken", "message": "Token expired"}},
            )

        if self.rate_limit_once:
            self.rate_limit_once = False
            return httpx.Response(
                429,
                headers={"Retry-After": "0"},
                json={"error": {"code": "activityLimitReached", "message": "Throttled"}},
            )

        path = request.url.path

        if path.endswith("/workbook/worksheets") and request.method == "GET":
            return httpx.Response(
                200,
                json={"value": [{"id": name, "name": name} for name in self.sheets]},
            )

        if path.endswith("/workbook/worksheets/add") and request.method == "POST":
            body = json.loads(request.content.decode("utf-8"))
            name = body["name"]
            self.sheets.setdefault(name, [[""]])
            return httpx.Response(201, json={"id": name, "name": name})

        ws_match = re.search(r"/worksheets\('([^']+)'\)/(.*)$", path)
        if not ws_match:
            return httpx.Response(
                404, json={"error": {"code": "itemNotFound", "message": "Unknown path"}}
            )

        sheet_name = ws_match.group(1)
        action = ws_match.group(2)

        if sheet_name not in self.sheets:
            return httpx.Response(
                404,
                json={"error": {"code": "ItemNotFound", "message": f"Missing sheet {sheet_name}"}},
            )

        grid = self.sheets[sheet_name]

        if action.startswith("usedRange") and request.method == "GET":
            return httpx.Response(
                200,
                json={
                    "address": f"{sheet_name}!A1",
                    "rowCount": len(grid),
                    "values": grid,
                },
            )

        range_del_match = re.match(r"range\(address='([A-Z]+)(\d+):([A-Z]+)(\d+)'\)/delete$", action)
        if range_del_match and request.method == "POST":
            start_row = int(range_del_match.group(2)) - 1
            end_row = int(range_del_match.group(4)) - 1
            del grid[start_row : end_row + 1]
            if not grid:
                grid.append([""])
            return httpx.Response(204)

        range_patch_match = re.match(r"range\(address='([A-Z]+)(\d+):([A-Z]+)(\d+)'\)$", action)
        if range_patch_match and request.method == "PATCH":
            body = json.loads(request.content.decode("utf-8"))
            values = body["values"]
            start_row = int(range_patch_match.group(2)) - 1
            while len(grid) < start_row + len(values):
                grid.append([""] * len(values[0]))
            for offset, row_vals in enumerate(values):
                grid[start_row + offset] = list(row_vals)
            return httpx.Response(200, json={"values": values})

        return httpx.Response(
            404, json={"error": {"code": "invalidRequest", "message": f"Unhandled {action}"}}
        )


def _build_test_client(transport_sim: FakeWorkbookTransport) -> TestClient:
    http_client = httpx.AsyncClient(transport=httpx.MockTransport(transport_sim.handler))
    auth = GraphAuthManager(AuthConfig(static_access_token="test-token-123"))
    service = OneDriveExcelService(
        http_client=http_client,
        auth_manager=auth,
        share_url=DEFAULT_ONEDRIVE_SHARE_URL,
        max_retries=2,
    )
    app = create_app(excel_service=service, http_client=http_client)
    return TestClient(app)


def test_encode_onedrive_share_url_spec() -> None:
    share_id = encode_onedrive_share_url(DEFAULT_ONEDRIVE_SHARE_URL)
    assert share_id.startswith("u!")
    assert "=" not in share_id
    assert "/" not in share_id
    assert "+" not in share_id
    # Already-encoded share IDs pass through untouched.
    assert encode_onedrive_share_url(share_id) == share_id


def test_tasks_crud_and_sheet_auto_creation() -> None:
    sim = FakeWorkbookTransport()
    with _build_test_client(sim) as client:
        # Initially empty after auto-creating sheets & headers.
        res = client.get("/tasks")
        assert res.status_code == 200
        assert res.json() == []
        assert {"Tasks", "ChatHistory", "Settings"}.issubset(sim.sheets.keys())

        # Create task
        created = client.post(
            "/tasks",
            json={
                "title": "Study AI for exams",
                "due_datetime": "2026-12-09T09:00:00Z",
                "status": "Pending",
            },
        )
        assert created.status_code == 201
        task = created.json()
        task_id = task["task_id"]
        assert task["title"] == "Study AI for exams"
        assert task["status"] == "Pending"

        # Mark Finished
        patched = client.patch(f"/tasks/{task_id}", json={"status": "Finished"})
        assert patched.status_code == 200
        assert patched.json()["status"] == "Finished"

        # Filter by status
        finished = client.get("/tasks?status=Finished").json()
        assert len(finished) == 1
        assert finished[0]["task_id"] == task_id

        # Delete task
        deleted = client.delete(f"/tasks/{task_id}")
        assert deleted.status_code == 200
        assert deleted.json() == {"deleted": True, "task_id": task_id}
        assert client.get("/tasks").json() == []


def test_chat_and_settings_endpoints() -> None:
    sim = FakeWorkbookTransport()
    with _build_test_client(sim) as client:
        # Chat history POST + GET
        c1 = client.post("/chat", json={"sender": "user", "message": "What can you do?"})
        c2 = client.post(
            "/chat",
            json={"sender": "assistant", "message": "I can manage your tasks!"},
        )
        assert c1.status_code == 201
        assert c2.status_code == 201
        history = client.get("/chat").json()
        assert [m["sender"] for m in history] == ["user", "assistant"]

        # Settings default GET -> PUT -> GET
        defaults = client.get("/settings").json()
        assert defaults["dark_theme"] is True

        updated = client.put(
            "/settings",
            json={
                "user_name": "Wilson Lubin",
                "email": "wilson@gmail.com",
                "ai_model": "gemini-3.5-flash-lite",
                "screen_read": True,
                "dark_theme": True,
            },
        )
        assert updated.status_code == 200
        assert updated.json()["user_name"] == "Wilson Lubin"
        assert updated.json()["screen_read"] is True


def test_rate_limit_retry_and_expired_token_error() -> None:
    sim_retry = FakeWorkbookTransport(rate_limit_once=True)
    with _build_test_client(sim_retry) as client:
        res = client.get("/tasks")
        assert res.status_code == 200

    sim_expired = FakeWorkbookTransport(fail_401_once=True)
    with _build_test_client(sim_expired) as client:
        res = client.get("/tasks")
        assert res.status_code == 401
        assert res.json()["error_code"] == "token_expired"
