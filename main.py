"""FastAPI backend for Personal AI Assistant backed by OneDrive Excel via Microsoft Graph."""

from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

import httpx
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from auth import AuthConfig, GraphAuthError, GraphAuthManager
from graph_excel import (
    GraphApiError,
    GraphNotFoundError,
    GraphPermissionError,
    GraphRateLimitError,
    OneDriveExcelService,
    encode_onedrive_share_url,
)
from models import (
    ChatMessageCreate,
    ChatMessageResponse,
    DeleteTaskResponse,
    ErrorResponse,
    HealthResponse,
    SettingsResponse,
    SettingsUpdate,
    TaskCreate,
    TaskResponse,
    TaskStatus,
    TaskUpdate,
)

# Load .env located next to main.py if present.
load_dotenv(dotenv_path=Path(__file__).resolve().parent / ".env")

DEFAULT_ONEDRIVE_SHARE_URL = (
    "https://1drv.ms/x/c/d599aa1095f50263/"
    "IQBgnfzXHpZAT54_rLwSh_r-AVenSVeHmROYqw9dwIX3fnE?e=tvm4Pl"
)

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("aictrl.backend")


def _parse_bool_env(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _build_auth_config() -> AuthConfig:
    return AuthConfig(
        client_id=os.getenv("AZURE_CLIENT_ID", ""),
        client_secret=os.getenv("AZURE_CLIENT_SECRET", ""),
        tenant_id=os.getenv("TENANT_ID", "common") or "common",
        static_access_token=os.getenv("MS_GRAPH_ACCESS_TOKEN", ""),
        refresh_token=os.getenv("MS_REFRESH_TOKEN", ""),
    )


def create_app(
    *,
    excel_service: OneDriveExcelService | None = None,
    http_client: httpx.AsyncClient | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application (supports dependency overrides for tests)."""

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        owns_client = http_client is None
        client = http_client or httpx.AsyncClient(
            timeout=httpx.Timeout(
                float(os.getenv("GRAPH_TIMEOUT_SECONDS", "30.0")),
                connect=10.0,
            ),
            follow_redirects=True,
        )
        auth_manager = GraphAuthManager(_build_auth_config())
        share_url = os.getenv("ONEDRIVE_SHARE_URL", DEFAULT_ONEDRIVE_SHARE_URL).strip()
        service = excel_service or OneDriveExcelService(
            http_client=client,
            auth_manager=auth_manager,
            share_url=share_url,
            max_retries=int(os.getenv("GRAPH_MAX_RETRIES", "4")),
        )
        application.state.excel_service = service
        application.state.auth_manager = auth_manager

        if _parse_bool_env("WORKBOOK_INIT_ON_STARTUP", True) and auth_manager.auth_mode != "unconfigured":
            try:
                sheets = await service.ensure_workbook_schema()
                logger.info("OneDrive Excel workbook verified; worksheets=%s", sheets)
            except Exception as exc:  # pragma: no cover - startup resilience
                logger.warning("Startup workbook schema check deferred: %s", exc)

        try:
            yield
        finally:
            if owns_client:
                await client.aclose()

    application = FastAPI(
        title="Personal AI Assistant - OneDrive Excel Backend",
        description=(
            "FastAPI REST backend storing Tasks, ChatHistory, and Settings directly in "
            "a OneDrive Excel workbook via the Microsoft Graph API."
        ),
        version="1.0.0",
        lifespan=lifespan,
        responses={
            401: {"model": ErrorResponse},
            403: {"model": ErrorResponse},
            404: {"model": ErrorResponse},
            429: {"model": ErrorResponse},
            502: {"model": ErrorResponse},
        },
    )

    cors_raw = os.getenv("CORS_ORIGINS", "*").strip()
    cors_origins = (
        ["*"]
        if not cors_raw or cors_raw == "*"
        else [origin.strip() for origin in cors_raw.split(",") if origin.strip()]
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_credentials=cors_origins != ["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # ------------------------------------------------------------------
    # Exception Handlers
    # ------------------------------------------------------------------

    @application.exception_handler(GraphAuthError)
    async def handle_graph_auth_error(_: Request, exc: GraphAuthError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content=ErrorResponse(
                detail=exc.message,
                error_code=exc.error_code,
            ).model_dump(),
        )

    @application.exception_handler(GraphRateLimitError)
    async def handle_graph_rate_limit(
        _: Request, exc: GraphRateLimitError
    ) -> JSONResponse:
        headers = (
            {"Retry-After": str(exc.retry_after)} if exc.retry_after is not None else {}
        )
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            headers=headers,
            content=ErrorResponse(
                detail=exc.message,
                error_code=exc.error_code,
                retry_after=exc.retry_after,
            ).model_dump(),
        )

    @application.exception_handler(GraphPermissionError)
    async def handle_graph_permission_error(
        _: Request, exc: GraphPermissionError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_403_FORBIDDEN,
            content=ErrorResponse(
                detail=exc.message,
                error_code=exc.error_code,
            ).model_dump(),
        )

    @application.exception_handler(GraphNotFoundError)
    async def handle_graph_not_found(
        _: Request, exc: GraphNotFoundError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content=ErrorResponse(
                detail=exc.message,
                error_code=exc.error_code,
            ).model_dump(),
        )

    @application.exception_handler(GraphApiError)
    async def handle_graph_api_error(_: Request, exc: GraphApiError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=ErrorResponse(
                detail=exc.message,
                error_code=exc.error_code,
                retry_after=exc.retry_after,
            ).model_dump(),
        )

    def get_excel_service(request: Request) -> OneDriveExcelService:
        return request.app.state.excel_service

    ExcelDep = Annotated[OneDriveExcelService, Depends(get_excel_service)]

    # ------------------------------------------------------------------
    # Health & Workbook Initialization Endpoints
    # ------------------------------------------------------------------

    @application.get("/health", response_model=HealthResponse, tags=["System"])
    async def health_check(
        request: Request,
        excel: ExcelDep,
        verify_graph: bool = Query(
            default=False,
            description="When true, verifies live Graph API connectivity and sheet schema.",
        ),
    ) -> HealthResponse:
        auth_manager: GraphAuthManager = request.app.state.auth_manager
        share_id = encode_onedrive_share_url(excel.share_url)
        worksheets: list[str] = []
        detail: str | None = None
        status_label: str = "ok"

        if verify_graph:
            try:
                worksheets = await excel.ensure_workbook_schema(force=True)
            except (GraphAuthError, GraphApiError) as exc:
                status_label = "degraded"
                detail = str(exc)

        return HealthResponse(
            status="degraded" if status_label == "degraded" else "ok",
            auth_mode=auth_manager.auth_mode,
            share_id=share_id,
            workbook_initialized=excel.is_initialized,
            worksheets=worksheets,
            detail=detail,
        )

    @application.post(
        "/workbook/init",
        response_model=HealthResponse,
        tags=["System"],
        summary="Verify or create Tasks, ChatHistory, and Settings worksheets",
    )
    async def initialize_workbook(
        request: Request,
        excel: ExcelDep,
    ) -> HealthResponse:
        auth_manager: GraphAuthManager = request.app.state.auth_manager
        sheets = await excel.ensure_workbook_schema(force=True)
        return HealthResponse(
            status="ok",
            auth_mode=auth_manager.auth_mode,
            share_id=excel.share_id,
            workbook_initialized=True,
            worksheets=sheets,
        )

    # ------------------------------------------------------------------
    # Tasks Endpoints (`Tasks` Worksheet)
    # ------------------------------------------------------------------

    @application.get(
        "/tasks",
        response_model=list[TaskResponse],
        tags=["Tasks"],
        summary="Fetch all tasks from the Tasks sheet",
    )
    async def get_tasks(
        excel: ExcelDep,
        status_filter: TaskStatus | None = Query(
            default=None,
            alias="status",
            description="Optional filter: `Pending` or `Finished`",
        ),
    ) -> list[TaskResponse]:
        return await excel.list_tasks(status_filter=status_filter)

    @application.post(
        "/tasks",
        response_model=TaskResponse,
        status_code=status.HTTP_201_CREATED,
        tags=["Tasks"],
        summary="Create a new task in the Tasks sheet",
    )
    async def create_task(payload: TaskCreate, excel: ExcelDep) -> TaskResponse:
        return await excel.create_task(payload)

    @application.patch(
        "/tasks/{task_id}",
        response_model=TaskResponse,
        tags=["Tasks"],
        summary="Update task fields or mark as Finished/Pending",
    )
    async def update_task(
        task_id: str,
        payload: TaskUpdate,
        excel: ExcelDep,
    ) -> TaskResponse:
        return await excel.update_task(task_id=task_id, payload=payload)

    @application.delete(
        "/tasks/{task_id}",
        response_model=DeleteTaskResponse,
        tags=["Tasks"],
        summary="Delete a task from the Tasks sheet",
    )
    async def delete_task(task_id: str, excel: ExcelDep) -> DeleteTaskResponse:
        await excel.delete_task(task_id=task_id)
        return DeleteTaskResponse(deleted=True, task_id=task_id)

    # ------------------------------------------------------------------
    # Chat History Endpoints (`ChatHistory` Worksheet)
    # ------------------------------------------------------------------

    @application.get(
        "/chat",
        response_model=list[ChatMessageResponse],
        tags=["ChatHistory"],
        summary="Fetch chat history from the ChatHistory sheet",
    )
    async def get_chat_history(
        excel: ExcelDep,
        limit: int | None = Query(
            default=None,
            ge=1,
            le=1000,
            description="Return only the most recent N messages when specified",
        ),
    ) -> list[ChatMessageResponse]:
        return await excel.list_chat_history(limit=limit)

    @application.post(
        "/chat",
        response_model=ChatMessageResponse,
        status_code=status.HTTP_201_CREATED,
        tags=["ChatHistory"],
        summary="Save a new user or assistant message to the ChatHistory sheet",
    )
    async def post_chat_message(
        payload: ChatMessageCreate,
        excel: ExcelDep,
    ) -> ChatMessageResponse:
        return await excel.add_chat_message(payload)

    # ------------------------------------------------------------------
    # Settings Endpoints (`Settings` Worksheet)
    # ------------------------------------------------------------------

    @application.get(
        "/settings",
        response_model=SettingsResponse,
        tags=["Settings"],
        summary="Read user profile & preference toggles from the Settings sheet",
    )
    async def get_settings(excel: ExcelDep) -> SettingsResponse:
        return await excel.get_settings()

    @application.put(
        "/settings",
        response_model=SettingsResponse,
        tags=["Settings"],
        summary="Update user profile & preference toggles in the Settings sheet",
    )
    async def put_settings(
        payload: SettingsUpdate,
        excel: ExcelDep,
    ) -> SettingsResponse:
        return await excel.update_settings(payload)

    return application


app = create_app()

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:app",
        host=os.getenv("HOST", "0.0.0.0"),
        port=int(os.getenv("PORT", "8000")),
        reload=False,
    )
