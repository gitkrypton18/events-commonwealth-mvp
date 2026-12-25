from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..db import AuditLog, User, get_db
from ..security import can_read_fa, get_current_user

router = APIRouter(prefix="/v1", tags=["audit"])


@router.get("/audit")
def list_audit(
    limit: int = Query(100, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.query(AuditLog).order_by(AuditLog.id.desc()).limit(limit).all()
    out = []
    for x in rows:
        if user.role in ("admin", "reviewer", "leadership") or (x.fa_no is not None and can_read_fa(user, x.fa_no)):
            out.append({
                "id": f"AUD-{x.id}",
                "timestamp": x.at.strftime("%Y-%m-%d %H:%M") if x.at else "",
                "actor": x.actor_name,
                "actorEmail": x.actor_email,
                "faNo": x.fa_no,
                "action": x.action,
                "target": x.target,
                "detail": x.detail,
            })
    return {"entries": out}
