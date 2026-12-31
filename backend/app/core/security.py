"""Supabase JWT authentication, account status checks, and RBAC dependencies."""

from dataclasses import dataclass
from datetime import datetime, timezone
from functools import lru_cache
import threading
import time
import jwt
from jwt import PyJWKClient
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.core.errors import ForbiddenError, UnauthorizedError
from app.db.session import get_db
from app.models.entities import AppSetting, Profile
from app.services.subscription_service import ensure_initial_trial_or_free

bearer_scheme = HTTPBearer(auto_error=False)

# Short-lived in-memory auth cache to avoid redundant Supabase WAN DB queries & row locks
# across concurrent frontend calls while preserving immediate invalidation on admin/profile writes.
_AUTH_USER_CACHE: dict[str, tuple[float, float, "AuthenticatedUser"]] = {}
_ADMIN_SINGLETON_CACHE: dict[str, tuple[float, str, bool]] = {}
_AUTH_CACHE_LOCK = threading.Lock()
_AUTH_CACHE_TTL_SECONDS = 60.0
_LAST_ACTIVE_WRITE_INTERVAL_SECONDS = 300.0


def invalidate_user_cache(user_id: str | None = None) -> None:
    """Clear cached active user metadata after profile/status/role updates."""
    with _AUTH_CACHE_LOCK:
        if user_id is None:
            _AUTH_USER_CACHE.clear()
            _ADMIN_SINGLETON_CACHE.clear()
        else:
            _AUTH_USER_CACHE.pop(user_id, None)
            _ADMIN_SINGLETON_CACHE.clear()


@dataclass(frozen=True)
class AuthenticatedUser:
    user_id: str
    email: str
    role: str = "user"
    account_status: str = "active"
    aal: str = "aal1"
    mfa_verified: bool = False


@lru_cache(maxsize=4)
def _get_jwk_client(jwks_url: str) -> PyJWKClient:
    return PyJWKClient(jwks_url, cache_jwk_set=True, lifespan=3600, timeout=5)


def verify_supabase_jwt(token: str) -> AuthenticatedUser:
    """Verify a Supabase Auth JWT using HS256 secret or Supabase JWKS."""
    settings = get_settings()
    try:
        unverified_header = jwt.get_unverified_header(token)
        alg = unverified_header.get("alg", "HS256")
    except jwt.PyJWTError as exc:
        raise UnauthorizedError("Invalid authentication token header.") from exc

    try:
        if alg.startswith("HS"):
            secret = settings.supabase_jwt_secret.strip()
            if not secret or secret.startswith("your-supabase"):
                raise UnauthorizedError(
                    "Supabase JWT secret is not configured on the backend."
                )
            payload = jwt.decode(
                token,
                secret,
                algorithms=[alg],
                audience="authenticated",
            )
        else:
            jwks_url = f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
            signing_key = _get_jwk_client(jwks_url).get_signing_key_from_jwt(token)
            payload = jwt.decode(
                token,
                signing_key.key,
                algorithms=[alg],
                audience="authenticated",
            )
    except UnauthorizedError:
        raise
    except jwt.ExpiredSignatureError as exc:
        raise UnauthorizedError("Authentication token has expired.") from exc
    except jwt.PyJWTError as exc:
        raise UnauthorizedError("Invalid authentication token.") from exc

    user_id = payload.get("sub")
    if not user_id or not isinstance(user_id, str):
        raise UnauthorizedError("Authentication token missing subject claim.")

    return AuthenticatedUser(
        user_id=user_id,
        email=str(payload.get("email") or ""),
        role="user",
        aal=str(payload.get("aal") or "aal1"),
        mfa_verified=(str(payload.get("aal") or "").lower() == "aal2"),
    )


