"""OpenPyXL Excel export & validated configuration import service (secrets strictly excluded)."""

from datetime import datetime, timezone
from io import BytesIO
import secrets
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill
from sqlalchemy.orm import Session
from app.core.errors import AppError
from app.models.entities import AIModel, AIProvider, AppSetting, ChatMessage, Conversation, ProviderTestLog, TaskItem

FORBIDDEN_SECRET_COLUMNS = {
    "api_key",
    "encrypted_key",
    "nonce",
    "password",
    "token",
    "access_token",
    "refresh_token",
    "service_role_key",
    "jwt_secret",
    "master_key",
    "database_url",
    "secret",
}

ALLOWED_IMPORT_SHEETS = {"tasks", "settings"}

# Short-lived in-memory staged imports keyed by confirmation token -> (user_id, parsed_payload)
_STAGED_IMPORTS: dict[str, tuple[str, dict]] = {}


def sanitize_cell(value):
    """Prevent Excel formula injection by prefixing risky leading characters."""
    if value is None:
        return ""
    if isinstance(value, (int, float, bool)):
        return value
    text = str(value)
    if text and text[0] in {"=", "+", "-", "@", "\t", "\r"}:
        return f"'{text}"
    return text


def _style_header(ws, headers: list[str]) -> None:
    ws.append(headers)
    fill = PatternFill(start_color="4C1D95", end_color="4C1D95", fill_type="solid")
    font = Font(color="FFFFFF", bold=True)
    for cell in ws[1]:
        cell.fill = fill
        cell.font = font


def export_dataset_workbook(db: Session, *, user_id: str, dataset: str) -> bytes:
    """Build an .xlsx workbook for the requested dataset without any secrets."""
    wb = Workbook()
    ws = wb.active

    if dataset == "tasks":
        ws.title = "tasks"
        _style_header(ws, ["id", "title", "description", "status", "priority", "due_at", "scheduled_for", "completed_at"])
        rows = db.query(TaskItem).filter(TaskItem.user_id == user_id).order_by(TaskItem.created_at.desc()).all()
        for t in rows:
            ws.append([
                t.id,
                sanitize_cell(t.title),
                sanitize_cell(t.description),
                t.status,
                t.priority,
                t.due_at.isoformat() if t.due_at else "",
                t.scheduled_for.isoformat() if t.scheduled_for else "",
                t.completed_at.isoformat() if t.completed_at else "",
            ])
    elif dataset == "conversations":
        ws.title = "conversations"
        _style_header(ws, ["conversation_id", "title", "role", "content", "model_identifier", "status", "created_at"])
        convs = {
            c.id: c.title
            for c in db.query(Conversation).filter(Conversation.user_id == user_id, Conversation.is_archived.is_(False)).all()
        }
        msgs = (
            db.query(ChatMessage)
            .filter(ChatMessage.user_id == user_id, ChatMessage.conversation_id.in_(list(convs.keys()) or [""]))
            .order_by(ChatMessage.created_at.asc())
            .all()
        )
        for m in msgs:
            ws.append([
                m.conversation_id,
                sanitize_cell(convs.get(m.conversation_id, "")),
                m.role,
                sanitize_cell(m.content),
                sanitize_cell(m.model_identifier or ""),
                m.status,
                m.created_at.isoformat(),
            ])
    elif dataset == "reports":
        ws.title = "summary_report"
        _style_header(ws, ["metric", "value", "source"])
        conv_count = db.query(Conversation).filter(Conversation.user_id == user_id).count()
        msg_count = db.query(ChatMessage).filter(ChatMessage.user_id == user_id).count()
        provider_count = db.query(AIProvider).filter(AIProvider.user_id == user_id).count()
        model_count = db.query(AIModel).filter(AIModel.user_id == user_id).count()
        task_count = db.query(TaskItem).filter(TaskItem.user_id == user_id).count()
        test_count = db.query(ProviderTestLog).filter(ProviderTestLog.user_id == user_id).count()
        ws.append(["generated_at_utc", datetime.now(timezone.utc).isoformat(), "local_clock"])
        ws.append(["total_conversations", conv_count, "database_count"])
        ws.append(["total_messages", msg_count, "database_count"])
        ws.append(["configured_providers", provider_count, "database_count"])
        ws.append(["configured_models", model_count, "database_count"])
        ws.append(["total_tasks", task_count, "database_count"])
        ws.append(["provider_test_runs", test_count, "database_count"])
    elif dataset == "settings":
        ws.title = "settings"
        _style_header(ws, ["setting_key", "setting_value"])
        s = db.query(AppSetting).filter(AppSetting.user_id == user_id).first()
        if s:
            pairs = [
                ("ai_enabled", str(s.ai_enabled)),
                ("theme", s.theme),
                ("language", s.language),
                ("temperature", str(s.temperature)),
                ("max_output_tokens", str(s.max_output_tokens)),
                ("context_turns", str(s.context_turns)),
                ("stream_responses", str(s.stream_responses)),
                ("markdown_formatting", str(s.markdown_formatting)),
                ("concise_mode", str(s.concise_mode)),
                ("chat_retention_days", str(s.chat_retention_days)),
                ("finished_task_retention_days", str(s.finished_task_retention_days)),
            ]
            for k, v in pairs:
                ws.append([k, sanitize_cell(v)])
    else:
        raise AppError("INVALID_EXPORT_DATASET", f"Unsupported export dataset: {dataset}", status_code=422)

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def validate_import_workbook(user_id: str, file_bytes: bytes) -> dict:
    """Validate uploaded .xlsx structure, reject secret columns, and stage changes for confirmation."""
    try:
        wb = load_workbook(filename=BytesIO(file_bytes), read_only=True, data_only=True)
    except Exception as exc:
        raise AppError("INVALID_EXCEL_FILE", "Could not parse uploaded .xlsx workbook.", status_code=422) from exc

    errors: list[str] = []
    parsed_tasks: list[dict] = []
    parsed_settings: dict = {}

    for sheet_name in wb.sheetnames:
        if sheet_name not in ALLOWED_IMPORT_SHEETS:
            errors.append(f"Unsupported sheet '{sheet_name}'. Allowed sheets: tasks, settings.")
            continue

        ws = wb[sheet_name]
        rows = list(ws.iter_rows(values_only=True))
        if not rows:
            continue

        headers = [str(h or "").strip().lower() for h in rows[0]]
        for h in headers:
            if h in FORBIDDEN_SECRET_COLUMNS:
                errors.append(f"Forbidden secret column '{h}' found in sheet '{sheet_name}'.")

        if sheet_name == "tasks":
            if "title" not in headers:
                errors.append("Sheet 'tasks' must contain a 'title' column.")
                continue
            for idx, row in enumerate(rows[1:], start=2):
                record = dict(zip(headers, row))
                title = str(record.get("title") or "").strip()
                if not title:
                    errors.append(f"tasks row {idx}: 'title' cannot be empty.")
                    continue
                status = str(record.get("status") or "pending").strip().lower()
                if status not in {"pending", "in_progress", "scheduled", "completed", "cancelled"}:
                    errors.append(f"tasks row {idx}: invalid status '{status}'.")
                    continue
                priority = str(record.get("priority") or "medium").strip().lower()
                if priority not in {"low", "medium", "high"}:
                    errors.append(f"tasks row {idx}: invalid priority '{priority}'.")
                    continue
                parsed_tasks.append({
                    "title": title[:240],
                    "description": str(record.get("description") or ""),
                    "status": status,
                    "priority": priority,
                })

        if sheet_name == "settings":
            if "setting_key" not in headers or "setting_value" not in headers:
                errors.append("Sheet 'settings' must contain 'setting_key' and 'setting_value' columns.")
                continue
            for idx, row in enumerate(rows[1:], start=2):
                record = dict(zip(headers, row))
                key = str(record.get("setting_key") or "").strip()
                val = str(record.get("setting_value") or "").strip()
                if key.lower() in FORBIDDEN_SECRET_COLUMNS:
                    errors.append(f"settings row {idx}: secret key '{key}' cannot be imported.")
                    continue
                if key in {
                    "theme",
                    "language",
                    "temperature",
                    "max_output_tokens",
                    "context_turns",
                    "chat_retention_days",
                    "finished_task_retention_days",
                }:
                    parsed_settings[key] = val

    token = None
    if not errors:
        token = secrets.token_urlsafe(24)
        _STAGED_IMPORTS[token] = (
            user_id,
            {"tasks": parsed_tasks, "settings": parsed_settings},
        )

    return {
        "valid": len(errors) == 0,
        "errors": errors,
        "preview": {
            "tasks_count": len(parsed_tasks),
            "settings_keys": list(parsed_settings.keys()),
        },
        "confirmation_token": token,
    }


