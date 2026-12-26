from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..db import (
    Activity,
    AuditLog,
    CategoryChecklist,
    EventMeta,
    EvidenceFile,
    RegisterDecision,
    Scenario,
    User,
    get_db,
    utcnow,
)
from ..rules import validate_activity_rules
from ..security import (
    assert_admin,
    assert_can_review,
    assert_can_write_fa,
    can_read_fa,
    get_current_user,
)

router = APIRouter(prefix="/v1", tags=["data"])


def _ev_dict(e: EvidenceFile) -> dict:
    return {
        "id": e.id,
        "label": e.label,
        "type": e.ev_type,
        "referenceNo": e.reference_no,
        "uploadedBy": e.uploaded_by,
        "uploadedAt": e.uploaded_at.date().isoformat() if e.uploaded_at else "",
        "fileName": e.filename,
        "fileSizeKb": round((e.size_bytes or 0) / 1024, 1) if e.size_bytes else None,
        "fileMime": e.mime_type,
        "sha256": e.sha256,
        "hasBlob": bool(e.storage_key),
    }


def _act_out(a: Activity, evs: list[EvidenceFile]) -> dict:
    d = dict(a.data or {})
    d["id"] = a.id
    d["faNo"] = a.fa_no
    d["scope"] = a.scope
    d["boundaryDecision"] = a.boundary_decision
    d["status"] = a.status
    d["ownerName"] = a.owner_name
    d["version"] = a.version
    d["evidence"] = [_ev_dict(e) for e in evs]
    return d


@router.get("/state")
def get_state(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    meta = db.query(EventMeta).filter(EventMeta.id == "amdavad-2030").first()
    all_acts = db.query(Activity).order_by(Activity.fa_no.asc(), Activity.id.asc()).all()
    acts = [a for a in all_acts if can_read_fa(user, a.fa_no)]
    ev_rows = db.query(EvidenceFile).all()
    ev_map: dict[str, list[EvidenceFile]] = {}
    for e in ev_rows:
        ev_map.setdefault(e.activity_id, []).append(e)

    scns = [s for s in db.query(Scenario).order_by(Scenario.created_at.desc()).all() if can_read_fa(user, s.fa_no)]
    reg_decs = {
        r.row_id: {
            "boundaryDecision": r.boundary_decision,
            "ownerName": r.owner_name,
            "note": r.note,
            "evidenceRef": r.evidence_ref,
            "updatedAt": r.updated_at.date().isoformat() if r.updated_at else "",
        }
        for r in db.query(RegisterDecision).all()
        if can_read_fa(user, r.fa_no)
    }
    checklist = {c.ioc_category_id: c.data for c in db.query(CategoryChecklist).all()}
    audits = db.query(AuditLog).order_by(AuditLog.id.desc()).limit(100).all()
    visible_audits = [
        {
            "id": f"AUD-{x.id}",
            "timestamp": x.at.strftime("%Y-%m-%d %H:%M") if x.at else "",
            "actor": x.actor_name,
            "action": x.action,
            "target": x.target,
            "detail": x.detail,
        }
        for x in audits
        if user.role in ("admin", "reviewer", "leadership") or (x.fa_no is not None and can_read_fa(user, x.fa_no))
    ]

    return {
        "eventMeta": meta.data if meta else {},
        "eventMetaVersion": meta.version if meta else 1,
        "activities": [_act_out(a, ev_map.get(a.id, [])) for a in acts],
        "scenarios": [s.data for s in scns],
        "registerDecisions": reg_decs,
        "categoryChecklist": checklist,
        "auditLog": visible_audits,
    }


class ActivityWrite(BaseModel):
    record: dict
    expectedVersion: int | None = None


@router.post("/activities", status_code=status.HTTP_201_CREATED)
def create_activity(body: ActivityWrite, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rec = dict(body.record)
    fa_no = int(rec.get("faNo") or 0)
    assert_can_write_fa(user, fa_no)
    validate_activity_rules(rec, evidence_count=0)

    act_id = str(rec.get("id") or "").strip()
    if not act_id:
        raise HTTPException(status_code=422, detail="Activity id is required.")
    # P0-B: Always force draft on creation (no self-approval)
    rec["status"] = "draft"
    rec.pop("reviewNote", None)
    # P0-C: Reject negative quantities
    for qf in ("referenceQty", "actualQty"):
        qv = rec.get(qf)
        if qv is not None:
            try:
                if float(qv) < 0:
                    raise HTTPException(status_code=422, detail=f"{qf} cannot be negative.")
            except (TypeError, ValueError):
                raise HTTPException(status_code=422, detail=f"Invalid numeric value for {qf}.")
    if db.query(Activity).filter(Activity.id == act_id).first():
        raise HTTPException(status_code=409, detail=f"Activity {act_id} already exists.")

    inline_ev = rec.pop("evidence", [])
    act = Activity(
        id=act_id,
        fa_no=fa_no,
        scope=str(rec.get("scope") or "Scope 3"),
        boundary_decision=str(rec.get("boundaryDecision") or "unresolved"),
        status=str(rec.get("status") or "draft"),
        owner_name=str(rec.get("ownerName") or "").strip(),
        data=rec,
        version=1,
        updated_by=user.name,
        updated_at=utcnow(),
    )
    db.add(act)
    db.flush()
    created_evs = []
    for idx, ev in enumerate(inline_ev):
        ef = EvidenceFile(
            id=str(ev.get("id") or f"EV-{act_id}-{idx+1}"),
            activity_id=act.id,
            label=str(ev.get("label") or "Proof"),
            ev_type=str(ev.get("type") or "Invoice"),
            reference_no=str(ev.get("referenceNo") or ""),
            uploaded_by=user.name,
            uploaded_at=utcnow(),
        )
        db.add(ef)
        created_evs.append(ef)
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=fa_no,
        action="ACTIVITY_CREATED",
        target=act.id,
        detail=f"{rec.get('activityName')} ({act.boundary_decision}, {act.scope})",
    ))
    db.commit()
    return _act_out(act, created_evs)


