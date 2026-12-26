from decimal import Decimal, ROUND_HALF_UP
import uuid
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..db import Activity, AuditLog, EmissionFactor, EventMeta, InventoryRun, User, get_db, utcnow
from ..security import assert_admin, assert_can_write_fa, can_read_fa, get_current_user

router = APIRouter(prefix="/v1/tool2", tags=["tool2"])

ENGINE_VERSION = "ew-cwg-engine-1.0.0"

KYOTO_GASES = [
    {"gas": "CO₂", "name": "Carbon Dioxide", "status": "Active (Combustion / Grid)", "gwpDemo": 1},
    {"gas": "CH₄", "name": "Methane", "status": "Active (Waste / Biogas / Fuels)", "gwpDemo": 27.9},
    {"gas": "N₂O", "name": "Nitrous Oxide", "status": "Active (Combustion / Medical)", "gwpDemo": 273},
    {"gas": "HFCs", "name": "Hydrofluorocarbons", "status": "Active (AC / Cold Storage Leaks)", "gwpDemo": 1000},
    {"gas": "PFCs", "name": "Perfluorocarbons", "status": "Screened (0 in demo)", "gwpDemo": 7380},
    {"gas": "SF₆", "name": "Sulphur Hexafluoride", "status": "Screened (Switchgear check)", "gwpDemo": 24300},
    {"gas": "NF₃", "name": "Nitrogen Trifluoride", "status": "Screened (0 in demo)", "gwpDemo": 17400},
]

FACTOR_REGISTRY = [
    {"id": "EF-DEMO-FOOD-01", "stream": "Purchased food (ingredient-only)", "unit": "kg", "value": 3.0, "source": "SYNTHETIC DEMO (Prototype p.12)", "geo": "Demo", "status": "Approved (Demo)"},
    {"id": "EF-DEMO-LPG-01", "stream": "Controlled LPG combustion", "unit": "kg", "value": 3.0, "source": "SYNTHETIC DEMO (Prototype p.12)", "geo": "Demo", "status": "Approved (Demo)"},
    {"id": "EF-DEMO-GRID-01", "stream": "Purchased grid electricity (Location)", "unit": "kWh", "value": 0.7, "source": "SYNTHETIC DEMO (Replace w/ CEA v20)", "geo": "India Placeholder", "status": "Approved (Demo)"},
    {"id": "EF-DEMO-GRID-MKT", "stream": "Renewable tariff electricity (Market)", "unit": "kWh", "value": 0.0, "source": "RE Tariff / I-REC Demo", "geo": "Market-based", "status": "Approved (Demo)"},
    {"id": "EF-DEMO-REF-01", "stream": "Refrigerant leakage (HFC blend)", "unit": "kg", "value": 1000.0, "source": "SYNTHETIC DEMO (Placeholder GWP)", "geo": "Demo", "status": "Pending Species"},
    {"id": "EF-DEMO-DSL-01", "stream": "Standby Diesel Generator", "unit": "L", "value": 2.7, "source": "SYNTHETIC DEMO (Prototype p.14)", "geo": "Demo", "status": "Approved (Demo)"},
    {"id": "EF-DEMO-COM-01", "stream": "Employee Commute (avg mode)", "unit": "pkm", "value": 0.05, "source": "SYNTHETIC DEMO (Prototype p.14)", "geo": "Demo", "status": "Approved (Demo)"},
    {"id": "EF-DEMO-HTL-01", "stream": "Hotel room stay (guest-night)", "unit": "guest-night", "value": 15.0, "source": "SYNTHETIC DEMO (Placeholder)", "geo": "Demo", "status": "Approved (Demo)"},
    {"id": "EF-DEMO-WST-01", "stream": "Blended municipal solid waste", "unit": "t", "value": 85.0, "source": "SYNTHETIC DEMO (Placeholder)", "geo": "Demo", "status": "Approved (Demo)"},
    {"id": "EF-DEMO-FRT-01", "stream": "Road freight haulage", "unit": "tonne-km", "value": 0.12, "source": "SYNTHETIC DEMO (Placeholder)", "geo": "Demo", "status": "Approved (Demo)"},
    {"id": "EF-REF-CEA-2324", "stream": "India grid electricity CO₂ (Historical Reference)", "unit": "kWh", "value": 0.727, "source": "CEA Baseline 2023–24 (CO₂ only · Commonwealth_2030.xlsx)", "geo": "India", "status": "Reference Only"},
    {"id": "EF-REF-R32-AR6", "stream": "R32 Refrigerant GWP100 (Reference)", "unit": "kg", "value": 771.0, "source": "IPCC AR6 WGI (Commonwealth_2030.xlsx)", "geo": "Global", "status": "Reference Only"},
]


