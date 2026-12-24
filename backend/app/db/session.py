"""SQLAlchemy database engine and session dependency."""

from collections.abc import Callable, Generator
from concurrent.futures import ThreadPoolExecutor
import threading
import time
from typing import TypeVar
from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from app.core.config import get_settings


class Base(DeclarativeBase):
    """Declarative base for ORM models."""


T = TypeVar("T")

settings = get_settings()
db_url = settings.effective_database_url
is_sqlite = db_url.startswith("sqlite")
connect_args = {"check_same_thread": False} if is_sqlite else {}
engine_kwargs: dict = (
    {}
    if is_sqlite
    else {
        "pool_size": 20,
        "max_overflow": 20,
        "pool_timeout": 30,
        "pool_recycle": 180,
    }
)

engine = create_engine(
    db_url,
    connect_args=connect_args,
    pool_pre_ping=False,
    **engine_kwargs,
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

_DEFAULTS_SEEDED_AT: float = 0.0
_SEED_LOCK = threading.Lock()


def seed_platform_defaults(db: Session) -> None:
    """Idempotently seed Free, Pro, Premium plans and global_app_controls."""
    global _DEFAULTS_SEEDED_AT
    is_sqlite_bind = bool(db.bind and db.bind.dialect.name == "sqlite")
    if not is_sqlite_bind and (time.monotonic() - _DEFAULTS_SEEDED_AT) < 600:
        return

    with _SEED_LOCK:
        if not is_sqlite_bind and (time.monotonic() - _DEFAULTS_SEEDED_AT) < 600:
            return
        from app.models.entities import GlobalAppControl, SubscriptionPlan

        changed = False
        if db.get(GlobalAppControl, "global") is None:
            db.add(GlobalAppControl(id="global"))
            changed = True

        default_plans = [
            {
                "slug": "free",
                "name": "Free",
                "description": "Always-available base tier with core AI assistant, tasks, and limited daily usage.",
                "price_cents": 0,
                "currency": "USD",
                "billing_period": "free",
                "daily_ai_requests_limit": 25,
                "monthly_ai_requests_limit": 300,
                "max_memories": 25,
                "feature_permissions": {
                    "ai_chat": True,
                    "tasks": True,
                    "personal_memory": True,
                    "streaming": False,
                    "automations": False,
                    "excel_export": False,
                    "priority_models": False,
                    "file_analysis": False,
                    "voice_assistant": False,
                    "phone_control": False,
                },
                "is_active": True,
                "sort_order": 1,
            },
            {
                "slug": "pro",
                "name": "Pro",
                "description": "Expanded AI request quotas, streaming responses, automations, and Excel workflows.",
                "price_cents": 1900,
                "currency": "USD",
                "billing_period": "monthly",
                "daily_ai_requests_limit": 250,
                "monthly_ai_requests_limit": 5000,
                "max_memories": 250,
                "feature_permissions": {
                    "ai_chat": True,
                    "tasks": True,
                    "personal_memory": True,
                    "streaming": True,
                    "automations": True,
                    "excel_export": True,
                    "priority_models": False,
                    "file_analysis": True,
                    "voice_assistant": True,
                    "phone_control": True,
                },
                "is_active": True,
                "sort_order": 2,
            },
            {
                "slug": "premium",
                "name": "Premium",
                "description": "Full access to all enabled AI models, maximum usage quotas, automations, and priority features.",
                "price_cents": 4900,
                "currency": "USD",
                "billing_period": "monthly",
                "daily_ai_requests_limit": 2000,
                "monthly_ai_requests_limit": 40000,
                "max_memories": 2000,
                "feature_permissions": {
                    "ai_chat": True,
                    "tasks": True,
                    "personal_memory": True,
                    "streaming": True,
                    "automations": True,
                    "excel_export": True,
                    "priority_models": True,
                    "file_analysis": True,
                    "voice_assistant": True,
                    "phone_control": True,
                },
                "is_active": True,
                "sort_order": 3,
            },
        ]

        for plan_data in default_plans:
            exists = db.query(SubscriptionPlan).filter(SubscriptionPlan.slug == plan_data["slug"]).first()
            if exists is None:
                db.add(SubscriptionPlan(**plan_data))
                changed = True
            else:
                current_permissions = dict(exists.feature_permissions or {})
                for key, default_value in plan_data["feature_permissions"].items():
                    current_permissions.setdefault(key, default_value)
                if plan_data["slug"] == "free":
                    current_permissions["ai_chat"] = True
                    current_permissions["phone_control"] = False
                if current_permissions != (exists.feature_permissions or {}):
                    exists.feature_permissions = current_permissions
                    changed = True

        if changed:
            db.commit()
        if not is_sqlite_bind:
            _DEFAULTS_SEEDED_AT = time.monotonic()


def warm_database_pool(conns: int = 8) -> None:
    """Pre-warm PostgreSQL connections and seed defaults in the background after startup."""
    if is_sqlite or settings.app_env == "test":
        return
    opened = []
    try:
        for _ in range(conns):
            conn = engine.connect()
            conn.execute(text("SELECT 1"))
            opened.append(conn)
    except Exception:
        pass
    finally:
        for conn in opened:
            try:
                conn.close()
            except Exception:
                pass
    try:
        with SessionLocal() as db:
            seed_platform_defaults(db)
    except Exception:
        pass


def run_parallel_queries(
    db: Session,
    tasks: dict[str, Callable[[Session], T]],
) -> dict[str, T]:
    """Run independent read queries concurrently across pooled sessions on Postgres, or sequentially on SQLite."""
    is_sqlite_bind = bool(db.bind and db.bind.dialect.name == "sqlite")
    if is_sqlite_bind or len(tasks) <= 1:
        return {name: fn(db) for name, fn in tasks.items()}

    def _run_one(fn: Callable[[Session], T]) -> T:
        with SessionLocal() as worker_db:
            return fn(worker_db)

    with ThreadPoolExecutor(max_workers=min(12, len(tasks))) as pool:
        futures = {name: pool.submit(_run_one, fn) for name, fn in tasks.items()}
        return {name: fut.result() for name, fut in futures.items()}


def init_local_tables_if_sqlite() -> None:
    """Create schema automatically when using local SQLite fallback/test database."""
    if db_url.startswith("sqlite"):
        from app.models import entities  # noqa: F401
        Base.metadata.create_all(bind=engine)
        with SessionLocal() as db:
            seed_platform_defaults(db)


def get_db() -> Generator[Session, None, None]:
    """Yield a transactional SQLAlchemy session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_ready(db: Session) -> tuple[bool, str]:
    """Verify live database connectivity and report whether Supabase Postgres or local fallback is active."""
    try:
        db.execute(text("SELECT 1"))
        mode = (
            "supabase_postgresql"
            if settings.is_database_configured and settings.app_env != "test"
            else "local_sqlite_fallback"
        )
        return True, mode
    except Exception:
        return False, "unreachable"