@router.put("/activities/{activity_id}")
def update_activity(
    activity_id: str,
    body: ActivityWrite,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    act = db.query(Activity).filter(Activity.id == activity_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found.")
    assert_can_write_fa(user, act.fa_no)
    if body.expectedVersion is not None and body.expectedVersion != act.version:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Version conflict: expected v{body.expectedVersion}, server has v{act.version}. Reload before saving.",
        )

    rec = dict(body.record)
    # P0-A: Check BOTH current FA and target FA so owners cannot reassign into unauthorized FAs
    target_fa = int(rec.get("faNo") or act.fa_no)
    assert_can_write_fa(user, target_fa)
    # P0-C: Reject negative quantities
    for qf in ("referenceQty", "actualQty"):
        qv = rec.get(qf)
        if qv is not None:
            try:
                if float(qv) < 0:
                    raise HTTPException(status_code=422, detail=f"{qf} cannot be negative.")
            except (TypeError, ValueError):
                raise HTTPException(status_code=422, detail=f"Invalid numeric value for {qf}.")
    # P0-D: Block referenceQty mutation after Reference Baseline is frozen
    meta = db.query(EventMeta).filter(EventMeta.id == "amdavad-2030").first()
    is_frozen = bool((meta.data or {}).get("referenceFrozen")) if meta else False
    old_data = act.data or {}
    if is_frozen and rec.get("referenceQty") != old_data.get("referenceQty"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Reference baseline is frozen — create a revised scenario/activity or update actualQty instead.",
        )

    ev_count = db.query(EvidenceFile).filter(EvidenceFile.activity_id == activity_id).count()
    validate_activity_rules(rec, evidence_count=ev_count)
    rec.pop("evidence", None)
    rec.pop("version", None)

    act.fa_no = target_fa
    act.scope = str(rec.get("scope") or act.scope)
    new_bd = str(rec.get("boundaryDecision") or act.boundary_decision)
    material_changed = (
        new_bd != act.boundary_decision
        or rec.get("attributionSharePct") != old_data.get("attributionSharePct")
        or act.scope != old_data.get("scope")
        or rec.get("iocCategoryId") != old_data.get("iocCategoryId")
        or rec.get("ghgCategoryCode") != old_data.get("ghgCategoryCode")
        or rec.get("initialQty") != old_data.get("initialQty")
        or rec.get("referenceQty") != old_data.get("referenceQty")
        or rec.get("revisedQty") != old_data.get("revisedQty")
        or rec.get("actualQty") != old_data.get("actualQty")
        or rec.get("factorId") != old_data.get("factorId")
        or rec.get("demoFactorKgPerUnit") != old_data.get("demoFactorKgPerUnit")
        or rec.get("unit") != old_data.get("unit")
        or rec.get("reportingPeriod") != old_data.get("reportingPeriod")
    )
    act.boundary_decision = new_bd
    act.owner_name = str(rec.get("ownerName") or act.owner_name).strip()
    if act.status in ("approved", "submitted") and material_changed:
        act.status = "draft"
        rec["status"] = "draft"
        rec["reviewNote"] = "Record modified after submission/approval — re-submission required (ISO 14064-3)."
    act.data = rec
    act.version += 1
    act.updated_by = user.name
    act.updated_at = utcnow()
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=act.fa_no,
        action="BOUNDARY_MODIFIED_REREVIEW" if material_changed else "ACTIVITY_UPDATED",
        target=act.id,
        detail=f"Updated to v{act.version} ({act.boundary_decision}, {act.scope})",
    ))
    db.commit()
    evs = db.query(EvidenceFile).filter(EvidenceFile.activity_id == activity_id).all()
    return _act_out(act, evs)


