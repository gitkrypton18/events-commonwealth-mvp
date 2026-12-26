"""Idempotent database seeder + repo-root Excel credentials generator."""
import json
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from .config import REPO_ROOT
from .db import (
    AbatementConfig,
    Activity,
    AssetReuseRecord,
    AuditLog,
    CategoryChecklist,
    CreditRegistryEntry,
    EmissionFactor,
    EventMeta,
    EvidenceFile,
    ProcurementBid,
    RegisterDecision,
    Scenario,
    SessionLocal,
    Tool1EmissionSource,
    Tool1MeteringMethod,
    Tool1SourceStream,
    User,
    init_db,
    utcnow,
)
from .security import hash_password

EXCEL_OUT = REPO_ROOT / "Amdavad_2030_Demo_Logins.xlsx"
SEED_JSON = Path(__file__).resolve().parent / "seed_data.json"

# Local demo accounts (Argon2 hashed in DB; plaintext saved ONLY in local root xlsx for QA/demo)
DEMO_ACCOUNTS = [
    {
        "id": "u-admin",
        "name": "M. Thennarasan (Demo Admin)",
        "designation": "CEO / Sustainability Admin, Amdavad 2030 OC",
        "authority_scope": "ALL 40 FAs (Full System Control)",
        "role": "admin",
        "role_label": "Sustainability Admin",
        "assigned_fa_nos": [],
        "email": "admin@amdavad2030.local",
        "password": "EwAdmin@2030!",
        "initials": "SA",
        "can_write": "Yes (All FAs)",
        "can_approve": "Yes (+ Freeze Baseline)",
        "notes": "Master config, 29-category checklist, all Tool 1-5 actions",
    },
    {
        "id": "u-reviewer",
        "name": "Rudri Purohit (External Verifier)",
        "designation": "External ISO 14064-3 Lead Verifier",
        "authority_scope": "ALL 40 FAs (External Audit Queue — FA-Approved Only)",
        "role": "reviewer",
        "role_label": "External ISO 14064-3 Verifier",
        "assigned_fa_nos": [],
        "email": "reviewer@amdavad2030.local",
        "password": "EwReview@2030!",
        "initials": "EV",
        "can_write": "Verify Only",
        "can_approve": "External Verification",
        "notes": "Sees ONLY FA-approved locked records in external audit queue",
    },
    {
        "id": "u-leadership",
        "name": "AMC & OC Leadership",
        "designation": "DYMC / Executive Board Observer",
        "authority_scope": "ALL 40 FAs (Read-Only)",
        "role": "leadership",
        "role_label": "Leadership",
        "assigned_fa_nos": [],
        "email": "leadership@amdavad2030.local",
        "password": "EwLeader@2030!",
        "initials": "LD",
        "can_write": "No (Read-Only)",
        "can_approve": "No",
        "notes": "Executive KPIs, benchmarks, CRCAP alignment & draft exports",
    },
    {
        "id": "u-office",
        "name": "Office Admin Lead",
        "designation": "Manager, Office Administration (FA 25)",
        "authority_scope": "FA 25 Only — Office Administration",
        "role": "fa_owner",
        "role_label": "FA Data Owner",
        "assigned_fa_nos": [25],
        "email": "office@amdavad2030.local",
        "password": "EwOffice@2030!",
        "initials": "OA",
        "can_write": "Yes (FA 25 Only)",
        "can_approve": "No",
        "notes": "HQ shared meter (40%), DG set, commute, excluded tenant",
    },
    {
        "id": "u-catering",
        "name": "Catering Lead",
        "designation": "Manager, Catering Operations (FA 08)",
        "authority_scope": "FA 08 Only — Catering",
        "role": "fa_owner",
        "role_label": "FA Data Owner",
        "assigned_fa_nos": [8],
        "email": "catering@amdavad2030.local",
        "password": "EwCatering@2030!",
        "initials": "CT",
        "can_write": "Yes (FA 08 Only)",
        "can_approve": "No",
        "notes": "Food, LPG, microwave, fridge, refrigerant (465.0 kg demo)",
    },
    {
        "id": "u-accomm",
        "name": "Accommodation Lead",
        "designation": "Manager, Accommodation & Hotels (FA 01)",
        "authority_scope": "FA 01 Only — Accommodation",
        "role": "fa_owner",
        "role_label": "FA Data Owner",
        "assigned_fa_nos": [1],
        "email": "accommodation@amdavad2030.local",
        "password": "EwAccomm@2030!",
        "initials": "AC",
        "can_write": "Yes (FA 01 Only)",
        "can_approve": "No",
        "notes": "Hotel block stays, unresolved hostel meter, pool car dedupe",
    },
    {
        "id": "u-partner",
        "name": "Gujarat Event Services (Partner)",
        "designation": "Authorized Multi-Service Delivery Partner",
        "authority_scope": "FA 08, FA 11 & FA 22 (3 Service Tabs)",
        "role": "partner_multi",
        "role_label": "Delivery Partner (3 Tabs)",
        "assigned_fa_nos": [8, 11, 22],
        "email": "partner@amdavad2030.local",
        "password": "EwPartner@2030!",
        "initials": "GP",
        "can_write": "Yes (FA 08/11/22)",
        "can_approve": "No",
        "notes": "Single login, 3 isolated tabs: Catering, Waste & Freight",
    },
    {
        "id": "u-venue",
        "name": "Venue Development Lead",
        "designation": "Head, Venue Development & Ops (FA 39)",
        "authority_scope": "FA 39 Only — Venue Dev & Ops",
        "role": "fa_owner",
        "role_label": "FA Data Owner",
        "assigned_fa_nos": [39],
        "email": "venue@amdavad2030.local",
        "password": "EwVenue@2030!",
        "initials": "VD",
        "can_write": "Yes (FA 39 Only)",
        "can_approve": "No",
        "notes": "Competition venue grid power & Table 30 upgrade BOQ",
    },
    {
        "id": "u-transport",
        "name": "Transportation Lead",
        "designation": "Head, Fleet & Mobility (FA 38)",
        "authority_scope": "FA 38 Only — Transportation",
        "role": "fa_owner",
        "role_label": "FA Data Owner",
        "assigned_fa_nos": [38],
        "email": "transport@amdavad2030.local",
        "password": "EwTransit@2030!",
        "initials": "TR",
        "can_write": "Yes (FA 38 Only)",
        "can_approve": "No",
        "notes": "Canonical EV/CNG/ICE fleet owner (FA 01 pool cars point here)",
    },
]


