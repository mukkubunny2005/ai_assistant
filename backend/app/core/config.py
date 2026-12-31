"""Application settings loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
import re
from urllib.parse import urlparse
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
BACKEND_ENV_FILE = BACKEND_DIR / ".env"

_PLACEHOLDER_MARKERS = (
    "[YOUR-DATABASE-PASSWORD]",
    "your-db-password",
    "[YOUR-PASSWORD]",
    "<password>",
    "changeme",
)
_SUPPORTED_POSTGRES_SCHEMES = ("postgresql", "postgresql+psycopg", "postgres")
_URI_CRED_RE = re.compile(r"([a-zA-Z][a-zA-Z0-9+.-]*://)([^/\s:@]+):([^/\s@]+)@")


def redact_database_credentials(text: str) -> str:
    """Mask any URI credentials (`scheme://user:pass@`) in logs or error text."""
    return _URI_CRED_RE.sub(r"\1***:***@", text)


def validate_database_url(url: str, *, require_postgres: bool = False) -> tuple[bool, str]:
    """Validate DATABASE_URL format and ensure no placeholder credentials remain.

    Never includes credentials or the raw URL in the returned status message.
    """
    raw = url.strip()
    if not raw:
        return False, "DATABASE_URL is empty."

    lowered = raw.lower()
    if any(marker.lower() in lowered for marker in _PLACEHOLDER_MARKERS):
        return False, "DATABASE_URL still contains a placeholder password."

    parsed = urlparse(raw)
    scheme = (parsed.scheme or "").lower()

    if not require_postgres and scheme == "sqlite":
        if not parsed.path:
            return False, "SQLite DATABASE_URL is missing a database path."
        return True, "sqlite"

    if scheme not in _SUPPORTED_POSTGRES_SCHEMES:
        return (
            False,
            f"Unsupported DATABASE_URL scheme '{scheme or 'none'}'. Expected postgresql://.",
        )

    if not parsed.hostname:
        return False, "PostgreSQL DATABASE_URL is missing a database hostname."

    if not parsed.username:
        return False, "PostgreSQL DATABASE_URL is missing a database username."

    if not parsed.password:
        return False, "PostgreSQL DATABASE_URL is missing a database password."

    db_name = parsed.path.lstrip("/")
    if not db_name:
        return False, "PostgreSQL DATABASE_URL is missing a database name."

    port = parsed.port or 5432
    return True, f"{parsed.hostname}:{port}/{db_name}"


class Settings(BaseSettings):
    """Central configuration for the FastAPI backend."""

    model_config = SettingsConfigDict(
        env_file=BACKEND_ENV_FILE,
        env_file_encoding="utf-8-sig",
        extra="ignore",
    )

    app_name: str = "AI Controller – Web Control Center API"
    app_env: str = "development"
    api_v1_prefix: str = "/api/v1"
    log_level: str = "INFO"

    backend_host: str = "127.0.0.1"
    backend_port: int = 8000
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    supabase_url: str = "https://zhqbyriokafxtbpyvway.supabase.co"
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    supabase_jwt_secret: str = ""

    database_url: str = (
        "postgresql://postgres:[YOUR-DATABASE-PASSWORD]@db.zhqbyriokafxtbpyvway.supabase.co:5432/postgres"
    )
    local_fallback_sqlite_url: str = "sqlite:///./local_dev_fallback.db"

    credentials_encryption_master_key: str = ""
    credentials_encryption_previous_keys: str = ""
    payment_webhook_secret: str = ""
    bootstrap_admin_email: str = ""
    bootstrap_admin_emails: str = ""
    admin_mfa_required: bool = False
    deployment_version: str = "1.0.0"
    file_retention_minutes: int = Field(default=60, ge=5, le=10080)
    max_upload_bytes: int = Field(default=15 * 1024 * 1024, ge=1024, le=100 * 1024 * 1024)
    rate_limit_requests_per_minute: int = Field(default=60, ge=5, le=1000)

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def single_super_admin_email(self) -> str:
        """Return the single permitted Super Admin email (blueprint single-account constraint)."""
        if self.bootstrap_admin_email.strip():
            return self.bootstrap_admin_email.strip().lower()
        for entry in self.bootstrap_admin_emails.split(","):
            if entry.strip():
                return entry.strip().lower()
        return ""

    @property
    def bootstrap_admin_email_set(self) -> set[str]:
        email = self.single_super_admin_email
        return {email} if email else set()

    @property
    def is_admin_mfa_enforced(self) -> bool:
        return bool(self.admin_mfa_required or self.app_env.lower() == "production")

    @property
    def is_database_configured(self) -> bool:
        """Return True only when DATABASE_URL is a valid DB URI with real credentials."""
        ok, _ = validate_database_url(self.database_url, require_postgres=False)
        return ok

    def validate_migration_database_url(self) -> tuple[bool, str]:
        """Validate DATABASE_URL for Supabase PostgreSQL migration execution."""
        return validate_database_url(self.database_url, require_postgres=True)

    @property
    def effective_database_url(self) -> str:
        """Normalize postgres URL for SQLAlchemy psycopg driver or use local SQLite fallback in dev/test."""
        if self.app_env == "test":
            return "sqlite:///./test_suite.db"
        if not self.is_database_configured:
            return self.local_fallback_sqlite_url
        url = self.database_url.strip()
        if url.startswith("postgresql://"):
            return url.replace("postgresql://", "postgresql+psycopg://", 1)
        if url.startswith("postgres://"):
            return url.replace("postgres://", "postgresql+psycopg://", 1)
        return url


@lru_cache
def get_settings() -> Settings:
    return Settings()
