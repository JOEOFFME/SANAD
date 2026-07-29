from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Response,
    UploadFile,
    status,
)
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.services.diagnostics import DiagnosticModelUnavailable, diagnose
from app.services.documents import (
    checksum,
    extract_text,
    read_upload,
    remove_document,
    save_document,
)

router = APIRouter(prefix="/knowledge", tags=["knowledge"])


@router.get(
    "/assets/{asset_id}/documents", response_model=list[schemas.AssetDocumentOut]
)
def list_documents(asset_id: int, db: Session = Depends(get_db)):
    _require_asset(db, asset_id)
    return (
        db.query(models.AssetDocument)
        .filter(models.AssetDocument.asset_id == asset_id)
        .order_by(models.AssetDocument.created_at.desc())
        .all()
    )


@router.post(
    "/assets/{asset_id}/documents",
    response_model=schemas.AssetDocumentOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_document(
    asset_id: int,
    file: UploadFile = File(...),
    title: str | None = Form(default=None),
    db: Session = Depends(get_db),
):
    asset = _require_asset(db, asset_id)
    content, filename, media_type = await read_upload(file)
    digest = checksum(content)
    existing = (
        db.query(models.AssetDocument)
        .filter_by(asset_id=asset_id, checksum_sha256=digest)
        .one_or_none()
    )
    if existing:
        return existing

    extension = Path(filename).suffix.lower()
    stored_name = f"{asset.code.lower()}-{uuid4().hex}{extension}"
    document = models.AssetDocument(
        asset_id=asset_id,
        title=(title or Path(filename).stem).strip()[:255],
        filename=filename,
        stored_name=stored_name,
        media_type=media_type,
        size_bytes=len(content),
        checksum_sha256=digest,
        status="indexing",
    )
    db.add(document)
    try:
        save_document(content, stored_name)
        document.extracted_text = extract_text(content, extension)
        document.status = "ready"
        document.indexed_at = datetime.now(timezone.utc)
        asset.manual_ref = document.title
        db.commit()
        db.refresh(document)
        return document
    except (RuntimeError, ValueError, OSError, IntegrityError) as exc:
        db.rollback()
        remove_document(stored_name)
        raise HTTPException(
            status_code=422, detail=f"Document could not be indexed: {exc}"
        ) from exc
    finally:
        await file.close()


@router.delete(
    "/assets/{asset_id}/documents/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_document(asset_id: int, document_id: int, db: Session = Depends(get_db)):
    document = (
        db.query(models.AssetDocument)
        .filter_by(id=document_id, asset_id=asset_id)
        .one_or_none()
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found.")
    stored_name = document.stored_name
    asset = document.asset
    db.delete(document)
    db.flush()
    newest_document = (
        db.query(models.AssetDocument)
        .filter(models.AssetDocument.asset_id == asset_id)
        .order_by(models.AssetDocument.created_at.desc())
        .first()
    )
    asset.manual_ref = newest_document.title if newest_document else None
    db.commit()
    remove_document(stored_name)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/feedback", response_model=schemas.DiagnosticResponse)
def request_feedback(
    payload: schemas.DiagnosticRequest, db: Session = Depends(get_db)
):
    try:
        return diagnose(db, payload)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except DiagnosticModelUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


def _require_asset(db: Session, asset_id: int) -> models.Asset:
    asset = db.get(models.Asset, asset_id)
    if asset is None:
        raise HTTPException(status_code=404, detail="Asset not found.")
    return asset