def write_excel_logins() -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = "Demo Logins"

    # EnviroWealth brand styling
    header_fill = PatternFill("solid", fgColor="0F3D2E")
    sub_fill = PatternFill("solid", fgColor="D9F0DC")
    zebra_fill = PatternFill("solid", fgColor="F8FBF6")
    thin = Side(style="thin", color="DCE9E0")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    ws.merge_cells("A1:J1")
    title = ws["A1"]
    title.value = "Amdavad 2030 Event Sustainability & Carbon OS — Local Demo Login Directory"
    title.font = Font(name="Calibri", size=14, bold=True, color="FFFFFF")
    title.fill = header_fill
    title.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[1].height = 30

    ws.merge_cells("A2:J2")
    note = ws["A2"]
    note.value = (
        "LOCAL DEMO / QA ONLY — All passwords are Argon2-hashed in backend/amdavad2030.db. "
        "Do NOT reuse these credentials in production. Backend URL: http://127.0.0.1:8000 | Frontend URL: http://localhost:5173"
    )
    note.font = Font(name="Calibri", size=10, italic=True, color="0F3D2E")
    note.fill = sub_fill
    note.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[2].height = 22

    headers = [
        "Sr.",
        "Employee / Entity Name",
        "Designation",
        "Authority / FA Scope",
        "Role",
        "Login ID (Email)",
        "Password (Demo)",
        "Can Write?",
        "Can Approve / Freeze?",
        "Notes",
    ]
    ws.row_dimensions[3].height = 24
    for col_idx, h in enumerate(headers, 1):
        c = ws.cell(row=3, column=col_idx, value=h)
        c.font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="22A652")
        c.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
        c.border = border

    for i, acc in enumerate(DEMO_ACCOUNTS, 1):
        r = 3 + i
        vals = [
            i,
            acc["name"],
            acc["designation"],
            acc["authority_scope"],
            acc["role_label"],
            acc["email"],
            acc["password"],
            acc["can_write"],
            acc["can_approve"],
            acc["notes"],
        ]
        ws.row_dimensions[r].height = 22
        for col_idx, val in enumerate(vals, 1):
            c = ws.cell(row=r, column=col_idx, value=val)
            c.font = Font(name="Calibri", size=10, bold=(col_idx in (6, 7)), color="102A2A")
            if i % 2 == 0:
                c.fill = zebra_fill
            c.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
            c.border = border

    widths = [5, 29, 34, 30, 22, 27, 20, 17, 21, 40]
    for col_idx, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(col_idx)].width = w
    ws.freeze_panes = "A4"

    try:
        wb.save(EXCEL_OUT)
        print(f"Wrote Excel credentials sheet -> {EXCEL_OUT}")
    except PermissionError:
        print(f"Skipped overwriting Excel sheet (currently open/locked): {EXCEL_OUT}")


