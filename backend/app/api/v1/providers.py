"""API v1 routes for AI providers, encrypted credentials, models, and playground."""

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, Request, status
from sqlalchemy import or_
from sqlalchemy.orm import Session
from app.core.crypto import encrypt_api_key
from app.core.errors import ConflictError
from app.core.rate_limit import enforce_rate_limit
from app.core.security import AuthenticatedUser, get_current_user
from app.db.session import get_db
from app.integrations.base import validate_base_url
from app.integrations.registry import PROVIDER_CATALOG
from app.models.entities import (
    AIModel,
    AIProvider,
    ApiCredential,
    ApiKeyModelAccess,
    AppSetting,
    ModelTestMessage,
    ModelTestSession,
    ProviderTestLog,
)
from app.schemas.ai import (
    CredentialCreate,
    CredentialOut,
    CredentialUpdate,
    DiscoverModelsRequest,
    ManualModelCreate,
    ModelOut,
    ModelUpdate,
    PlaygroundChatSendRequest,
    PlaygroundConnectionRequest,
    PlaygroundMessageOut,
    PlaygroundPromptRequest,
    PlaygroundSessionCreate,
    PlaygroundSessionOut,
    ProviderCreate,
    ProviderOut,
    ProviderTestLogOut,
    ProviderUpdate,
)
from app.services.audit_service import record_audit_log
from app.services.playground_service import (
    get_owned_playground_session,
    run_playground_prompt,
    send_playground_session_message,
)
from app.services.provider_service import (
    create_provider,
    discover_provider_models,
    get_owned_credential,
    get_owned_model,
    get_owned_provider,
    run_provider_connection_test,
    serialize_models_with_access,
    set_default_or_fallback_provider,
    upsert_credential,
)

router = APIRouter(tags=["ai-engine"], dependencies=[Depends(enforce_rate_limit)])


# --- Providers ---
@router.get("/providers/catalog")
def get_provider_catalog():
    """Return built-in supported AI provider metadata and discovery capabilities."""
    return PROVIDER_CATALOG


@router.get("/providers", response_model=list[ProviderOut])
def list_providers(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(AIProvider)
        .filter(
            or_(
                AIProvider.user_id == user.user_id,
                AIProvider.is_global_admin_managed.is_(True),
            )
        )
        .order_by(AIProvider.created_at.asc())
        .all()
    )


