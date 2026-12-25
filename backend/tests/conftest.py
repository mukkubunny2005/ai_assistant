"""Pytest fixtures for FastAPI integration, security, and isolation tests."""

import base64
from datetime import datetime, timedelta, timezone
import os
import jwt
import pytest
from fastapi.testclient import TestClient

os.environ["APP_ENV"] = "test"
os.environ["SUPABASE_JWT_SECRET"] = "test-jwt-secret-must-be-at-least-32-chars"
os.environ["CREDENTIALS_ENCRYPTION_MASTER_KEY"] = base64.b64encode(b"0123456789abcdef0123456789abcdef").decode()
os.environ["RATE_LIMIT_REQUESTS_PER_MINUTE"] = "200"

from app.core.config import get_settings  # noqa: E402
from app.core.rate_limit import rate_limiter  # noqa: E402
from app.db.session import Base, engine, init_local_tables_if_sqlite  # noqa: E402
from app.main import create_app  # noqa: E402

get_settings.cache_clear()


def make_test_jwt(user_id: str, email: str = "user@test.local", expired: bool = False) -> str:
    now = datetime.now(timezone.utc)
    exp = now - timedelta(minutes=5) if expired else now + timedelta(hours=1)
    return jwt.encode(
        {
            "sub": user_id,
            "email": email,
            "role": "authenticated",
            "aud": "authenticated",
            "exp": exp,
        },
        os.environ["SUPABASE_JWT_SECRET"],
        algorithm="HS256",
    )


@pytest.fixture(autouse=True)
def reset_db_and_rate_limiter():
    Base.metadata.drop_all(bind=engine)
    init_local_tables_if_sqlite()
    rate_limiter.reset()
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def client():
    app = create_app()
    with TestClient(app) as c:
        yield c


@pytest.fixture
def auth_headers_user_a():
    return {"Authorization": f"Bearer {make_test_jwt('user-a-uuid', 'a@test.local')}"}


@pytest.fixture
def auth_headers_user_b():
    return {"Authorization": f"Bearer {make_test_jwt('user-b-uuid', 'b@test.local')}"}


@pytest.fixture
def auth_headers_admin(monkeypatch):
    monkeypatch.setenv("BOOTSTRAP_ADMIN_EMAILS", "admin@test.local")
    get_settings.cache_clear()
    headers = {"Authorization": f"Bearer {make_test_jwt('admin-user-uuid', 'admin@test.local')}"}
    yield headers
    get_settings.cache_clear()