IOC_CHECKLIST_SEED = [
    ("1.1", "Mapped", "OC", "Office Administration", "Canonical source once — no double count"),
    ("1.2", "In Scoping", "Delivery Partner", "Logistics", "Dedupe supplier-managed inbound deliveries"),
    ("1.3", "Mapped", "Shared", "Venue Development & Operations", "Hire-over-buy; IOC Table 30 overlay rule"),
    ("1.4", "In Scoping", "Delivery Partner", "Brand, Image & Look", "Track recycled content % & reuse"),
    ("1.5", "Mapped", "OC", "Venue Development & Operations", "Parent-child meter dedupe check"),
    ("1.6", "In Scoping", "Delivery Partner", "Sport", "Hire vs purchase allocation"),
    ("1.7", "In Scoping", "Delivery Partner", "Technology", "Devices & allocated cloud compute"),
    ("1.8", "In Scoping", "Delivery Partner", "Workforce & Volunteers", "Track unit count & reuse"),
    ("1.9", "Not Started", "Delivery Partner", "Merchandising & Licensing", "Packaging deduped vs FA 22"),
    ("1.10", "Mapped", "Shared", "Catering", "Ingredient-only factor (exclude LPG/power)"),
    ("1.11", "In Scoping", "Shared", "Ceremonies", "Route energy once to venue/show meter"),
    ("1.12", "In Scoping", "OC", "King’s Baton Relay", "Separate relay ops vs spectator travel (3.3)"),
    ("1.13", "In Scoping", "Delivery Partner", "Cleaning & Waste Management", "Weighbridge tonnes by treatment route"),
    ("1.14", "Not Started", "Delivery Partner", "Security", "Aggregate resources only; no sensitive data"),
    ("1.15", "Mapped", "OC", "Transportation", "Canonical fleet owner (FA 01 links here)"),
    ("1.16", "In Scoping", "Shared", "Workforce / Transport", "Dedupe staff across multiple FAs"),
    ("1.17", "Mapped", "Delivery Partner", "Accommodation", "Guest-nights (dedupe vs metered hotel kWh)"),
    ("1.18", "In Scoping", "Shared", "City Operations & Live Sites", "Separate normal city baseline"),
    ("1.19", "Not Started", "OC", "Assigned FA owner", "Document rationale — no unexplained 'Others'"),
    ("2.1", "Mapped", "Shared", "Venue Development & Operations", "Apply IOC Table 30 upgrade/new rule"),
    ("2.2", "In Scoping", "Shared", "Games Village / Venue Dev", "Apply legacy apportionment % if shared"),
    ("2.3", "Not Started", "Not Owned", "Government / Transport", "Exclude only w/ 3 pre-election gates"),
    ("3.1", "Not Started", "Not Owned", "CGA Relations / Workforce", "Associated clothing where approved"),
    ("3.2", "In Scoping", "Not Owned", "Spectator Services (Consolidated)", "Canonical FA 31 owner; Ticketing consolidated"),
    ("3.3", "Not Started", "Not Owned", "King’s Baton Relay", "Local audience travel only"),
    ("3.4", "In Scoping", "Not Owned", "Accommodation / Spectator Services", "Spectator stays separate from 1.17"),
    ("3.5", "Not Started", "Not Owned", "CGA / Sponsorship", "Partner hospitality spaces as approved"),
    ("3.6", "In Scoping", "Not Owned", "City Operations / AMC liaison", "Incremental Games uplift only"),
    ("3.7", "Not Started", "Not Owned", "Assigned FA", "Document materiality & approval"),
]

# Item 10: Legacy EF-DEMO -> Approved India CEA Grid + DEFRA / EEIO Factor Library
LEGACY_FACTOR_MAP = {
    "EF-DEMO-FOOD-01": "EF-DEFRA-FOOD-01",
    "EF-DEMO-LPG-01": "EF-DEFRA-LPG-01",
    "EF-DEMO-GRID-01": "EF-CEA-GRID-2024",
    "EF-DEMO-GRID-MKT": "EF-CEA-RE-MKT",
    "EF-DEMO-REF-01": "EF-DEFRA-REF-HFC",
    "EF-DEMO-DSL-01": "EF-DEFRA-DSL-01",
    "EF-DEMO-COM-01": "EF-DEFRA-COM-01",
    "EF-DEMO-HTL-01": "EF-DEFRA-HTL-01",
    "EF-DEMO-WST-01": "EF-DEFRA-WST-01",
    "EF-DEMO-FRT-01": "EF-DEFRA-FRT-01",
    "EF-DEMO-SPEND-01": "EF-EEIO-GEN-01",
    "EF-DEMO-MAT-11": "EF-DEFRA-MAT-11",
    "EF-DEMO-MAT-18": "EF-DEFRA-MAT-18",
    "EF-DEMO-MAT-19": "EF-DEFRA-MAT-19",
    "EF-DEMO-MAT-22": "EF-DEFRA-MAT-22",
    "EF-DEMO-MAT-45": "EF-DEFRA-MAT-45",
    "EF-DEMO-FLEET-16": "EF-DEFRA-FLEET-16",
    "EF-DEMO-FLEET-18": "EF-DEFRA-FLEET-18",
    "EF-DEMO-FLEET-21": "EF-DEFRA-FLEET-21",
    "EF-DEMO-TRV-04": "EF-DEFRA-TRV-04",
    "EF-DEMO-TRV-08": "EF-DEFRA-TRV-08",
    "EF-DEMO-TRV-15": "EF-DEFRA-TRV-15",
    "EF-DEMO-INF-420": "EF-DEFRA-INF-420",
    "EF-DEMO-INF-450": "EF-DEFRA-INF-450",
    "EF-DEMO-EQP-62": "EF-DEFRA-EQP-62",
    "EF-DEMO-EQP-18": "EF-DEFRA-EQP-18",
    "EF-DEMO-EQP-22": "EF-DEFRA-EQP-22",
    "EF-DEMO-EQP-45": "EF-DEFRA-EQP-45",
    "EF-DEMO-EQP-140": "EF-DEFRA-EQP-140",
}


