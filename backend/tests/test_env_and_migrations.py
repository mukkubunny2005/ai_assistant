"""Tests for absolute backend/.env loading, database URL validation, and safe migrations."""

from pathlib import Path
import sys
import psycopg
import pytest
from app.core.config import (
    BACKEND_DIR,
    BACKEND_ENV_FILE,
    Settings,
    redact_database_credentials,
    validate_database_url,
)

SCRIPTS_DIR = BACKEND_DIR.parent / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import apply_migrations  # noqa: E402


def test_settings_config_uses_absolute_backend_env_path(tmp_path, monkeypatch):
    """SettingsConfigDict must resolve to backend/.env regardless of terminal CWD."""
    assert BACKEND_ENV_FILE.is_absolute()
    assert BACKEND_ENV_FILE == Path(__file__).resolve().parents[1] / ".env"
    assert Settings.model_config.get("env_file") == BACKEND_ENV_FILE

    custom_env = tmp_path / "custom.env"
    custom_env.write_text(
        "APP_ENV=production\n"
        "DATABASE_URL=postgresql://postgres:RealSecret123@db.example.supabase.co:5432/postgres\n",
        encoding="utf-8",
    )

    other_dir = tmp_path / "unrelated_cwd"
    other_dir.mkdir()
    monkeypatch.chdir(other_dir)
    monkeypatch.delenv("APP_ENV", raising=False)
    monkeypatch.delenv("DATABASE_URL", raising=False)

    loaded = Settings(_env_file=custom_env)
    assert loaded.database_url == "postgresql://postgres:RealSecret123@db.example.supabase.co:5432/postgres"
    assert "[YOUR-DATABASE-PASSWORD]" not in loaded.database_url
    assert loaded.is_database_configured is True
    assert loaded.effective_database_url == (
        "postgresql+psycopg://postgres:RealSecret123@db.example.supabase.co:5432/postgres"
    )


@pytest.mark.parametrize(
    "bad_url",
    [
        "",
        "   ",
        "https://zhqbyriokafxtbpyvway.supabase.co",
        "postgresql://postgres:[YOUR-DATABASE-PASSWORD]@db.zhqbyriokafxtbpyvway.supabase.co:5432/postgres",
        "postgresql://postgres@db.example.supabase.co:5432/postgres",
        "postgresql://postgres:secret@:5432/postgres",
        "sqlite:///./local_dev_fallback.db",
    ],
)
def test_validate_database_url_rejects_invalid_and_placeholder_migration_urls(bad_url):
    ok, msg = validate_database_url(bad_url, require_postgres=True)
    assert ok is False
    assert "secret" not in msg


def test_validate_database_url_accepts_valid_postgres_and_masks_secret():
    ok, target = validate_database_url(
        "postgres://postgres:MySuperSecretPw@db.zhqbyriokafxtbpyvway.supabase.co:5432/postgres",
        require_postgres=True,
    )
    assert ok is True
    assert target == "db.zhqbyriokafxtbpyvway.supabase.co:5432/postgres"
    assert "MySuperSecretPw" not in target

    redacted = redact_database_credentials(
        "failed postgresql://postgres:MySuperSecretPw@db.example.com:5432/postgres"
    )
    assert "MySuperSecretPw" not in redacted
    assert "postgresql://***:***@" in redacted


def test_real_sql_migrations_order_and_non_destructive_checks():
    paths = apply_migrations.get_migration_paths()
    assert [p.name for p in paths] == [
        "001_initial_schema.sql",
        "002_rls_policies.sql",
        "003_platform_subscriptions_admin.sql",
        "004_ai_engine_complete.sql",
        "005_files_analytics_mobile.sql",
        "006_phone_control_permission.sql",
        "007_blueprint_complete.sql",
    ]
    for path in paths:
        apply_migrations.ensure_non_destructive_sql(path.read_text(encoding="utf-8"), path.name)

    with pytest.raises(apply_migrations.MigrationSafetyError):
        apply_migrations.ensure_non_destructive_sql("DROP TABLE public.profiles;", "bad.sql")

    with pytest.raises(apply_migrations.MigrationSafetyError):
        apply_migrations.ensure_non_destructive_sql("TRUNCATE public.tasks;", "bad.sql")