@router.delete("/activities/{activity_id}")
def delete_activity(activity_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    act = db.query(Activity).filter(Activity.id == activity_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found.")
    assert_can_write_fa(user, act.fa_no)
    if act.status != "draft" and user.role != "admin":
        raise HTTPException(status_code=409, detail="Only draft activities can be deleted.")
    fa_no = act.fa_no
    db.delete(act)
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=fa_no,
        action="ACTIVITY_DELETED",
        target=activity_id,
        detail="Deleted activity record.",
    ))
    db.commit()
    return {"ok": True, "deletedId": activity_id}


class StatusChange(BaseModel):
    status: str
    reviewNote: str = ""


@router.post("/activities/{activity_id}/status")
def change_status(
    activity_id: str,
    body: StatusChange,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    act = db.query(Activity).filter(Activity.id == activity_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found.")
    if body.status not in ("draft", "submitted", "approved", "returned"):
        raise HTTPException(status_code=422, detail="Invalid status.")
    if body.status in ("approved", "returned"):
        assert_can_review(user)
        # Round-3 audit fix: Enforce formal submission gate before approval
        if body.status == "approved" and act.status != "submitted":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Cannot approve directly from '{act.status}' — activity must be 'submitted' first.",
            )
        # Round-6 / Defect 04 (P0): Require substantive evidence (binary file OR reference_no >= 3 chars)!
        if body.status == "approved" and not (act.data or {}).get("isSharedReference"):
            evs = db.query(EvidenceFile).filter(EvidenceFile.activity_id == activity_id).all()
            valid_ev = [
                e for e in evs
                if bool(e.storage_key) or len((e.reference_no or "").strip()) >= 3
            ]
            if len(valid_ev) == 0:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="ISO 14064-3 Gate: attach a binary proof file or a valid external reference number (>=3 chars) before approving.",
                )
    else:
        assert_can_write_fa(user, act.fa_no)

    act.status = body.status
    data = dict(act.data or {})
    data["status"] = body.status
    data["reviewNote"] = body.reviewNote
    act.data = data
    act.version += 1
    act.updated_by = user.name
    act.updated_at = utcnow()
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=act.fa_no,
        action=f"STATUS_{body.status.upper()}",
        target=act.id,
        detail=body.reviewNote or f"Marked {body.status}",
    ))
    db.commit()
    evs = db.query(EvidenceFile).filter(EvidenceFile.activity_id == activity_id).all()
    return _act_out(act, evs)


class RegisterDecisionWrite(BaseModel):
    faNo: int
    boundaryDecision: str
    ownerName: str
    note: str = ""
    evidenceRef: str = ""


