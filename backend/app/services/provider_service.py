"""Service layer for AI providers, encrypted multi-key credentials, discovery, and access mapping."""

from datetime import datetime, timezone
from sqlalchemy import or_
from sqlalchemy.orm import Session
from app.core.crypto import decrypt_api_key, encrypt_api_key
from app.core.errors import AppError, ConflictError, NotFoundError
from app.integrations.base import validate_base_url
from app.integrations.registry import get_provider_adapter, provider_supports_discovery
from app.models.entities import (
    AIModel,
    AIProvider,
    ApiCredential,
    ApiKeyModelAccess,
    AppSetting,
    ProviderTestLog,
)
from app.services.audit_service import create_notification, record_audit_log


def get_accessible_provider(db: Session, user_id: str, provider_id: str) -> AIProvider:
    """Return provider if owned by user OR marked as global admin-managed."""
    provider = (
        db.query(AIProvider)
        .filter(
            AIProvider.id == provider_id,
            or_(AIProvider.user_id == user_id, AIProvider.is_global_admin_managed.is_(True)),
        )
        .first()
    )
    if provider is None:
        raise NotFoundError("AI provider not found.")
    return provider


def get_owned_provider(db: Session, user_id: str, provider_id: str) -> AIProvider:
    provider = (
        db.query(AIProvider)
        .filter(AIProvider.id == provider_id, AIProvider.user_id == user_id)
        .first()
    )
    if provider is None:
        raise NotFoundError("AI provider not found.")
    return provider


def get_owned_credential(db: Session, user_id: str, credential_id: str) -> ApiCredential:
    cred = (
        db.query(ApiCredential)
        .filter(ApiCredential.id == credential_id, ApiCredential.user_id == user_id)
        .first()
    )
    if cred is None:
        raise NotFoundError("API credential not found.")
    return cred


def get_accessible_credential(db: Session, user_id: str, credential_id: str) -> ApiCredential:
    cred = (
        db.query(ApiCredential)
        .join(AIProvider, ApiCredential.provider_id == AIProvider.id)
        .filter(
            ApiCredential.id == credential_id,
            or_(ApiCredential.user_id == user_id, AIProvider.is_global_admin_managed.is_(True)),
        )
        .first()
    )
    if cred is None:
        raise NotFoundError("API credential not found.")
    return cred


def get_accessible_model(db: Session, user_id: str, model_id: str) -> AIModel:
    model = (
        db.query(AIModel)
        .join(AIProvider, AIModel.provider_id == AIProvider.id)
        .filter(
            AIModel.id == model_id,
            or_(AIModel.user_id == user_id, AIProvider.is_global_admin_managed.is_(True)),
        )
        .first()
    )
    if model is None:
        raise NotFoundError("AI model not found.")
    return model


def get_owned_model(db: Session, user_id: str, model_id: str) -> AIModel:
    model = (
        db.query(AIModel)
        .filter(AIModel.id == model_id, AIModel.user_id == user_id)
        .first()
    )
    if model is None:
        raise NotFoundError("AI model not found.")
    return model