def _d(v) -> Decimal:
    return Decimal(str(v or 0))


def _round2(v: Decimal) -> float:
    return float(v.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _is_countable(a: Activity) -> bool:
    d = a.data or {}
    return a.boundary_decision in ("full", "partial") and not bool(d.get("isSharedReference"))


def resolve_activity_factor(d: dict, ef_map: dict[str, EmissionFactor]) -> tuple[Decimal | None, str | None, str]:
    """Single canonical factor resolver shared by Tool 2 engine AND Tool 5 exports.
    Returns (factor_decimal_or_none, gap_reason_or_none, factor_id_label).
    Rejects Draft factors and unit mismatches against the linked registry factor.
    """
    ef_id = str(d.get("factorId") or "").strip()
    act_unit = str(d.get("unit") or "").strip().lower()
    if ef_id:
        ef_row = ef_map.get(ef_id)
        if not ef_row:
            return None, f"Linked factor '{ef_id}' not found in registry", ef_id
        ef_status = str(ef_row.status or "").strip().lower()
        if ef_status in ("draft", "retired"):
            return None, f"Linked factor '{ef_id}' is {ef_row.status} (not active/approved)", ef_id
        ef_unit = str(ef_row.unit or "").strip().lower()
        if act_unit and ef_unit and act_unit != ef_unit:
            return None, f"Unit mismatch: activity '{act_unit}' vs factor '{ef_unit}'", ef_id
        val = _d(ef_row.value)
        if val < 0:
            return None, f"Negative factor value on '{ef_id}'", ef_id
        return val, None, ef_id
    val = _d(d.get("demoFactorKgPerUnit", 0))
    if val <= 0:
        return None, "Missing approved factor", "none"
    return val, None, "embedded"


def _factor_out(f: EmissionFactor) -> dict:
    return {
        "id": f.id,
        "stream": f.stream,
        "unit": f.unit,
        "value": f.value,
        "source": f.source,
        "geo": f.geo,
        "status": f.status,
        "version": f.version,
        "updatedBy": f.updated_by,
    }


@router.get("/factor-registry")
def get_factor_registry(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(EmissionFactor).order_by(EmissionFactor.id.asc()).all()
    factors = [_factor_out(r) for r in rows] if rows else FACTOR_REGISTRY
    return {
        "engineVersion": ENGINE_VERSION,
        "gases": KYOTO_GASES,
        "factors": factors,
    }


class FactorPayload(BaseModel):
    id: str
    stream: str
    unit: str
    value: float
    source: str
    geo: str = "India"
    status: str = "Approved"


@router.post("/factors", status_code=201)
def create_factor(body: FactorPayload, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    assert_admin(user)
    fid = body.id.strip().upper()
    if not fid:
        raise HTTPException(status_code=422, detail="Factor ID is required.")
    if db.query(EmissionFactor).filter(EmissionFactor.id == fid).first():
        raise HTTPException(status_code=409, detail=f"Factor '{fid}' already exists.")
    if body.value < 0:
        raise HTTPException(status_code=422, detail="Factor value cannot be negative.")
    row = EmissionFactor(
        id=fid,
        stream=body.stream.strip(),
        unit=body.unit.strip(),
        value=body.value,
        source=body.source.strip(),
        geo=body.geo.strip(),
        status=body.status.strip(),
        version=1,
        updated_by=user.name,
        updated_at=utcnow(),
    )
    db.add(row)
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=None,
        action="FACTOR_CREATED",
        target=fid,
        detail=f"{row.stream}: {row.value} kg/{row.unit} ({row.source})",
    ))
    db.commit()
    return _factor_out(row)


@router.put("/factors/{factor_id}")
def update_factor(factor_id: str, body: FactorPayload, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    assert_admin(user)
    row = db.query(EmissionFactor).filter(EmissionFactor.id == factor_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Factor not found.")
    if body.value < 0:
        raise HTTPException(status_code=422, detail="Factor value cannot be negative.")
    row.stream = body.stream.strip()
    row.unit = body.unit.strip()
    row.value = body.value
    row.source = body.source.strip()
    row.geo = body.geo.strip()
    row.status = body.status.strip()
    row.version += 1
    row.updated_by = user.name
    row.updated_at = utcnow()
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=None,
        action="FACTOR_UPDATED",
        target=factor_id,
        detail=f"v{row.version}: {row.value} kg/{row.unit} ({row.status})",
    ))
    db.commit()
    return _factor_out(row)


@router.delete("/factors/{factor_id}")
def delete_factor(factor_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    assert_admin(user)
    row = db.query(EmissionFactor).filter(EmissionFactor.id == factor_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Factor not found.")
    db.delete(row)
    db.add(AuditLog(actor_email=user.email, actor_name=user.name, fa_no=None, action="FACTOR_DELETED", target=factor_id, detail=row.stream))
    db.commit()
    return {"ok": True}


class RunRequest(BaseModel):
    stage: str = "Reference"  # Initial | Reference | Revised | Actual
    scope2Method: str = "location"  # location | market
    reTariffPct: float = 0.0


@router.post("/runs")
def create_inventory_run(body: RunRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    # P0-A: Read-only leadership role cannot persist global inventory runs
    if user.role == "leadership":
        raise HTTPException(status_code=403, detail="Leadership role is read-only and cannot persist calculation runs.")
    if body.stage not in ("Initial", "Reference", "Revised", "Actual"):
        raise HTTPException(status_code=422, detail="Invalid lifecycle stage.")
    if body.scope2Method not in ("location", "market"):
        raise HTTPException(status_code=422, detail="scope2Method must be 'location' or 'market'.")

    meta = db.query(EventMeta).filter(EventMeta.id == "amdavad-2030").first()
    buffer_pct = _d((meta.data or {}).get("uncertaintyBufferPct", 30)) if meta else _d(30)

    # P0-C: Index live SQLite EmissionFactor rows so factorId-linked records pull approved versions
    ef_map = {f.id: f for f in db.query(EmissionFactor).all()}

    all_acts = db.query(Activity).order_by(Activity.fa_no.asc(), Activity.id.asc()).all()
    acts = [a for a in all_acts if can_read_fa(user, a.fa_no)]

    total_kg = Decimal("0")
    scope_totals = {"Scope 1": Decimal("0"), "Scope 2": Decimal("0"), "Scope 3": Decimal("0")}
    dq_counts = {"High": 0, "Medium": 0, "Low": 0}
    results = []
    re_factor = Decimal("1") - (_d(max(0, min(100, body.reTariffPct))) / Decimal("100"))

    for a in acts:
        d = a.data or {}
        if not _is_countable(a):
            continue
        factor, gap_reason, used_factor_id = resolve_activity_factor(d, ef_map)
        if factor is None:
            results.append({
                "id": a.id,
                "faNo": a.fa_no,
                "activityName": d.get("activityName", a.id),
                "scope": a.scope,
                "status": "GAP",
                "reason": gap_reason or "Missing approved factor",
                "kgCO2e": None,
            })
            continue

        # P0-C: Distinct lifecycle stages — NEVER silently substitute referenceQty for Actual!
        if body.stage == "Actual":
            if d.get("actualQty") is None:
                results.append({
                    "id": a.id,
                    "faNo": a.fa_no,
                    "activityName": d.get("activityName", a.id),
                    "scope": a.scope,
                    "status": "GAP",
                    "reason": "Missing actualQty — reference estimate not substituted",
                    "kgCO2e": None,
                })
                continue
            qty_raw = d.get("actualQty")
        elif body.stage == "Initial":
            qty_raw = d.get("initialQty") if d.get("initialQty") is not None else d.get("referenceQty", 0)
        elif body.stage == "Revised":
            qty_raw = d.get("revisedQty") if d.get("revisedQty") is not None else d.get("referenceQty", 0)
        else:
            qty_raw = d.get("referenceQty", 0)

        qty = _d(qty_raw)
        if qty < 0:
            raise HTTPException(status_code=422, detail=f"Negative quantity rejected on {a.id}.")
        share = _d(d.get("attributionSharePct", 100)) / Decimal("100")
        kg = qty * factor * share
        if body.scope2Method == "market" and a.scope == "Scope 2":
            kg = kg * re_factor

        kg_r = _round2(kg)
        total_kg += _d(kg_r)
        if a.scope in scope_totals:
            scope_totals[a.scope] += _d(kg_r)
        dq = str(d.get("dataQuality") or "Medium")
        if dq in dq_counts:
            dq_counts[dq] += 1

        results.append({
            "id": a.id,
            "faNo": a.fa_no,
            "activityName": d.get("activityName", a.id),
            "scope": a.scope,
            "qty": float(qty),
            "unit": d.get("unit", ""),
            "factor": float(factor),
            "sharePct": float(share * Decimal("100")),
            "status": "OK",
            "kgCO2e": kg_r,
        })

    buffer_kg = total_kg * (Decimal("1") + buffer_pct / Decimal("100"))
    run_id = f"RUN-{uuid.uuid4().hex[:8].upper()}"
    run = InventoryRun(
        id=run_id,
        stage=body.stage,
        scope2_method=body.scope2Method,
        re_tariff_pct=body.reTariffPct,
        engine_version=ENGINE_VERSION,
        total_kg=_round2(total_kg),
        buffer_pct=float(buffer_pct),
        buffer_kg=_round2(buffer_kg),
        scope_totals={k: _round2(v) for k, v in scope_totals.items()},
        dq_summary=dq_counts,
        results=results,
        created_by=user.name,
        created_at=utcnow(),
    )
    db.add(run)
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=None,
        action="INVENTORY_RUN_CREATED",
        target=run_id,
        detail=f"{body.stage} ({body.scope2Method}) = {_round2(total_kg)} kg CO2e ({len(results)} lines)",
    ))
    db.commit()
    return {
        "id": run.id,
        "stage": run.stage,
        "scope2Method": run.scope2_method,
        "reTariffPct": run.re_tariff_pct,
        "engineVersion": run.engine_version,
        "totalKg": run.total_kg,
        "bufferPct": run.buffer_pct,
        "bufferKg": run.buffer_kg,
        "scopeTotals": run.scope_totals,
        "dqSummary": run.dq_summary,
        "createdBy": run.created_by,
        "createdAt": run.created_at.strftime("%Y-%m-%d %H:%M"),
        "lineCount": len(run.results),
    }


@router.get("/runs")
def list_inventory_runs(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(InventoryRun).order_by(InventoryRun.created_at.desc()).limit(30).all()
    is_global = user.role in ("admin", "reviewer", "leadership")
    out = []
    for r in rows:
        all_lines = r.results or []
        if is_global:
            out.append({
                "id": r.id,
                "stage": r.stage,
                "scope2Method": r.scope2_method,
                "reTariffPct": r.re_tariff_pct,
                "engineVersion": r.engine_version,
                "totalKg": r.total_kg,
                "bufferPct": r.buffer_pct,
                "bufferKg": r.buffer_kg,
                "scopeTotals": r.scope_totals,
                "dqSummary": r.dq_summary,
                "createdBy": r.created_by,
                "createdAt": r.created_at.strftime("%Y-%m-%d %H:%M") if r.created_at else "",
                "lineCount": len(all_lines),
            })
        else:
            # P0-A: Scoped users NEVER see global totals — derive strictly from permitted FA lines!
            vis = [ln for ln in all_lines if can_read_fa(user, int(ln.get("faNo", 0)))]
            if not vis:
                continue
            sc_total = round(sum(float(ln["kgCO2e"]) for ln in vis if ln.get("kgCO2e") is not None), 2)
            sc_buf = round(sc_total * (1.0 + float(r.buffer_pct or 30.0) / 100.0), 2)
            out.append({
                "id": r.id,
                "stage": r.stage,
                "scope2Method": r.scope2_method,
                "reTariffPct": r.re_tariff_pct,
                "engineVersion": r.engine_version,
                "totalKg": sc_total,
                "bufferPct": r.buffer_pct,
                "bufferKg": sc_buf,
                "scopeTotals": {},
                "dqSummary": {},
                "createdBy": r.created_by,
                "createdAt": r.created_at.strftime("%Y-%m-%d %H:%M") if r.created_at else "",
                "lineCount": len(vis),
            })
    return {"runs": out}


@router.get("/runs/{run_id}")
def get_inventory_run_detail(run_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    r = db.query(InventoryRun).filter(InventoryRun.id == run_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Inventory run not found.")
    is_global = user.role in ("admin", "reviewer", "leadership")
    visible_results = [ln for ln in (r.results or []) if can_read_fa(user, int(ln.get("faNo", 0)))]
    if not is_global and not visible_results:
        raise HTTPException(status_code=403, detail="Access denied: run contains no permitted Functional Areas.")
    scoped_total = r.total_kg if is_global else round(sum(float(ln["kgCO2e"]) for ln in visible_results if ln.get("kgCO2e") is not None), 2)
    scoped_buf = r.buffer_kg if is_global else round(scoped_total * (1.0 + float(r.buffer_pct or 30.0) / 100.0), 2)
    return {
        "id": r.id,
        "stage": r.stage,
        "scope2Method": r.scope2_method,
        "reTariffPct": r.re_tariff_pct,
        "engineVersion": r.engine_version,
        "totalKg": scoped_total,
        "bufferPct": r.buffer_pct,
        "bufferKg": scoped_buf,
        "scopeTotals": r.scope_totals if is_global else {},
        "dqSummary": r.dq_summary if is_global else {},
        "createdBy": r.created_by,
        "createdAt": r.created_at.strftime("%Y-%m-%d %H:%M") if r.created_at else "",
        "results": visible_results,
    }


class CsvCommitRequest(BaseModel):
    csvText: str
    field: str = "actualQty"  # actualQty | referenceQty


@router.post("/csv-commit")
def commit_csv(body: CsvCommitRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if body.field not in ("actualQty", "referenceQty"):
        raise HTTPException(status_code=422, detail="field must be actualQty or referenceQty.")

    # P0-D: Block referenceQty CSV overwrites when Reference Baseline is frozen!
    if body.field == "referenceQty":
        meta = db.query(EventMeta).filter(EventMeta.id == "amdavad-2030").first()
        if meta and bool((meta.data or {}).get("referenceFrozen")):
            raise HTTPException(
                status_code=409,
                detail="Reference baseline is frozen — CSV import cannot overwrite referenceQty.",
            )

    lines = [ln.strip() for ln in body.csvText.strip().splitlines() if ln.strip()]
    if len(lines) < 2:
        raise HTTPException(status_code=422, detail="CSV requires header row plus at least 1 data row.")

    committed = []
    rejected = []
    for idx, line in enumerate(lines[1:], start=2):
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 3:
            rejected.append({"line": idx, "reason": "Expected activity_id,qty,unit"})
            continue
        act_id, qty_str, unit = parts[0], parts[1], parts[2]
        act = db.query(Activity).filter(Activity.id == act_id).first()
        if not act:
            rejected.append({"line": idx, "id": act_id, "reason": f"Unknown activity ID '{act_id}'"})
            continue
        try:
            assert_can_write_fa(user, act.fa_no)
        except HTTPException as exc:
            rejected.append({"line": idx, "id": act_id, "reason": exc.detail})
            continue
        try:
            qty_val = float(qty_str)
            if qty_val < 0:
                raise ValueError("negative")
        except ValueError:
            rejected.append({"line": idx, "id": act_id, "reason": f"Invalid quantity '{qty_str}'"})
            continue

        expected_unit = str((act.data or {}).get("unit") or "").strip()
        if expected_unit.lower() != unit.lower():
            rejected.append({
                "line": idx,
                "id": act_id,
                "reason": f"UNIT MISMATCH: received '{unit}', expected '{expected_unit}'",
            })
            continue

        d = dict(act.data or {})
        d[body.field] = qty_val
        # P0-B: Demote approved/submitted records to draft when CSV alters quantities!
        if act.status in ("approved", "submitted"):
            act.status = "draft"
            d["status"] = "draft"
            d["reviewNote"] = "Quantity updated via CSV import after submission/approval — re-submission required."
        act.data = d
        act.version += 1
        act.updated_by = user.name
        act.updated_at = utcnow()
        committed.append({"line": idx, "id": act_id, "qty": qty_val, "unit": unit})

    if committed:
        db.add(AuditLog(
            actor_email=user.email,
            actor_name=user.name,
            fa_no=None,
            action="CSV_COMMITTED",
            target=f"{len(committed)} rows",
            detail=f"Committed {len(committed)} valid rows into {body.field}; rejected {len(rejected)}.",
        ))
        db.commit()
    return {"committed": committed, "rejected": rejected}