@router.put("/register-decisions/{row_id}")
def upsert_register_decision(
    row_id: str,
    body: RegisterDecisionWrite,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # P0-A: Authorize against existing persisted row owner FA (and prefix if FA##-*)
    row = db.query(RegisterDecision).filter(RegisterDecision.row_id == row_id).first()
    if row:
        assert_can_write_fa(user, row.fa_no)
    derived_fa = body.faNo
    if row_id.upper().startswith("FA"):
        try:
            derived_fa = int(row_id.split("-")[0][2:])
        except ValueError:
            pass
    assert_can_write_fa(user, derived_fa)
    assert_can_write_fa(user, body.faNo)
    if not body.ownerName.strip():
        raise HTTPException(status_code=422, detail="No Owner, No Save: ownerName is required.")
    if body.boundaryDecision in ("excluded", "partial") and (not body.note.strip() or not body.evidenceRef.strip()):
        raise HTTPException(status_code=422, detail="Rationale and evidenceRef are required for Excluded/Partial.")

    if row:
        row.boundary_decision = body.boundaryDecision
        row.owner_name = body.ownerName.strip()
        row.note = body.note.strip()
        row.evidence_ref = body.evidenceRef.strip()
        row.updated_by = user.name
        row.updated_at = utcnow()
    else:
        row = RegisterDecision(
            row_id=row_id,
            fa_no=body.faNo,
            boundary_decision=body.boundaryDecision,
            owner_name=body.ownerName.strip(),
            note=body.note.strip(),
            evidence_ref=body.evidenceRef.strip(),
            updated_by=user.name,
            updated_at=utcnow(),
        )
        db.add(row)
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=body.faNo,
        action="REGISTER_BOUNDARY_SET",
        target=row_id,
        detail=f"{body.boundaryDecision} (owner: {body.ownerName})",
    ))
    db.commit()
    return {"ok": True, "rowId": row_id}


@router.put("/checklist/{ioc_category_id}")
def upsert_checklist(
    ioc_category_id: str,
    item: dict,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    assert_admin(user)
    row = db.query(CategoryChecklist).filter(CategoryChecklist.ioc_category_id == ioc_category_id).first()
    if row:
        row.data = item
        row.updated_by = user.name
        row.updated_at = utcnow()
    else:
        db.add(CategoryChecklist(ioc_category_id=ioc_category_id, data=item, updated_by=user.name, updated_at=utcnow()))
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=None,
        action="CATEGORY_CHECKLIST_UPDATED",
        target=f"IOC {ioc_category_id}",
        detail=f"{item.get('status')} · {item.get('responsibilitySphere')}",
    ))
    db.commit()
    return {"ok": True}


@router.put("/event-meta")
def update_event_meta(body: dict, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    assert_admin(user)
    meta = db.query(EventMeta).filter(EventMeta.id == "amdavad-2030").first()
    # P0-13 / Defect C: Protect ALL baseline freeze fields including frozenRunPolicy!
    protected_keys = ("referenceFrozen", "frozenRunId", "frozenRunPolicy", "referenceFrozenAt", "referenceFrozenBy")
    clean = dict(body)
    if not meta:
        for k in protected_keys:
            clean.pop(k, None)
        meta = EventMeta(id="amdavad-2030", data=clean, version=1, updated_at=utcnow())
        db.add(meta)
    else:
        existing = dict(meta.data or {})
        for k in protected_keys:
            if k in existing:
                clean[k] = existing[k]
            else:
                clean.pop(k, None)
        meta.data = clean
        meta.version += 1
        meta.updated_at = utcnow()
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=None,
        action="EVENT_BOUNDARY_CONFIG_UPDATED",
        target="amdavad-2030",
        detail=f"Control={body.get('controlApproach')} | Period={body.get('assessmentPeriod')}",
    ))
    db.commit()
    return {"eventMeta": meta.data, "version": meta.version}


