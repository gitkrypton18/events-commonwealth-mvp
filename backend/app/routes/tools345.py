import csv
import hashlib
import io
import uuid
from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..db import (
    AbatementConfig,
    Activity,
    AssetReuseRecord,
    AuditLog,
    CreditRegistryEntry,
    EmissionFactor,
    EventMeta,
    InventoryRun,
    ProcurementBid,
    Scenario,
    User,
    get_db,
    utcnow,
)
from ..security import assert_admin, assert_can_write_fa, can_read_fa, get_current_user
from .tool2 import RunRequest, create_inventory_run, resolve_activity_factor

router = APIRouter(prefix="/v1", tags=["tools345"])


# ==================== TOOL 3: PERSISTED ABATEMENT CONFIG & LIVE BASELINE ====================
@router.get("/tool3/live-baseline")
def get_tool3_live_baseline(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Item 9: Wire Tool 3 Executive Sliders directly to live SQLite Tool 2 Reference totals."""
    ef_map = {f.id: f for f in db.query(EmissionFactor).all()}
    acts = [a for a in db.query(Activity).all() if can_read_fa(user, a.fa_no)]
    buckets = {
        "venueReuseKg": 0.0,
        "fleetKg": 0.0,
        "electricityKg": 0.0,
        "spectatorTransitKg": 0.0,
        "cateringKg": 0.0,
        "overlayKg": 0.0,
        "totalRefKg": 0.0,
    }
    for a in acts:
        d = a.data or {}
        if a.boundary_decision not in ("full", "partial") or d.get("isSharedReference"):
            continue
        fac, _gap, _fid = resolve_activity_factor(d, ef_map)
        if fac is None:
            continue
        kg = float(d.get("referenceQty") or 0) * float(fac) * (float(d.get("attributionSharePct") or 100) / 100.0)
        if kg <= 0:
            continue
        buckets["totalRefKg"] += kg
        ioc = str(d.get("iocCategoryId") or "")
        name_txt = f"{d.get('activityName', '')} {d.get('sourceStream', '')}".lower()
        if ioc in ("2.1", "2.2") or "venue upgrade" in name_txt or "construction" in name_txt or a.fa_no == 39:
            buckets["venueReuseKg"] += kg
        if ioc == "1.3" or "overlay" in name_txt or "grandstand" in name_txt or "hire" in name_txt:
            buckets["overlayKg"] += kg
        if ioc in ("1.15",) or "fleet" in name_txt or "bus" in name_txt or "shuttle" in name_txt or a.fa_no == 38:
            buckets["fleetKg"] += kg
        if a.scope == "Scope 2" or "electricity" in name_txt or d.get("unit") == "kWh":
            buckets["electricityKg"] += kg
        if ioc in ("3.2", "3.3") or "spectator" in name_txt or "commute" in name_txt or "inbound" in name_txt:
            buckets["spectatorTransitKg"] += kg
        if ioc == "1.10" or a.fa_no == 8 or "food" in name_txt or "catering" in name_txt:
            buckets["cateringKg"] += kg

    return {k: round(v, 2) for k, v in buckets.items()}


@router.get("/tool3/config")
def get_tool3_config(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.query(AbatementConfig).filter(AbatementConfig.id == "amdavad-2030").first()
    if not row:
        return {
            "baselineGamesT": 200000,
            "creditPriceInr": 750,
            "venueReusePct": 80,
            "ebusFleetPct": 66,
            "reGridPct": 85,
            "transitPct": 70,
            "plantForwardPct": 40,
            "hiredOverlayPct": 96,
            "version": 0,
        }
    d = dict(row.data or {})
    d["version"] = row.version
    return d


@router.put("/tool3/config")
def save_tool3_config(body: dict, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role not in ("admin", "reviewer"):
        raise HTTPException(status_code=403, detail="Only Admin or Reviewer can save official abatement configuration.")
    row = db.query(AbatementConfig).filter(AbatementConfig.id == "amdavad-2030").first()
    clean = {k: v for k, v in body.items() if k != "version"}
    if row:
        row.data = clean
        row.version += 1
        row.updated_by = user.name
        row.updated_at = utcnow()
    else:
        row = AbatementConfig(id="amdavad-2030", data=clean, version=1, updated_by=user.name, updated_at=utcnow())
        db.add(row)
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=None,
        action="TOOL3_CONFIG_SAVED",
        target="amdavad-2030",
        detail=f"Saved abatement levers (baseline={clean.get('baselineGamesT')} t, venueReuse={clean.get('venueReusePct')}%)",
    ))
    db.commit()
    out = dict(row.data)
    out["version"] = row.version
    return out


class ApplyInterventionRequest(BaseModel):
    activityId: str
    reductionPct: float
    dueDate: str = "2029-06-30"
    title: str = ""
    baselineRunId: str | None = None


@router.post("/tool3/apply-intervention", status_code=status.HTTP_201_CREATED)
def apply_intervention_atomic(
    body: ApplyInterventionRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Defect 07 (P1): Atomically update activity revisedQty, persist ReductionScenario,
    and run a Revised InventoryRun inside ONE SQLite transaction.
    """
    if body.reductionPct < 0 or body.reductionPct > 100:
        raise HTTPException(status_code=422, detail="reductionPct must be between 0 and 100.")
    act = db.query(Activity).filter(Activity.id == body.activityId).first()
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found.")
    assert_can_write_fa(user, act.fa_no)

    d = dict(act.data or {})
    # Defect A (P0): Require countable, non-excluded, non-shared activity with share > 0
    if act.boundary_decision not in ("full", "partial") or bool(d.get("isSharedReference")):
        raise HTTPException(status_code=422, detail="Cannot apply reduction intervention to an excluded, unresolved, or shared-reference activity.")
    share_pct = float(d.get("attributionSharePct") or 0)
    if share_pct <= 0:
        raise HTTPException(status_code=422, detail="Activity attributionSharePct must be > 0%.")

    # Defect A (P0): Strictly read baseline from immutable InventoryRun when baselineRunId is supplied!
    if body.baselineRunId:
        base_run = db.query(InventoryRun).filter(InventoryRun.id == body.baselineRunId).first()
        if not base_run:
            raise HTTPException(status_code=404, detail=f"Baseline run '{body.baselineRunId}' not found.")
        match_ln = next((ln for ln in (base_run.results or []) if ln.get("id") == act.id), None)
        if not match_ln or match_ln.get("status") != "OK" or match_ln.get("kgCO2e") is None:
            raise HTTPException(status_code=422, detail=f"Activity '{act.id}' is not an eligible calculated line in baseline run '{body.baselineRunId}'.")
        ref_qty = float(match_ln.get("qty") or 0)
        fac_val = float(match_ln.get("factor") or 0)
        fid = str(match_ln.get("factorId") or "snapshot")
        share = float(match_ln.get("sharePct") or share_pct) / 100.0
        baseline_kg = round(float(match_ln["kgCO2e"]), 2)
    else:
        ef_map = {f.id: f for f in db.query(EmissionFactor).all()}
        fac, gap, fid = resolve_activity_factor(d, ef_map)
        if fac is None:
            raise HTTPException(status_code=422, detail=f"Cannot model intervention: {gap}")
        ref_qty = float(d.get("referenceQty") or 0)
        fac_val = float(fac)
        share = share_pct / 100.0
        baseline_kg = round(ref_qty * fac_val * share, 2)

    revised_qty = round(ref_qty * (1.0 - body.reductionPct / 100.0), 4)

    d["revisedQty"] = revised_qty
    if act.status in ("approved", "submitted"):
        act.status = "draft"
        d["status"] = "draft"
        d["reviewNote"] = "Revised quantity updated via Tool 3 intervention — re-submission required."
    act.data = d
    act.version += 1
    act.updated_by = user.name
    act.updated_at = utcnow()

    scn_id = f"SCN-{uuid.uuid4().hex[:8].upper()}"
    scn_data = {
        "id": scn_id,
        "title": body.title.strip() or f"Reduce {d.get('activityName', act.id)} by {body.reductionPct:g}%",
        "faNo": act.fa_no,
        "faName": d.get("faName", f"FA {act.fa_no:02d}"),
        "activityId": act.id,
        "baselineRunId": body.baselineRunId,
        "factorId": fid,
        "isoType": "Changes in consumption",
        "baselineKg": baseline_kg,
        "reductionPct": body.reductionPct,
        "owner": act.owner_name,
        "dueDate": body.dueDate,
        "status": "Proposed",
        "benchmarkNote": f"Atomic intervention linked to {body.baselineRunId or 'live reference'} ({fid}).",
    }
    db.add(Scenario(id=scn_id, fa_no=act.fa_no, data=scn_data, created_by=user.name, created_at=utcnow()))
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=act.fa_no,
        action="INTERVENTION_APPLIED",
        target=scn_id,
        detail=f"{act.id}: revisedQty={revised_qty} ({body.reductionPct:g}% cut)",
    ))
    db.flush()
    rev_run = create_inventory_run(
        RunRequest(stage="Revised", scope2Method="location", reTariffPct=0.0, runPolicy="working_draft"),
        user=user,
        db=db,
    )
    return {
        "scenario": scn_data,
        "activityId": act.id,
        "revisedQty": revised_qty,
        "revisedRun": rev_run,
    }


