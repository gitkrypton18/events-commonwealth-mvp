"""Item 3 & Item 4: True Nested Tool 1 Hierarchy + Auto-Provisioned Scoped Tool 2 Logins.

Hierarchy:
  Functional Area (1) -> Activities (Many) -> Emission Sources (Many)
                      -> Source Streams (Many) -> Metering / Data Collection Methods (Many)

Governance:
  At the end of every Source Stream's Metering / Data Collection section:
  - Data Entry Responsible (Internal Coordinator or External Supplier) -> auto-creates a scoped Tool 2 login
  - Approver (Functional Area Owner) -> strict separation rule: data entry email != approver email
"""
import secrets
import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..db import (
    Activity,
    AuditLog,
    Tool1EmissionSource,
    Tool1MeteringMethod,
    Tool1SourceStream,
    User,
    get_db,
    utcnow,
)
from ..security import (
    assert_can_write_fa,
    can_access_activity,
    get_current_user,
    hash_password,
    user_public,
)

router = APIRouter(prefix="/v1/tool1", tags=["tool1-hierarchy"])


def _meter_out(m: Tool1MeteringMethod) -> dict:
    return {
        "id": m.id,
        "sourceStreamId": m.source_stream_id,
        "activityId": m.activity_id,
        "method": m.method,
        "frequency": m.frequency,
        "meterId": m.meter_id,
        "dataTemplate": m.data_template,
        "dataEntryType": m.data_entry_type,
        "dataEntryName": m.data_entry_name,
        "dataEntryEmail": m.data_entry_email,
        "dataEntryUserId": m.data_entry_user_id,
        "approverName": m.approver_name,
        "approverEmail": m.approver_email,
    }


def _stream_out(s: Tool1SourceStream, meters: list[Tool1MeteringMethod]) -> dict:
    return {
        "id": s.id,
        "emissionSourceId": s.emission_source_id,
        "activityId": s.activity_id,
        "name": s.name,
        "streamType": s.stream_type,
        "unit": s.unit,
        "factorId": s.factor_id,
        "isBiogenic": s.is_biogenic,
        "isLargeHydro": s.is_large_hydro,
        "reCertType": s.re_cert_type,
        "reCertRef": s.re_cert_ref,
        "ownershipMode": s.ownership_mode,
        "allocationPct": s.allocation_pct,
        "stageConfigs": s.stage_configs or {},
        "meteringMethods": [_meter_out(m) for m in meters],
    }


def _source_out(
    es: Tool1EmissionSource,
    streams: list[Tool1SourceStream],
    meters_by_stream: dict[str, list[Tool1MeteringMethod]],
) -> dict:
    return {
        "id": es.id,
        "activityId": es.activity_id,
        "name": es.name,
        "equipmentType": es.equipment_type,
        "ownershipMode": es.ownership_mode,
        "assetLifeDays": es.asset_life_days,
        "eventUsedDays": es.event_used_days,
        "eventUses": es.event_uses,
        "totalUses": es.total_uses,
        "location": es.location,
        "sourceStreams": [_stream_out(s, meters_by_stream.get(s.id, [])) for s in streams],
    }


def _build_hierarchy_for_activity(db: Session, activity_id: str) -> list[dict]:
    sources = (
        db.query(Tool1EmissionSource)
        .filter(Tool1EmissionSource.activity_id == activity_id)
        .order_by(Tool1EmissionSource.created_at.asc())
        .all()
    )
    streams = (
        db.query(Tool1SourceStream)
        .filter(Tool1SourceStream.activity_id == activity_id)
        .order_by(Tool1SourceStream.created_at.asc())
        .all()
    )
    meters = (
        db.query(Tool1MeteringMethod)
        .filter(Tool1MeteringMethod.activity_id == activity_id)
        .order_by(Tool1MeteringMethod.created_at.asc())
        .all()
    )
    streams_by_src: dict[str, list[Tool1SourceStream]] = {}
    for s in streams:
        streams_by_src.setdefault(s.emission_source_id, []).append(s)
    meters_by_str: dict[str, list[Tool1MeteringMethod]] = {}
    for m in meters:
        meters_by_str.setdefault(m.source_stream_id, []).append(m)
    return [_source_out(es, streams_by_src.get(es.id, []), meters_by_str) for es in sources]


