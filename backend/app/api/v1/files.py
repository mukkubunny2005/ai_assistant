"""API v1 routes for AI File Analysis Center (private user-isolated document & image analysis)."""

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.core.rate_limit import enforce_rate_limit
from app.core.security import AuthenticatedUser, get_current_user
from app.db.session import get_db
from app.models.entities import FileAnalysis, UploadedFile
from app.services.audit_service import record_audit_log
from app.services.file_service import (
    MAX_UPLOAD_BYTES,
    analyze_uploaded_file,
    get_owned_file,
    purge_expired_files,
    save_uploaded_file,
)

router = APIRouter(prefix="/files", tags=["files"], dependencies=[Depends(enforce_rate_limit)])


class FileAnalyzeRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=8000)
    provider_id: str | None = None
    model_id: str | None = None


class FileRetentionUpdate(BaseModel):
    retention_days: int = Field(ge=1, le=365)


def _serialize_file(row: UploadedFile, *, include_full_text: bool = False) -> dict:
    return {
        "id": row.id,
        "filename": row.filename,
        "file_ext": row.file_ext,
        "mime_type": row.mime_type,
        "size_bytes": row.size_bytes,
        "sha256_hash": row.sha256_hash,
        "summary_preview": row.summary_preview,
        "extracted_char_count": len(row.extracted_text or ""),
        "extracted_text": row.extracted_text if include_full_text else None,
        "has_image_preview": bool(row.image_b64),
        "image_data_url": f"data:{row.mime_type};base64,{row.image_b64}" if (include_full_text and row.image_b64) else None,
        "metadata": row.metadata_json,
        "retention_days": row.retention_days,
        "created_at": row.created_at,
        "updated_at": row.updated_at,
    }


@router.get("")
def list_files(
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(UploadedFile)
        .filter(UploadedFile.user_id == user.user_id)
        .order_by(UploadedFile.created_at.desc())
        .all()
    )
    return [_serialize_file(r, include_full_text=False) for r in rows]


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_file(
    request: Request,
    file: UploadFile = File(...),
    retention_days: int = Form(default=30),
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Read at most one byte beyond the configured limit to avoid unbounded memory use.
    raw = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw) > MAX_UPLOAD_BYTES:
        from app.core.errors import AppError

        raise AppError(
            "FILE_TOO_LARGE",
            f"File exceeds maximum allowed size of {MAX_UPLOAD_BYTES // (1024 * 1024)} MB.",
            status_code=422,
        )
    row = save_uploaded_file(
        db,
        user_id=user.user_id,
        filename=file.filename or "upload.txt",
        mime_type=file.content_type or "",
        raw=raw,
        retention_days=retention_days,
    )
    record_audit_log(
        db,
        user_id=user.user_id,
        action="FILE_UPLOADED",
        resource_type="uploaded_files",
        resource_id=row.id,
        metadata={"filename": row.filename, "size_bytes": row.size_bytes},
        request=request,
    )
    return _serialize_file(row, include_full_text=True)


@router.get("/{file_id}")
def get_file_detail(
    file_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = get_owned_file(db, user.user_id, file_id)
    analyses = (
        db.query(FileAnalysis)
        .filter(FileAnalysis.file_id == row.id, FileAnalysis.user_id == user.user_id)
        .order_by(FileAnalysis.created_at.desc())
        .limit(30)
        .all()
    )
    payload = _serialize_file(row, include_full_text=True)
    payload["analyses"] = [
        {
            "id": a.id,
            "file_id": a.file_id,
            "provider_id": a.provider_id,
            "model_identifier": a.model_identifier,
            "prompt": a.prompt,
            "response": a.response,
            "status": a.status,
            "latency_ms": a.latency_ms,
            "usage_metadata": a.usage_metadata,
            "created_at": a.created_at,
        }
        for a in analyses
    ]
    return payload


@router.post("/{file_id}/analyze")
async def analyze_file(
    file_id: str,
    body: FileAnalyzeRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    a = await analyze_uploaded_file(
        db,
        user_id=user.user_id,
        email=user.email,
        user_role=user.role,
        file_id=file_id,
        prompt=body.prompt,
        provider_id_override=body.provider_id,
        model_id_override=body.model_id,
    )
    return {
        "id": a.id,
        "file_id": a.file_id,
        "provider_id": a.provider_id,
        "model_identifier": a.model_identifier,
        "prompt": a.prompt,
        "response": a.response,
        "status": a.status,
        "latency_ms": a.latency_ms,
        "usage_metadata": a.usage_metadata,
        "created_at": a.created_at,
    }


@router.patch("/{file_id}/retention")
def update_file_retention(
    file_id: str,
    body: FileRetentionUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = get_owned_file(db, user.user_id, file_id)
    row.retention_days = body.retention_days
    db.commit()
    db.refresh(row)
    return {"id": row.id, "retention_days": row.retention_days}


@router.post("/purge-expired")
def purge_user_expired_files(
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    count = purge_expired_files(db, user_id=user.user_id)
    record_audit_log(
        db,
        user_id=user.user_id,
        action="FILES_PURGED",
        resource_type="uploaded_files",
        metadata={"deleted_count": count},
        request=request,
    )
    return {"deleted_count": count}


@router.delete("/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_file(
    file_id: str,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = get_owned_file(db, user.user_id, file_id)
    db.delete(row)
    db.commit()
    record_audit_log(
        db,
        user_id=user.user_id,
        action="FILE_DELETED",
        resource_type="uploaded_files",
        resource_id=file_id,
        request=request,
    )
