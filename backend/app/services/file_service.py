"""Secure user-isolated file upload, validation, text extraction, and AI analysis service."""

import base64
import csv
from datetime import datetime, timedelta, timezone
import hashlib
import io
from pathlib import Path
import re
import struct
import xml.etree.ElementTree as ET
import zipfile
from openpyxl import load_workbook
from pypdf import PdfReader
from sqlalchemy.orm import Session
from app.core.errors import AppError, ConflictError, NotFoundError
from app.integrations.base import ChatRequestPayload, call_with_transient_retry
from app.integrations.registry import get_provider_adapter
from app.models.entities import (
    AIModel,
    AIProvider,
    AppSetting,
    FileAnalysis,
    UploadedFile,
)
from app.services.provider_service import (
    get_accessible_model,
    get_accessible_provider,
    get_decrypted_key_for_provider,
)
from app.services.subscription_service import (
    enforce_ai_request_allowed,
    extract_token_metrics,
    record_usage_log,
)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB per file
MAX_EXTRACTED_CHARS = 80_000
MAX_IMAGE_STORE_BYTES = 2 * 1024 * 1024  # 2 MB ceiling for stored image preview/context

ALLOWED_EXTENSIONS: dict[str, set[str]] = {
    ".pdf": {"application/pdf"},
    ".docx": {
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/octet-stream",
    },
    ".pptx": {
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "application/octet-stream",
    },
    ".xlsx": {
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/octet-stream",
    },
    ".csv": {"text/csv", "application/csv", "text/plain", "application/vnd.ms-excel"},
    ".txt": {"text/plain"},
    ".md": {"text/markdown", "text/plain"},
    ".json": {"application/json", "text/plain"},
    ".png": {"image/png"},
    ".jpg": {"image/jpeg"},
    ".jpeg": {"image/jpeg"},
    ".webp": {"image/webp"},
}


def sanitize_filename(raw_name: str | None) -> str:
    base = Path(raw_name or "upload.txt").name
    cleaned = re.sub(r"[^A-Za-z0-9._ -]+", "_", base).strip(" .")
    return (cleaned or "upload.txt")[:180]


def _validate_image_bytes(ext: str, raw: bytes) -> dict:
    if ext == ".png":
        if not raw.startswith(b"\x89PNG\r\n\x1a\n") or len(raw) < 24:
            raise AppError("INVALID_FILE_SIGNATURE", "File header does not match valid PNG image.", status_code=422)
        width, height = struct.unpack(">II", raw[16:24])
        return {"width": width, "height": height, "format": "PNG"}
    if ext in {".jpg", ".jpeg"}:
        if not raw.startswith(b"\xff\xd8\xff"):
            raise AppError("INVALID_FILE_SIGNATURE", "File header does not match valid JPEG image.", status_code=422)
        return {"format": "JPEG"}
    if ext == ".webp":
        if not (raw.startswith(b"RIFF") and raw[8:12] == b"WEBP"):
            raise AppError("INVALID_FILE_SIGNATURE", "File header does not match valid WEBP image.", status_code=422)
        return {"format": "WEBP"}
    return {}


