"""Safely apply Supabase PostgreSQL migrations (001, 002, 003) inside one atomic transaction."""

from __future__ import annotations

from pathlib import Path
import re
import sys
from urllib.parse import urlparse
import psycopg

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import (  # noqa: E402
    BACKEND_ENV_FILE,
    get_settings,
    redact_database_credentials,
)

MIGRATION_FILENAMES: tuple[str, ...] = (
    "001_initial_schema.sql",
    "002_rls_policies.sql",
    "003_platform_subscriptions_admin.sql",
    "004_ai_engine_complete.sql",
    "005_files_analytics_mobile.sql",
    "006_phone_control_permission.sql",
    "007_blueprint_complete.sql",
)

_DESTRUCTIVE_SQL_CHECKS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("DROP TABLE", re.compile(r"\bDROP\s+TABLE\b", re.IGNORECASE)),
    ("DROP SCHEMA", re.compile(r"\bDROP\s+SCHEMA\b", re.IGNORECASE)),
    ("DROP DATABASE", re.compile(r"\bDROP\s+DATABASE\b", re.IGNORECASE)),
    ("TRUNCATE", re.compile(r"\bTRUNCATE\b", re.IGNORECASE)),
    (
        "ALTER TABLE ... DROP COLUMN",
        re.compile(r"\bALTER\s+TABLE\b[^;]*\bDROP\s+COLUMN\b", re.IGNORECASE),
    ),
)


class MigrationSafetyError(RuntimeError):
    """Raised when a migration file is missing, empty, or contains destructive DDL."""


def get_migration_paths(migrations_dir: Path | None = None) -> list[Path]:
    """Return ordered migration SQL paths (`001`, `002`, `003`) after verifying existence."""
    target_dir = migrations_dir or (BACKEND_DIR / "migrations")
    paths: list[Path] = []
    for filename in MIGRATION_FILENAMES:
        sql_path = target_dir / filename
        if not sql_path.is_file():
            raise MigrationSafetyError(f"Required migration file not found: {filename}")
        paths.append(sql_path)
    return paths


def _strip_sql_comments(sql_text: str) -> str:
    """Remove SQL single-line `--` and block `/* ... */` comments for DDL checks."""
    without_block = re.sub(r"/\*[\s\S]*?\*/", " ", sql_text)
    return re.sub(r"--[^\r\n]*", " ", without_block)


def ensure_non_destructive_sql(sql_text: str, filename: str) -> None:
    """Reject empty or destructive SQL before executing against PostgreSQL."""
    if not sql_text.strip():
        raise MigrationSafetyError(f"Migration file '{filename}' is empty.")

    cleaned = _strip_sql_comments(sql_text)
    for label, pattern in _DESTRUCTIVE_SQL_CHECKS:
        if pattern.search(cleaned):
            raise MigrationSafetyError(
                f"Blocked destructive SQL statement ({label}) in '{filename}'."
            )


def normalize_psycopg_dsn(url: str) -> str:
    """Convert SQLAlchemy or legacy PostgreSQL schemes to standard psycopg DSN."""
    dsn = url.strip()
    if dsn.startswith("postgresql+psycopg://"):
        return dsn.replace("postgresql+psycopg://", "postgresql://", 1)
    if dsn.startswith("postgres://"):
        return dsn.replace("postgres://", "postgresql://", 1)
    return dsn


def _safe_error_text(exc: Exception, raw_dsn: str) -> str:
    """Strip any raw password or URI credentials before displaying error details."""
    text = redact_database_credentials(str(exc))
    parsed = urlparse(raw_dsn)
    if parsed.password:
        text = text.replace(parsed.password, "***")
    if parsed.username and f"{parsed.username}@" in text:
        text = text.replace(f"{parsed.username}@", "***@")
    return text


def apply_migrations(migrations_dir: Path | None = None) -> int:
    """Validate backend/.env DATABASE_URL and apply migrations 001->003 atomically."""
    get_settings.cache_clear()
    settings = get_settings()

    if not BACKEND_ENV_FILE.is_file() and not settings.is_database_configured:
        print(f"ERROR: Environment file not found at {BACKEND_ENV_FILE}.")
        print("Create backend/.env from backend/.env.example and set your Supabase DATABASE_URL.")
        return 1

    is_valid, target_or_reason = settings.validate_migration_database_url()
    if not is_valid:
        print(f"ERROR: {target_or_reason}")
        print(
            "Update DATABASE_URL in backend/.env with your real Supabase PostgreSQL password "
            "(without altering other settings) and retry."
        )
        return 1

    try:
        migration_paths = get_migration_paths(migrations_dir)
        prepared_migrations: list[tuple[str, str]] = []
        for sql_path in migration_paths:
            sql_text = sql_path.read_text(encoding="utf-8")
            ensure_non_destructive_sql(sql_text, sql_path.name)
            prepared_migrations.append((sql_path.name, sql_text))
    except MigrationSafetyError as exc:
        print(f"ERROR: Migration pre-check failed: {exc}")
        return 1

    dsn = normalize_psycopg_dsn(settings.database_url)
    print(f"Connecting to PostgreSQL target '{target_or_reason}'...")

    try:
        # Execute all migrations in a single transaction so any error rolls back completely.
        with psycopg.connect(dsn, autocommit=False, connect_timeout=15) as conn:
            with conn.transaction():
                with conn.cursor() as cur:
                    for filename, sql_text in prepared_migrations:
                        print(f"Applying {filename}...")
                        cur.execute(sql_text)
                        print(f"Staged {filename} successfully.")
    except psycopg.Error as exc:
        safe_msg = _safe_error_text(exc, dsn)
        print(
            f"ERROR: Database migration failed and was rolled back (no partial changes applied): {safe_msg}"
        )
        return 1
    except Exception as exc:
        safe_msg = _safe_error_text(exc, dsn)
        print(f"ERROR: Unexpected failure during migration (rolled back): {safe_msg}")
        return 1

    print(
        f"SUCCESS: All {len(prepared_migrations)} migrations applied and committed to '{target_or_reason}'."
    )
    return 0


def main() -> int:
    return apply_migrations()


if __name__ == "__main__":
    raise SystemExit(main())