def get_decrypted_key_for_provider(
    db: Session,
    user_id: str,
    provider: AIProvider,
    credential_id: str | None = None,
    model_id: str | None = None,
) -> tuple[ApiCredential, str]:
    """Resolve an enabled credential for this provider and, when supplied, this exact model.

    Model access mappings are authoritative. A user's default key is preferred only when
    it is explicitly mapped to the selected model; otherwise a mapped key for that model
    is selected. Global admin-managed providers use the admin-owned credential records.
    """
    owner_id = provider.user_id if provider.is_global_admin_managed else user_id

    if model_id:
        model = (
            db.query(AIModel)
            .filter(
                AIModel.id == model_id,
                AIModel.provider_id == provider.id,
                or_(
                    AIModel.user_id == user_id,
                    AIProvider.is_global_admin_managed.is_(True),
                ),
            )
            .join(AIProvider, AIModel.provider_id == AIProvider.id)
            .first()
        )
        if model is None:
            raise NotFoundError("Selected model does not belong to this provider.")

        accessible_ids = {
            row[0]
            for row in (
                db.query(ApiKeyModelAccess.credential_id)
                .join(ApiCredential, ApiKeyModelAccess.credential_id == ApiCredential.id)
                .filter(
                    ApiKeyModelAccess.model_id == model.id,
                    ApiKeyModelAccess.is_accessible.is_(True),
                    ApiCredential.user_id == owner_id,
                    ApiCredential.provider_id == provider.id,
                    ApiCredential.is_enabled.is_(True),
                )
                .all()
            )
        }
        if model.discovered_by_credential_id:
            # Older model records may predate the access-mapping table. Only use
            # this legacy fallback when no explicit mapping row exists at all.
            legacy_mapping = (
                db.query(ApiKeyModelAccess.id)
                .filter(
                    ApiKeyModelAccess.credential_id == model.discovered_by_credential_id,
                    ApiKeyModelAccess.model_id == model.id,
                )
                .first()
            )
            if legacy_mapping is None:
                discovered = (
                    db.query(ApiCredential.id)
                    .filter(
                        ApiCredential.id == model.discovered_by_credential_id,
                        ApiCredential.user_id == owner_id,
                        ApiCredential.provider_id == provider.id,
                        ApiCredential.is_enabled.is_(True),
                    )
                    .scalar()
                )
                if discovered:
                    accessible_ids.add(discovered)

        if credential_id:
            if credential_id not in accessible_ids:
                raise ConflictError("Selected API key is not enabled or is not authorized for this model.")
            selected_id = credential_id
        else:
            settings_row = db.query(AppSetting).filter(AppSetting.user_id == user_id).first()
            preferred_id = settings_row.default_credential_id if settings_row else None
            if preferred_id in accessible_ids:
                selected_id = preferred_id
            elif model.discovered_by_credential_id in accessible_ids:
                selected_id = model.discovered_by_credential_id
            elif accessible_ids:
                selected_id = (
                    db.query(ApiCredential.id)
                    .filter(ApiCredential.id.in_(accessible_ids))
                    .order_by(ApiCredential.created_at.desc())
                    .first()
                )[0]
            else:
                raise ConflictError("No enabled API key is linked to the selected model.")

        cred = (
            db.query(ApiCredential)
            .filter(
                ApiCredential.id == selected_id,
                ApiCredential.user_id == owner_id,
                ApiCredential.provider_id == provider.id,
                ApiCredential.is_enabled.is_(True),
            )
            .first()
        )
        if cred is None:
            raise ConflictError("The API key linked to this model is unavailable or disabled.")
        plaintext = decrypt_api_key(cred.encrypted_key, cred.nonce, owner_id, provider.id)
        return cred, plaintext

    if credential_id:
        cred = (
            db.query(ApiCredential)
            .filter(
                ApiCredential.id == credential_id,
                ApiCredential.user_id == owner_id,
                ApiCredential.provider_id == provider.id,
            )
            .first()
        )
        if cred is None:
            raise NotFoundError("Selected API key does not belong to this provider.")
        if not cred.is_enabled:
            raise ConflictError(f"Selected API key '{cred.label}' is disabled.")
        plaintext = decrypt_api_key(cred.encrypted_key, cred.nonce, owner_id, provider.id)
        return cred, plaintext

    settings_row = db.query(AppSetting).filter(AppSetting.user_id == user_id).first()
    if settings_row and settings_row.default_credential_id:
        configured = (
            db.query(ApiCredential)
            .filter(
                ApiCredential.id == settings_row.default_credential_id,
                ApiCredential.user_id == owner_id,
                ApiCredential.provider_id == provider.id,
                ApiCredential.is_enabled.is_(True),
            )
            .first()
        )
        if configured is not None:
            plaintext = decrypt_api_key(
                configured.encrypted_key, configured.nonce, owner_id, provider.id
            )
            return configured, plaintext

    cred = (
        db.query(ApiCredential)
        .filter(
            ApiCredential.user_id == owner_id,
            ApiCredential.provider_id == provider.id,
            ApiCredential.is_enabled.is_(True),
        )
        .order_by(ApiCredential.created_at.desc())
        .first()
    )
    if cred is None:
        raise ConflictError("No enabled API credential configured for this provider.")
    plaintext = decrypt_api_key(cred.encrypted_key, cred.nonce, owner_id, provider.id)
    return cred, plaintext

