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

# Item 8: Administrative FAs eligible to be flagged as Non-Emitting / Administrative in Tool 1
ADMIN_NON_EMITTING_FAS = {
    2: "Accreditation",
    12: "CGA Relations",
    13: "Communications",
    14: "Coordination/Government Relations",
    15: "Data Protection/Cyber Security",
    16: "Digital & Content",
    17: "Finance/Accounts",
    20: "Legacy",
    21: "Legal",
    28: "Protocol",
    29: "Risk",
}

# Item 1: Plain-English Operational Activity -> Automatic Background Mapping to 29 IOC Categories + Scope 1/2/3
def auto_map_activity(activity_name: str, description: str = "", fa_no: int = 0, source_text: str = "") -> dict:
    txt = f"{activity_name} {description} {source_text}".lower()
    if any(k in txt for k in ("lpg", "cooking gas", "boiler", "natural gas", "png", "cng stove")):
        return {"iocCategoryId": "1.10" if fa_no == 8 else "1.5", "iocCategoryName": "IOC 1.10 — Catering & Food" if fa_no == 8 else "IOC 1.5 — Venue Energy", "scope": "Scope 1", "ghgCategoryCode": "1.1"}
    if any(k in txt for k in ("diesel", "generator", "dg set", "genset", "petrol", "fuel")):
        return {"iocCategoryId": "1.5", "iocCategoryName": "IOC 1.5 — Venue Energy", "scope": "Scope 1", "ghgCategoryCode": "1.1"}
    if any(k in txt for k in ("refrigerant", "hfc", "r32", "r410", "chiller", "cold room", "ac leak")):
        return {"iocCategoryId": "1.5", "iocCategoryName": "IOC 1.5 — Venue Energy / Cooling", "scope": "Scope 1", "ghgCategoryCode": "1.4"}
    if any(k in txt for k in ("electricity", "grid power", "kwh", "solar", "tariff", "power meter")):
        return {"iocCategoryId": "1.5", "iocCategoryName": "IOC 1.5 — Venue / Event Energy", "scope": "Scope 2", "ghgCategoryCode": "2.1"}
    if any(k in txt for k in ("spectator", "audience travel", "fan travel", "ticket holder")):
        return {"iocCategoryId": "3.2", "iocCategoryName": "IOC 3.2 — Spectator Travel", "scope": "Scope 3", "ghgCategoryCode": "3.9"}
    if any(k in txt for k in ("food", "meal", "catering", "ingredient", "kitchen")):
        return {"iocCategoryId": "1.10", "iocCategoryName": "IOC 1.10 — Catering & Food", "scope": "Scope 3", "ghgCategoryCode": "3.1"}
    if any(k in txt for k in ("waste", "landfill", "compost", "recycl", "weighbridge", "sewage")):
        return {"iocCategoryId": "1.13", "iocCategoryName": "IOC 1.13 — Waste Management", "scope": "Scope 3", "ghgCategoryCode": "3.5"}
    if any(k in txt for k in ("hotel", "accommodation", "room night", "guest-night", "hostel")):
        return {"iocCategoryId": "1.17" if fa_no != 31 else "3.4", "iocCategoryName": "IOC 1.17 — Accommodation" if fa_no != 31 else "IOC 3.4 — Spectator Stays", "scope": "Scope 3", "ghgCategoryCode": "3.6"}
    if any(k in txt for k in ("freight", "cargo", "haulage", "logistics", "truck", "shipping")):
        return {"iocCategoryId": "1.2", "iocCategoryName": "IOC 1.2 — Logistics & Freight", "scope": "Scope 3", "ghgCategoryCode": "3.4"}
    if any(k in txt for k in ("commute", "staff travel", "employee shuttle", "workforce shuttle")):
        return {"iocCategoryId": "1.16", "iocCategoryName": "IOC 1.16 — Workforce Commute", "scope": "Scope 3", "ghgCategoryCode": "3.7"}
    if any(k in txt for k in ("shuttle", "bus", "fleet", "ev ", "vehicle", "car", "transport")):
        return {"iocCategoryId": "1.15", "iocCategoryName": "IOC 1.15 — Games Fleet", "scope": "Scope 3", "ghgCategoryCode": "1.2"}
    if any(k in txt for k in ("overlay", "grandstand", "tent", "marquee", "temporary")):
        return {"iocCategoryId": "1.3", "iocCategoryName": "IOC 1.3 — Temporary Overlay", "scope": "Scope 3", "ghgCategoryCode": "3.8"}
    if any(k in txt for k in ("signage", "branding", "banner", "print", "look")):
        return {"iocCategoryId": "1.4", "iocCategoryName": "IOC 1.4 — Brand, Image & Look", "scope": "Scope 3", "ghgCategoryCode": "3.1"}
    if any(k in txt for k in ("uniform", "kit", "apparel", "lanyard", "clothing")):
        return {"iocCategoryId": "1.8", "iocCategoryName": "IOC 1.8 — Uniforms & Kits", "scope": "Scope 3", "ghgCategoryCode": "3.1"}
    if any(k in txt for k in ("broadcast", "av ", "audio", "video", "camera", "it ", "laptop", "cloud", "server")):
        return {"iocCategoryId": "1.7", "iocCategoryName": "IOC 1.7 — Technology & Broadcast", "scope": "Scope 3", "ghgCategoryCode": "3.1"}
    if any(k in txt for k in ("construction", "concrete", "steel", "stadium upgrade", "venue upgrade", "village")):
        return {"iocCategoryId": "2.1", "iocCategoryName": "IOC 2.1 — Permanent Infrastructure", "scope": "Scope 3", "ghgCategoryCode": "3.2"}
    if any(k in txt for k in ("merch", "souvenir", "packaging", "licens")):
        return {"iocCategoryId": "1.9", "iocCategoryName": "IOC 1.9 — Merchandising & Packaging", "scope": "Scope 3", "ghgCategoryCode": "3.12"}
    if any(k in txt for k in ("baton", "relay")):
        return {"iocCategoryId": "1.12", "iocCategoryName": "IOC 1.12 — King's Baton Relay", "scope": "Scope 3", "ghgCategoryCode": "3.6"}
    # Default fallback by FA number
    fa_defaults = {
        1: ("1.17", "Scope 3", "3.6"),
        6: ("1.4", "Scope 3", "3.1"),
        8: ("1.10", "Scope 3", "3.1"),
        11: ("1.13", "Scope 3", "3.5"),
        22: ("1.2", "Scope 3", "3.4"),
        25: ("1.1", "Scope 2", "2.1"),
        31: ("3.2", "Scope 3", "3.9"),
        33: ("1.6", "Scope 3", "3.1"),
        38: ("1.15", "Scope 3", "1.2"),
        39: ("2.1", "Scope 3", "3.2"),
        40: ("1.8", "Scope 3", "3.1"),
    }
    ioc, sc, ghg = fa_defaults.get(fa_no, ("1.19", "Scope 3", "3.1"))
    return {"iocCategoryId": ioc, "iocCategoryName": f"IOC {ioc}", "scope": sc, "ghgCategoryCode": ghg}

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

        # Item 8: Native 29 IOC category mapping + Consolidate spectator travel (3.9) under canonical FA 31
        ioc_cat = GHG_TO_IOC_CROSSWALK.get(cat_code, "1.19")
        is_spectator_consolidated = False
        if cat_code == "3.9" and fa_no in (36, 37, 38):
            is_shared = True
            is_spectator_consolidated = True
            booked_fa = 31
            booked_name = "Spectator Services (Consolidated)"
            ioc_cat = "3.2"
        elif cat_code == "3.9" and fa_no == 31:
            ioc_cat = "3.2"
        elif cat_code == "3.1" and fa_no == 8:
            ioc_cat = "1.10"  # Catering food procurement
        elif cat_code == "3.1" and fa_no == 6:
            ioc_cat = "1.4"   # Brand / signage
        elif cat_code == "3.1" and fa_no == 33:
            ioc_cat = "1.6"   # Sport equipment
        elif cat_code == "3.1" and fa_no == 40:
            ioc_cat = "1.8"   # Uniforms & kits

        plain_name = (
            f"Spectator Travel (Consolidated under FA 31)"
            if is_spectator_consolidated
            else (source_text[:72].strip() if source_text else f"{fa_name} — {r.get('category', 'Operational Activity')}")
        )

        data_obj = {
            "id": act_id,
            "faNo": fa_no,
            "faName": fa_name,
            "activityName": plain_name,
            "description": source_text,
            "iocCategoryId": ioc_cat,
            "iocCategoryName": f"IOC {ioc_cat}",
            "ghgCategoryCode": cat_code,
            "ghgCategoryName": r.get("category", ""),
            "excelRating": rating,
            "isDraftSuggestion": True,
            "suggestionStatus": "Draft Suggestion",
            "isAdminNonEmittingCandidate": fa_no in ADMIN_NON_EMITTING_FAS,
            "scope": scope,
            "boundaryDecision": "excluded" if is_shared else "unresolved",
            "boundaryRationale": (
                f"CONSOLIDATED — Spectator travel booked canonically under FA 31 (Spectator Services, IOC 3.2) to prevent double-counting."
                if is_spectator_consolidated
                else (
                    f"SHARED — Booked under FA {int(booked_fa):02d} ({booked_name}) to prevent double counting."
                    if is_shared and booked_fa
                    else f"Draft Suggestion ({rating} significance). Confirm Gate 1 & Gate 2 inline before advancing."
                )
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
            "factorLabel": "Pending approved CEA / DEFRA / EEIO factor",
            "dataQuality": "Low",
            "status": "draft",
            "isSharedReference": is_shared,
            "canonicalSourceRef": f"FA {int(booked_fa):02d} — {booked_name}" if is_shared and booked_fa else "",
            "materialityScore": 15 if rating == "High" else 9 if rating == "Medium" else 4,
            "screening": {
                "inGamesScope": None if not is_shared else False,
                "generatesEmissions": None if not is_shared else False,
                "isNonEmitting": False,
                "nonEmittingJustification": (
                    "Consolidated under FA 31 (Spectator Services) to avoid double counting."
                    if is_spectator_consolidated else ""
                ),
            },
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


class NonEmittingRequest(BaseModel):
    justification: str = "Purely administrative Functional Area with no material direct or indirect Games emissions."


@router.post("/fa/{fa_no}/mark-non-emitting")
def mark_fa_non_emitting(
    fa_no: int,
    body: NonEmittingRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Item 8: Flag an administrative Functional Area's activities as Non-Emitting / Administrative."""
    if fa_no < 1 or fa_no > 40:
        raise HTTPException(status_code=422, detail="fa_no must be between 1 and 40.")
    assert_can_write_fa(user, fa_no)
    just = body.justification.strip()
    if len(just) < 10:
        raise HTTPException(status_code=422, detail="Provide a one-line justification (>=10 chars).")

    acts = db.query(Activity).filter(Activity.fa_no == fa_no).all()
    updated = 0
    for act in acts:
        if act.status in ("fa_approved", "verified"):
            continue
        d = dict(act.data or {})
        d["boundaryDecision"] = "excluded"
        d["exclusionReason"] = just
        d["attributionSharePct"] = 0
        d["screening"] = {
            "inGamesScope": True,
            "generatesEmissions": False,
            "isNonEmitting": True,
            "nonEmittingJustification": just,
        }
        d["suggestionStatus"] = "Confirmed Non-Emitting"
        act.boundary_decision = "excluded"
        act.data = d
        act.version += 1
        act.updated_by = user.name
        act.updated_at = utcnow()
        updated += 1
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=fa_no,
        action="FA_FLAGGED_NON_EMITTING",
        target=f"FA {fa_no:02d}",
        detail=f"{updated} activities flagged Non-Emitting: {just}",
    ))
    db.commit()
    return {"faNo": fa_no, "updatedCount": updated, "justification": just}


@router.get("/admin-non-emitting-candidates")
def list_admin_non_emitting_candidates(user: User = Depends(get_current_user)):
    return {
        "candidates": [
            {"faNo": k, "faName": v} for k, v in sorted(ADMIN_NON_EMITTING_FAS.items())
        ]
    }
