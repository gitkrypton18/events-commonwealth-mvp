"""Production CLI user & account management (modeled on CCTS-VERSION-2.0 app.manage)."""
import argparse
from .db import CategoryChecklist, EmissionFactor, EventMeta, SessionLocal, User, init_db, utcnow
from .security import hash_password


def cmd_list(_args) -> None:
    init_db()
    db = SessionLocal()
    try:
        for u in db.query(User).order_by(User.email.asc()).all():
            print(f"{u.email:<30} | {u.role:<14} | FAs={u.assigned_fa_nos} | {u.name}")
    finally:
        db.close()


def cmd_create(args) -> None:
    init_db()
    db = SessionLocal()
    try:
        email = args.email.strip().lower()
        if db.query(User).filter(User.email == email).first():
            raise SystemExit(f"User already exists: {email}")
        fas = [int(x.strip()) for x in args.fas.split(",") if x.strip()] if args.fas else []
        uid = f"u-{email.split('@')[0].replace('.', '-')}"
        db.add(User(
            id=uid,
            email=email,
            name=args.name,
            designation=args.designation or args.role,
            authority_scope=f"FA {fas}" if fas else "ALL 40 FAs",
            role=args.role,
            role_label=args.role.replace("_", " ").title(),
            assigned_fa_nos=fas,
            initials="".join(p[0] for p in args.name.split()[:2]).upper() or "EW",
            password_hash=hash_password(args.password),
            is_active=True,
        ))
        db.commit()
        print(f"Created user: {email} ({args.role}, FAs={fas})")
    finally:
        db.close()


def cmd_reset(args) -> None:
    init_db()
    db = SessionLocal()
    try:
        email = args.email.strip().lower()
        u = db.query(User).filter(User.email == email).first()
        if not u:
            raise SystemExit(f"User not found: {email}")
        u.password_hash = hash_password(args.password)
        db.commit()
        print(f"Password reset successfully for {email}")
    finally:
        db.close()


