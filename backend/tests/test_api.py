import io
import os
import tempfile
from pathlib import Path

# Use an isolated temporary SQLite DB for tests so demo DB is untouched
_tmp_dir = Path(tempfile.mkdtemp(prefix="ew_cwg_test_"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_tmp_dir / 'test.db').as_posix()}"

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402
from app.seed import seed_all  # noqa: E402


client = TestClient(app)


def setup_module():
    seed_all()


def login(email: str, password: str) -> dict:
    r = client.post("/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, f"Login failed for {email}: {r.text}"
    tok = r.json()["token"]
    return {"Authorization": f"Bearer {tok}"}


def test_health_and_unauthenticated_blocked():
    assert client.get("/health").status_code == 200
    assert client.get("/v1/state").status_code == 401
    assert client.get("/v1/auth/me").status_code == 401
    bad = client.post("/v1/auth/login", json={"email": "admin@amdavad2030.local", "password": "wrong"})
    assert bad.status_code == 401


def test_role_isolation_and_cross_fa_denied():
    # Catering FA 08 can see FA 08 only
    hdr_cat = login("catering@amdavad2030.local", "EwCatering@2030!")
    st = client.get("/v1/state", headers=hdr_cat).json()
    assert all(a["faNo"] == 8 for a in st["activities"])
    assert len(st["activities"]) == 5

    # Catering CANNOT edit Office Admin (FA 25) -> 403
    r_cross = client.put(
        "/v1/activities/ACT-OFF-01",
        headers=hdr_cat,
        json={"record": {"id": "ACT-OFF-01", "faNo": 25, "ownerName": "Hacker", "boundaryDecision": "full"}},
    )
    assert r_cross.status_code == 403

    # Multi-Service Partner sees ONLY FA 08, 11, 22 (7 records)
    hdr_partner = login("partner@amdavad2030.local", "EwPartner@2030!")
    st_p = client.get("/v1/state", headers=hdr_partner).json()
    assert {a["faNo"] for a in st_p["activities"]} == {8, 11, 22}
    assert len(st_p["activities"]) == 7

    # Partner CANNOT modify FA 25 -> 403
    assert client.put(
        "/v1/activities/ACT-OFF-01",
        headers=hdr_partner,
        json={"record": {"id": "ACT-OFF-01", "faNo": 25, "ownerName": "Partner", "boundaryDecision": "full"}},
    ).status_code == 403

    # Leadership is strictly read-only -> 403 on write
    hdr_lead = login("leadership@amdavad2030.local", "EwLeader@2030!")
    assert len(client.get("/v1/state", headers=hdr_lead).json()["activities"]) >= 44
    assert client.post(
        "/v1/activities",
        headers=hdr_lead,
        json={"record": {"id": "ACT-LEAD-1", "faNo": 8, "ownerName": "Lead", "boundaryDecision": "full"}},
    ).status_code == 403


def test_governance_rules_and_optimistic_lock():
    hdr_admin = login("admin@amdavad2030.local", "EwAdmin@2030!")

    # "No Owner, No Save" -> 422
    r_no_owner = client.post(
        "/v1/activities",
        headers=hdr_admin,
        json={"record": {"id": "ACT-T-NOOWN", "faNo": 8, "ownerName": "", "boundaryDecision": "full"}},
    )
    assert r_no_owner.status_code == 422

    # Hard Proof Gate on Excluded -> 422 without evidence
    r_no_proof = client.post(
        "/v1/activities",
        headers=hdr_admin,
        json={
            "record": {
                "id": "ACT-T-NOPROOF",
                "faNo": 8,
                "ownerName": "Admin",
                "boundaryDecision": "excluded",
                "exclusionReason": "Test exclusion reason",
                "evidence": [],
            }
        },
    )
    assert r_no_proof.status_code == 422

    # Create valid draft -> v1
    created = client.post(
        "/v1/activities",
        headers=hdr_admin,
        json={
            "record": {
                "id": "ACT-T-OK",
                "faNo": 8,
                "scope": "Scope 3",
                "activityName": "Test Catering Item",
                "ownerName": "Admin",
                "boundaryDecision": "full",
                "attributionSharePct": 100,
            }
        },
    )
    assert created.status_code == 201
    assert created.json()["version"] == 1

    # Stale version conflict -> 409
    stale = client.put(
        "/v1/activities/ACT-T-OK",
        headers=hdr_admin,
        json={
            "expectedVersion": 99,
            "record": {"id": "ACT-T-OK", "faNo": 8, "ownerName": "Admin", "boundaryDecision": "full"},
        },
    )
    assert stale.status_code == 409

    # Cleanup
    assert client.delete("/v1/activities/ACT-T-OK", headers=hdr_admin).status_code == 200


def test_evidence_upload_download_sha256_and_review():
    hdr_cat = login("catering@amdavad2030.local", "EwCatering@2030!")
    payload = b"DEMO INVOICE CONTENT FOR SHA256 TEST"
    up = client.post(
        "/v1/activities/ACT-CAT-01/evidence",
        headers=hdr_cat,
        data={"label": "Test Invoice PDF", "ev_type": "Invoice", "reference_no": "TEST-001"},
        files={"file": ("test_invoice.txt", io.BytesIO(payload), "text/plain")},
    )
    assert up.status_code == 200
    ev = up.json()
    assert ev["hasBlob"] is True
    assert len(ev["sha256"]) == 64

    # Catering can download own file
    dl = client.get(f"/v1/evidence/{ev['id']}/download", headers=hdr_cat)
    assert dl.status_code == 200
    assert dl.content == payload

    # Office Admin (FA 25) CANNOT download Catering (FA 08) file -> 403
    hdr_off = login("office@amdavad2030.local", "EwOffice@2030!")
    assert client.get(f"/v1/evidence/{ev['id']}/download", headers=hdr_off).status_code == 403

    # Catering CANNOT self-approve -> 403
    assert client.post(
        "/v1/activities/ACT-CAT-01/status",
        headers=hdr_cat,
        json={"status": "approved", "reviewNote": "Self-approve attempt"},
    ).status_code == 403

    # Reviewer CAN approve -> 200 + audit log entry
    hdr_rev = login("reviewer@amdavad2030.local", "EwReview@2030!")
    appr = client.post(
        "/v1/activities/ACT-CAT-01/status",
        headers=hdr_rev,
        json={"status": "approved", "reviewNote": "Verified invoice & factor."},
    )
    assert appr.status_code == 200
    assert appr.json()["status"] == "approved"

    # Freeze reference
    frz = client.post("/v1/reference/freeze", headers=hdr_rev)
    assert frz.status_code == 200
    assert frz.json()["eventMeta"]["referenceFrozen"] is True

    # Audit log recorded actions
    aud = client.get("/v1/audit", headers=hdr_rev).json()["entries"]
    actions = {e["action"] for e in aud}
    assert "EVIDENCE_UPLOADED" in actions
    assert "STATUS_APPROVED" in actions
    assert "REFERENCE_FROZEN" in actions

    # Cleanup test evidence
    assert client.delete(f"/v1/activities/ACT-CAT-01/evidence/{ev['id']}", headers=hdr_cat).status_code == 200
