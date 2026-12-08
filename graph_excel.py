"""Microsoft Graph API service for reading and writing the OneDrive Excel workbook."""

from __future__ import annotations

import asyncio
import base64
import logging
import random
import re
import urllib.parse
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

import httpx

from auth import GraphAuthError, GraphAuthManager
from models import (
    ChatMessageCreate,
    ChatMessageResponse,
    SettingsResponse,
    SettingsUpdate,
    TaskCreate,
    TaskResponse,
    TaskUpdate,
)

logger = logging.getLogger(__name__)

GRAPH_BASE_URL = "https://graph.microsoft.com/v1.0"

TASKS_SHEET = "Tasks"
CHAT_SHEET = "ChatHistory"
SETTINGS_SHEET = "Settings"

WORKSHEET_SCHEMAS: dict[str, list[str]] = {
    TASKS_SHEET: ["task_id", "title", "due_datetime", "status", "created_at"],
    CHAT_SHEET: ["message_id", "sender", "message", "timestamp"],
    SETTINGS_SHEET: ["user_name", "email", "ai_model", "screen_read", "dark_theme"],
}

DEFAULT_SETTINGS = SettingsResponse(
    user_name="Personal AI User",
    email="",
    ai_model="gemini-3.5-flash-lite",
    screen_read=False,
    dark_theme=True,
)


