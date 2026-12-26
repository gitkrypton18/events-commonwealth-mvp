"""Operational engine driven directly by the Excel workbook:
- `excel_register.json` (553 FA × GHG Category rows: 324 booked + 229 Shared dedupe links)
- `excel_categories.json` (23 GHG Protocol categories: description, dataToCollect, unit, factorSource)

Turns the Matrix/Register/Categories from passive reference sheets into live,
double-counting-safe Activity data-request plans in SQLite for ALL 40 Functional Areas.
"""
import json
from functools import lru_cache
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..db import Activity, AuditLog, User, get_db, utcnow
from ..security import assert_can_write_fa, get_current_user

router = APIRouter(prefix="/v1/register", tags=["register-engine"])

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

# Explicit crosswalk separating GHG Protocol Category Codes (23) from IOC Table 7 Categories (29)
GHG_TO_IOC_CROSSWALK = {
    "1.1": "1.5",   # Stationary combustion -> Venue / Event Energy
    "1.2": "1.15",  # Mobile combustion -> Organizer / Games Fleet
    "1.3": "1.19",  # Process emissions -> Other / Process ops
    "1.4": "1.5",   # Fugitive emissions -> Venue / HVAC / Cold-chain
    "2.1": "1.5",   # Purchased electricity -> Venue / Event Energy
    "2.2": "1.5",   # Purchased steam -> Venue Energy
    "2.3": "1.5",   # Purchased heating -> Venue Energy
    "2.4": "1.5",   # Purchased cooling -> Venue Energy
    "3.1": "1.19",  # Cat 1 Purchased goods & services (refined by FA below)
    "3.2": "2.1",   # Cat 2 Capital goods -> Permanent Infra / Assets
    "3.3": "1.5",   # Cat 3 Fuel- & energy-related (WTT/T&D)
    "3.4": "1.2",   # Cat 4 Upstream freight -> Logistics
    "3.5": "1.13",  # Cat 5 Waste generated in operations
    "3.6": "1.17",  # Cat 6 Business travel / OC-funded stays
    "3.7": "1.16",  # Cat 7 Employee commuting
    "3.8": "1.1",   # Cat 8 Upstream leased assets
    "3.9": "3.2",   # Cat 9 Downstream/spectator travel
    "3.10": "1.19", # Cat 10 Processing of sold products
    "3.11": "3.7",  # Cat 11 Use of sold products
    "3.12": "1.9",  # Cat 12 End-of-life of sold products
    "3.13": "3.5",  # Cat 13 Downstream leased assets
    "3.14": "1.9",  # Cat 14 Franchises / licensees
    "3.15": "3.7",  # Cat 15 Investments
}


@lru_cache(maxsize=1)
def _load_register() -> list[dict]:
    path = DATA_DIR / "excel_register.json"
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def _load_categories() -> dict[str, dict]:
    path = DATA_DIR / "excel_categories.json"
    if not path.exists():
        return {}
    rows = json.loads(path.read_text(encoding="utf-8"))
    return {r["code"]: r for r in rows}


def _default_unit(raw_unit: str) -> str:
    return raw_unit.split(",")[0].strip() if raw_unit else "units"


@router.get("/categories")
def get_excel_categories(user: User = Depends(get_current_user)):
    cats = list(_load_categories().values())
    return {"count": len(cats), "categories": cats}


@router.get("/fa/{fa_no}/summary")
def get_fa_register_summary(fa_no: int, user: User = Depends(get_current_user)):
    if fa_no < 1 or fa_no > 40:
        raise HTTPException(status_code=422, detail="fa_no must be between 1 and 40.")
    rows = [r for r in _load_register() if int(r.get("faNo", 0)) == fa_no]
    booked = [r for r in rows if r.get("rating") in ("High", "Medium", "Low")]
    shared = [r for r in rows if r.get("rating") == "Shared"]
    return {
        "faNo": fa_no,
        "faName": rows[0]["faName"] if rows else f"FA {fa_no:02d}",
        "totalRows": len(rows),
        "bookedCount": len(booked),
        "sharedCount": len(shared),
        "highCount": sum(1 for r in booked if r.get("rating") == "High"),
        "mediumCount": sum(1 for r in booked if r.get("rating") == "Medium"),
        "lowCount": sum(1 for r in booked if r.get("rating") == "Low"),
        "booked": booked,
        "shared": shared,
    }


class GeneratePlanRequest(BaseModel):
    includeShared: bool = False
    onlyHighMedium: bool = False


