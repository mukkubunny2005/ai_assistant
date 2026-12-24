"""Tests for tasks, authorized automations, privacy, analytics, and OpenPyXL Excel secret exclusion."""

from io import BytesIO
from openpyxl import Workbook, load_workbook


def test_tasks_and_authorized_automations(client, auth_headers_user_a):
    task = client.post(
        "/api/v1/tasks",
        headers=auth_headers_user_a,
        json={"title": "Verify migrations", "priority": "high"},
    )
    assert task.status_code == 201
    task_id = task.json()["id"]

    done = client.post(f"/api/v1/tasks/{task_id}/complete", headers=auth_headers_user_a)
    assert done.status_code == 200
    assert done.json()["status"] == "completed"

    # Automation requiring explicit authorization cannot run before authorization
    auto = client.post(
        "/api/v1/automations",
        headers=auth_headers_user_a,
        json={
            "name": "Summarize Tasks",
            "trigger_type": "manual",
            "action_type": "summarize_tasks",
            "requires_authorization": True,
        },
    ).json()

    blocked = client.post(f"/api/v1/automations/{auto['id']}/run", headers=auth_headers_user_a)
    assert blocked.status_code == 403

    client.patch(
        f"/api/v1/automations/{auto['id']}",
        headers=auth_headers_user_a,
        json={"is_authorized": True, "is_enabled": True},
    )
    ok = client.post(f"/api/v1/automations/{auto['id']}/run", headers=auth_headers_user_a)
    assert ok.status_code == 200
    assert ok.json()["status"] == "success"


def test_excel_export_excludes_secrets_and_validates_imports(client, auth_headers_user_a):
    # Add a provider + API key + task
    prov = client.post(
        "/api/v1/providers",
        headers=auth_headers_user_a,
        json={"provider_type": "openai", "display_name": "OpenAI"},
    ).json()
    secret_key = "sk-never-export-this-secret-8888"
    client.post(
        "/api/v1/credentials",
        headers=auth_headers_user_a,
        json={"provider_id": prov["id"], "label": "Secret", "api_key": secret_key},
    )
    client.post(
        "/api/v1/tasks",
        headers=auth_headers_user_a,
        json={"title": "=FORMULA_INJECTION_TEST", "description": "safe"},
    )

    # Export tasks & settings -> ensure secret never appears and formula is escaped
    for dataset in ("tasks", "settings", "reports"):
        res = client.get(f"/api/v1/excel/export/{dataset}", headers=auth_headers_user_a)
        assert res.status_code == 200
        assert secret_key.encode() not in res.content

    tasks_res = client.get("/api/v1/excel/export/tasks", headers=auth_headers_user_a)
    wb = load_workbook(BytesIO(tasks_res.content))
    ws = wb["tasks"]
    assert ws["B2"].value == "'=FORMULA_INJECTION_TEST"

    # Reject workbook containing forbidden secret column
    bad_wb = Workbook()
    bad_ws = bad_wb.active
    bad_ws.title = "tasks"
    bad_ws.append(["title", "api_key"])
    bad_ws.append(["Bad Row", "sk-leak"])
    buf = BytesIO()
    bad_wb.save(buf)

    val_res = client.post(
        "/api/v1/excel/import/validate",
        headers=auth_headers_user_a,
        files={"file": ("bad.xlsx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert val_res.status_code == 200
    assert val_res.json()["valid"] is False
    assert any("api_key" in err for err in val_res.json()["errors"])

    # Accept valid tasks workbook + confirm
    good_wb = Workbook()
    good_ws = good_wb.active
    good_ws.title = "tasks"
    good_ws.append(["title", "description", "status", "priority"])
    good_ws.append(["Imported Task", "From Excel", "pending", "high"])
    gbuf = BytesIO()
    good_wb.save(gbuf)

    good_val = client.post(
        "/api/v1/excel/import/validate",
        headers=auth_headers_user_a,
        files={"file": ("good.xlsx", gbuf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert good_val.json()["valid"] is True
    token = good_val.json()["confirmation_token"]

    conf = client.post(
        "/api/v1/excel/import/confirm",
        headers=auth_headers_user_a,
        json={"token": token},
    )
    assert conf.status_code == 200
    assert conf.json()["tasks_imported"] == 1