def cmd_init_live(args) -> None:
    """Create a clean, NON-DEMO live database with ONLY your real Admin, 29 IOC categories & CEA/DEFRA/EEIO factors."""
    init_db()
    db = SessionLocal()
    try:
        email = args.admin_email.strip().lower()
        if not db.query(User).filter(User.email == email).first():
            db.add(User(
                id="u-live-admin",
                email=email,
                name=args.admin_name.strip(),
                designation="Sustainability Lead, Amdavad 2030 OC",
                authority_scope="ALL 40 FAs (Full System Control)",
                role="admin",
                role_label="Sustainability Admin",
                assigned_fa_nos=[],
                assigned_stream_ids=[],
                initials="".join(p[0] for p in args.admin_name.split()[:2]).upper() or "OC",
                password_hash=hash_password(args.admin_password),
                is_active=True,
            ))
        if not db.query(EventMeta).filter(EventMeta.id == "amdavad-2030").first():
            db.add(EventMeta(
                id="amdavad-2030",
                data={
                    "name": "Amdavad 2030 Commonwealth Games",
                    "hostCity": "Ahmedabad, Gujarat",
                    "reportingEntity": "Amdavad 2030 OC (Organising Committee)",
                    "controlApproach": "Operational Control",
                    "assessmentPeriod": "2027–2030",
                    "gamesDates": "October 2030",
                    "activeStage": "Initial",
                    "referenceFrozen": False,
                    "referenceFrozenAt": None,
                    "uncertaintyBufferPct": 30,
                },
                version=1,
                updated_at=utcnow(),
            ))
        # Seed ONLY reference standards: 29 IOC categories + approved India CEA / DEFRA / EEIO factors
        from .seed import IOC_CHECKLIST_SEED
        existing_cats = {c.ioc_category_id for c in db.query(CategoryChecklist.ioc_category_id).all()}
        for cid, _cstatus, sphere, owner, rule in IOC_CHECKLIST_SEED:
            if cid not in existing_cats:
                db.add(CategoryChecklist(
                    ioc_category_id=cid,
                    data={"iocCategoryId": cid, "status": "Not Started", "responsibilitySphere": sphere, "assignedFaOwner": owner, "allocationRule": rule, "updatedAt": utcnow().date().isoformat()},
                    updated_by="System Init",
                    updated_at=utcnow(),
                ))
        core_factors = [
            ("EF-CEA-GRID-V20", "India grid electricity CO₂ (CEA v20)", "kWh", 0.727, "CEA CO₂ Baseline Database v20.0 (2023–24)", "India", "Approved"),
            ("EF-CEA-RE-MKT", "Renewable tariff electricity (Market · I-REC/PPA)", "kWh", 0.0, "RE Tariff / I-REC / PPA (Cert Required)", "India (Market)", "Approved"),
            ("EF-DEFRA-LPG-01", "Controlled LPG combustion", "kg", 3.0, "DEFRA 2024 Fuels — LPG", "Global / IN", "Approved"),
            ("EF-DEFRA-DSL-01", "Standby Diesel Generator", "L", 2.7, "DEFRA 2024 Diesel (100% Mineral)", "Global / IN", "Approved"),
            ("EF-DEFRA-HVO-01", "HVO Biofuel (Biogenic Memo — Outside Scopes)", "L", 2.5, "DEFRA 2024 Bioenergy — HVO (Biogenic CO₂)", "Global", "Approved"),
            ("EF-DEFRA-FOOD-01", "Purchased food (ingredient-only)", "kg", 3.0, "DEFRA 2024 Food Proxy (Ingredient-Only)", "UK / Global", "Approved"),
            ("EF-DEFRA-HTL-01", "Hotel room stay (guest-night)", "guest-night", 15.0, "DEFRA 2024 Hotel Stay", "India", "Approved"),
            ("EF-DEFRA-WST-01", "Blended municipal solid waste", "t", 85.0, "DEFRA 2024 Waste Treatment Blended", "India / Global", "Approved"),
            ("EF-DEFRA-FRT-01", "Road freight haulage (HGV)", "tonne-km", 0.12, "DEFRA 2024 Freighting Goods — HGV", "Global / IN", "Approved"),
            ("EF-EEIO-GEN-01", "General procurement spend proxy (EEIO)", "INR-L", 180.0, "EEIO Spend-Based Library (2024 Base INR)", "India (CPI 2024)", "Approved"),
        ]
        existing_ef = {f.id for f in db.query(EmissionFactor.id).all()}
        for fid, stream, unit, val, src, geo, st in core_factors:
            if fid not in existing_ef:
                db.add(EmissionFactor(id=fid, stream=stream, unit=unit, value=val, source=src, geo=geo, status=st, version=1, updated_by="System Init", updated_at=utcnow()))
        db.commit()
        print(f"Live clean DB initialized (admin={email}, factors={db.query(EmissionFactor).count()}, checklist={db.query(CategoryChecklist).count()}, activities=0)")
    finally:
        db.close()


def main() -> None:
    p = argparse.ArgumentParser(description="Amdavad 2030 Carbon OS Admin CLI")
    sub = p.add_subparsers(dest="cmd", required=True)

    s_list = sub.add_parser("list-users")
    s_list.set_defaults(func=cmd_list)

    s_create = sub.add_parser("create-user")
    s_create.add_argument("--email", required=True)
    s_create.add_argument("--name", required=True)
    s_create.add_argument("--password", required=True)
    s_create.add_argument("--role", default="fa_owner", choices=["admin", "reviewer", "tech_reviewer", "leadership", "fa_owner", "partner_multi", "data_entry"])
    s_create.add_argument("--designation", default="")
    s_create.add_argument("--fas", default="", help="Comma-separated FA numbers, e.g. 8,11,22")
    s_create.set_defaults(func=cmd_create)

    s_reset = sub.add_parser("reset-password")
    s_reset.add_argument("--email", required=True)
    s_reset.add_argument("--password", required=True)
    s_reset.set_defaults(func=cmd_reset)

    s_live = sub.add_parser("init-live")
    s_live.add_argument("--admin-email", required=True)
    s_live.add_argument("--admin-name", required=True)
    s_live.add_argument("--admin-password", required=True)
    s_live.set_defaults(func=cmd_init_live)

    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
