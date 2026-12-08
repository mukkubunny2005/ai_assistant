"""Microsoft Graph authentication manager using MSAL and/or static bearer tokens."""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass

import msal

logger = logging.getLogger(__name__)

# MSAL automatically handles `offline_access`/`openid`/`profile`; passing them raises ValueError.
DELEGATED_SCOPES = ["https://graph.microsoft.com/Files.ReadWrite"]
APP_ONLY_SCOPES = ["https://graph.microsoft.com/.default"]


class GraphAuthError(Exception):
    """Raised when obtaining or refreshing a Microsoft Graph access token fails."""

    def __init__(self, message: str, error_code: str = "auth_error") -> None:
        super().__init__(message)
        self.message = message
        self.error_code = error_code


@dataclass
class AuthConfig:
    """Credential configuration loaded from environment variables."""

    client_id: str = ""
    client_secret: str = ""
    tenant_id: str = "common"
    static_access_token: str = ""
    refresh_token: str = ""


def _is_configured_value(value: str) -> bool:
    stripped = value.strip()
    return bool(stripped) and not stripped.startswith("your-")


class GraphAuthManager:
    """Thread/async-safe Microsoft Graph token provider with expiry caching and auto-refresh."""

    def __init__(self, config: AuthConfig) -> None:
        self._config = config
        self._lock = asyncio.Lock()
        self._cached_token: str | None = (
            config.static_access_token.strip()
            if _is_configured_value(config.static_access_token)
            else None
        )
        # Treat a static token provided at startup as valid until 401 invalidation.
        self._expires_at: float = float("inf") if self._cached_token else 0.0
        self._static_token_invalidated = False
        self._refresh_token: str | None = (
            config.refresh_token.strip()
            if _is_configured_value(config.refresh_token)
            else None
        )
        self._msal_app: msal.ClientApplication | None = None

    @property
    def auth_mode(self) -> str:
        """Describe which authentication path is currently configured."""
        if (
            self._cached_token
            and not self._static_token_invalidated
            and self._expires_at == float("inf")
        ):
            return "access_token"
        if self._refresh_token and _is_configured_value(self._config.client_id):
            return "refresh_token"
        if _is_configured_value(self._config.client_id) and _is_configured_value(
            self._config.client_secret
        ):
            return "client_credentials"
        if _is_configured_value(self._config.static_access_token):
            return "access_token_expired"
        return "unconfigured"

    def invalidate_token(self) -> None:
        """Invalidate the current cached token so the next request triggers refresh."""
        if self._expires_at == float("inf"):
            self._static_token_invalidated = True
        self._cached_token = None
        self._expires_at = 0.0

    async def get_access_token(self, force_refresh: bool = False) -> str:
        """Return a valid Microsoft Graph bearer token, refreshing when needed."""
        async with self._lock:
            now = time.monotonic()
            # Keep a 60-second safety margin before token expiration.
            if (
                not force_refresh
                and self._cached_token
                and (now + 60.0) < self._expires_at
            ):
                return self._cached_token

            if force_refresh:
                self.invalidate_token()

            # Prefer MSAL refresh token flow when available (supports personal OneDrive 1drv.ms).
            if self._refresh_token and _is_configured_value(self._config.client_id):
                return await self._acquire_via_refresh_token()

            # Fall back to confidential client credentials flow (SharePoint / OneDrive for Business).
            if _is_configured_value(self._config.client_id) and _is_configured_value(
                self._config.client_secret
            ):
                return await self._acquire_via_client_credentials()

            if (
                _is_configured_value(self._config.static_access_token)
                and not self._static_token_invalidated
            ):
                self._cached_token = self._config.static_access_token.strip()
                self._expires_at = float("inf")
                return self._cached_token

            if self._static_token_invalidated:
                raise GraphAuthError(
                    "MS_GRAPH_ACCESS_TOKEN expired or was rejected by Microsoft Graph, and no "
                    "MS_REFRESH_TOKEN or Azure client credentials are configured to refresh it.",
                    error_code="token_expired",
                )

            raise GraphAuthError(
                "Microsoft Graph credentials are not configured. Set MS_GRAPH_ACCESS_TOKEN, "
                "or configure AZURE_CLIENT_ID + MS_REFRESH_TOKEN / AZURE_CLIENT_SECRET in `.env`.",
                error_code="auth_unconfigured",
            )

    def _get_msal_app(self) -> msal.ClientApplication:
        if self._msal_app is not None:
            return self._msal_app

        tenant = self._config.tenant_id.strip() or "common"
        authority = f"https://login.microsoftonline.com/{tenant}"
        client_id = self._config.client_id.strip()
        if _is_configured_value(self._config.client_secret):
            self._msal_app = msal.ConfidentialClientApplication(
                client_id=client_id,
                client_credential=self._config.client_secret.strip(),
                authority=authority,
            )
        else:
            self._msal_app = msal.PublicClientApplication(
                client_id=client_id,
                authority=authority,
            )
        return self._msal_app

    async def _acquire_via_refresh_token(self) -> str:
        app = self._get_msal_app()
        assert self._refresh_token is not None
        refresh_token = self._refresh_token

        result: dict = await asyncio.to_thread(
            app.acquire_token_by_refresh_token,
            refresh_token,
            scopes=DELEGATED_SCOPES,
        )
        return self._store_msal_result(result, flow_name="refresh_token")

    async def _acquire_via_client_credentials(self) -> str:
        app = self._get_msal_app()
        if not isinstance(app, msal.ConfidentialClientApplication):
            raise GraphAuthError(
                "AZURE_CLIENT_SECRET is required for client credentials authentication.",
                error_code="auth_unconfigured",
            )

        result: dict = await asyncio.to_thread(
            app.acquire_token_for_client,
            scopes=APP_ONLY_SCOPES,
        )
        return self._store_msal_result(result, flow_name="client_credentials")

    def _store_msal_result(self, result: dict, flow_name: str) -> str:
        access_token = result.get("access_token")
        if not access_token:
            err = result.get("error", "msal_error")
            desc = result.get("error_description") or "No access token returned by MSAL."
            logger.error("MSAL %s flow failed: %s - %s", flow_name, err, desc)
            code = "token_expired" if "expired" in desc.lower() or "invalid_grant" in err else "auth_error"
            raise GraphAuthError(
                f"Microsoft OAuth ({flow_name}) failed [{err}]: {desc}",
                error_code=code,
            )

        expires_in = int(result.get("expires_in", 3600))
        self._cached_token = access_token
        self._expires_at = time.monotonic() + max(expires_in, 120)
        if result.get("refresh_token"):
            self._refresh_token = result["refresh_token"]
        logger.info("Acquired Microsoft Graph token via %s (expires_in=%ss)", flow_name, expires_in)
        return access_token