def extract_file_content(
    filename: str, mime_type: str, raw: bytes
) -> tuple[str, str, str, str, dict, str | None]:
    """Validate file signature/size and extract bounded searchable text & metadata."""
    if not raw:
        raise AppError("EMPTY_FILE", "Uploaded file is empty.", status_code=422)
    if len(raw) > MAX_UPLOAD_BYTES:
        raise AppError(
            "FILE_TOO_LARGE",
            f"File exceeds maximum allowed size of {MAX_UPLOAD_BYTES // (1024 * 1024)} MB.",
            status_code=422,
        )

    safe_name = sanitize_filename(filename)
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise AppError(
            "UNSUPPORTED_FILE_TYPE",
            f"Unsupported file extension '{ext or 'none'}'. Allowed: PDF, DOCX, PPTX, XLSX, CSV, TXT, MD, JSON, PNG, JPG, WEBP.",
            status_code=422,
        )

    resolved_mime = mime_type.strip().lower() if mime_type else next(iter(ALLOWED_EXTENSIONS[ext]))
    meta: dict = {"extension": ext}
    image_b64: str | None = None
    extracted = ""

    if ext == ".pdf":
        if not raw.startswith(b"%PDF-"):
            raise AppError("INVALID_FILE_SIGNATURE", "Uploaded file is not a valid PDF document.", status_code=422)
        try:
            reader = PdfReader(io.BytesIO(raw))
            meta["pages"] = len(reader.pages)
            parts: list[str] = []
            for idx, page in enumerate(reader.pages, start=1):
                txt = (page.extract_text() or "").strip()
                if txt:
                    parts.append(f"[Page {idx}]\n{txt}")
                if sum(len(p) for p in parts) >= MAX_EXTRACTED_CHARS:
                    break
            extracted = "\n\n".join(parts)
        except AppError:
            raise
        except Exception as exc:
            raise AppError("FILE_PARSE_ERROR", f"Unable to extract text from PDF: {exc}", status_code=422) from exc

    elif ext == ".docx":
        if not raw.startswith(b"PK"):
            raise AppError("INVALID_FILE_SIGNATURE", "Uploaded file is not a valid DOCX archive.", status_code=422)
        try:
            with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                if "word/document.xml" not in zf.namelist():
                    raise AppError("INVALID_DOCX", "DOCX file missing word/document.xml.", status_code=422)
                root = ET.fromstring(zf.read("word/document.xml"))
                paragraphs: list[str] = []
                for p in root.iter():
                    if p.tag.endswith("}p"):
                        texts = [t.text for t in p.iter() if t.tag.endswith("}t") and t.text]
                        line = "".join(texts).strip()
                        if line:
                            paragraphs.append(line)
                meta["paragraphs"] = len(paragraphs)
                extracted = "\n".join(paragraphs)
        except AppError:
            raise
        except Exception as exc:
            raise AppError("FILE_PARSE_ERROR", f"Unable to extract DOCX text: {exc}", status_code=422) from exc

    elif ext == ".pptx":
        if not raw.startswith(b"PK"):
            raise AppError("INVALID_FILE_SIGNATURE", "Uploaded file is not a valid PPTX archive.", status_code=422)
        try:
            with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                slides = sorted(
                    n for n in zf.namelist() if re.fullmatch(r"ppt/slides/slide\d+\.xml", n)
                )
                if not slides:
                    raise AppError("INVALID_PPTX", "PPTX archive contains no readable slides.", status_code=422)
                slide_texts: list[str] = []
                for idx, slide_name in enumerate(slides, start=1):
                    root = ET.fromstring(zf.read(slide_name))
                    lines = [t.text.strip() for t in root.iter() if t.tag.endswith("}t") and t.text and t.text.strip()]
                    if lines:
                        slide_texts.append(f"[Slide {idx}]\n" + "\n".join(lines))
                meta["slides"] = len(slides)
                extracted = "\n\n".join(slide_texts)
        except AppError:
            raise
        except Exception as exc:
            raise AppError("FILE_PARSE_ERROR", f"Unable to extract PPTX text: {exc}", status_code=422) from exc

    elif ext == ".xlsx":
        if not raw.startswith(b"PK"):
            raise AppError("INVALID_FILE_SIGNATURE", "Uploaded file is not a valid XLSX archive.", status_code=422)
        try:
            wb = load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
            sheet_blocks: list[str] = []
            meta["sheets"] = list(wb.sheetnames)
            for sheet_name in wb.sheetnames[:10]:
                ws = wb[sheet_name]
                rows_txt: list[str] = []
                for row_idx, row in enumerate(ws.iter_rows(values_only=True)):
                    if row_idx >= 500:
                        break
                    cells = ["" if v is None else str(v).strip() for v in row]
                    if any(cells):
                        rows_txt.append(" | ".join(cells))
                if rows_txt:
                    sheet_blocks.append(f"[Sheet: {sheet_name}]\n" + "\n".join(rows_txt))
            wb.close()
            extracted = "\n\n".join(sheet_blocks)
        except AppError:
            raise
        except Exception as exc:
            raise AppError("FILE_PARSE_ERROR", f"Unable to read XLSX workbook: {exc}", status_code=422) from exc

    elif ext == ".csv":
        decoded = raw.decode("utf-8", errors="replace")
        reader = csv.reader(io.StringIO(decoded))
        rows = []
        for idx, row in enumerate(reader):
            if idx >= 1000:
                break
            rows.append(" | ".join(c.strip() for c in row))
        meta["rows_sampled"] = len(rows)
        extracted = "\n".join(rows)

    elif ext in {".txt", ".md", ".json"}:
        extracted = raw.decode("utf-8", errors="replace")

    elif ext in {".png", ".jpg", ".jpeg", ".webp"}:
        img_meta = _validate_image_bytes(ext, raw)
        meta.update(img_meta)
        if len(raw) <= MAX_IMAGE_STORE_BYTES:
            image_b64 = base64.b64encode(raw).decode("ascii")
        extracted = (
            f"[Image File: {safe_name}, MIME={resolved_mime}, "
            f"Size={len(raw)} bytes, Details={img_meta}]"
        )

    extracted = extracted.strip()[:MAX_EXTRACTED_CHARS]
    return safe_name, ext, resolved_mime, extracted, meta, image_b64


