"""Production CLI user & account management (modeled on CCTS-VERSION-2.0 app.manage)."""
import argparse
from .db import SessionLocal, User, init_db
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


def main() -> None:
    p = argparse.ArgumentParser(description="Amdavad 2030 Carbon OS Admin CLI")
    sub = p.add_subparsers(dest="cmd", required=True)

    s_list = sub.add_parser("list-users")
    s_list.set_defaults(func=cmd_list)

    s_create = sub.add_parser("create-user")
    s_create.add_argument("--email", required=True)
    s_create.add_argument("--name", required=True)
    s_create.add_argument("--password", required=True)
    s_create.add_argument("--role", default="fa_owner", choices=["admin", "reviewer", "leadership", "fa_owner", "partner_multi"])
    s_create.add_argument("--designation", default="")
    s_create.add_argument("--fas", default="", help="Comma-separated FA numbers, e.g. 8,11,22")
    s_create.set_defaults(func=cmd_create)

    s_reset = sub.add_parser("reset-password")
    s_reset.add_argument("--email", required=True)
    s_reset.add_argument("--password", required=True)
    s_reset.set_defaults(func=cmd_reset)

    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