def ensure_user_initialized(db: Session, token_user: AuthenticatedUser) -> AuthenticatedUser:
    """Ensure profile, app_settings, initial trial, and active account status without lock contention."""
    settings = get_settings()
    is_test_or_sqlite = settings.app_env == "test" or bool(
        db.bind and db.bind.dialect.name == "sqlite"
    )
    now_mono = time.monotonic()

    if not is_test_or_sqlite:
        with _AUTH_CACHE_LOCK:
            cached = _AUTH_USER_CACHE.get(token_user.user_id)
            if cached and cached[0] > now_mono:
                return cached[2]

    profile = db.get(Profile, token_user.user_id)
    now = datetime.now(timezone.utc)
    is_bootstrap_admin = token_user.email.strip().lower() in settings.bootstrap_admin_email_set
    needs_commit = False

    if profile is None:
        profile = Profile(
            id=token_user.user_id,
            email=token_user.email or f"{token_user.user_id}@user.local",
            full_name=(token_user.email.split("@")[0] if token_user.email else "User"),
            role="admin" if is_bootstrap_admin else "user",
            account_status="active",
            last_active_at=now,
        )
        db.add(profile)
        needs_commit = True
    else:
        if token_user.email and profile.email != token_user.email:
            profile.email = token_user.email
            needs_commit = True
        if is_bootstrap_admin and profile.role != "admin":
            profile.role = "admin"
            needs_commit = True
        prev_active = profile.last_active_at
        if prev_active is not None and prev_active.tzinfo is None:
            prev_active = prev_active.replace(tzinfo=timezone.utc)
        if prev_active is None or (now - prev_active).total_seconds() >= _LAST_ACTIVE_WRITE_INTERVAL_SECONDS:
            profile.last_active_at = now
            needs_commit = True

    if profile is not None and db.query(AppSetting.id).filter(AppSetting.user_id == token_user.user_id).first() is None:
        db.add(AppSetting(user_id=token_user.user_id))
        needs_commit = True

    if needs_commit:
        db.commit()
        db.refresh(profile)

    if profile.account_status == "suspended":
        invalidate_user_cache(profile.id)
        raise ForbiddenError(
            profile.suspended_reason
            or "Your account has been suspended by an administrator."
        )

    ensure_initial_trial_or_free(db, user_id=profile.id, email=profile.email)

    hydrated = AuthenticatedUser(
        user_id=profile.id,
        email=profile.email,
        role=profile.role,
        account_status=profile.account_status,
        aal=token_user.aal,
        mfa_verified=token_user.mfa_verified,
    )
    if not is_test_or_sqlite:
        with _AUTH_CACHE_LOCK:
            _AUTH_USER_CACHE[profile.id] = (now_mono + _AUTH_CACHE_TTL_SECONDS, now_mono, hydrated)
    return hydrated


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> AuthenticatedUser:
    """FastAPI dependency returning verified active user for protected routes."""
    if credentials is None or not credentials.credentials:
        raise UnauthorizedError("Missing Bearer token.")
    token_user = verify_supabase_jwt(credentials.credentials)
    hydrated_user = ensure_user_initialized(db, token_user)
    request.state.user_id = hydrated_user.user_id
    return hydrated_user


async def require_admin(
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AuthenticatedUser:
    """Enforce single Super Admin role and MFA policy strictly server-side."""
    if user.role != "admin":
        raise ForbiddenError("Administrator privileges are required.")

    # Enforce single Super Admin singleton row (blueprint constraint) with 60s WAN cache
    from app.models.blueprint_entities import AdminAccount, AdminMfa

    settings = get_settings()
    is_test_or_sqlite = settings.app_env == "test" or bool(
        db.bind and db.bind.dialect.name == "sqlite"
    )
    now_mono = time.monotonic()
    cached_admin = None
    if not is_test_or_sqlite:
        with _AUTH_CACHE_LOCK:
            cached = _ADMIN_SINGLETON_CACHE.get("singleton")
            if cached and cached[0] > now_mono:
                cached_admin = (cached[1], cached[2])

    if cached_admin is not None:
        admin_uid, admin_active = cached_admin
    else:
        admin_acct = db.get(AdminAccount, 1)
        if admin_acct is None:
            # Bootstrap the single permitted Super Admin account atomically
            admin_acct = AdminAccount(
                singleton_id=1,
                user_id=user.user_id,
                email=user.email,
                display_name="Super Admin",
                mfa_enforced=settings.is_admin_mfa_enforced,
                is_active=True,
            )
            db.add(admin_acct)
            db.commit()
        admin_uid, admin_active = admin_acct.user_id, admin_acct.is_active
        if not is_test_or_sqlite:
            with _AUTH_CACHE_LOCK:
                _ADMIN_SINGLETON_CACHE["singleton"] = (
                    now_mono + _AUTH_CACHE_TTL_SECONDS,
                    admin_uid,
                    admin_active,
                )

    if admin_uid != user.user_id:
        raise ForbiddenError("Only the single bootstrapped Super Admin account is permitted.")

    if not admin_active:
        raise ForbiddenError("Super Admin account is disabled.")

    # Enforce MFA when production/configured
    if settings.is_admin_mfa_enforced:
        mfa_row = db.query(AdminMfa).filter(AdminMfa.admin_user_id == user.user_id).first()
        has_verified_mfa = bool(user.mfa_verified or (mfa_row and mfa_row.is_verified and mfa_row.last_verified_at))
        if not has_verified_mfa:
            raise ForbiddenError(
                "Administrator MFA verification (aal2 / TOTP) is required to access Admin APIs."
            )
    return user