def seed_all() -> None:
    init_db()
    db = SessionLocal()
    try:
        # 1. Users (idempotent by id)
        created_users = 0
        for acc in DEMO_ACCOUNTS:
            existing = db.query(User).filter(User.id == acc["id"]).first()
            if not existing:
                db.add(User(
                    id=acc["id"],
                    email=acc["email"].lower(),
                    name=acc["name"],
                    designation=acc["designation"],
                    authority_scope=acc["authority_scope"],
                    role=acc["role"],
                    role_label=acc["role_label"],
                    assigned_fa_nos=acc["assigned_fa_nos"],
                    initials=acc["initials"],
                    password_hash=hash_password(acc["password"]),
                    is_active=True,
                ))
                created_users += 1

        # 2. Seed event state from shared JSON if present
        if SEED_JSON.exists():
            seed_data = json.loads(SEED_JSON.read_text(encoding="utf-8"))
            if not db.query(EventMeta).filter(EventMeta.id == "amdavad-2030").first():
                db.add(EventMeta(id="amdavad-2030", data=seed_data["eventMeta"], version=1, updated_at=utcnow()))

            existing_acts = {a.id for a in db.query(Activity.id).all()}
            created_acts = 0
            for rec in seed_data.get("activities", []):
                if rec["id"] in existing_acts:
                    continue
                rec_copy = dict(rec)
                evs = rec_copy.pop("evidence", [])
                db.add(Activity(
                    id=rec["id"],
                    fa_no=int(rec["faNo"]),
                    scope=rec["scope"],
                    boundary_decision=rec["boundaryDecision"],
                    status=rec["status"],
                    owner_name=rec["ownerName"],
                    data=rec_copy,
                    version=1,
                    updated_by="System Seed",
                    updated_at=utcnow(),
                ))
                db.flush()
                for ev in evs:
                    if not db.query(EvidenceFile).filter(EvidenceFile.id == ev["id"]).first():
                        db.add(EvidenceFile(
                            id=ev["id"],
                            activity_id=rec["id"],
                            label=ev["label"],
                            ev_type=ev["type"],
                            reference_no=ev.get("referenceNo", ""),
                            uploaded_by=ev.get("uploadedBy", "System Seed"),
                            uploaded_at=utcnow(),
                        ))
                created_acts += 1

            for scn in seed_data.get("scenarios", []):
                if not db.query(Scenario).filter(Scenario.id == scn["id"]).first():
                    db.add(Scenario(id=scn["id"], fa_no=int(scn["faNo"]), data=scn, created_by="System Seed"))

            for row_id, dec in seed_data.get("registerDecisions", {}).items():
                if not db.query(RegisterDecision).filter(RegisterDecision.row_id == row_id).first():
                    try:
                        fa_no = int(row_id.split("-")[0].replace("FA", ""))
                    except Exception:
                        fa_no = 0
                    db.add(RegisterDecision(
                        row_id=row_id,
                        fa_no=fa_no,
                        boundary_decision=dec["boundaryDecision"],
                        owner_name=dec["ownerName"],
                        note=dec.get("note", ""),
                        evidence_ref=dec.get("evidenceRef", ""),
                        updated_by="System Seed",
                        updated_at=utcnow(),
                    ))

            if created_acts > 0 or created_users > 0:
                db.add(AuditLog(
                    actor_email="system@amdavad2030.local",
                    actor_name="System Seed",
                    fa_no=None,
                    action="SEED_INITIALIZED",
                    target="amdavad-2030",
                    detail=f"Seeded {created_users} new users and {created_acts} new activities (20 mapped FAs).",
                ))

        # 3. Seed all 29 IOC category checklist rows (idempotent)
        existing_cats = {c.ioc_category_id for c in db.query(CategoryChecklist.ioc_category_id).all()}
        created_cats = 0
        for cid, cstatus, sphere, owner, rule in IOC_CHECKLIST_SEED:
            if cid not in existing_cats:
                db.add(CategoryChecklist(
                    ioc_category_id=cid,
                    data={
                        "iocCategoryId": cid,
                        "status": cstatus,
                        "responsibilitySphere": sphere,
                        "assignedFaOwner": owner,
                        "allocationRule": rule,
                        "updatedAt": utcnow().date().isoformat(),
                    },
                    updated_by="System Seed",
                    updated_at=utcnow(),
                ))
                created_cats += 1

        # 4. Seed Tool 3 Abatement Config (idempotent)
        if not db.query(AbatementConfig).filter(AbatementConfig.id == "amdavad-2030").first():
            db.add(AbatementConfig(
                id="amdavad-2030",
                data={
                    "baselineGamesT": 200000,
                    "creditPriceInr": 750,
                    "venueReusePct": 80,
                    "ebusFleetPct": 66,
                    "reGridPct": 85,
                    "transitPct": 70,
                    "plantForwardPct": 40,
                    "hiredOverlayPct": 96,
                },
                version=1,
                updated_by="System Seed",
                updated_at=utcnow(),
            ))

        # 5. Seed Tool 4 Procurement Bids (idempotent)
        bid_seeds = [
            ProcurementBid(
                id="BID-A",
                package_name="Catering Services RFP",
                vendor="Sabarmati Green Catering (Local MSME)",
                code_signed=True,
                price_score=82.0,
                quality_score=86.0,
                sustain_score=92.0,
                local_msme_pct=85.0,
                updated_by="System Seed",
                updated_at=utcnow(),
            ),
            ProcurementBid(
                id="BID-B",
                package_name="Catering Services RFP",
                vendor="Metro National Foods Ltd.",
                code_signed=True,
                price_score=94.0,
                quality_score=80.0,
                sustain_score=48.0,
                local_msme_pct=35.0,
                updated_by="System Seed",
                updated_at=utcnow(),
            ),
            ProcurementBid(
                id="BID-C",
                package_name="Catering Services RFP",
                vendor="Unscreened Low-Cost Supplier",
                code_signed=False,
                price_score=98.0,
                quality_score=70.0,
                sustain_score=25.0,
                local_msme_pct=20.0,
                updated_by="System Seed",
                updated_at=utcnow(),
            ),
        ]
        existing_bids = {b.id for b in db.query(ProcurementBid.id).all()}
        for b in bid_seeds:
            if b.id not in existing_bids:
                db.add(b)

        # 6. Seed Tool 4 Asset Reuse Records (idempotent)
        asset_seeds = [
            AssetReuseRecord(
                id="AST-01",
                asset_name="Modular Temporary Grandstands & Fencing",
                pathway="Hired & Returned",
                reuse_pct=96.0,
                target_note="≥ 90% (Glasgow 2026: 96%)",
                owner_name="Venue Development Lead",
                updated_by="System Seed",
                updated_at=utcnow(),
            ),
            AssetReuseRecord(
                id="AST-02",
                asset_name="Venue Branding & Signage (Recycled)",
                pathway="Resold / Upcycled",
                reuse_pct=74.0,
                target_note="≥ 75% (Glasgow 2026: 74%)",
                owner_name="Brand & Look Lead",
                updated_by="System Seed",
                updated_at=utcnow(),
            ),
            AssetReuseRecord(
                id="AST-03",
                asset_name="Catering Cold-Chain & AV Gear",
                pathway="Leased from Supplier",
                reuse_pct=88.0,
                target_note="Hire over buy",
                owner_name="Catering Lead",
                updated_by="System Seed",
                updated_at=utcnow(),
            ),
            AssetReuseRecord(
                id="AST-04",
                asset_name="Athlete Village Furnishings",
                pathway="Student Hostel Legacy",
                reuse_pct=100.0,
                target_note="Amdavad 2030 commitment",
                owner_name="Accommodation Lead",
                updated_by="System Seed",
                updated_at=utcnow(),
            ),
        ]
        existing_assets = {a.id for a in db.query(AssetReuseRecord.id).all()}
        for a in asset_seeds:
            if a.id not in existing_assets:
                db.add(a)

        # 7. Seed Tool 5 Credit / Legacy Registry (idempotent)
        reg_seeds = [
            CreditRegistryEntry(
                id="REG-JAM-2026",
                entry_type="credit_retirement",
                standard="Verra VCS (Reference)",
                project_name="100 MW Wind Farm, Jamnagar, Gujarat (Glasgow 2026 via EDF)",
                project_id="VCS-REF-JAMNAGAR",
                volume_tco2e=40907.0,
                vintage="2024–2026",
                serial_range="Publish serial numbers on Amdavad 2030 retirements",
                retirement_date="2026-08-01",
                corresponding_adjustment="Verified precedent",
                status="Precedent",
                created_by="System Seed",
                created_at=utcnow(),
            ),
            CreditRegistryEntry(
                id="REG-AMD-2030",
                entry_type="credit_retirement",
                standard="Verra / Gold Standard (2030 Slot)",
                project_name="Amdavad 2030 Residual Portfolio (High-Integrity / Removal Mix)",
                project_id="TBD-2028",
                volume_tco2e=0.0,
                vintage="2028–2030",
                serial_range="Pending retirement",
                retirement_date="",
                corresponding_adjustment="Corresponding adjustment disclosure required",
                status="Open Slot",
                created_by="System Seed",
                created_at=utcnow(),
            ),
            CreditRegistryEntry(
                id="REG-BHM-LEG",
                entry_type="nature_legacy",
                standard="Legacy Forest (Non-Offset)",
                project_name="Birmingham 2022 — 2,022-acre Legacy Forest (~35 yr sequestration via Severn Trent)",
                project_id="BHM-FOREST-2022",
                volume_tco2e=0.0,
                vintage="2022",
                serial_range="N/A — Nature legacy outside offset claim",
                retirement_date="",
                corresponding_adjustment="Not applicable (non-offset)",
                status="Precedent",
                created_by="System Seed",
                created_at=utcnow(),
            ),
            CreditRegistryEntry(
                id="REG-AMC-GCP",
                entry_type="green_credit_csr",
                standard="Green Credit Programme (CSR)",
                project_name="AMC 5 Million Trees Plantation (₹403.82 Cr proposed budget)",
                project_id="AMC-GCP-2030",
                volume_tco2e=0.0,
                vintage="2026–2030",
                serial_range="N/A — Green Credits are NOT carbon offsets",
                retirement_date="",
                corresponding_adjustment="Not applicable (non-offset)",
                status="Proposed",
                created_by="System Seed",
                created_at=utcnow(),
            ),
        ]
        existing_regs = {r.id for r in db.query(CreditRegistryEntry.id).all()}
        for r in reg_seeds:
            if r.id not in existing_regs:
                db.add(r)

        # 8. Seed DB-backed Approved India CEA Grid + DEFRA / EEIO Emission Factor Library (Item 10)
        factor_seeds = [
            ("EF-DEFRA-FOOD-01", "Purchased food (ingredient-only)", "kg", 3.0, "DEFRA 2024 Food Proxy (Ingredient-Only)", "UK / Global", "Approved"),
            ("EF-DEFRA-LPG-01", "Controlled LPG combustion", "kg", 3.0, "DEFRA 2024 Fuels — LPG (WTT excl.)", "Global / IN", "Approved"),
            ("EF-CEA-GRID-2024", "India grid electricity (Location-based)", "kWh", 0.7, "India CEA CO₂ Baseline Database v20.0 (Working Rounded)", "India (NEWNE)", "Approved"),
            ("EF-CEA-GRID-V20", "India grid electricity CO₂ (Official CEA v20)", "kWh", 0.727, "CEA CO₂ Baseline Database v20.0 (2023–24)", "India", "Approved"),
            ("EF-CEA-RE-MKT", "Renewable tariff electricity (Market · I-REC/PPA)", "kWh", 0.0, "Market-Based RE Tariff (I-REC / REC / PPA Required)", "India (Market)", "Approved"),
            ("EF-DEFRA-REF-HFC", "Refrigerant leakage (HFC blend)", "kg", 1000.0, "DEFRA / IPCC AR6 HFC Screening Factor", "Global", "Approved"),
            ("EF-DEFRA-DSL-01", "Standby Diesel Generator", "L", 2.7, "DEFRA 2024 Diesel (100% Mineral)", "Global / IN", "Approved"),
            ("EF-DEFRA-HVO-01", "HVO Biofuel (Biogenic Memo — Outside Scopes)", "L", 2.5, "DEFRA 2024 Bioenergy — HVO (Biogenic CO₂)", "Global", "Approved"),
            ("EF-DEFRA-BIODSL-01", "Biodiesel B100 (Biogenic Memo — Outside Scopes)", "L", 2.49, "DEFRA 2024 Bioenergy — Biodiesel (Biogenic CO₂)", "Global", "Approved"),
            ("EF-DEFRA-COM-01", "Employee Commute (avg mode)", "pkm", 0.05, "DEFRA 2024 Business Travel / Commute Avg", "India / Global", "Approved"),
            ("EF-DEFRA-HTL-01", "Hotel room stay (guest-night)", "guest-night", 15.0, "DEFRA 2024 Hotel Stay (India Benchmark)", "India", "Approved"),
            ("EF-DEFRA-WST-01", "Blended municipal solid waste", "t", 85.0, "DEFRA 2024 Waste Treatment Blended", "India / Global", "Approved"),
            ("EF-DEFRA-FRT-01", "Road freight haulage (HGV)", "tonne-km", 0.12, "DEFRA 2024 Freighting Goods — HGV", "Global / IN", "Approved"),
            ("EF-EEIO-GEN-01", "General procurement spend proxy (EEIO)", "INR-L", 180.0, "EEIO Spend-Based Library (2024 Base INR)", "India (CPI 2024)", "Approved"),
            ("EF-DEFRA-MAT-11", "Temporary branding / reused material", "kg", 1.1, "DEFRA 2024 Material Use (Reused/Recycled)", "Global", "Approved"),
            ("EF-DEFRA-MAT-18", "Stage / overlay material", "kg", 1.8, "DEFRA 2024 Material Use — Overlay", "Global", "Approved"),
            ("EF-DEFRA-MAT-19", "Packaging material", "kg", 1.9, "DEFRA 2024 Material Use — Packaging", "Global", "Approved"),
            ("EF-DEFRA-MAT-22", "Printed signage production", "kg", 2.2, "DEFRA 2024 Material Use — Print", "Global", "Approved"),
            ("EF-DEFRA-MAT-45", "Merchandise product", "kg", 4.5, "DEFRA 2024 Material Use — Textiles/Goods", "Global", "Approved"),
            ("EF-DEFRA-FLEET-16", "EV / hybrid games fleet", "km", 0.16, "DEFRA 2024 / CEA EV Fleet Blended", "India", "Approved"),
            ("EF-DEFRA-FLEET-18", "Airport / rail shuttle", "km", 0.18, "DEFRA 2024 Coach / Shuttle", "India", "Approved"),
            ("EF-DEFRA-FLEET-21", "Baton relay movement", "km", 0.21, "DEFRA 2024 Passenger Vehicle Avg", "Global", "Approved"),
            ("EF-DEFRA-TRV-04", "Workforce shuttle", "pkm", 0.04, "DEFRA 2024 Bus / Coach", "India", "Approved"),
            ("EF-DEFRA-TRV-08", "Spectator regional travel", "pkm", 0.08, "DEFRA 2024 Regional Rail / Bus Mix", "India", "Approved"),
            ("EF-DEFRA-TRV-15", "Inbound Games Family journeys", "pkm", 0.15, "DEFRA 2024 Short/Long-Haul Air Blended", "Global", "Approved"),
            ("EF-DEFRA-INF-420", "Village construction materials (ICE/DEFRA)", "t", 420.0, "DEFRA 2024 / ICE Construction Embodied", "India / Global", "Approved"),
            ("EF-DEFRA-INF-450", "Venue upgrade works (ICE/DEFRA)", "t", 450.0, "DEFRA 2024 / ICE Construction Upgrade", "India / Global", "Approved"),
            ("EF-DEFRA-EQP-62", "Uniforms & kits (textiles)", "unit", 6.2, "DEFRA 2024 Apparel / Uniform Proxy", "Global", "Approved"),
            ("EF-DEFRA-EQP-18", "Sport equipment hire/buy", "unit", 18.0, "EEIO / DEFRA Sports Equipment", "Global", "Approved"),
            ("EF-DEFRA-EQP-22", "Procurement asset pack", "unit", 22.0, "EEIO / DEFRA Asset Pack", "Global", "Approved"),
            ("EF-DEFRA-EQP-45", "Broadcast AV equipment hire", "unit", 45.0, "EEIO / DEFRA AV Equipment Hire", "Global", "Approved"),
            ("EF-DEFRA-EQP-140", "IT hardware device (laptop/terminal)", "unit", 140.0, "DEFRA 2024 Electrical Equipment", "Global", "Approved"),
            ("EF-REF-R32-AR6", "R32 Refrigerant GWP100 (Reference)", "kg", 771.0, "IPCC AR6 WGI (Reference Only)", "Global", "Reference Only"),
        ]
        existing_ef = {f.id for f in db.query(EmissionFactor.id).all()}
        for fid, stream, unit, val, src, geo, st in factor_seeds:
            if fid not in existing_ef:
                db.add(EmissionFactor(
                    id=fid,
                    stream=stream,
                    unit=unit,
                    value=val,
                    source=src,
                    geo=geo,
                    status=st,
                    version=1,
                    updated_by="System Seed",
                    updated_at=utcnow(),
                ))
        db.flush()

        # Migrate any existing EF-DEMO-* links in Activities and scrub OCOG labels in seeded data
        for act in db.query(Activity).all():
            d = dict(act.data or {})
            changed = False
            old_fid = str(d.get("factorId") or "").strip()
            if old_fid in LEGACY_FACTOR_MAP:
                d["factorId"] = LEGACY_FACTOR_MAP[old_fid]
                changed = True
            if d.get("responsibilitySphere") == "OCOG":
                d["responsibilitySphere"] = "OC"
                changed = True
            for txt_key in ("description", "factorLabel", "allocationBasis", "exclusionReason"):
                if isinstance(d.get(txt_key), str) and ("OCOG" in d[txt_key] or "SYNTHETIC DEMO" in d[txt_key]):
                    d[txt_key] = d[txt_key].replace("OCOG", "OC").replace("SYNTHETIC DEMO", "CEA/DEFRA Library")
                    changed = True
            if changed:
                act.data = d

        # Remove superseded EF-DEMO-* placeholder rows from EmissionFactor table
        for old_ef_id in LEGACY_FACTOR_MAP:
            old_row = db.query(EmissionFactor).filter(EmissionFactor.id == old_ef_id).first()
            if old_row:
                db.delete(old_row)

        # Update CategoryChecklist rows with OCOG -> OC
        for cc in db.query(CategoryChecklist).all():
            cd = dict(cc.data or {})
            if cd.get("responsibilitySphere") == "OCOG":
                cd["responsibilitySphere"] = "OC"
                cc.data = cd

        # Seed default nested Tool 1 hierarchy (EmissionSource -> SourceStream -> MeteringMethod) for seeded activities
        existing_src_acts = {r[0] for r in db.query(Tool1EmissionSource.activity_id).all()}
        for act in db.query(Activity).all():
            if act.id in existing_src_acts:
                continue
            d = act.data or {}
            src_id = f"ES-{act.id}"
            str_id = f"SS-{act.id}"
            mm_id = f"MM-{act.id}"
            is_rented = any(k in str(d.get("activityName") or "").lower() for k in ("hire", "rent", "overlay", "av ", "broadcast"))
            db.add(Tool1EmissionSource(
                id=src_id,
                activity_id=act.id,
                name=str(d.get("emissionSource") or d.get("activityName") or act.id)[:250],
                equipment_type="Hired Equipment / Overlay" if is_rented else "Operational Equipment",
                ownership_mode="rented" if is_rented else "purchased",
                asset_life_days=3650.0 if is_rented else None,
                event_used_days=30.0 if is_rented else None,
                location="Ahmedabad Games Venues",
                created_at=utcnow(),
            ))
            db.flush()
            st_type = (
                "electricity" if d.get("unit") == "kWh"
                else "fuel" if d.get("unit") in ("L", "l") or "lpg" in str(d.get("sourceStream", "")).lower()
                else "refrigerant" if "refrigerant" in str(d.get("sourceStream", "")).lower()
                else "waste" if "waste" in str(d.get("sourceStream", "")).lower()
                else "transport" if d.get("unit") in ("km", "pkm", "tonne-km")
                else "spend" if "INR" in str(d.get("unit", ""))
                else "material"
            )
            db.add(Tool1SourceStream(
                id=str_id,
                emission_source_id=src_id,
                activity_id=act.id,
                name=str(d.get("sourceStream") or d.get("activityName") or act.id)[:250],
                stream_type=st_type,
                unit=str(d.get("unit") or "kg"),
                factor_id=str(d.get("factorId") or ""),
                is_biogenic="hvo" in str(d.get("sourceStream", "")).lower() or "biodiesel" in str(d.get("sourceStream", "")).lower(),
                ownership_mode="rented" if is_rented else "purchased",
                allocation_pct=float(d.get("attributionSharePct") or 100),
                stage_configs={
                    "Initial": {"qty": d.get("initialQty"), "unit": d.get("unit", "kg"), "factorId": d.get("factorId", ""), "dataQuality": "Low"},
                    "Reference": {"qty": d.get("referenceQty"), "unit": d.get("unit", "kg"), "factorId": d.get("factorId", ""), "dataQuality": d.get("dataQuality", "Medium")},
                    "Revised": {"qty": d.get("revisedQty"), "unit": d.get("unit", "kg"), "factorId": d.get("factorId", ""), "dataQuality": "Medium"},
                    "Actual": {"qty": d.get("actualQty"), "unit": d.get("unit", "kg"), "factorId": d.get("factorId", ""), "dataQuality": d.get("dataQuality", "High")},
                },
                created_at=utcnow(),
            ))
            db.flush()
            db.add(Tool1MeteringMethod(
                id=mm_id,
                source_stream_id=str_id,
                activity_id=act.id,
                method=str(d.get("measurementMethod") or "Invoice"),
                frequency="Monthly / Post-Event",
                data_template=f"{d.get('unit', 'units')} {d.get('measurementMethod', 'Invoice')} Log",
                data_entry_type="external_supplier" if d.get("responsibilitySphere") == "Delivery Partner" else "internal_coordinator",
                data_entry_name=f"{act.owner_name} Coordinator",
                data_entry_email=f"entry.fa{act.fa_no:02d}@amdavad2030.local",
                approver_name=act.owner_name,
                approver_email=f"owner.fa{act.fa_no:02d}@amdavad2030.local",
                created_at=utcnow(),
            ))

        db.commit()
        print(
            f"DB seed complete (users={db.query(User).count()}, "
            f"activities={db.query(Activity).count()}, "
            f"checklist={db.query(CategoryChecklist).count()}, "
            f"bids={db.query(ProcurementBid).count()}, "
            f"assets={db.query(AssetReuseRecord).count()}, "
            f"registry={db.query(CreditRegistryEntry).count()}, "
            f"factors={db.query(EmissionFactor).count()})."
        )
    finally:
        db.close()

    write_excel_logins()


if __name__ == "__main__":
    seed_all()