@router.post("/reference/freeze")
def freeze_reference(
    force: bool = False,
    run_policy: str = "working_draft",
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.role not in ("admin", "reviewer"):
        raise HTTPException(status_code=403, detail="Only Admin or Reviewer can freeze Reference Baseline.")
    if run_policy not in ("working_draft", "submitted_only", "approved_only"):
        raise HTTPException(status_code=422, detail="run_policy must be working_draft, submitted_only, or approved_only.")
    meta = db.query(EventMeta).filter(EventMeta.id == "amdavad-2030").first()
    if not meta:
        raise HTTPException(status_code=404, detail="Event meta not found.")
    existing_data = dict(meta.data or {})
    # Round-3 audit fix: Prevent silently overwriting an already-frozen baseline
    if existing_data.get("referenceFrozen") and not force:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Reference baseline is already frozen at {existing_data.get('frozenRunId')}. Pass ?force=true explicitly to replace it.",
        )
    from .tool2 import RunRequest, create_inventory_run
    # Defect 05 (P0): Execute and pin Reference snapshot with explicit runPolicy (working vs approved)
    run_summary = create_inventory_run(
        RunRequest(stage="Reference", scope2Method="location", reTariffPct=0.0, runPolicy=run_policy),
        user=user,
        db=db,
    )
    data = dict(meta.data or {})
    data["referenceFrozen"] = True
    data["frozenRunId"] = run_summary["id"]
    data["frozenRunPolicy"] = run_policy
    data["referenceFrozenAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    data["referenceFrozenBy"] = user.name
    meta.data = data
    meta.version += 1
    meta.updated_at = utcnow()
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=None,
        action="REFERENCE_FROZEN",
        target=run_summary["id"],
        detail=f"Pinned Reference snapshot {run_summary['id']} (policy={run_policy}, {run_summary['totalKg']} kg CO2e).",
    ))
    db.commit()
    return {
        "eventMeta": meta.data,
        "version": meta.version,
        "frozenRunId": run_summary["id"],
        "frozenRunPolicy": run_policy,
        "totalKg": run_summary["totalKg"],
    }


@router.post("/reference/unfreeze")
def unfreeze_reference(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Explicit admin-only unfreeze with mandatory audit log (cannot be bypassed via PUT /v1/event-meta)."""
    assert_admin(user)
    meta = db.query(EventMeta).filter(EventMeta.id == "amdavad-2030").first()
    if not meta:
        raise HTTPException(status_code=404, detail="Event meta not found.")
    data = dict(meta.data or {})
    prev_id = data.pop("frozenRunId", None)
    data.pop("frozenRunPolicy", None)
    data["referenceFrozen"] = False
    meta.data = data
    meta.version += 1
    meta.updated_at = utcnow()
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=None,
        action="REFERENCE_UNFROZEN",
        target=str(prev_id or "amdavad-2030"),
        detail="Admin explicitly unfroze baseline for revision.",
    ))
    db.commit()
    return {"eventMeta": meta.data, "version": meta.version}


@router.post("/scenarios", status_code=status.HTTP_201_CREATED)
def add_scenario(scn: dict, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    fa_no = int(scn.get("faNo") or 25)
    assert_can_write_fa(user, fa_no)
    sid = str(scn.get("id") or f"SCN-{int(utcnow().timestamp())}")
    scn["id"] = sid
    db.add(Scenario(id=sid, fa_no=fa_no, data=scn, created_by=user.name, created_at=utcnow()))
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=fa_no,
        action="SCENARIO_CREATED",
        target=sid,
        detail=f"{scn.get('title')} (−{scn.get('reductionPct')}%)",
    ))
    db.commit()
    return scn


class ScenarioStatusPayload(BaseModel):
    status: str  # Proposed | Approved | In Progress | Completed


@router.patch("/scenarios/{scenario_id}/status")
def update_scenario_status(
    scenario_id: str,
    body: ScenarioStatusPayload,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.role not in ("admin", "reviewer"):
        raise HTTPException(status_code=403, detail="Only Admin or Reviewer can approve reduction scenarios.")
    if body.status not in ("Proposed", "Approved", "In Progress", "Completed"):
        raise HTTPException(status_code=422, detail="Invalid scenario status.")
    row = db.query(Scenario).filter(Scenario.id == scenario_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Scenario not found.")
    d = dict(row.data or {})
    old = d.get("status", "Proposed")
    d["status"] = body.status
    row.data = d
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=row.fa_no,
        action="SCENARIO_STATUS_UPDATED",
        target=scenario_id,
        detail=f"{old} → {body.status} ({d.get('title', '')})",
    ))
    db.commit()
    return d


@router.delete("/scenarios/{scenario_id}")
def delete_scenario(
    scenario_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    assert_admin(user)
    row = db.query(Scenario).filter(Scenario.id == scenario_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Scenario not found.")
    title = (row.data or {}).get("title", scenario_id)
    db.delete(row)
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=row.fa_no,
        action="SCENARIO_DELETED",
        target=scenario_id,
        detail=title,
    ))
    db.commit()
    return {"ok": True}