@router.post("/providers", response_model=ProviderOut, status_code=status.HTTP_201_CREATED)
def add_provider(
    body: ProviderCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return create_provider(
        db,
        user_id=user.user_id,
        provider_type=body.provider_type,
        display_name=body.display_name,
        base_url=body.base_url,
        is_enabled=body.is_enabled,
    )


@router.patch("/providers/{provider_id}", response_model=ProviderOut)
def update_provider(
    provider_id: str,
    body: ProviderUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    provider = get_owned_provider(db, user.user_id, provider_id)
    if body.display_name is not None:
        provider.display_name = body.display_name.strip()
    if body.base_url is not None:
        provider.base_url = validate_base_url(body.base_url)
    if body.is_enabled is not None:
        provider.is_enabled = body.is_enabled
        if not body.is_enabled:
            provider.connection_status = "disabled"
    db.commit()
    db.refresh(provider)
    return provider


@router.delete("/providers/{provider_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_provider(
    provider_id: str,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    provider = get_owned_provider(db, user.user_id, provider_id)
    db.delete(provider)
    db.commit()
    record_audit_log(
        db,
        user_id=user.user_id,
        action="PROVIDER_DELETED",
        resource_type="ai_providers",
        resource_id=provider_id,
        request=request,
    )


@router.post("/providers/{provider_id}/set-default", response_model=ProviderOut)
def set_default_provider(
    provider_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return set_default_or_fallback_provider(db, user_id=user.user_id, provider_id=provider_id, mode="default")


@router.post("/providers/{provider_id}/set-fallback", response_model=ProviderOut)
def set_fallback_provider(
    provider_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return set_default_or_fallback_provider(db, user_id=user.user_id, provider_id=provider_id, mode="fallback")


@router.post("/providers/{provider_id}/test", response_model=ProviderTestLogOut)
async def test_provider(
    provider_id: str,
    credential_id: str | None = None,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return await run_provider_connection_test(
        db, user_id=user.user_id, provider_id=provider_id, credential_id=credential_id
    )


# --- API Credentials (masked responses only) ---
@router.get("/credentials", response_model=list[CredentialOut])
def list_credentials(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(ApiCredential)
        .filter(ApiCredential.user_id == user.user_id)
        .order_by(ApiCredential.created_at.desc())
        .all()
    )


@router.post("/credentials", response_model=CredentialOut, status_code=status.HTTP_201_CREATED)
def add_credential(
    body: CredentialCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return upsert_credential(
        db,
        user_id=user.user_id,
        provider_id=body.provider_id,
        label=body.label,
        raw_api_key=body.api_key,
    )


@router.patch("/credentials/{credential_id}", response_model=CredentialOut)
def update_credential(
    credential_id: str,
    body: CredentialUpdate,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cred = get_owned_credential(db, user.user_id, credential_id)
    if body.label is not None:
        cred.label = body.label.strip()
    if body.is_enabled is not None:
        cred.is_enabled = body.is_enabled
    if body.api_key is not None:
        encrypted = encrypt_api_key(body.api_key, user.user_id, cred.provider_id)
        cred.encrypted_key = encrypted.ciphertext_b64
        cred.nonce = encrypted.nonce_b64
        cred.key_prefix = encrypted.key_prefix
        cred.key_last4 = encrypted.key_last4
        cred.validation_status = "unvalidated"
        cred.last_validated_at = None
        cred.last_error_summary = None
    db.commit()
    db.refresh(cred)
    record_audit_log(
        db,
        user_id=user.user_id,
        action="API_CREDENTIAL_UPDATED",
        resource_type="api_credentials",
        resource_id=cred.id,
        request=request,
    )
    return cred


@router.delete("/credentials/{credential_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_credential(
    credential_id: str,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cred = get_owned_credential(db, user.user_id, credential_id)
    db.delete(cred)
    db.commit()
    record_audit_log(
        db,
        user_id=user.user_id,
        action="API_CREDENTIAL_DELETED",
        resource_type="api_credentials",
        resource_id=credential_id,
        request=request,
    )


@router.post("/credentials/{credential_id}/validate", response_model=ProviderTestLogOut)
async def validate_credential(
    credential_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cred = get_owned_credential(db, user.user_id, credential_id)
    return await run_provider_connection_test(
        db,
        user_id=user.user_id,
        provider_id=cred.provider_id,
        credential_id=cred.id,
    )


# --- Models ---
@router.get("/models", response_model=list[ModelOut])
def list_models(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(AIModel)
        .join(AIProvider, AIModel.provider_id == AIProvider.id)
        .filter(
            or_(
                AIModel.user_id == user.user_id,
                AIProvider.is_global_admin_managed.is_(True),
            )
        )
        .order_by(AIModel.created_at.desc())
        .all()
    )
    return serialize_models_with_access(db, rows)


@router.post("/models/discover/{provider_id}")
async def discover_models(
    provider_id: str,
    body: DiscoverModelsRequest | None = None,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Preserve auto-enable when invoked without JSON payload by legacy callers;
    # explicit key-scoped discovery passes DiscoverModelsRequest(enable_discovered=False).
    credential_id = body.credential_id if body else None
    enable_discovered = body.enable_discovered if body else True
    log, models = await discover_provider_models(
        db,
        user_id=user.user_id,
        provider_id=provider_id,
        credential_id=credential_id,
        enable_discovered=enable_discovered,
    )
    return {
        "test_log": ProviderTestLogOut.model_validate(log),
        "models": [ModelOut.model_validate(m) for m in serialize_models_with_access(db, models)],
    }


@router.post("/models/manual", response_model=ModelOut, status_code=status.HTTP_201_CREATED)
def add_manual_model(
    body: ManualModelCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    provider = get_owned_provider(db, user.user_id, body.provider_id)
    selected_credential_id = body.credential_id
    if selected_credential_id:
        cred = get_owned_credential(db, user.user_id, selected_credential_id)
        if cred.provider_id != body.provider_id:
            raise ConflictError("Selected API key does not belong to the selected provider.")
        if not cred.is_enabled:
            raise ConflictError("Selected API key is disabled.")
    else:
        # Manual model creation must still bind the model to one concrete API key.
        settings_row = db.query(AppSetting).filter(AppSetting.user_id == user.user_id).first()
        preferred_id = settings_row.default_credential_id if settings_row else None
        cred = None
        if preferred_id:
            cred = (
                db.query(ApiCredential)
                .filter(
                    ApiCredential.id == preferred_id,
                    ApiCredential.user_id == user.user_id,
                    ApiCredential.provider_id == provider.id,
                    ApiCredential.is_enabled.is_(True),
                )
                .first()
            )
        if cred is None:
            cred = (
                db.query(ApiCredential)
                .filter(
                    ApiCredential.user_id == user.user_id,
                    ApiCredential.provider_id == provider.id,
                    ApiCredential.is_enabled.is_(True),
                )
                .order_by(ApiCredential.created_at.desc())
                .first()
            )
        if cred is None:
            raise ConflictError("Add and enable an API key for this provider before adding a model.")
        selected_credential_id = cred.id

    now = datetime.now(timezone.utc)
    model = AIModel(
        user_id=user.user_id,
        provider_id=body.provider_id,
        model_identifier=body.model_identifier.strip(),
        display_name=body.display_name.strip(),
        source="manual",
        capabilities=body.capabilities,
        context_window=body.context_window,
        max_output_limit=body.max_output_limit,
        is_enabled=body.is_enabled,
        discovered_by_credential_id=selected_credential_id,
        last_discovered_at=now,
        notes=body.notes,
    )
    db.add(model)
    db.flush()

    if selected_credential_id:
        db.add(
            ApiKeyModelAccess(
                user_id=user.user_id,
                provider_id=body.provider_id,
                credential_id=selected_credential_id,
                model_id=model.id,
                is_accessible=True,
                last_discovered_at=now,
            )
        )

    db.commit()
    db.refresh(model)
    return serialize_models_with_access(db, [model])[0]


@router.patch("/models/{model_id}", response_model=ModelOut)
def update_model(
    model_id: str,
    body: ModelUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    model = get_owned_model(db, user.user_id, model_id)
    if body.display_name is not None:
        model.display_name = body.display_name.strip()
    if body.is_enabled is not None:
        model.is_enabled = body.is_enabled
    if body.notes is not None:
        model.notes = body.notes
    if body.is_default is True:
        for row in db.query(AIModel).filter(AIModel.user_id == user.user_id).all():
            row.is_default = row.id == model.id
    elif body.is_default is False:
        model.is_default = False
    if body.is_fallback is True:
        for row in db.query(AIModel).filter(AIModel.user_id == user.user_id).all():
            row.is_fallback = row.id == model.id
    elif body.is_fallback is False:
        model.is_fallback = False
    db.commit()
    db.refresh(model)
    return serialize_models_with_access(db, [model])[0]


@router.delete("/models/{model_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_model(
    model_id: str,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    model = get_owned_model(db, user.user_id, model_id)
    db.delete(model)
    db.commit()
    record_audit_log(
        db,
        user_id=user.user_id,
        action="AI_MODEL_DELETED",
        resource_type="ai_models",
        resource_id=model_id,
        request=request,
    )


@router.post("/models/{model_id}/test", response_model=ProviderTestLogOut)
async def test_single_model(
    model_id: str,
    credential_id: str | None = None,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    model = get_owned_model(db, user.user_id, model_id)
    return await run_provider_connection_test(
        db,
        user_id=user.user_id,
        provider_id=model.provider_id,
        credential_id=credential_id or model.discovered_by_credential_id,
        model_identifier=model.model_identifier,
    )


# --- Playground ---
@router.post("/playground/test-connection", response_model=ProviderTestLogOut)
async def playground_test_connection(
    body: PlaygroundConnectionRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return await run_provider_connection_test(
        db,
        user_id=user.user_id,
        provider_id=body.provider_id,
        credential_id=body.credential_id,
        model_identifier=body.model_identifier,
    )


@router.post("/playground/test-prompt")
async def playground_test_prompt(
    body: PlaygroundPromptRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return await run_playground_prompt(
        db,
        user_id=user.user_id,
        provider_id=body.provider_id,
        credential_id=body.credential_id,
        model_identifier=body.model_identifier,
        prompt=body.prompt,
    )


@router.get("/playground/sessions", response_model=list[PlaygroundSessionOut])
def list_playground_sessions(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(ModelTestSession)
        .filter(ModelTestSession.user_id == user.user_id)
        .order_by(ModelTestSession.updated_at.desc())
        .all()
    )


@router.post(
    "/playground/sessions",
    response_model=PlaygroundSessionOut,
    status_code=status.HTTP_201_CREATED,
)
def create_playground_session(
    body: PlaygroundSessionCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    provider = get_owned_provider(db, user.user_id, body.provider_id)
    cred = get_owned_credential(db, user.user_id, body.credential_id)
    model = get_owned_model(db, user.user_id, body.model_id)
    if cred.provider_id != provider.id:
        raise ConflictError("Selected API key does not belong to selected provider.")
    if model.provider_id != provider.id:
        raise ConflictError("Selected model does not belong to selected provider.")

    session = ModelTestSession(
        user_id=user.user_id,
        title=body.title.strip(),
        provider_id=provider.id,
        credential_id=cred.id,
        model_id=model.id,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


@router.get("/playground/sessions/{session_id}/messages", response_model=list[PlaygroundMessageOut])
def list_playground_session_messages(
    session_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_owned_playground_session(db, user.user_id, session_id)
    return (
        db.query(ModelTestMessage)
        .filter(
            ModelTestMessage.session_id == session_id,
            ModelTestMessage.user_id == user.user_id,
        )
        .order_by(ModelTestMessage.created_at.asc())
        .all()
    )


@router.post("/playground/sessions/{session_id}/messages")
async def post_playground_session_message(
    session_id: str,
    body: PlaygroundChatSendRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    u_msg, a_msg = await send_playground_session_message(
        db,
        user_id=user.user_id,
        session_id=session_id,
        prompt=body.prompt,
        provider_id=body.provider_id,
        credential_id=body.credential_id,
        model_id=body.model_id,
        temperature=body.temperature,
        max_output_tokens=body.max_output_tokens,
    )
    return {
        "user_message": PlaygroundMessageOut.model_validate(u_msg),
        "assistant_message": PlaygroundMessageOut.model_validate(a_msg),
    }


@router.delete("/playground/sessions/{session_id}/messages", status_code=status.HTTP_204_NO_CONTENT)
def clear_playground_session_messages(
    session_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_owned_playground_session(db, user.user_id, session_id)
    db.query(ModelTestMessage).filter(
        ModelTestMessage.session_id == session_id,
        ModelTestMessage.user_id == user.user_id,
    ).delete()
    db.commit()


@router.delete("/playground/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_playground_session(
    session_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sess = get_owned_playground_session(db, user.user_id, session_id)
    db.delete(sess)
    db.commit()


@router.get("/playground/logs", response_model=list[ProviderTestLogOut])
def list_playground_logs(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(ProviderTestLog)
        .filter(ProviderTestLog.user_id == user.user_id)
        .order_by(ProviderTestLog.created_at.desc())
        .limit(100)
        .all()
    )