def confirm_staged_import(db: Session, *, user_id: str, token: str) -> dict:
    """Apply a previously validated import belonging to the authenticated user."""
    entry = _STAGED_IMPORTS.pop(token, None)
    if entry is None:
        raise AppError("IMPORT_TOKEN_INVALID", "Import confirmation token is invalid or expired.", status_code=404)
    owner_id, payload = entry
    if owner_id != user_id:
        raise AppError("FORBIDDEN", "Import token does not belong to current user.", status_code=403)

    created_tasks = 0
    for item in payload.get("tasks", []):
        db.add(
            TaskItem(
                user_id=user_id,
                title=item["title"],
                description=item["description"],
                status=item["status"],
                priority=item["priority"],
            )
        )
        created_tasks += 1

    updated_settings = 0
    settings_row = db.query(AppSetting).filter(AppSetting.user_id == user_id).first()
    if settings_row and payload.get("settings"):
        s_data = payload["settings"]
        if "theme" in s_data and s_data["theme"] in {"dark", "light"}:
            settings_row.theme = s_data["theme"]
            updated_settings += 1
        if "language" in s_data:
            settings_row.language = s_data["language"][:16]
            updated_settings += 1
        if "temperature" in s_data:
            try:
                t = float(s_data["temperature"])
                if 0.0 <= t <= 2.0:
                    settings_row.temperature = t
                    updated_settings += 1
            except ValueError:
                pass
        if "max_output_tokens" in s_data:
            try:
                m = int(s_data["max_output_tokens"])
                if 64 <= m <= 200000:
                    settings_row.max_output_tokens = m
                    updated_settings += 1
            except ValueError:
                pass

    db.commit()
    return {"tasks_imported": created_tasks, "settings_updated": updated_settings}