# ==================== TOOL 4: PROCUREMENT BIDS & ASSET REUSE ====================
def _bid_out(b: ProcurementBid) -> dict:
    return {
        "id": b.id,
        "packageName": b.package_name,
        "vendor": b.vendor,
        "codeSigned": b.code_signed,
        "priceScore": b.price_score,
        "qualityScore": b.quality_score,
        "sustainScore": b.sustain_score,
        "localPct": b.local_msme_pct,
        "updatedBy": b.updated_by,
    }


@router.get("/tool4/bids")
def list_bids(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(ProcurementBid).order_by(ProcurementBid.id.asc()).all()
    return {"bids": [_bid_out(b) for b in rows]}


class BidPayload(BaseModel):
    id: str | None = None
    packageName: str = "Catering Services RFP"
    vendor: str
    codeSigned: bool = False
    priceScore: float = 0.0
    qualityScore: float = 0.0
    sustainScore: float = 0.0
    localPct: float = 0.0


def _validate_bid_scores(body: BidPayload) -> None:
    for fname in ("priceScore", "qualityScore", "sustainScore", "localPct"):
        v = float(getattr(body, fname))
        if v < 0 or v > 100:
            raise HTTPException(status_code=422, detail=f"{fname} must be between 0 and 100.")


@router.post("/tool4/bids", status_code=status.HTTP_201_CREATED)
def create_bid(body: BidPayload, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    assert_admin(user)
    _validate_bid_scores(body)
    bid_id = body.id or f"BID-{uuid.uuid4().hex[:6].upper()}"
    b = ProcurementBid(
        id=bid_id,
        package_name=body.packageName,
        vendor=body.vendor.strip(),
        code_signed=body.codeSigned,
        price_score=body.priceScore,
        quality_score=body.qualityScore,
        sustain_score=body.sustainScore,
        local_msme_pct=body.localPct,
        updated_by=user.name,
        updated_at=utcnow(),
    )
    db.add(b)
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=27,
        action="BID_CREATED",
        target=bid_id,
        detail=f"{b.vendor} (codeSigned={b.code_signed}, sustain={b.sustain_score})",
    ))
    db.commit()
    return _bid_out(b)