def serialize_models_with_access(db: Session, models: list[AIModel]) -> list[dict]:
    """Attach per-credential accessibility IDs from api_key_model_access without extra N+1 queries."""
    model_ids = [m.id for m in models]
    provider_ids = {m.provider_id for m in models}
    global_provider_map = {
        provider_id: is_global
        for provider_id, is_global in (
            db.query(AIProvider.id, AIProvider.is_global_admin_managed)
            .filter(AIProvider.id.in_(provider_ids))
            .all()
            if provider_ids
            else []
        )
    }
    access_map: dict[str, list[str]] = {mid: [] for mid in model_ids}
    if model_ids:
        rows = (
            db.query(ApiKeyModelAccess)
            .filter(
                ApiKeyModelAccess.model_id.in_(model_ids),
                ApiKeyModelAccess.is_accessible.is_(True),
            )
            .all()
        )
        for row in rows:
            access_map.setdefault(row.model_id, []).append(row.credential_id)

    result: list[dict] = []
    for m in models:
        is_global = bool(global_provider_map.get(m.provider_id, False))
        cred_ids = [] if is_global else access_map.get(m.id, [])
        if not is_global and not cred_ids and m.discovered_by_credential_id:
            cred_ids = [m.discovered_by_credential_id]
        result.append(
            {
                "id": m.id,
                "provider_id": m.provider_id,
                "is_global_admin_managed": is_global,
                "model_identifier": m.model_identifier,
                "display_name": m.display_name,
                "source": m.source,
                "capabilities": m.capabilities,
                "allowed_plan_slugs": m.allowed_plan_slugs,
                "context_window": m.context_window,
                "max_output_limit": m.max_output_limit,
                "is_enabled": m.is_enabled,
                "is_default": m.is_default,
                "is_fallback": m.is_fallback,
                "discovered_by_credential_id": None if is_global else m.discovered_by_credential_id,
                "last_discovered_at": m.last_discovered_at,
                "last_tested_at": m.last_tested_at,
                "last_error_summary": m.last_error_summary,
                "accessible_credential_ids": cred_ids,
                "notes": m.notes,
            }
        )
    return result


def create_provider(
    db: Session,
    *,
    user_id: str,
    provider_type: str,
    display_name: str,
    base_url: str | None,
    is_enabled: bool,
    is_global_admin_managed: bool = False,
    allowed_plan_slugs: list[str] | None = None,
) -> AIProvider:
    normalized = provider_type.strip().lower()
    validated_url = validate_base_url(base_url) if base_url else None
    if normalized == "custom" and not validated_url:
        raise AppError(
            "BASE_URL_REQUIRED",
            "Custom OpenAI-compatible provider requires base_url.",
            status_code=422,
        )
    # Validate adapter resolution eagerly
    get_provider_adapter(normalized, validated_url)

    has_any = db.query(AIProvider).filter(AIProvider.user_id == user_id).count() > 0
    provider = AIProvider(
        user_id=user_id,
        provider_type=normalized,
        display_name=display_name.strip(),
        base_url=validated_url,
        is_enabled=is_enabled,
        is_default=not has_any,
        is_global_admin_managed=is_global_admin_managed,
        allowed_plan_slugs=allowed_plan_slugs or ["free", "pro", "premium"],
        supports_model_discovery=provider_supports_discovery(normalized),
    )
    db.add(provider)
    db.commit()
    db.refresh(provider)
    record_audit_log(
        db,
        user_id=user_id,
        action="PROVIDER_CREATED",
        resource_type="ai_providers",
        resource_id=provider.id,
        metadata={"provider_type": normalized, "global": is_global_admin_managed},
    )
    return provider