def get_owned_file(db: Session, user_id: str, file_id: str) -> UploadedFile:
    row = (
        db.query(UploadedFile)
        .filter(UploadedFile.id == file_id, UploadedFile.user_id == user_id)
        .first()
    )
    if row is None:
        raise NotFoundError("Uploaded file not found.")
    return row


def save_uploaded_file(
    db: Session,
    *,
    user_id: str,
    filename: str,
    mime_type: str,
    raw: bytes,
    retention_days: int = 30,
) -> UploadedFile:
    safe_name, ext, resolved_mime, extracted, meta, image_b64 = extract_file_content(
        filename, mime_type, raw
    )
    digest = hashlib.sha256(raw).hexdigest()
    preview = (extracted[:420] + ("…" if len(extracted) > 420 else "")) if extracted else None
    row = UploadedFile(
        user_id=user_id,
        filename=safe_name,
        file_ext=ext,
        mime_type=resolved_mime,
        size_bytes=len(raw),
        sha256_hash=digest,
        extracted_text=extracted,
        summary_preview=preview,
        metadata_json=meta,
        image_b64=image_b64,
        retention_days=max(1, min(365, retention_days)),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


async def analyze_uploaded_file(
    db: Session,
    *,
    user_id: str,
    email: str,
    user_role: str,
    file_id: str,
    prompt: str,
    provider_id_override: str | None = None,
    model_id_override: str | None = None,
) -> FileAnalysis:
    """Ask a question or summarize an uploaded private file using the configured AI Engine."""
    file_row = get_owned_file(db, user_id, file_id)
    settings_row = db.query(AppSetting).filter(AppSetting.user_id == user_id).first()
    if settings_row and not settings_row.ai_enabled:
        raise ConflictError("AI execution is paused in AI Configuration.")

    provider_id = provider_id_override or (settings_row.default_provider_id if settings_row else None)
    model_id = model_id_override or (settings_row.default_model_id if settings_row else None)
    if not provider_id:
        global_prov = (
            db.query(AIProvider)
            .filter(AIProvider.is_global_admin_managed.is_(True), AIProvider.is_enabled.is_(True))
            .order_by(AIProvider.is_default.desc())
            .first()
        )
        if global_prov:
            provider_id = global_prov.id
    if not model_id and provider_id:
        global_mod = (
            db.query(AIModel)
            .filter(AIModel.provider_id == provider_id, AIModel.is_enabled.is_(True))
            .order_by(AIModel.is_default.desc())
            .first()
        )
        if global_mod:
            model_id = global_mod.id
    if not provider_id or not model_id:
        raise AppError(
            "ENGINE_NOT_CONFIGURED",
            "Configure and enable an AI provider and model before running file analysis.",
            status_code=422,
        )

    provider = get_accessible_provider(db, user_id, provider_id)
    if not provider.is_enabled:
        raise ConflictError("Selected AI provider is disabled.")
    model = get_accessible_model(db, user_id, model_id)
    if not model.is_enabled:
        raise ConflictError("Selected AI model is disabled.")

    entitlements = enforce_ai_request_allowed(
        db,
        user_id=user_id,
        email=email,
        user_role=user_role,
        provider_type=provider.provider_type,
        model_allowed_plans=model.allowed_plan_slugs,
        streaming=False,
    )
    if not entitlements.effective_features.get("file_analysis", False):
        from app.core.errors import ForbiddenError

        raise ForbiddenError("File analysis is not enabled on your current subscription plan.")

    cred, api_key = get_decrypted_key_for_provider(
        db,
        user_id,
        provider,
        model_id=model.id,
    )
    adapter = get_provider_adapter(provider.provider_type, provider.base_url)

    is_image = file_row.file_ext in {".png", ".jpg", ".jpeg", ".webp"}
    image_inputs: list[dict[str, str]] = []
    if is_image:
        if not file_row.image_b64:
            raise AppError(
                "IMAGE_TOO_LARGE_FOR_ANALYSIS",
                "This image is larger than the supported 2 MB vision-analysis limit. Upload a smaller image.",
                status_code=422,
            )
        if not getattr(adapter, "supports_vision", False) or "vision" not in (model.capabilities or []):
            raise AppError(
                "MODEL_DOES_NOT_SUPPORT_VISION",
                "The selected AI model does not advertise image-understanding capability. Select a vision-capable model.",
                status_code=422,
            )
        image_inputs.append(
            {"mime_type": file_row.mime_type, "data_b64": file_row.image_b64}
        )

    context_excerpt = (file_row.extracted_text or "")[:24_000]
    combined_prompt = (
        f"Analyze the following user-uploaded file strictly based on its extracted content.\n"
        f"Filename: {file_row.filename} ({file_row.mime_type}, {file_row.size_bytes} bytes)\n"
        f"Metadata: {file_row.metadata_json}\n\n"
        f"--- BEGIN FILE CONTENT ---\n{context_excerpt}\n--- END FILE CONTENT ---\n\n"
        f"User Request: {prompt.strip()}"
    )
    payload = ChatRequestPayload(
        model_identifier=model.model_identifier,
        messages=[{"role": "user", "content": combined_prompt}],
        system_instructions=settings_row.system_instructions if settings_row else None,
        temperature=settings_row.temperature if settings_row else 0.3,
        max_output_tokens=min(settings_row.max_output_tokens if settings_row else 2048, model.max_output_limit),
        images=image_inputs,
    )
    result = await call_with_transient_retry(lambda: adapter.generate_chat(api_key, payload))

    now = datetime.now(timezone.utc)
    cred.usage_count = (cred.usage_count or 0) + 1
    cred.last_used_at = now
    cred.last_error_summary = None if result.success else result.error_summary

    analysis = FileAnalysis(
        user_id=user_id,
        file_id=file_row.id,
        provider_id=provider.id,
        model_identifier=model.model_identifier,
        prompt=prompt.strip(),
        response=result.content if result.success else (result.error_summary or "File analysis failed."),
        status="completed" if result.success else "error",
        latency_ms=result.latency_ms,
        usage_metadata=result.usage_metadata,
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)

    in_tok, out_tok, tot_tok, est_cost, cost_src = extract_token_metrics(
        result.usage_metadata, model.model_identifier
    )
    record_usage_log(
        db,
        user_id=user_id,
        provider_id=provider.id,
        model_identifier=model.model_identifier,
        request_type="file_analysis",
        status="success" if result.success else "failed",
        latency_ms=result.latency_ms,
        tokens_reported=tot_tok,
        input_tokens=in_tok,
        output_tokens=out_tok,
        estimated_cost_usd=est_cost,
        cost_source=cost_src,
    )
    return analysis


def purge_expired_files(db: Session, *, user_id: str) -> int:
    now = datetime.now(timezone.utc)
    rows = db.query(UploadedFile).filter(UploadedFile.user_id == user_id).all()
    deleted = 0
    for row in rows:
        created = row.created_at
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        if created + timedelta(days=max(1, row.retention_days)) <= now:
            db.delete(row)
            deleted += 1
    if deleted:
        db.commit()
    return deleted