def test_apply_migrations_atomic_transaction_and_no_secret_leak(monkeypatch, tmp_path, capsys):
    env_file = tmp_path / ".env"
    secret_pw = "UltraSecretPass987"
    env_file.write_text(
        f"DATABASE_URL=postgresql://postgres:{secret_pw}@db.example.supabase.co:5432/postgres\n",
        encoding="utf-8",
    )

    monkeypatch.setattr(apply_migrations, "BACKEND_ENV_FILE", env_file)
    monkeypatch.setattr(
        apply_migrations,
        "get_settings",
        lambda: Settings(_env_file=env_file),
    )
    apply_migrations.get_settings.cache_clear = lambda: None  # type: ignore[attr-defined]

    executed_sql: list[str] = []
    tx_events: list[str] = []

    class FakeCursor:
        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def execute(self, sql: str):
            executed_sql.append(sql)
            if len(executed_sql) == 2:
                raise psycopg.OperationalError(
                    f"RLS syntax check failed at postgresql://postgres:{secret_pw}@db.example.supabase.co:5432/postgres"
                )

    class FakeTx:
        def __enter__(self):
            tx_events.append("begin")
            return self

        def __exit__(self, exc_type, exc, tb):
            tx_events.append("rollback" if exc_type else "commit")
            return False

    class FakeConn:
        def __init__(self, dsn, autocommit=True, connect_timeout=15):
            assert autocommit is False
            assert dsn == f"postgresql://postgres:{secret_pw}@db.example.supabase.co:5432/postgres"

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def transaction(self):
            return FakeTx()

        def cursor(self):
            return FakeCursor()

    monkeypatch.setattr(apply_migrations.psycopg, "connect", FakeConn)

    code = apply_migrations.apply_migrations()
    captured = capsys.readouterr()

    assert code == 1
    assert tx_events == ["begin", "rollback"]
    assert len(executed_sql) == 2
    assert secret_pw not in captured.out
    assert secret_pw not in captured.err
    assert "rolled back" in captured.out.lower()


def test_apply_migrations_commits_all_three_in_order(monkeypatch, tmp_path, capsys):
    env_file = tmp_path / ".env"
    secret_pw = "ValidCommitPass321"
    env_file.write_text(
        f"DATABASE_URL=postgresql://postgres:{secret_pw}@db.example.supabase.co:5432/postgres\n",
        encoding="utf-8",
    )

    monkeypatch.setattr(apply_migrations, "BACKEND_ENV_FILE", env_file)
    monkeypatch.setattr(apply_migrations, "get_settings", lambda: Settings(_env_file=env_file))
    apply_migrations.get_settings.cache_clear = lambda: None  # type: ignore[attr-defined]

    executed_sql: list[str] = []
    tx_events: list[str] = []

    class FakeCursor:
        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def execute(self, sql: str):
            executed_sql.append(sql)

    class FakeTx:
        def __enter__(self):
            tx_events.append("begin")
            return self

        def __exit__(self, exc_type, exc, tb):
            tx_events.append("rollback" if exc_type else "commit")
            return False

    class FakeConn:
        def __init__(self, dsn, autocommit=True, connect_timeout=15):
            assert autocommit is False

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def transaction(self):
            return FakeTx()

        def cursor(self):
            return FakeCursor()

    monkeypatch.setattr(apply_migrations.psycopg, "connect", FakeConn)

    code = apply_migrations.apply_migrations()
    captured = capsys.readouterr()

    assert code == 0
    assert tx_events == ["begin", "commit"]
    assert len(executed_sql) == 7
    assert "Migration 001" in executed_sql[0]
    assert "Migration 002" in executed_sql[1]
    assert "Migration 003" in executed_sql[2]
    assert "Migration 004" in executed_sql[3]
    assert "Migration 005" in executed_sql[4]
    assert secret_pw not in captured.out
    assert "SUCCESS:" in captured.out