def set_default_or_fallback_provider(
    db: Session,
    *,
    user_id: str,
    provider_id: str,
    mode: str,
) -> AIProvider:
    target = get_owned_provider(db, user_id, provider_id)
    user_providers = db.query(AIProvider).filter(AIProvider.user_id == user_id).all()
    for p in user_providers:
        if mode == "default":
            p.is_default = p.id == target.id
        else:
            p.is_fallback = p.id == target.id
    db.commit()
    db.refresh(target)
    return target


def upsert_credential(
    db: Session,
    *,
    user_id: str,
    provider_id: str,
    label: str,
    raw_api_key: str,
) -> ApiCredential:
    get_owned_provider(db, user_id, provider_id)
    encrypted = encrypt_api_key(raw_api_key, user_id, provider_id)
    cred = ApiCredential(
        user_id=user_id,
        provider_id=provider_id,
        label=label.strip(),
        encrypted_key=encrypted.ciphertext_b64,
        nonce=encrypted.nonce_b64,
        key_version=encrypted.key_version,
        key_prefix=encrypted.key_prefix,
        key_last4=encrypted.key_last4,
        is_enabled=True,
        validation_status="unvalidated",
    )
    db.add(cred)
    db.commit()
    db.refresh(cred)
    record_audit_log(
        db,
        user_id=user_id,
        action="API_CREDENTIAL_CREATED",
        resource_type="api_credentials",
        resource_id=cred.id,
        metadata={"provider_id": provider_id, "key_last4": cred.key_last4},
    )
    return cred


async def run_provider_connection_test(
    db: Session,
    *,
    user_id: str,
    provider_id: str,
    credential_id: str | None = None,
    model_identifier: str | None = None,
    model_id: str | None = None,
) -> ProviderTestLog:
    provider = get_owned_provider(db, user_id, provider_id)
    cred, api_key = get_decrypted_key_for_provider(
        db, user_id, provider, credential_id=credential_id, model_id=model_id
    )
    adapter = get_provider_adapter(provider.provider_type, provider.base_url)

    result = await adapter.test_connection(api_key, model_identifier=model_identifier)
    now = datetime.now(timezone.utc)

    provider.last_tested_at = now
    provider.connection_status = "connected" if result.success else "error"
    provider.last_error_summary = None if result.success else result.summary

    cred.last_validated_at = now
    cred.validation_status = "valid" if result.success else "invalid"
    cred.last_error_summary = None if result.success else result.summary

    if model_identifier:
        model_row = (
            db.query(AIModel)
            .filter(
                AIModel.provider_id == provider.id,
                AIModel.model_identifier == model_identifier,
            )
            .first()
        )
        if model_row:
            model_row.last_tested_at = now
            model_row.last_error_summary = None if result.success else result.summary
            access_row = (
                db.query(ApiKeyModelAccess)
                .filter(
                    ApiKeyModelAccess.credential_id == cred.id,
                    ApiKeyModelAccess.model_id == model_row.id,
                )
                .first()
            )
            if access_row:
                access_row.is_accessible = result.success
                access_row.last_tested_at = now
                access_row.last_error_summary = None if result.success else result.summary

    log = ProviderTestLog(
        user_id=user_id,
        provider_id=provider.id,
        credential_id=cred.id,
        model_identifier=model_identifier,
        test_type="connection",
        status="success" if result.success else "failed",
        latency_ms=result.latency_ms,
        error_category=result.error_category,
        error_summary=result.summary,
        response_preview=result.response_preview,
    )
    db.add(log)
    db.commit()
    db.refresh(log)

    if not result.success:
        create_notification(
            db,
            user_id=user_id,
            category="api_key",
            severity="error",
            title=f"{provider.display_name} ({cred.label}) Verification Failed",
            message=result.summary,
        )

    record_audit_log(
        db,
        user_id=user_id,
        action="PROVIDER_CONNECTION_TESTED",
        resource_type="api_credentials",
        resource_id=cred.id,
        status="success" if result.success else "failed",
        metadata={"latency_ms": result.latency_ms, "error_category": result.error_category},
    )
    return log


