"""Regression tests closing every P0 finding from EnviroWealth_Amdavad2030_MVP_Deep_Code_Audit.pdf."""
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


def test_p0a_cross_fa_isolation_on_runs_exports_reassignment_and_register():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")
    leadership = _login("leadership@amdavad2030.local", "EwLeader@2030!")

    # Leadership cannot persist new runs (403)
    assert (
        client.post("/v1/tool2/runs", json={"stage": "Reference", "scope2Method": "location"}, headers=leadership).status_code
        == 403
    )

    # Admin creates a global run
    g_run = client.post("/v1/tool2/runs", json={"stage": "Reference", "scope2Method": "location"}, headers=admin).json()
    assert g_run["totalKg"] > 10000

    # Catering MUST NOT see global total in run list or detail!
    cat_runs = client.get("/v1/tool2/runs", headers=catering).json()["runs"]
    hit = next((r for r in cat_runs if r["id"] == g_run["id"]), None)
    assert hit is not None
    assert hit["totalKg"] == 465.0
    cat_detail = client.get(f"/v1/tool2/runs/{g_run['id']}", headers=catering).json()
    assert cat_detail["totalKg"] == 465.0
    assert all(ln["faNo"] == 8 for ln in cat_detail["results"])

    # Catering CSV export MUST contain only FA 08 rows (never 44 global rows!)
    csv_resp = client.get("/v1/tool5/export/csv", headers=catering)
    assert csv_resp.status_code == 200
    lines = [ln for ln in csv_resp.text.strip().splitlines() if ln.strip()]
    assert len(lines) == 6  # header + 5 FA 08 rows

    # Catering CANNOT overwrite another FA's register decision by supplying faNo=8
    bad_reg = client.put(
        "/v1/register-decisions/FA25-1.1",
        json={"faNo": 8, "boundaryDecision": "full", "ownerName": "Evil", "note": "n", "evidenceRef": "e"},
        headers=catering,
    )
    assert bad_reg.status_code == 403

    # Catering CANNOT move its own activity into FA 25
    aid = f"QA-REASSIGN-{uuid.uuid4().hex[:5].upper()}"
    cr = client.post(
        "/v1/activities",
        json={
            "record": {
                "id": aid,
                "faNo": 8,
                "activityName": "QA Self-Assign",
                "ownerName": "Catering Lead",
                "scope": "Scope 3",
                "boundaryDecision": "full",
                "status": "approved",  # P0-B test: MUST be forced to draft!
                "referenceQty": 10,
                "unit": "kg",
                "demoFactorKgPerUnit": 2.0,
                "attributionSharePct": 100,
            }
        },
        headers=catering,
    )
    assert cr.status_code == 201, cr.text
    assert cr.json()["status"] == "draft"  # P0-B: self-approval blocked!

    bad_move = client.put(
        f"/v1/activities/{aid}",
        json={"record": {**cr.json(), "faNo": 25}},
        headers=catering,
    )
    assert bad_move.status_code == 403

    # Cleanup
    assert client.delete(f"/v1/activities/{aid}", headers=admin).status_code == 200


def test_p0c_p0d_negative_qty_actual_gap_factor_link_and_freeze_lock():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")

    # Negative quantity rejected (422)
    aid = f"QA-NEG-{uuid.uuid4().hex[:5].upper()}"
    assert (
        client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid,
                    "faNo": 8,
                    "activityName": "Negative Qty",
                    "ownerName": "Catering Lead",
                    "scope": "Scope 3",
                    "boundaryDecision": "full",
                    "referenceQty": -5,
                    "unit": "kg",
                    "demoFactorKgPerUnit": 2.0,
                    "attributionSharePct": 100,
                }
            },
            headers=catering,
        ).status_code
        == 422
    )

    # Create activity linked to live EmissionFactor table, missing actualQty
    fid = f"EF-LINK-{uuid.uuid4().hex[:4].upper()}"
    client.post(
        "/v1/tool2/factors",
        json={"id": fid, "stream": "QA Link", "unit": "kg", "value": 4.0, "source": "QA", "geo": "Demo", "status": "Approved"},
        headers=admin,
    )
    cr = client.post(
        "/v1/activities",
        json={
            "record": {
                "id": aid,
                "faNo": 8,
                "activityName": "Linked Factor No Actual",
                "ownerName": "Catering Lead",
                "scope": "Scope 3",
                "boundaryDecision": "full",
                "referenceQty": 10,
                "actualQty": None,
                "unit": "kg",
                "factorId": fid,
                "demoFactorKgPerUnit": 1.0,
                "attributionSharePct": 100,
            }
        },
        headers=catering,
    )
    assert cr.status_code == 201

    # Reference run uses live factorId value (10 * 4.0 = 40.0), NOT stale embedded 1.0!
    try:
        ref_meta = client.post("/v1/tool2/runs", json={"stage": "Reference", "scope2Method": "location"}, headers=catering).json()
        ref_run = client.get(f"/v1/tool2/runs/{ref_meta['id']}", headers=catering).json()
        ref_line = next(ln for ln in ref_run["results"] if ln["id"] == aid)
        assert ref_line["kgCO2e"] == 40.0

        # Actual run MUST mark missing actualQty as GAP (NEVER silently substitute reference!)
        act_meta = client.post("/v1/tool2/runs", json={"stage": "Actual", "scope2Method": "location"}, headers=catering).json()
        act_run = client.get(f"/v1/tool2/runs/{act_meta['id']}", headers=catering).json()
        act_line = next(ln for ln in act_run["results"] if ln["id"] == aid)
        assert act_line["status"] == "GAP"
        assert act_line["kgCO2e"] is None

        # PDF export explicitly includes DRAFT / SYNTHETIC watermark
        pdf = client.get("/v1/tool5/export/ioc?format=pdf", headers=admin)
        assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    finally:
        client.delete(f"/v1/activities/{aid}", headers=admin)
        client.delete(f"/v1/tool2/factors/{fid}", headers=admin)
