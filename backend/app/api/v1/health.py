"""Health and readiness endpoints with real DB latency and process uptime."""

from datetime import datetime, timezone
import time
from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.db.session import check_database_ready, get_db

router = APIRouter(prefix="/health", tags=["health"])

_APP_START_MONOTONIC = time.monotonic()
_APP_STARTED_AT = datetime.now(timezone.utc).isoformat()
_CACHED_DB_SIZE: tuple[float, int | None] = (0.0, None)


@router.get("")
async def liveness():
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.app_name,
        "environment": settings.app_env,
        "started_at": _APP_STARTED_AT,
        "uptime_seconds": round(time.monotonic() - _APP_START_MONOTONIC, 2),
    }


@router.get("/ready")
async def readiness(db: Session = Depends(get_db)):
    global _CACHED_DB_SIZE
    t0 = time.perf_counter()
    ready, mode = check_database_ready(db)
    db_latency_ms = round((time.perf_counter() - t0) * 1000, 2)
    settings = get_settings()

    db_size_bytes: int | None = None
    now_mono = time.monotonic()
    if ready and mode == "supabase_postgresql":
        if (now_mono - _CACHED_DB_SIZE[0]) < 60 and _CACHED_DB_SIZE[1] is not None:
            db_size_bytes = _CACHED_DB_SIZE[1]
        else:
            try:
                row = db.execute(text("SELECT pg_database_size(current_database())")).scalar()
                if isinstance(row, int):
                    db_size_bytes = row
                    _CACHED_DB_SIZE = (now_mono, row)
            except Exception:
                db_size_bytes = None

    return {
        "ready": ready,
        "database_mode": mode,
        "supabase_configured": settings.is_database_configured,
        "db_latency_ms": db_latency_ms if ready else None,
        "db_size_bytes": db_size_bytes,
        "uptime_seconds": round(time.monotonic() - _APP_START_MONOTONIC, 2),
    }
