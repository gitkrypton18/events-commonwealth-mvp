import hashlib
import re
import uuid
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..config import UPLOADS_DIR, settings
from ..db import Activity, AuditLog, EvidenceFile, User, get_db, utcnow
from ..security import assert_can_write_activity, can_access_activity, get_current_user

router = APIRouter(prefix="/v1", tags=["evidence"])


def _safe_filename(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]", "_", name or "file")[:120]


@router.post("/activities/{activity_id}/evidence")
async def upload_evidence(
    activity_id: str,
    label: str = Form(...),
    ev_type: str = Form("Invoice"),
    reference_no: str = Form(""),
    file: UploadFile | None = File(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    act = db.query(Activity).filter(Activity.id == activity_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found.")
    assert_can_write_activity(user, act.id, act.fa_no, act.data)

    ev_id = f"EV-{uuid.uuid4().hex[:10].upper()}"
    filename = None
    storage_key = None
    mime_type = None
    size_bytes = None
    sha256 = None

    if file is not None and file.filename:
        raw = await file.read()
        max_bytes = settings.max_upload_mb * 1024 * 1024
        if len(raw) > max_bytes:
            raise HTTPException(status_code=413, detail=f"File exceeds {settings.max_upload_mb} MB limit.")
        filename = _safe_filename(file.filename)
        storage_key = f"{ev_id}_{filename}"
        sha256 = hashlib.sha256(raw).hexdigest()
        size_bytes = len(raw)
        mime_type = file.content_type or "application/octet-stream"
        (UPLOADS_DIR / storage_key).write_bytes(raw)

    ev = EvidenceFile(
        id=ev_id,
        activity_id=act.id,
        label=label.strip(),
        ev_type=ev_type.strip() or "Invoice",
        reference_no=reference_no.strip(),
        filename=filename,
        storage_key=storage_key,
        mime_type=mime_type,
        size_bytes=size_bytes,
        sha256=sha256,
        uploaded_by=user.name,
        uploaded_at=utcnow(),
    )
    db.add(ev)
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=act.fa_no,
        action="EVIDENCE_UPLOADED",
        target=act.id,
        detail=f"{ev_type}: {label} ({filename or 'metadata-only'}, sha256={(sha256 or '')[:12]})",
    ))
    db.commit()
    return {
        "id": ev.id,
        "label": ev.label,
        "type": ev.ev_type,
        "referenceNo": ev.reference_no,
        "uploadedBy": ev.uploaded_by,
        "uploadedAt": ev.uploaded_at.date().isoformat(),
        "fileName": ev.filename,
        "fileSizeKb": round((ev.size_bytes or 0) / 1024, 1) if ev.size_bytes else None,
        "fileMime": ev.mime_type,
        "sha256": ev.sha256,
        "hasBlob": bool(ev.storage_key),
    }


@router.get("/evidence/{evidence_id}/download")
def download_evidence(evidence_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ev = db.query(EvidenceFile).filter(EvidenceFile.id == evidence_id).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Evidence not found.")
    act = db.query(Activity).filter(Activity.id == ev.activity_id).first()
    if act and not can_access_activity(user, act.id, act.fa_no, act.data):
        raise HTTPException(status_code=403, detail="Access denied to this evidence file.")
    if not ev.storage_key:
        raise HTTPException(status_code=404, detail="No binary file attached (metadata-only record).")
    path = UPLOADS_DIR / ev.storage_key
    if not path.exists():
        raise HTTPException(status_code=404, detail="Stored file missing on disk.")
    return FileResponse(path, media_type=ev.mime_type or "application/octet-stream", filename=ev.filename or ev.storage_key)


@router.delete("/activities/{activity_id}/evidence/{evidence_id}")
def delete_evidence(
    activity_id: str,
    evidence_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    act = db.query(Activity).filter(Activity.id == activity_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found.")
    assert_can_write_activity(user, act.id, act.fa_no, act.data)
    ev = db.query(EvidenceFile).filter(EvidenceFile.id == evidence_id, EvidenceFile.activity_id == activity_id).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Evidence not found.")
    if ev.storage_key:
        p = UPLOADS_DIR / ev.storage_key
        if p.exists():
            p.unlink()
    db.delete(ev)
    # P0-09: Removing evidence invalidates submitted/approved status (requires re-review)
    if act.status in ("approved", "submitted"):
        act.status = "draft"
        d = dict(act.data or {})
        d["status"] = "draft"
        d["reviewNote"] = f"Evidence {evidence_id} removed — re-submission required (ISO 14064-3)."
        act.data = d
        act.version += 1
        act.updated_by = user.name
        act.updated_at = utcnow()
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=act.fa_no,
        action="EVIDENCE_REMOVED",
        target=activity_id,
        detail=f"Removed {evidence_id}",
    ))
    db.commit()
    return {"ok": True}
