import uuid
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..config import settings
from ..db import AuditLog, SessionToken, User, get_db
from ..security import (
    assert_admin,
    check_login_rate_limit,
    clear_failed_logins,
    create_session,
    delete_session,
    extract_token,
    get_current_user,
    hash_password,
    record_failed_login,
    user_public,
    verify_password,
)

router = APIRouter(prefix="/v1/auth", tags=["auth"])


class LoginRequest(BaseModel):
    email: str
    password: str


@router.post("/login")
def login(body: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    rate_key = f"{request.client.host if request.client else 'unknown'}:{email}"
    check_login_rate_limit(rate_key)
    user = db.query(User).filter(User.email == email, User.is_active.is_(True)).first()
    if not user or not verify_password(body.password, user.password_hash):
        record_failed_login(rate_key)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")
    clear_failed_logins(rate_key)
    raw_token, expires = create_session(db, user)
    response.set_cookie(
        key=settings.session_cookie_name,
        value=raw_token,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        expires=expires,
        path="/",
    )
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=None,
        action="LOGIN",
        target=user.id,
        detail=f"Authenticated as {user.role_label} ({user.authority_scope})",
    ))
    db.commit()
    return {"token": raw_token, "expiresAt": expires.isoformat(), "user": user_public(user)}


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    raw = extract_token(request)
    delete_session(db, raw)
    response.delete_cookie(settings.session_cookie_name, path="/")
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return {"user": user_public(user)}


@router.get("/directory")
def directory(db: Session = Depends(get_db)):
    """Public list of demo identities (NO passwords) so login screen shows selectable accounts."""
    users = db.query(User).filter(User.is_active.is_(True)).order_by(User.email.asc()).all()
    return {"users": [user_public(u) for u in users]}


# ==================== ADMIN USER MANAGEMENT ====================
ROLE_LABELS = {
    "admin": "Sustainability Admin",
    "reviewer": "External ISO 14064-3 Verifier",
    "tech_reviewer": "Technical Reviewer",
    "leadership": "Leadership",
    "fa_owner": "FA Data Owner",
    "partner_multi": "Delivery Partner",
    "data_entry": "Data Entry (Scoped Tool 2)",
}


class CreateUserRequest(BaseModel):
    email: str
    name: str
    password: str
    designation: str = "Functional Area Officer"
    role: str = "fa_owner"
    assignedFaNos: list[int] = []


class ResetPasswordRequest(BaseModel):
    newPassword: str


class ToggleActiveRequest(BaseModel):
    isActive: bool


@router.get("/users")
def list_users_admin(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    assert_admin(user)
    rows = db.query(User).order_by(User.email.asc()).all()
    return {
        "users": [
            {**user_public(u), "isActive": u.is_active, "designation": u.designation}
            for u in rows
        ]
    }


@router.post("/users", status_code=status.HTTP_201_CREATED)
def create_user_admin(body: CreateUserRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    assert_admin(user)
    email = body.email.strip().lower()
    if "@" not in email:
        raise HTTPException(status_code=422, detail="Valid email required.")
    if len(body.password) < 8:
        raise HTTPException(status_code=422, detail="Password must be at least 8 characters.")
    if body.role not in ROLE_LABELS:
        raise HTTPException(status_code=422, detail=f"Invalid role '{body.role}'.")
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="A user with that email already exists.")

    initials = "".join([w[0].upper() for w in body.name.split()[:2]]) or "EW"
    scope = (
        "ALL 40 FAs"
        if body.role in ("admin", "reviewer", "leadership") or not body.assignedFaNos
        else "FA " + ", ".join(f"{n:02d}" for n in sorted(body.assignedFaNos))
    )
    new_u = User(
        id=f"u-{uuid.uuid4().hex[:8]}",
        email=email,
        name=body.name.strip(),
        designation=body.designation.strip(),
        authority_scope=scope,
        role=body.role,
        role_label=ROLE_LABELS[body.role],
        assigned_fa_nos=sorted(body.assignedFaNos),
        initials=initials,
        password_hash=hash_password(body.password),
        is_active=True,
    )
    db.add(new_u)
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=None,
        action="USER_CREATED",
        target=new_u.email,
        detail=f"Role={new_u.role}, Scope={scope}",
    ))
    db.commit()
    return {**user_public(new_u), "isActive": new_u.is_active, "designation": new_u.designation}


@router.patch("/users/{user_id}/active")
def toggle_user_active(user_id: str, body: ToggleActiveRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    assert_admin(user)
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if target.id == user.id and not body.isActive:
        raise HTTPException(status_code=400, detail="Cannot deactivate your own active admin account.")
    target.is_active = body.isActive
    if not body.isActive:
        db.query(SessionToken).filter(SessionToken.user_id == target.id).delete()
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=None,
        action="USER_STATUS_UPDATED",
        target=target.email,
        detail=f"isActive={body.isActive}",
    ))
    db.commit()
    return {"id": target.id, "isActive": target.is_active}


@router.post("/users/{user_id}/reset-password")
def reset_user_password(user_id: str, body: ResetPasswordRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    assert_admin(user)
    if len(body.newPassword) < 8:
        raise HTTPException(status_code=422, detail="Password must be at least 8 characters.")
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    target.password_hash = hash_password(body.newPassword)
    db.query(SessionToken).filter(SessionToken.user_id == target.id).delete()
    db.add(AuditLog(
        actor_email=user.email,
        actor_name=user.name,
        fa_no=None,
        action="USER_PASSWORD_RESET",
        target=target.email,
        detail="Admin reset password (Argon2 re-hashed).",
    ))
    db.commit()
    return {"ok": True}