class GraphApiError(Exception):
    """Base exception for Microsoft Graph REST failures."""

    def __init__(
        self,
        message: str,
        status_code: int = 502,
        error_code: str = "graph_api_error",
        retry_after: int | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code
        self.retry_after = retry_after


class GraphRateLimitError(GraphApiError):
    """Raised when Microsoft Graph throttles requests even after retries."""

    def __init__(self, message: str, retry_after: int = 5) -> None:
        super().__init__(
            message=message,
            status_code=429,
            error_code="graph_rate_limited",
            retry_after=retry_after,
        )


class GraphNotFoundError(GraphApiError):
    """Raised when the shared workbook, driveItem, or target record is missing."""

    def __init__(self, message: str, error_code: str = "not_found") -> None:
        super().__init__(message=message, status_code=404, error_code=error_code)


class GraphPermissionError(GraphApiError):
    """Raised when the token lacks edit permission on the shared OneDrive workbook."""

    def __init__(self, message: str) -> None:
        super().__init__(
            message=message,
            status_code=403,
            error_code="insufficient_permissions",
        )


def encode_onedrive_share_url(sharing_url: str) -> str:
    """Convert a OneDrive sharing URL (`1drv.ms`) to a Graph `/shares/{shareId}` token.

    Spec: UTF-8 -> standard Base64 -> strip trailing `=` -> replace `/` with `_`
    and `+` with `-` -> prepend `u!`. Passes existing `u!...` share IDs unchanged.
    """
    cleaned = sharing_url.strip()
    if not cleaned:
        raise ValueError("ONEDRIVE_SHARE_URL must not be empty.")
    if cleaned.startswith("u!"):
        return cleaned

    raw_b64 = base64.b64encode(cleaned.encode("utf-8")).decode("ascii")
    url_safe = raw_b64.rstrip("=").replace("/", "_").replace("+", "-")
    return f"u!{url_safe}"


def column_index_to_letter(index: int) -> str:
    """Convert 1-based column index (1 -> 'A', 5 -> 'E', 27 -> 'AA') to Excel column label."""
    if index < 1:
        raise ValueError("Column index must be >= 1")
    parts: list[str] = []
    while index > 0:
        index, rem = divmod(index - 1, 26)
        parts.append(chr(65 + rem))
    return "".join(reversed(parts))


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _normalize_header(raw: Any) -> str:
    return re.sub(r"[^a-z0-9]+", "_", str(raw or "").strip().lower()).strip("_")


def _sanitize_excel_text(value: str) -> str:
    """Prevent accidental Excel formula evaluation when storing user-supplied text."""
    if value.startswith("="):
        return f"'{value}"
    return value


def _cell_to_str(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    text = str(value).strip()
    # Strip protective formula apostrophe if Excel returned it literally.
    if text.startswith("'="):
        return text[1:]
    return text


def _cell_to_bool(value: Any, default: bool = False) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value != 0
    if value is None:
        return default
    normalized = str(value).strip().lower()
    if normalized in {"true", "1", "yes", "on"}:
        return True
    if normalized in {"false", "0", "no", "off"}:
        return False
    return default


def _parse_retry_after(header_value: str | None, attempt: int) -> float:
    if header_value:
        try:
            seconds = float(header_value.strip())
            if seconds >= 0:
                return min(seconds, 60.0)
        except ValueError:
            pass
    # Exponential backoff with bounded jitter when Retry-After is absent or non-numeric.
    return min((2.0**attempt) + random.uniform(0.2, 0.9), 30.0)


def _extract_graph_error(response: httpx.Response) -> tuple[str, str]:
    try:
        payload = response.json()
        err = payload.get("error", {}) if isinstance(payload, dict) else {}
        code = str(err.get("code") or "")
        message = str(err.get("message") or "")
        return code, message or response.text
    except ValueError:
        return "", response.text or f"HTTP {response.status_code}"


class OneDriveExcelService:
    """Async repository storing Tasks, ChatHistory, and Settings in OneDrive Excel."""

    def __init__(
        self,
        http_client: httpx.AsyncClient,
        auth_manager: GraphAuthManager,
        share_url: str,
        max_retries: int = 4,
    ) -> None:
        self._http = http_client
        self._auth = auth_manager
        self.share_url = share_url
        self.share_id = encode_onedrive_share_url(share_url)
        self.workbook_base = f"{GRAPH_BASE_URL}/shares/{self.share_id}/driveItem/workbook"
        self.max_retries = max(0, max_retries)
        self._write_lock = asyncio.Lock()
        self._schema_lock = asyncio.Lock()
        self._schema_initialized = False

    @property
    def is_initialized(self) -> bool:
        """Whether the workbook worksheets and headers have been verified."""
        return self._schema_initialized

    def _worksheet_url(self, sheet_name: str) -> str:
        escaped = sheet_name.replace("'", "''")
        encoded = urllib.parse.quote(escaped, safe="")
        return f"{self.workbook_base}/worksheets('{encoded}')"

    async def _request(
        self,
        method: str,
        url: str,
        *,
        json: dict[str, Any] | None = None,
        allow_404: bool = False,
        recover_missing_sheet: bool = True,
    ) -> dict[str, Any] | None:
        """Execute a Graph API call with auth refresh, rate-limit backoff, and sheet recovery."""
        refreshed_auth = False
        recovered_schema = False
        attempt = 0

        while True:
            token = await self._auth.get_access_token()
            headers = {
                "Authorization": f"Bearer {token}",
                "Accept": "application/json",
            }
            if json is not None:
                headers["Content-Type"] = "application/json"

            try:
                response = await self._http.request(method, url, headers=headers, json=json)
            except httpx.RequestError as exc:
                if attempt < self.max_retries:
                    delay = _parse_retry_after(None, attempt)
                    logger.warning(
                        "Graph network error (%s %s): %s. Retrying in %.2fs",
                        method,
                        url,
                        exc,
                        delay,
                    )
                    await asyncio.sleep(delay)
                    attempt += 1
                    continue
                raise GraphApiError(
                    f"Failed to reach Microsoft Graph API: {exc}",
                    status_code=503,
                    error_code="graph_unreachable",
                ) from exc

            if response.status_code == 401:
                if not refreshed_auth:
                    logger.info("Graph returned 401; invalidating token and retrying once.")
                    self._auth.invalidate_token()
                    refreshed_auth = True
                    continue
                _, msg = _extract_graph_error(response)
                raise GraphAuthError(
                    f"Microsoft Graph rejected the bearer token: {msg}",
                    error_code="token_expired",
                )

            if response.status_code == 403:
                code, msg = _extract_graph_error(response)
                raise GraphPermissionError(
                    f"Permission denied accessing OneDrive Excel workbook [{code}]: {msg}. "
                    "Ensure the link grants Edit access and the token has Files.ReadWrite scope."
                )

            if response.status_code in {429, 502, 503, 504, 423}:
                if attempt < self.max_retries:
                    delay = _parse_retry_after(response.headers.get("Retry-After"), attempt)
                    logger.warning(
                        "Graph transient HTTP %s on %s %s; retrying in %.2fs",
                        response.status_code,
                        method,
                        url,
                        delay,
                    )
                    await asyncio.sleep(delay)
                    attempt += 1
                    continue
                if response.status_code == 429:
                    retry_after = int(_parse_retry_after(response.headers.get("Retry-After"), attempt))
                    raise GraphRateLimitError(
                        "Microsoft Graph API rate limit exceeded. Please retry shortly.",
                        retry_after=retry_after,
                    )
                _, msg = _extract_graph_error(response)
                raise GraphApiError(
                    f"Microsoft Graph temporarily unavailable (HTTP {response.status_code}): {msg}",
                    status_code=503,
                    error_code="graph_unavailable",
                )

            if response.status_code == 409:
                code, msg = _extract_graph_error(response)
                if "lock" in code.lower() or "busy" in code.lower() or "editmode" in code.lower():
                    if attempt < self.max_retries:
                        delay = _parse_retry_after(None, attempt)
                        await asyncio.sleep(delay)
                        attempt += 1
                        continue
                raise GraphApiError(
                    f"OneDrive workbook conflict [{code}]: {msg}",
                    status_code=409,
                    error_code="workbook_conflict",
                )

            if response.status_code == 404:
                code, msg = _extract_graph_error(response)
                if (
                    recover_missing_sheet
                    and not recovered_schema
                    and "/worksheets('" in url
                ):
                    logger.warning(
                        "Worksheet endpoint returned 404 (%s); attempting schema recovery.",
                        msg,
                    )
                    recovered_schema = True
                    self._schema_initialized = False
                    await self.ensure_workbook_schema(force=True)
                    continue
                if allow_404:
                    return None
                raise GraphNotFoundError(
                    f"OneDrive resource not found [{code}]: {msg}. "
                    "Verify ONEDRIVE_SHARE_URL points to an accessible .xlsx file.",
                    error_code="workbook_not_found",
                )

            if response.status_code >= 400:
                code, msg = _extract_graph_error(response)
                raise GraphApiError(
                    f"Microsoft Graph API error [{response.status_code} {code}]: {msg}",
                    status_code=response.status_code if response.status_code < 500 else 502,
                    error_code="graph_api_error",
                )

            if response.status_code == 204 or not response.content:
                return None

            return response.json()

    async def ensure_workbook_schema(self, force: bool = False) -> list[str]:
        """Ensure `Tasks`, `ChatHistory`, and `Settings` worksheets and headers exist."""
        if self._schema_initialized and not force:
            return list(WORKSHEET_SCHEMAS.keys())

        async with self._schema_lock:
            if self._schema_initialized and not force:
                return list(WORKSHEET_SCHEMAS.keys())

            data = await self._request(
                "GET",
                f"{self.workbook_base}/worksheets",
                recover_missing_sheet=False,
            )
            existing_names = {
                str(ws.get("name", ""))
                for ws in (data or {}).get("value", [])
                if ws.get("name")
            }

            for sheet_name, expected_headers in WORKSHEET_SCHEMAS.items():
                if sheet_name not in existing_names:
                    logger.info("Creating missing worksheet `%s` in OneDrive workbook.", sheet_name)
                    try:
                        await self._request(
                            "POST",
                            f"{self.workbook_base}/worksheets/add",
                            json={"name": sheet_name},
                            recover_missing_sheet=False,
                        )
                    except GraphApiError as exc:
                        # Ignore harmless conflict if another replica created the sheet concurrently.
                        if exc.status_code != 409:
                            raise
                    await self._write_header_row(sheet_name, expected_headers)
                else:
                    await self._ensure_header_row(sheet_name, expected_headers)

            self._schema_initialized = True
            return sorted(existing_names | set(WORKSHEET_SCHEMAS.keys()))

    async def _write_header_row(self, sheet_name: str, headers: list[str]) -> None:
        end_col = column_index_to_letter(len(headers))
        url = f"{self._worksheet_url(sheet_name)}/range(address='A1:{end_col}1')"
        await self._request(
            "PATCH",
            url,
            json={"values": [headers]},
            recover_missing_sheet=False,
        )

    async def _ensure_header_row(self, sheet_name: str, expected_headers: list[str]) -> None:
        used = await self._get_used_range_values(sheet_name, recover_missing_sheet=False)
        if not used or not any(_cell_to_str(cell) for cell in used[0]):
            await self._write_header_row(sheet_name, expected_headers)

    async def _get_used_range_values(
        self,
        sheet_name: str,
        *,
        recover_missing_sheet: bool = True,
    ) -> list[list[Any]]:
        url = f"{self._worksheet_url(sheet_name)}/usedRange(valuesOnly=true)"
        data = await self._request(
            "GET",
            url,
            allow_404=True,
            recover_missing_sheet=recover_missing_sheet,
        )
        if not data:
            return []
        values = data.get("values") or []
        return values if isinstance(values, list) else []

    async def _read_sheet_rows(
        self, sheet_name: str
    ) -> tuple[dict[str, int], list[tuple[int, list[Any]]]]:
        """Return normalized header->index map and `(1_based_excel_row, raw_row)` non-empty rows."""
        await self.ensure_workbook_schema()
        values = await self._get_used_range_values(sheet_name)
        expected_headers = WORKSHEET_SCHEMAS[sheet_name]

        if not values or not any(_cell_to_str(cell) for cell in values[0]):
            await self._write_header_row(sheet_name, expected_headers)
            col_map = {col: idx for idx, col in enumerate(expected_headers)}
            return col_map, []

        header_row = values[0]
        col_map: dict[str, int] = {}
        for idx, cell in enumerate(header_row):
            normalized = _normalize_header(cell)
            if normalized:
                col_map[normalized] = idx

        # Fall back to positional indices for any missing standard headers.
        for default_idx, col in enumerate(expected_headers):
            col_map.setdefault(col, default_idx)

        rows: list[tuple[int, list[Any]]] = []
        for offset, row in enumerate(values[1:], start=2):
            if any(_cell_to_str(cell) != "" for cell in row):
                rows.append((offset, row))
        return col_map, rows

    @staticmethod
    def _cell_from_row(row: list[Any], col_map: dict[str, int], column: str) -> Any:
        idx = col_map.get(column)
        if idx is None or idx >= len(row):
            return None
        return row[idx]

    @staticmethod
    def _next_append_row(rows: list[tuple[int, list[Any]]]) -> int:
        if not rows:
            return 2
        return max(row_idx for row_idx, _ in rows) + 1

    async def _write_row(
        self,
        sheet_name: str,
        row_index: int,
        row_values: list[Any],
    ) -> None:
        end_col = column_index_to_letter(len(row_values))
        url = f"{self._worksheet_url(sheet_name)}/range(address='A{row_index}:{end_col}{row_index}')"
        await self._request("PATCH", url, json={"values": [row_values]})

    async def _delete_row(self, sheet_name: str, row_index: int, width: int) -> None:
        end_col = column_index_to_letter(width)
        url = (
            f"{self._worksheet_url(sheet_name)}/"
            f"range(address='A{row_index}:{end_col}{row_index}')/delete"
        )
        await self._request("POST", url, json={"shift": "Up"})

    # ------------------------------------------------------------------
    # Tasks Sheet Operations
    # ------------------------------------------------------------------

    def _row_to_task(self, row: list[Any], col_map: dict[str, int]) -> TaskResponse:
        raw_status = _cell_to_str(self._cell_from_row(row, col_map, "status"))
        status = "Finished" if raw_status.lower() in {"finished", "completed", "done"} else "Pending"
        return TaskResponse(
            task_id=_cell_to_str(self._cell_from_row(row, col_map, "task_id")),
            title=_cell_to_str(self._cell_from_row(row, col_map, "title")),
            due_datetime=_cell_to_str(self._cell_from_row(row, col_map, "due_datetime")),
            status=status,
            created_at=_cell_to_str(self._cell_from_row(row, col_map, "created_at")),
        )

    async def list_tasks(self, status_filter: str | None = None) -> list[TaskResponse]:
        col_map, rows = await self._read_sheet_rows(TASKS_SHEET)
        tasks = [self._row_to_task(row, col_map) for _, row in rows]
        tasks = [t for t in tasks if t.task_id or t.title]
        if status_filter:
            target = status_filter.strip().lower()
            tasks = [t for t in tasks if t.status.lower() == target]
        return tasks

    async def create_task(self, payload: TaskCreate) -> TaskResponse:
        task = TaskResponse(
            task_id=(payload.task_id or "").strip() or f"tsk_{uuid4().hex[:12]}",
            title=payload.title,
            due_datetime=payload.due_datetime,
            status=payload.status,
            created_at=(payload.created_at or "").strip() or _utc_now_iso(),
        )
        async with self._write_lock:
            col_map, rows = await self._read_sheet_rows(TASKS_SHEET)
            row_values = self._build_ordered_row(
                TASKS_SHEET,
                col_map,
                {
                    "task_id": _sanitize_excel_text(task.task_id),
                    "title": _sanitize_excel_text(task.title),
                    "due_datetime": _sanitize_excel_text(task.due_datetime),
                    "status": task.status,
                    "created_at": _sanitize_excel_text(task.created_at),
                },
            )
            next_row = self._next_append_row(rows)
            await self._write_row(TASKS_SHEET, next_row, row_values)
        return task

    async def update_task(self, task_id: str, payload: TaskUpdate) -> TaskResponse:
        async with self._write_lock:
            col_map, rows = await self._read_sheet_rows(TASKS_SHEET)
            match: tuple[int, TaskResponse] | None = None
            for row_idx, row in rows:
                parsed = self._row_to_task(row, col_map)
                if parsed.task_id == task_id:
                    match = (row_idx, parsed)
                    break

            if match is None:
                raise GraphNotFoundError(
                    f"Task `{task_id}` was not found in the `{TASKS_SHEET}` worksheet.",
                    error_code="task_not_found",
                )

            row_idx, existing = match
            updated = TaskResponse(
                task_id=existing.task_id,
                title=payload.title if payload.title is not None else existing.title,
                due_datetime=(
                    payload.due_datetime
                    if payload.due_datetime is not None
                    else existing.due_datetime
                ),
                status=payload.status if payload.status is not None else existing.status,
                created_at=existing.created_at,
            )
            row_values = self._build_ordered_row(
                TASKS_SHEET,
                col_map,
                {
                    "task_id": _sanitize_excel_text(updated.task_id),
                    "title": _sanitize_excel_text(updated.title),
                    "due_datetime": _sanitize_excel_text(updated.due_datetime),
                    "status": updated.status,
                    "created_at": _sanitize_excel_text(updated.created_at),
                },
            )
            await self._write_row(TASKS_SHEET, row_idx, row_values)
            return updated

    async def delete_task(self, task_id: str) -> None:
        async with self._write_lock:
            col_map, rows = await self._read_sheet_rows(TASKS_SHEET)
            target_row_idx: int | None = None
            width = max(len(WORKSHEET_SCHEMAS[TASKS_SHEET]), max(col_map.values()) + 1)

            for row_idx, row in rows:
                current_id = _cell_to_str(self._cell_from_row(row, col_map, "task_id"))
                if current_id == task_id:
                    target_row_idx = row_idx
                    break

            if target_row_idx is None:
                raise GraphNotFoundError(
                    f"Task `{task_id}` was not found in the `{TASKS_SHEET}` worksheet.",
                    error_code="task_not_found",
                )

            await self._delete_row(TASKS_SHEET, target_row_idx, width)

    # ------------------------------------------------------------------
    # ChatHistory Sheet Operations
    # ------------------------------------------------------------------

    def _row_to_chat_message(
        self, row: list[Any], col_map: dict[str, int]
    ) -> ChatMessageResponse:
        raw_sender = _cell_to_str(self._cell_from_row(row, col_map, "sender")).lower()
        sender = "assistant" if raw_sender in {"assistant", "ai", "bot"} else "user"
        return ChatMessageResponse(
            message_id=_cell_to_str(self._cell_from_row(row, col_map, "message_id")),
            sender=sender,
            message=_cell_to_str(self._cell_from_row(row, col_map, "message")),
            timestamp=_cell_to_str(self._cell_from_row(row, col_map, "timestamp")),
        )

    async def list_chat_history(self, limit: int | None = None) -> list[ChatMessageResponse]:
        col_map, rows = await self._read_sheet_rows(CHAT_SHEET)
        messages = [self._row_to_chat_message(row, col_map) for _, row in rows]
        messages = [m for m in messages if m.message_id or m.message]
        if limit is not None and limit > 0:
            messages = messages[-limit:]
        return messages

    async def add_chat_message(self, payload: ChatMessageCreate) -> ChatMessageResponse:
        msg = ChatMessageResponse(
            message_id=(payload.message_id or "").strip() or f"msg_{uuid4().hex[:12]}",
            sender=payload.sender,
            message=payload.message,
            timestamp=(payload.timestamp or "").strip() or _utc_now_iso(),
        )
        async with self._write_lock:
            col_map, rows = await self._read_sheet_rows(CHAT_SHEET)
            row_values = self._build_ordered_row(
                CHAT_SHEET,
                col_map,
                {
                    "message_id": _sanitize_excel_text(msg.message_id),
                    "sender": msg.sender,
                    "message": _sanitize_excel_text(msg.message),
                    "timestamp": _sanitize_excel_text(msg.timestamp),
                },
            )
            next_row = self._next_append_row(rows)
            await self._write_row(CHAT_SHEET, next_row, row_values)
        return msg

    # ------------------------------------------------------------------
    # Settings Sheet Operations
    # ------------------------------------------------------------------

    def _row_to_settings(self, row: list[Any], col_map: dict[str, int]) -> SettingsResponse:
        user_name = _cell_to_str(self._cell_from_row(row, col_map, "user_name"))
        email = _cell_to_str(self._cell_from_row(row, col_map, "email"))
        ai_model = _cell_to_str(self._cell_from_row(row, col_map, "ai_model"))
        return SettingsResponse(
            user_name=user_name or DEFAULT_SETTINGS.user_name,
            email=email,
            ai_model=ai_model or DEFAULT_SETTINGS.ai_model,
            screen_read=_cell_to_bool(
                self._cell_from_row(row, col_map, "screen_read"),
                default=DEFAULT_SETTINGS.screen_read,
            ),
            dark_theme=_cell_to_bool(
                self._cell_from_row(row, col_map, "dark_theme"),
                default=DEFAULT_SETTINGS.dark_theme,
            ),
        )

    async def get_settings(self) -> SettingsResponse:
        col_map, rows = await self._read_sheet_rows(SETTINGS_SHEET)
        if not rows:
            return DEFAULT_SETTINGS.model_copy()
        _, first_data_row = rows[0]
        return self._row_to_settings(first_data_row, col_map)

    async def update_settings(self, payload: SettingsUpdate) -> SettingsResponse:
        async with self._write_lock:
            col_map, rows = await self._read_sheet_rows(SETTINGS_SHEET)
            if rows:
                target_row_idx, raw_row = rows[0]
                current = self._row_to_settings(raw_row, col_map)
            else:
                target_row_idx = 2
                current = DEFAULT_SETTINGS.model_copy()

            updated = SettingsResponse(
                user_name=(
                    payload.user_name
                    if payload.user_name is not None
                    else current.user_name
                ),
                email=payload.email if payload.email is not None else current.email,
                ai_model=(
                    payload.ai_model if payload.ai_model is not None else current.ai_model
                ),
                screen_read=(
                    payload.screen_read
                    if payload.screen_read is not None
                    else current.screen_read
                ),
                dark_theme=(
                    payload.dark_theme
                    if payload.dark_theme is not None
                    else current.dark_theme
                ),
            )
            row_values = self._build_ordered_row(
                SETTINGS_SHEET,
                col_map,
                {
                    "user_name": _sanitize_excel_text(updated.user_name),
                    "email": _sanitize_excel_text(updated.email),
                    "ai_model": _sanitize_excel_text(updated.ai_model),
                    "screen_read": updated.screen_read,
                    "dark_theme": updated.dark_theme,
                },
            )
            await self._write_row(SETTINGS_SHEET, target_row_idx, row_values)
            return updated

    @staticmethod
    def _build_ordered_row(
        sheet_name: str,
        col_map: dict[str, int],
        data: dict[str, Any],
    ) -> list[Any]:
        """Build a dense row array respecting existing worksheet column order."""
        schema_cols = WORKSHEET_SCHEMAS[sheet_name]
        width = max(len(schema_cols), max((col_map[c] for c in schema_cols), default=0) + 1)
        row: list[Any] = [""] * width
        for column_name in schema_cols:
            idx = col_map[column_name]
            row[idx] = data[column_name]
        return row