@router.put("/tool4/bids/{bid_id}")
def update_bid(bid_id: str, body: BidPayload, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    assert_admin(user)
    _validate_bid_scores(body)
    b = db.query(ProcurementBid).filter(ProcurementBid.id == bid_id).first()
    if not b:
        raise HTTPException(status_code=404, detail="Bid not found.")
    b.package_name = body.packageName
    b.vendor = body.vendor.strip()
    b.code_signed = body.codeSigned
    b.price_score = body.priceScore
    b.quality_score = body.qualityScore
    b.sustain_score = body.sustainScore
    b.local_msme_pct = body.localPct
    b.updated_by = user.name
    b.updated_at = utcnow()
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=27,
        action="BID_UPDATED",
        target=bid_id,
        detail=f"{b.vendor} codeSigned={b.code_signed}",
    ))
    db.commit()
    return _bid_out(b)


@router.delete("/tool4/bids/{bid_id}")
def delete_bid(bid_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    assert_admin(user)
    b = db.query(ProcurementBid).filter(ProcurementBid.id == bid_id).first()
    if not b:
        raise HTTPException(status_code=404, detail="Bid not found.")
    db.delete(b)
    db.add(AuditLog(actor_email=user.email, actor_name=user.name, fa_no=27, action="BID_DELETED", target=bid_id, detail=b.vendor))
    db.commit()
    return {"ok": True}


def _asset_out(a: AssetReuseRecord) -> dict:
    return {
        "id": a.id,
        "asset": a.asset_name,
        "mode": a.pathway,
        "qtyPct": a.reuse_pct,
        "target": a.target_note,
        "owner": a.owner_name,
    }


@router.get("/tool4/assets")
def list_assets(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"assets": [_asset_out(a) for a in db.query(AssetReuseRecord).order_by(AssetReuseRecord.id.asc()).all()]}


class AssetPayload(BaseModel):
    asset: str
    mode: str
    qtyPct: float
    target: str = ""
    owner: str = "Procurement Lead"


@router.put("/tool4/assets/{asset_id}")
def update_asset(asset_id: str, body: AssetPayload, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    assert_admin(user)
    a = db.query(AssetReuseRecord).filter(AssetReuseRecord.id == asset_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Asset not found.")
    a.asset_name = body.asset
    a.pathway = body.mode
    a.reuse_pct = max(0.0, min(100.0, body.qtyPct))
    a.target_note = body.target
    a.owner_name = body.owner
    a.updated_by = user.name
    a.updated_at = utcnow()
    db.add(AuditLog(actor_email=user.email, actor_name=user.name, fa_no=27, action="ASSET_REUSE_UPDATED", target=asset_id, detail=f"{a.asset_name}: {a.reuse_pct}%"))
    db.commit()
    return _asset_out(a)


# ==================== TOOL 5: EXTERNAL VERIFIER QUEUE, CREDIT REGISTRY & SERVER EXPORTS ====================
@router.get("/tool5/verifier-queue")
def list_verifier_queue(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Item 5: External ISO 14064-3 Verifier queue ONLY exposes FA-approved (locked) or verified records.
    Unapproved internal drafts and submitted records are strictly withheld from external auditors.
    """
    if user.role not in ("admin", "reviewer", "tech_reviewer"):
        raise HTTPException(status_code=403, detail="Only Verifier, Technical Reviewer, or Admin can access the assurance queue.")
    if user.role == "reviewer":
        allowed = ("fa_approved", "approved", "verified")
    elif user.role == "tech_reviewer":
        allowed = ("submitted", "tech_reviewed")
    else:
        allowed = ("submitted", "tech_reviewed", "fa_approved", "approved", "verified")
    rows = db.query(Activity).filter(Activity.status.in_(allowed)).order_by(Activity.fa_no.asc(), Activity.id.asc()).all()
    return {
        "role": user.role,
        "queuePolicy": "fa_approved_only" if user.role == "reviewer" else "internal_review",
        "count": len(rows),
        "records": [
            {
                "id": a.id,
                "faNo": a.fa_no,
                "scope": a.scope,
                "status": a.status,
                "isLocked": a.status in ("fa_approved", "verified"),
                "activityName": (a.data or {}).get("activityName", a.id),
                "ownerName": a.owner_name,
                "dataEntryEmail": (a.data or {}).get("dataEntryEmail", ""),
                "faApprovedBy": (a.data or {}).get("faApprovedBy", ""),
                "verifiedBy": (a.data or {}).get("verifiedBy", ""),
                "reviewNote": (a.data or {}).get("reviewNote", ""),
            }
            for a in rows
        ],
    }


def _reg_out(c: CreditRegistryEntry) -> dict:
    return {
        "id": c.id,
        "entryType": c.entry_type,
        "standard": c.standard,
        "projectName": c.project_name,
        "projectId": c.project_id,
        "volumeTco2e": c.volume_tco2e,
        "vintage": c.vintage,
        "serialRange": c.serial_range,
        "retirementDate": c.retirement_date,
        "correspondingAdjustment": c.corresponding_adjustment,
        "status": c.status,
    }


@router.get("/tool5/registry")
def list_registry(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(CreditRegistryEntry).order_by(CreditRegistryEntry.created_at.asc()).all()
    return {"entries": [_reg_out(r) for r in rows]}


class RegistryPayload(BaseModel):
    entryType: str  # credit_retirement | nature_legacy | green_credit_csr
    standard: str
    projectName: str
    projectId: str = ""
    volumeTco2e: float = 0.0
    vintage: str = ""
    serialRange: str = ""
    retirementDate: str = ""
    correspondingAdjustment: str = "Pending disclosure"
    status: str = "Open Slot"


@router.post("/tool5/registry", status_code=status.HTTP_201_CREATED)
def create_registry_entry(body: RegistryPayload, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role not in ("admin", "reviewer"):
        raise HTTPException(status_code=403, detail="Only Admin or Reviewer can manage the Offset/Legacy Registry.")
    if body.entryType not in ("credit_retirement", "nature_legacy", "green_credit_csr"):
        raise HTTPException(status_code=422, detail="Invalid entryType.")
    # Hard anti-greenwashing guardrail: block Green Credits from being logged as carbon offsets
    if body.entryType == "credit_retirement" and "green credit" in f"{body.standard} {body.projectName}".lower():
        raise HTTPException(
            status_code=422,
            detail="INTEGRITY RULE VIOLATION: Green Credits are NOT carbon offsets and must use entryType='green_credit_csr'.",
        )
    rid = f"REG-{uuid.uuid4().hex[:6].upper()}"
    entry = CreditRegistryEntry(
        id=rid,
        entry_type=body.entryType,
        standard=body.standard.strip(),
        project_name=body.projectName.strip(),
        project_id=body.projectId.strip(),
        volume_tco2e=body.volumeTco2e,
        vintage=body.vintage.strip(),
        serial_range=body.serialRange.strip(),
        retirement_date=body.retirementDate.strip(),
        corresponding_adjustment=body.correspondingAdjustment.strip(),
        status=body.status.strip(),
        created_by=user.name,
        created_at=utcnow(),
    )
    db.add(entry)
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=None,
        action="REGISTRY_ENTRY_CREATED",
        target=rid,
        detail=f"{entry.entry_type}: {entry.project_name} ({entry.volume_tco2e} tCO2e)",
    ))
    db.commit()
    return _reg_out(entry)


@router.delete("/tool5/registry/{entry_id}")
def delete_registry_entry(entry_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    assert_admin(user)
    row = db.query(CreditRegistryEntry).filter(CreditRegistryEntry.id == entry_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Registry entry not found.")
    db.delete(row)
    db.add(AuditLog(actor_email=user.email, actor_name=user.name, fa_no=None, action="REGISTRY_ENTRY_DELETED", target=entry_id, detail=row.project_name))
    db.commit()
    return {"ok": True}


def _build_pdf_bytes(title: str, entity: str, total_t: float, act_count: int, scope_totals: dict, kind: str, snapshot_id: str = "live-unfrozen", stage_label: str = "Reference") -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=40, rightMargin=40, topMargin=40, bottomMargin=40)
    styles = getSampleStyleSheet()
    ew_dark = colors.HexColor("#0F3D2E")
    ew_green = colors.HexColor("#22A652")
    ew_soft = colors.HexColor("#F8FBF6")
    ew_line = colors.HexColor("#DCE9E0")

    h_style = ParagraphStyle("EWTitle", parent=styles["Heading1"], textColor=ew_dark, fontSize=18, spaceAfter=4)
    sub_style = ParagraphStyle("EWSub", parent=styles["Normal"], textColor=colors.HexColor("#526B63"), fontSize=9.5, spaceAfter=12)
    sec_style = ParagraphStyle("EWSec", parent=styles["Heading2"], textColor=ew_dark, fontSize=12, spaceBefore=12, spaceAfter=6)
    body_style = ParagraphStyle("EWBody", parent=styles["Normal"], textColor=colors.HexColor("#102A2A"), fontSize=9.5, leading=14)

    story = [
        Paragraph("ENVIROWEALTH · AMDAVAD 2030 EVENT SUSTAINABILITY &amp; CARBON OS", ParagraphStyle("Kicker", parent=styles["Normal"], textColor=ew_green, fontSize=8, spaceAfter=4)),
        Paragraph(title, h_style),
        Paragraph("<font color='#B45309'><b>STATUS: SYNTHETIC DEMO / DRAFT — NOT INDEPENDENTLY VERIFIED</b></font>", ParagraphStyle("Draft", parent=styles["Normal"], fontSize=9, spaceAfter=4)),
        Paragraph(
            f"Reporting Entity: <b>{entity}</b> &nbsp;|&nbsp; Report Type: <b>{kind.upper()}</b> &nbsp;|&nbsp; "
            f"Snapshot Run: <b>{snapshot_id}</b> &nbsp;|&nbsp; "
            f"Generated: <b>{utcnow().strftime('%Y-%m-%d %H:%M UTC')}</b> &nbsp;|&nbsp; Records: <b>{act_count}</b>",
            sub_style,
        ),
        Paragraph(f"Executive Scope Summary (Countable {stage_label} Inventory)", sec_style),
    ]

    data = [
        ["Scope", "tCO2e", "kgCO2e", "Share (%)"],
        [
            "Scope 1 — Direct",
            f"{scope_totals['Scope 1']/1000:.3f}",
            f"{scope_totals['Scope 1']:,.2f}",
            f"{(scope_totals['Scope 1']/(total_t*1000)*100) if total_t else 0:.1f}%",
        ],
        [
            "Scope 2 — Purchased Energy",
            f"{scope_totals['Scope 2']/1000:.3f}",
            f"{scope_totals['Scope 2']:,.2f}",
            f"{(scope_totals['Scope 2']/(total_t*1000)*100) if total_t else 0:.1f}%",
        ],
        [
            "Scope 3 — Value Chain",
            f"{scope_totals['Scope 3']/1000:.3f}",
            f"{scope_totals['Scope 3']:,.2f}",
            f"{(scope_totals['Scope 3']/(total_t*1000)*100) if total_t else 0:.1f}%",
        ],
        ["Total Countable Inventory", f"{total_t:.3f}", f"{total_t*1000:,.2f}", "100.0%"],
    ]
    tbl = Table(data, colWidths=[210, 95, 110, 95])
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), ew_dark),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
        ("BACKGROUND", (0, 1), (-1, -2), ew_soft),
        ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#D9F0DC")),
        ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
        ("GRID", (0, 0), (-1, -1), 0.5, ew_line),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(tbl)
    story.append(Spacer(1, 14))
    story.append(Paragraph("Standards Alignment &amp; Integrity Guardrails", sec_style))
    for line in [
        "• Aligned with ISO 20121:2024, ISO 14064-1:2018, ISO 14064-3:2019, ISO 14068:2026, and ISO 20400:2017.",
        "• Regulatory context: India Solid Waste Management Rules, 2026 (MoEFCC) and Lok Sabha Q2326 (15 Dec 2025, SUMP + CRCAP alignment).",
        "• Residual carbon credit retirements require independent registry serial numbers and corresponding adjustment disclosure.",
        "• Green Credits are NOT carbon offsets and are segregated into the Legacy/CSR registry layer.",
        "• Audit Note: Every export is SHA-256 checksummed and logged in the append-only audit trail.",
    ]:
        story.append(Paragraph(line, body_style))
        story.append(Spacer(1, 3))

    doc.build(story)
    return buf.getvalue()


def _safe_csv_cell(val) -> str:
    s = "" if val is None else str(val)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + s
    return s


@router.get("/tool5/export/{kind}")
def export_report(kind: str, format: str = "md", run_id: str | None = None, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if kind not in ("ioc", "gri", "scorecard", "csv"):
        raise HTTPException(status_code=404, detail="Unsupported report kind.")

    meta = db.query(EventMeta).filter(EventMeta.id == "amdavad-2030").first()
    meta_data = (meta.data or {}) if meta else {}
    snapshot_id = run_id or meta_data.get("frozenRunId") or "live-unfrozen"
    pinned_run = None
    if run_id:
        pinned_run = db.query(InventoryRun).filter(InventoryRun.id == run_id).first()
        if not pinned_run:
            raise HTTPException(status_code=404, detail=f"Snapshot run '{run_id}' not found.")
    elif snapshot_id != "live-unfrozen":
        pinned_run = db.query(InventoryRun).filter(InventoryRun.id == snapshot_id).first()

    ef_map = {f.id: f for f in db.query(EmissionFactor).all()}

    # P0-A: Enforce FA read scoping on ALL exports (no cross-FA CSV/report leakage!)
    all_acts = db.query(Activity).order_by(Activity.fa_no.asc(), Activity.id.asc()).all()
    acts = [a for a in all_acts if can_read_fa(user, a.fa_no)]

    if kind == "csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        if pinned_run is not None:
            # Round-3/4 audit fix: Export pinned snapshot rows (even if empty — NEVER fall back to live!)
            w.writerow(["snapshot_run_id", "id", "fa_no", "activity_name", "scope", "qty", "unit", "factor", "share_pct", "status", "kg_co2e"])
            for ln in (pinned_run.results or []):
                if not can_read_fa(user, int(ln.get("faNo", 0))):
                    continue
                w.writerow([
                    _safe_csv_cell(pinned_run.id),
                    _safe_csv_cell(ln.get("id", "")),
                    ln.get("faNo", ""),
                    _safe_csv_cell(ln.get("activityName", "")),
                    _safe_csv_cell(ln.get("scope", "")),
                    ln.get("qty", ""),
                    _safe_csv_cell(ln.get("unit", "")),
                    ln.get("factor", ""),
                    ln.get("sharePct", ""),
                    _safe_csv_cell(ln.get("status", "")),
                    "" if ln.get("kgCO2e") is None else ln.get("kgCO2e"),
                ])
        else:
            w.writerow(["id", "fa_no", "activity_name", "scope", "boundary", "status", "owner", "ref_qty", "actual_qty", "unit", "resolved_factor", "factor_source", "share_pct", "ref_kg_co2e"])
            for a in acts:
                d = a.data or {}
                qty = float(d.get("referenceQty") or 0)
                share = float(d.get("attributionSharePct") or 0) / 100.0
                countable = a.boundary_decision in ("full", "partial") and not d.get("isSharedReference")
                fac_dec, _gap, fac_src = resolve_activity_factor(d, ef_map)
                fac = float(fac_dec) if fac_dec is not None else 0.0
                kg = round(qty * fac * share, 2) if (countable and fac_dec is not None) else ""
                w.writerow([
                    _safe_csv_cell(a.id),
                    a.fa_no,
                    _safe_csv_cell(d.get("activityName", "")),
                    _safe_csv_cell(a.scope),
                    _safe_csv_cell(a.boundary_decision),
                    _safe_csv_cell(a.status),
                    _safe_csv_cell(a.owner_name),
                    qty,
                    "" if d.get("actualQty") is None else d.get("actualQty"),
                    _safe_csv_cell(d.get("unit", "")),
                    fac,
                    _safe_csv_cell(fac_src),
                    d.get("attributionSharePct", 0),
                    kg,
                ])
        content = buf.getvalue().encode("utf-8")
        media = "text/csv; charset=utf-8"
        fname = f"amdavad-2030-{snapshot_id}.csv" if pinned_run else "amdavad-2030-inventory-export.csv"
    else:
        scope_totals = {"Scope 1": 0.0, "Scope 2": 0.0, "Scope 3": 0.0}
        stage_label = pinned_run.stage if pinned_run is not None else "Live Reference"
        if pinned_run is not None:
            for ln in (pinned_run.results or []):
                if can_read_fa(user, int(ln.get("faNo", 0))) and ln.get("kgCO2e") is not None:
                    sc = ln.get("scope", "Scope 3")
                    scope_totals[sc] = scope_totals.get(sc, 0.0) + float(ln["kgCO2e"])
        else:
            for a in acts:
                d = a.data or {}
                fac_dec, _gap, _src = resolve_activity_factor(d, ef_map)
                if a.boundary_decision in ("full", "partial") and not d.get("isSharedReference") and fac_dec is not None:
                    kg = float(d.get("referenceQty") or 0) * float(fac_dec) * (float(d.get("attributionSharePct") or 0) / 100.0)
                    scope_totals[a.scope] = scope_totals.get(a.scope, 0.0) + kg
        total_t = sum(scope_totals.values()) / 1000.0
        titles = {
            "ioc": "Amdavad 2030 — IOC Carbon Footprint Report (Tables 6 & 7)",
            "gri": "Amdavad 2030 — ISO 20121:2024 + GRI Sustainability Disclosure",
            "scorecard": "Amdavad 2030 — Public Credibility & Legacy Scorecard",
        }
        entity = meta_data.get("reportingEntity", "Amdavad 2030 OC")
        # P0-11 / Round-6: Scoped record count strictly from pinned_run (never live len(acts) or other FAs!)
        if pinned_run is not None:
            report_record_count = sum(1 for ln in (pinned_run.results or []) if can_read_fa(user, int(ln.get("faNo", 0))))
        else:
            report_record_count = len(acts)
        if format.lower() == "pdf":
            content = _build_pdf_bytes(titles[kind], entity, total_t, report_record_count, scope_totals, kind, snapshot_id=snapshot_id, stage_label=stage_label)
            media = "application/pdf"
            fname = f"amdavad-2030-{kind}-report.pdf"
        else:
            md = [
                f"# {titles[kind]}",
                f"**STATUS: SYNTHETIC DEMO / DRAFT — NOT INDEPENDENTLY VERIFIED**",
                f"**Snapshot Run ID:** `{snapshot_id}` · **Stage:** `{stage_label}` · **Generated (UTC):** {utcnow().strftime('%Y-%m-%d %H:%M')}",
                f"**Reporting Entity:** {entity}",
                f"**Total Countable {stage_label} Inventory:** {total_t:.3f} tCO₂e ({report_record_count} records)",
                "",
                "## Scope Breakdown",
                f"- **Scope 1:** {scope_totals['Scope 1']/1000:.3f} tCO₂e",
                f"- **Scope 2:** {scope_totals['Scope 2']/1000:.3f} tCO₂e",
                f"- **Scope 3:** {scope_totals['Scope 3']/1000:.3f} tCO₂e",
                "",
                "## Standards & Guardrails",
                "- ISO 20121:2024 · ISO 14064-1:2018 · ISO 14064-3:2019 · ISO 14068:2026 · ISO 20400:2017",
                "- Regulatory context: India Solid Waste Management Rules, 2026 (MoEFCC) · Lok Sabha Q2326 (15 Dec 2025, SUMP + CRCAP alignment).",
                "- Residual carbon credit retirements require independent registry serial numbers and corresponding adjustment disclosure.",
                "- Green Credits are NOT carbon offsets and are segregated into the Legacy/CSR layer.",
            ]
            content = "\n".join(md).encode("utf-8")
            media = "text/markdown; charset=utf-8"
            fname = f"amdavad-2030-{kind}-report.md"

    digest = hashlib.sha256(content).hexdigest()
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=None,
        action="REPORT_EXPORTED",
        target=kind,
        detail=f"{fname} (sha256={digest[:12]}, {len(content)} bytes)",
    ))
    db.commit()
    return Response(
        content=content,
        media_type=media,
        headers={
            "Content-Disposition": f'attachment; filename="{fname}"',
            "X-Content-SHA256": digest,
        },
    )
