"""Tests for real DB-backed Admin User Management, Emission Factor CRUD, and ReportLab PDF exports."""
import uuid
from fastapi.testclient import TestClient

from app.main import app
from app.seed import seed_all

seed_all()
client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    r = client.post("/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_admin_user_lifecycle_and_rbac():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")

    # Non-admin blocked
    assert client.get("/v1/auth/users", headers=catering).status_code == 403

    email = f"qa-{uuid.uuid4().hex[:6]}@amdavad2030.local"
    cr = client.post(
        "/v1/auth/users",
        json={
            "email": email,
            "name": "QA Test Officer",
            "password": "QaPassword@123!",
            "designation": "Sustainability Officer",
            "role": "fa_owner",
            "assignedFaNos": [11],
        },
        headers=admin,
    )
    assert cr.status_code == 201, cr.text
    uid = cr.json()["id"]

    # Login works with newly created Argon2 account
    qa_hdr = _login(email, "QaPassword@123!")
    assert client.get("/v1/auth/me", headers=qa_hdr).status_code == 200

    # Reset password works
    rp = client.post(f"/v1/auth/users/{uid}/reset-password", json={"newPassword": "NewPassword@456!"}, headers=admin)
    assert rp.status_code == 200
    assert client.post("/v1/auth/login", json={"email": email, "password": "QaPassword@123!"}).status_code == 401
    _login(email, "NewPassword@456!")

    # Deactivate blocks login
    dis = client.patch(f"/v1/auth/users/{uid}/active", json={"isActive": False}, headers=admin)
    assert dis.status_code == 200
    assert client.post("/v1/auth/login", json={"email": email, "password": "NewPassword@456!"}).status_code == 401


def test_emission_factor_db_crud_and_rbac():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    office = _login("office@amdavad2030.local", "EwOffice@2030!")

    fid = f"EF-QA-{uuid.uuid4().hex[:5].upper()}"
    payload = {
        "id": fid,
        "stream": "QA Test CNG Bus",
        "unit": "km",
        "value": 0.085,
        "source": "India QA Source",
        "geo": "Gujarat",
        "status": "Approved",
    }
    assert client.post("/v1/tool2/factors", json=payload, headers=office).status_code == 403

    cr = client.post("/v1/tool2/factors", json=payload, headers=admin)
    assert cr.status_code == 201, cr.text
    assert cr.json()["version"] == 1

    up = client.put(f"/v1/tool2/factors/{fid}", json={**payload, "value": 0.09}, headers=admin)
    assert up.status_code == 200
    assert up.json()["version"] == 2
    assert up.json()["value"] == 0.09

    reg = client.get("/v1/tool2/factor-registry", headers=office).json()
    assert any(f["id"] == fid for f in reg["factors"])

    assert client.delete(f"/v1/tool2/factors/{fid}", headers=admin).status_code == 200


def test_reportlab_pdf_export_and_sha256():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    for kind in ("ioc", "gri", "scorecard"):
        res = client.get(f"/v1/tool5/export/{kind}?format=pdf", headers=admin)
        assert res.status_code == 200, f"{kind}: {res.text}"
        assert res.headers["content-type"] == "application/pdf"
        assert res.content.startswith(b"%PDF")
        sha = res.headers.get("X-Content-SHA256")
        assert sha and len(sha) == 64


def test_ready_security_headers_and_scenario_lifecycle():
    r = client.get("/ready")
    assert r.status_code == 200
    assert r.json()["status"] == "ready"
    assert r.json()["database"] == "sqlite"
    assert r.headers.get("X-Content-Type-Options") == "nosniff"
    assert r.headers.get("X-Frame-Options") == "DENY"
    assert r.headers.get("X-Request-ID")

    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")
    sid = f"SCN-QA-{uuid.uuid4().hex[:5].upper()}"
    cr = client.post(
        "/v1/scenarios",
        json={"id": sid, "faNo": 8, "title": "QA Switch to Induction", "baselineKg": 100, "reductionPct": 20, "status": "Proposed"},
        headers=admin,
    )
    assert cr.status_code == 201
    # FA owner blocked from approving
    assert client.patch(f"/v1/scenarios/{sid}/status", json={"status": "Approved"}, headers=catering).status_code == 403
    # Admin approves and deletes
    up = client.patch(f"/v1/scenarios/{sid}/status", json={"status": "Approved"}, headers=admin)
    assert up.status_code == 200
    assert up.json()["status"] == "Approved"
    assert client.delete(f"/v1/scenarios/{sid}", headers=admin).status_code == 200


def test_ccts_v2_body_limit_and_login_rate_limit():
    # 413 body size guard
    big = client.post("/v1/auth/login", headers={"content-length": str(31 * 1024 * 1024)}, json={})
    assert big.status_code == 413

    # 429 brute-force login limiter (10 failures -> 429)
    fake_email = f"brute-{uuid.uuid4().hex[:6]}@amdavad2030.local"
    for _ in range(10):
        r = client.post("/v1/auth/login", json={"email": fake_email, "password": "wrong"})
        assert r.status_code == 401
    blocked = client.post("/v1/auth/login", json={"email": fake_email, "password": "wrong"})
    assert blocked.status_code == 429
