import hashlib
import secrets
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError, InvalidHashError
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from .config import settings
from .db import SessionToken, User, get_db, utcnow

_ph = PasswordHasher()

# Brute-force login protection (modeled on CCTS-VERSION-2.0): key -> timestamps
_failed_logins: dict[str, list[float]] = defaultdict(list)
RATE_LIMIT_WINDOW_SEC = 300.0
RATE_LIMIT_MAX_ATTEMPTS = 10


def check_login_rate_limit(key: str) -> None:
    now = time.monotonic()
    cutoff = now - RATE_LIMIT_WINDOW_SEC
    recent = [t for t in _failed_logins[key] if t > cutoff]
    _failed_logins[key] = recent
    if len(recent) >= RATE_LIMIT_MAX_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed login attempts. Please wait a few minutes and retry.",
        )


def record_failed_login(key: str) -> None:
    _failed_logins[key].append(time.monotonic())


def clear_failed_logins(key: str) -> None:
    _failed_logins.pop(key, None)


def hash_password(plain: str) -> str:
    return _ph.hash(plain)


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return _ph.verify(hashed, plain)
    except (VerifyMismatchError, InvalidHashError):
        return False


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session(db: Session, user: User) -> tuple[str, datetime]:
    raw_token = secrets.token_urlsafe(32)
    expires = utcnow() + timedelta(hours=settings.session_ttl_hours)
    db.add(SessionToken(token_hash=hash_token(raw_token), user_id=user.id, expires_at=expires))
    db.commit()
    return raw_token, expires


def delete_session(db: Session, raw_token: str | None) -> None:
    if not raw_token:
        return
    db.query(SessionToken).filter(SessionToken.token_hash == hash_token(raw_token)).delete()
    db.commit()


def extract_token(request: Request) -> str | None:
    auth = request.headers.get("Authorization", "")
    if auth.lower().startswith("bearer "):
        tok = auth[7:].strip()
        if tok:
            return tok
    return request.cookies.get(settings.session_cookie_name)


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    raw_token = extract_token(request)
    if not raw_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")
    sess = db.query(SessionToken).filter(SessionToken.token_hash == hash_token(raw_token)).first()
    if not sess:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired session.")
    exp = sess.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < utcnow():
        db.delete(sess)
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired.")
    user = db.query(User).filter(User.id == sess.user_id, User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not active.")
    return user


def user_public(u: User) -> dict:
    return {
        "id": u.id,
        "email": u.email,
        "name": u.name,
        "designation": u.designation,
        "authorityScope": u.authority_scope,
        "role": u.role,
        "roleLabel": u.role_label,
        "assignedFaNos": list(u.assigned_fa_nos or []),
        "assignedStreamIds": list(getattr(u, "assigned_stream_ids", None) or []),
        "initials": u.initials,
    }


def can_read_fa(user: User, fa_no: int) -> bool:
    if user.role in ("admin", "reviewer", "tech_reviewer", "leadership"):
        return True
    return fa_no in (user.assigned_fa_nos or [])


def can_access_activity(user: User, act_id: str, fa_no: int, data: dict | None = None) -> bool:
    if user.role in ("admin", "reviewer", "tech_reviewer", "leadership"):
        return True
    if user.role == "data_entry":
        assigned_streams = set(getattr(user, "assigned_stream_ids", None) or [])
        if act_id in assigned_streams:
            return True
        de_email = str((data or {}).get("dataEntryEmail") or "").strip().lower()
        return bool(de_email and de_email == user.email.lower())
    return fa_no in (user.assigned_fa_nos or [])


def assert_can_write_fa(user: User, fa_no: int) -> None:
    if user.role == "admin":
        return
    if user.role in ("fa_owner", "partner_multi") and fa_no in (user.assigned_fa_nos or []):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=f"Access denied: role '{user.role}' cannot modify FA {fa_no:02d}.",
    )


def assert_can_write_activity(user: User, act_id: str, fa_no: int, data: dict | None = None) -> None:
    if user.role == "admin":
        return
    if user.role == "data_entry" and can_access_activity(user, act_id, fa_no, data):
        return
    assert_can_write_fa(user, fa_no)


def assert_can_fa_approve(user: User, fa_no: int) -> None:
    """Item 5: Functional Area Owner (or Admin) performs internal FA approval before external verification."""
    if user.role == "admin":
        return
    if user.role == "fa_owner" and fa_no in (user.assigned_fa_nos or []):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=f"Only the Functional Area Owner for FA {fa_no:02d} or Sustainability Admin can grant internal FA approval.",
    )


def assert_can_tech_review(user: User) -> None:
    if user.role in ("admin", "tech_reviewer", "reviewer"):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Technical Reviewer or Admin authority required.",
    )


def assert_can_review(user: User) -> None:
    if user.role in ("admin", "reviewer"):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Only External ISO 14064-3 Verifier or Sustainability Admin can complete external verification.",
    )


def assert_admin(user: User) -> None:
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator authority required.",
        )