@router.post("/fa/{fa_no}/generate-plan", status_code=status.HTTP_201_CREATED)
def generate_fa_plan_from_register(
    fa_no: int,
    body: GeneratePlanRequest = GeneratePlanRequest(),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Idempotently generate live Tool 1 Activity rows for ANY of the 40 FAs
    directly from the Excel Register + Categories sheets.
    Automatically marks `Shared` rows as `isSharedReference=True` pointing to
    `bookedUnderFaNo` so Tool 2 CANNOT double-count them.
    """
    if fa_no < 1 or fa_no > 40:
        raise HTTPException(status_code=422, detail="fa_no must be between 1 and 40.")
    assert_can_write_fa(user, fa_no)

    cats = _load_categories()
    reg_rows = [r for r in _load_register() if int(r.get("faNo", 0)) == fa_no]
    if not reg_rows:
        raise HTTPException(status_code=404, detail=f"No register rows found for FA {fa_no:02d}.")

    existing_ids = {row[0] for row in db.query(Activity.id).filter(Activity.fa_no == fa_no).all()}
    created = []
    skipped = 0

    for r in reg_rows:
        rating = r.get("rating", "Low")
        is_shared = rating == "Shared"
        if is_shared and not body.includeShared:
            continue
        if not is_shared and body.onlyHighMedium and rating == "Low":
            continue

        cat_code = r.get("categoryCode", "")
        act_id = f"REG-FA{fa_no:02d}-{cat_code}"
        if act_id in existing_ids:
            skipped += 1
            continue

        cat_meta = cats.get(cat_code, {})
        booked_fa = r.get("bookedUnderFaNo")
        booked_name = r.get("bookedUnder") or ""
        unit = _default_unit(r.get("unit") or cat_meta.get("unit", "units"))
        scope = r.get("scope", "Scope 3")
        fa_name = r.get("faName", f"FA {fa_no:02d}")
        source_text = r.get("emissionSource", "")

        ioc_cat = GHG_TO_IOC_CROSSWALK.get(cat_code, "1.19")
        if cat_code == "3.1" and fa_no == 8:
            ioc_cat = "1.10"  # Catering food procurement
        elif cat_code == "3.1" and fa_no == 6:
            ioc_cat = "1.4"   # Brand / signage
        elif cat_code == "3.1" and fa_no == 33:
            ioc_cat = "1.6"   # Sport equipment
        elif cat_code == "3.1" and fa_no == 40:
            ioc_cat = "1.8"   # Uniforms & kits

        data_obj = {
            "id": act_id,
            "faNo": fa_no,
            "faName": fa_name,
            "activityName": f"[{cat_code}] {r.get('category', 'Activity')}".strip(),
            "description": source_text,
            "iocCategoryId": ioc_cat,
            "iocCategoryName": f"IOC {ioc_cat}",
            "ghgCategoryCode": cat_code,
            "ghgCategoryName": r.get("category", ""),
            "excelRating": rating,
            "scope": scope,
            "boundaryDecision": "excluded" if is_shared else "unresolved",
            "boundaryRationale": (
                f"SHARED — Booked under FA {int(booked_fa):02d} ({booked_name}) to prevent double counting (Excel Read me rule)."
                if is_shared and booked_fa
                else f"Generated from Excel Register ({rating} materiality). Validate operational control & boundary with FA lead."
            ),
            "attributionSharePct": 0 if is_shared else 100,
            "ownerName": user.name,
            "sourceOwner": booked_name if is_shared else fa_name,
            "emissionSource": source_text[:200],
            "sourceStream": cat_meta.get("dataToCollect") or r.get("activityData") or r.get("category", ""),
            "unit": unit,
            "measurementMethod": "Invoice",
            "referenceQty": 0,
            "actualQty": None,
            "demoFactorKgPerUnit": 0,
            "factorLabel": f"Pending approved factor ({cat_meta.get('factorSource', 'Select in Tool 2C')})",
            "dataQuality": "Low",
            "status": "draft",
            "isSharedReference": is_shared,
            "canonicalSourceRef": f"FA {int(booked_fa):02d} — {booked_name}" if is_shared and booked_fa else "",
            "materialityScore": 15 if rating == "High" else 9 if rating == "Medium" else 4,
            "version": 1,
        }

        db.add(Activity(
            id=act_id,
            fa_no=fa_no,
            scope=scope,
            boundary_decision=data_obj["boundaryDecision"],
            status="draft",
            owner_name=user.name,
            data=data_obj,
            version=1,
            updated_by=user.name,
            updated_at=utcnow(),
        ))
        created.append(act_id)

    if created:
        db.add(AuditLog(
            actor_email=user.email,
            actor_name=user.name,
            fa_no=fa_no,
            action="REGISTER_PLAN_GENERATED",
            target=f"FA {fa_no:02d}",
            detail=f"Created {len(created)} activities from Excel Register (includeShared={body.includeShared}, skipped={skipped}).",
        ))
        db.commit()

    return {
        "faNo": fa_no,
        "createdCount": len(created),
        "skippedCount": skipped,
        "createdIds": created,
    }