async def discover_provider_models(
    db: Session,
    *,
    user_id: str,
    provider_id: str,
    credential_id: str | None = None,
    enable_discovered: bool = False,
) -> tuple[ProviderTestLog, list[AIModel]]:
    provider = get_owned_provider(db, user_id, provider_id)
    cred, api_key = get_decrypted_key_for_provider(
        db, user_id, provider, credential_id=credential_id
    )
    adapter = get_provider_adapter(provider.provider_type, provider.base_url)

    result = await adapter.list_models(api_key)
    now = datetime.now(timezone.utc)
    saved_models: list[AIModel] = []

    if result.success:
        cred.validation_status = "valid"
        cred.last_validated_at = now
        cred.last_error_summary = None
        provider.connection_status = "connected"
        provider.last_tested_at = now
        provider.last_error_summary = None

        discovered_model_ids: set[str] = set()
        for info in result.models:
            existing = (
                db.query(AIModel)
                .filter(
                    AIModel.user_id == user_id,
                    AIModel.provider_id == provider.id,
                    AIModel.model_identifier == info.model_identifier,
                )
                .first()
            )
            if existing:
                existing.display_name = info.display_name
                existing.capabilities = info.capabilities
                existing.context_window = info.context_window
                existing.max_output_limit = info.max_output_limit
                existing.last_discovered_at = now
                existing.last_error_summary = None
                if not existing.discovered_by_credential_id:
                    existing.discovered_by_credential_id = cred.id
                model_row = existing
            else:
                model_row = AIModel(
                    user_id=user_id,
                    provider_id=provider.id,
                    model_identifier=info.model_identifier,
                    display_name=info.display_name,
                    source="discovered",
                    capabilities=info.capabilities,
                    context_window=info.context_window,
                    max_output_limit=info.max_output_limit,
                    is_enabled=enable_discovered,
                    discovered_by_credential_id=cred.id,
                    last_discovered_at=now,
                )
                db.add(model_row)
                db.flush()
            saved_models.append(model_row)
            discovered_model_ids.add(model_row.id)

            access = (
                db.query(ApiKeyModelAccess)
                .filter(
                    ApiKeyModelAccess.credential_id == cred.id,
                    ApiKeyModelAccess.model_id == model_row.id,
                )
                .first()
            )
            if access:
                access.is_accessible = True
                access.last_discovered_at = now
                access.last_error_summary = None
            else:
                db.add(
                    ApiKeyModelAccess(
                        user_id=user_id,
                        provider_id=provider.id,
                        credential_id=cred.id,
                        model_id=model_row.id,
                        is_accessible=True,
                        last_discovered_at=now,
                    )
                )

        # Reflect API-key-specific model differences across discovered models for this provider.
        unlisted_query = db.query(AIModel).filter(
            AIModel.user_id == user_id,
            AIModel.provider_id == provider.id,
            AIModel.source == "discovered",
        )
        if discovered_model_ids:
            unlisted_query = unlisted_query.filter(AIModel.id.notin_(discovered_model_ids))

        for missing_model in unlisted_query.all():
            existing_link = (
                db.query(ApiKeyModelAccess)
                .filter(
                    ApiKeyModelAccess.credential_id == cred.id,
                    ApiKeyModelAccess.model_id == missing_model.id,
                )
                .first()
            )
            if existing_link:
                existing_link.is_accessible = False
                existing_link.last_error_summary = "Not listed for this API key during latest fetch."
            else:
                db.add(
                    ApiKeyModelAccess(
                        user_id=user_id,
                        provider_id=provider.id,
                        credential_id=cred.id,
                        model_id=missing_model.id,
                        is_accessible=False,
                        last_error_summary="Not listed for this API key during latest fetch.",
                    )
                )
    else:
        if result.error_category in {"invalid_api_key", "unauthorized"}:
            cred.validation_status = "invalid"
            cred.last_error_summary = result.summary
            cred.last_validated_at = now

    log = ProviderTestLog(
        user_id=user_id,
        provider_id=provider.id,
        credential_id=cred.id,
        test_type="model_discovery",
        status="success" if result.success else "failed",
        latency_ms=result.latency_ms,
        error_category=result.error_category,
        error_summary=result.summary,
    )
    db.add(log)
    db.commit()
    for m in saved_models:
        db.refresh(m)
    db.refresh(log)
    return log, saved_models