def _default_fa_owner(db: Session, fa_no: int) -> tuple[str, str]:
    """Find default Functional Area Owner name & email for a given FA number."""
    owners = db.query(User).filter(User.role == "fa_owner", User.is_active.is_(True)).all()
    for u in owners:
        if fa_no in (u.assigned_fa_nos or []):
            return u.name, u.email
    admin = db.query(User).filter(User.role == "admin", User.is_active.is_(True)).first()
    if admin:
        return admin.name, admin.email
    return f"FA {fa_no:02d} Owner", ""


@router.get("/activities/{activity_id}/hierarchy")
def get_activity_hierarchy(activity_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    act = db.query(Activity).filter(Activity.id == activity_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found.")
    if not can_access_activity(user, act.id, act.fa_no, act.data):
        raise HTTPException(status_code=403, detail="Access denied to this activity hierarchy.")
    default_name, default_email = _default_fa_owner(db, act.fa_no)
    return {
        "activityId": act.id,
        "faNo": act.fa_no,
        "defaultApproverName": default_name,
        "defaultApproverEmail": default_email,
        "emissionSources": _build_hierarchy_for_activity(db, act.id),
    }


class EmissionSourcePayload(BaseModel):
    name: str
    equipmentType: str = "Equipment / Asset"
    ownershipMode: str = "purchased"  # purchased | rented
    assetLifeDays: float | None = None
    eventUsedDays: float | None = None
    eventUses: float | None = None
    totalUses: float | None = None
    location: str = ""


@router.post("/activities/{activity_id}/sources", status_code=status.HTTP_201_CREATED)
def add_emission_source(
    activity_id: str,
    body: EmissionSourcePayload,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    act = db.query(Activity).filter(Activity.id == activity_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found.")
    assert_can_write_fa(user, act.fa_no)
    if act.status in ("fa_approved", "verified"):
        raise HTTPException(status_code=409, detail="Activity is locked after FA approval. Unlock before editing.")
    if body.ownershipMode not in ("purchased", "rented"):
        raise HTTPException(status_code=422, detail="ownershipMode must be 'purchased' or 'rented'.")
    if not body.name.strip():
        raise HTTPException(status_code=422, detail="Emission source name is required.")

    src = Tool1EmissionSource(
        id=f"ES-{uuid.uuid4().hex[:8].upper()}",
        activity_id=act.id,
        name=body.name.strip(),
        equipment_type=body.equipmentType.strip() or "Equipment / Asset",
        ownership_mode=body.ownershipMode,
        asset_life_days=body.assetLifeDays,
        event_used_days=body.eventUsedDays,
        event_uses=body.eventUses,
        total_uses=body.totalUses,
        location=body.location.strip(),
        created_at=utcnow(),
    )
    db.add(src)
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=act.fa_no,
        action="EMISSION_SOURCE_ADDED",
        target=act.id,
        detail=f"{src.name} ({src.ownership_mode})",
    ))
    db.commit()
    return _source_out(src, [], {})


class SourceStreamPayload(BaseModel):
    name: str
    streamType: str = "material"  # fuel|electricity|material|refrigerant|transport|waste|spend
    unit: str = "kg"
    factorId: str = ""
    isBiogenic: bool = False
    isLargeHydro: bool = False
    reCertType: str = ""
    reCertRef: str = ""
    ownershipMode: str = "purchased"
    allocationPct: float = 100.0
    stageConfigs: dict = {}


@router.post("/sources/{source_id}/streams", status_code=status.HTTP_201_CREATED)
def add_source_stream(
    source_id: str,
    body: SourceStreamPayload,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    src = db.query(Tool1EmissionSource).filter(Tool1EmissionSource.id == source_id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Emission source not found.")
    act = db.query(Activity).filter(Activity.id == src.activity_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Parent activity not found.")
    assert_can_write_fa(user, act.fa_no)
    if act.status in ("fa_approved", "verified"):
        raise HTTPException(status_code=409, detail="Activity is locked after FA approval.")
    if not body.name.strip():
        raise HTTPException(status_code=422, detail="Source stream name is required.")
    if body.isLargeHydro and body.reCertType:
        raise HTTPException(
            status_code=422,
            detail="IOC Chapter 9.1 Rule: Large-scale existing hydropower cannot be claimed as green power.",
        )

    st = Tool1SourceStream(
        id=f"SS-{uuid.uuid4().hex[:8].upper()}",
        emission_source_id=src.id,
        activity_id=act.id,
        name=body.name.strip(),
        stream_type=body.streamType,
        unit=body.unit.strip() or "kg",
        factor_id=body.factorId.strip(),
        is_biogenic=body.isBiogenic,
        is_large_hydro=body.isLargeHydro,
        re_cert_type=body.reCertType.strip(),
        re_cert_ref=body.reCertRef.strip(),
        ownership_mode=body.ownershipMode,
        allocation_pct=max(0.0, min(100.0, float(body.allocationPct))),
        stage_configs=body.stageConfigs or {},
        created_at=utcnow(),
    )
    db.add(st)
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=act.fa_no,
        action="SOURCE_STREAM_ADDED",
        target=act.id,
        detail=f"{st.name} ({st.stream_type}, {st.unit}, bio={st.is_biogenic})",
    ))
    db.commit()
    return _stream_out(st, [])


class MeteringMethodPayload(BaseModel):
    method: str = "Invoice"
    frequency: str = "Monthly"
    meterId: str = ""
    dataTemplate: str = ""
    # Item 4 mandatory fields:
    dataEntryType: str = "internal_coordinator"  # internal_coordinator | external_supplier
    dataEntryName: str
    dataEntryEmail: str
    approverName: str = ""
    approverEmail: str = ""
    autoProvisionLogin: bool = True


@router.post("/streams/{stream_id}/metering", status_code=status.HTTP_201_CREATED)
def add_metering_and_provision_login(
    stream_id: str,
    body: MeteringMethodPayload,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    st = db.query(Tool1SourceStream).filter(Tool1SourceStream.id == stream_id).first()
    if not st:
        raise HTTPException(status_code=404, detail="Source stream not found.")
    act = db.query(Activity).filter(Activity.id == st.activity_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Parent activity not found.")
    assert_can_write_fa(user, act.fa_no)

    if body.dataEntryType not in ("internal_coordinator", "external_supplier"):
        raise HTTPException(status_code=422, detail="dataEntryType must be 'internal_coordinator' or 'external_supplier'.")
    de_name = body.dataEntryName.strip()
    de_email = body.dataEntryEmail.strip().lower()
    if not de_name or "@" not in de_email:
        raise HTTPException(status_code=422, detail="Valid Data Entry Responsible name and email are required.")

    default_ap_name, default_ap_email = _default_fa_owner(db, act.fa_no)
    ap_name = body.approverName.strip() or default_ap_name
    ap_email = (body.approverEmail.strip() or default_ap_email).lower()

    # Strict separation of duties rule: Data Entry Responsible CANNOT be the Approver!
    if ap_email and de_email == ap_email:
        raise HTTPException(
            status_code=422,
            detail="Separation of Duties Violation: The person entering data cannot be the Functional Area Approver.",
        )

    provisioned = None
    de_user = db.query(User).filter(User.email == de_email).first()
    if body.autoProvisionLogin:
        if not de_user:
            temp_pw = f"Ew@{secrets.token_urlsafe(6)}"
            initials = "".join([w[0].upper() for w in de_name.split()[:2]]) or "DE"
            label = "External Supplier (Tool 2)" if body.dataEntryType == "external_supplier" else "Internal Coordinator (Tool 2)"
            de_user = User(
                id=f"u-de-{uuid.uuid4().hex[:6]}",
                email=de_email,
                name=de_name,
                designation=label,
                authority_scope=f"FA {act.fa_no:02d} · Assigned Stream {st.name[:24]}",
                role="data_entry",
                role_label=label,
                assigned_fa_nos=[act.fa_no],
                assigned_stream_ids=[act.id, st.id],
                initials=initials,
                password_hash=hash_password(temp_pw),
                is_active=True,
            )
            db.add(de_user)
            db.flush()
            provisioned = {
                "created": True,
                "email": de_email,
                "temporaryPassword": temp_pw,
                "role": "data_entry",
                "user": user_public(de_user),
            }
            db.add(AuditLog(
                actor_email=user.email,
                actor_name=user.name,
                fa_no=act.fa_no,
                action="AUTO_LOGIN_PROVISIONED",
                target=de_email,
                detail=f"Auto-created scoped Tool 2 login ({body.dataEntryType}) for {act.id} / {st.id}",
            ))
        else:
            # Link existing user to this stream without downgrading admin/reviewer roles
            if de_user.role == "data_entry":
                fa_list = sorted(set(list(de_user.assigned_fa_nos or []) + [act.fa_no]))
                st_list = sorted(set(list(de_user.assigned_stream_ids or []) + [act.id, st.id]))
                de_user.assigned_fa_nos = fa_list
                de_user.assigned_stream_ids = st_list
            provisioned = {
                "created": False,
                "email": de_email,
                "temporaryPassword": None,
                "role": de_user.role,
                "user": user_public(de_user),
            }

    mm = Tool1MeteringMethod(
        id=f"MM-{uuid.uuid4().hex[:8].upper()}",
        source_stream_id=st.id,
        activity_id=act.id,
        method=body.method,
        frequency=body.frequency,
        meter_id=body.meterId.strip(),
        data_template=body.dataTemplate.strip() or f"{st.unit} {body.method} Template",
        data_entry_type=body.dataEntryType,
        data_entry_name=de_name,
        data_entry_email=de_email,
        data_entry_user_id=de_user.id if de_user else "",
        approver_name=ap_name,
        approver_email=ap_email,
        created_at=utcnow(),
    )
    db.add(mm)

    # Keep Activity.data governance fields synced for separation-of-duties checks during approval
    ad = dict(act.data or {})
    ad["dataEntryType"] = body.dataEntryType
    ad["dataEntryName"] = de_name
    ad["dataEntryEmail"] = de_email
    ad["approverName"] = ap_name
    ad["approverEmail"] = ap_email
    act.data = ad
    act.version += 1
    act.updated_by = user.name
    act.updated_at = utcnow()

    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=act.fa_no,
        action="METERING_ASSIGNED",
        target=st.id,
        detail=f"{mm.method} -> entry={de_email}, approver={ap_email}",
    ))
    db.commit()
    return {
        "metering": _meter_out(mm),
        "provisionedLogin": provisioned,
    }


@router.delete("/sources/{source_id}")
def delete_emission_source(source_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    src = db.query(Tool1EmissionSource).filter(Tool1EmissionSource.id == source_id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Emission source not found.")
    act = db.query(Activity).filter(Activity.id == src.activity_id).first()
    if act:
        assert_can_write_fa(user, act.fa_no)
        if act.status in ("fa_approved", "verified"):
            raise HTTPException(status_code=409, detail="Activity is locked after FA approval.")
    db.delete(src)
    db.commit()
    return {"ok": True}


@router.delete("/streams/{stream_id}")
def delete_source_stream(stream_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    st = db.query(Tool1SourceStream).filter(Tool1SourceStream.id == stream_id).first()
    if not st:
        raise HTTPException(status_code=404, detail="Source stream not found.")
    act = db.query(Activity).filter(Activity.id == st.activity_id).first()
    if act:
        assert_can_write_fa(user, act.fa_no)
        if act.status in ("fa_approved", "verified"):
            raise HTTPException(status_code=409, detail="Activity is locked after FA approval.")
    db.delete(st)
    db.commit()
    return {"ok": True}
