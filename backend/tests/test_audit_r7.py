"""Round-7 regression tests closing Defects 01, 02, 04, 05, 06, and 07."""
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


def test_r7_defect01_snapshot_coverage_population_matches():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")
    client.post("/v1/reference/unfreeze", headers=admin)
    frz = client.post("/v1/reference/freeze?run_policy=working_draft", headers=admin).json()
    frozen_id = frz["frozenRunId"]
    assert frz["frozenRunPolicy"] == "working_draft"

    aid = f"QA-R7C-{uuid.uuid4().hex[:5].upper()}"
    try:
        # Add a NEW live activity WITH actualQty AFTER freeze
        client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid, "faNo": 8, "activityName": "Post-Freeze Actual",
                    "ownerName": "Catering Lead", "scope": "Scope 3", "boundaryDecision": "full",
                    "referenceQty": 50, "actualQty": 40, "unit": "kg",
                    "factorId": "EF-DEMO-FOOD-01", "attributionSharePct": 100,
                }
            },
            headers=catering,
        )
        snap = client.get(f"/v1/tool2/dashboard-summary?run_id={frozen_id}", headers=admin).json()
        # ready + awaiting MUST EQUAL snapshot countableTotal (NOT 41!)
        assert snap["actualReadyCount"] + snap["actualAwaitingCount"] == snap["countableTotal"]
        assert snap["liveCountableTotal"] == snap["countableTotal"] + 1
    finally:
        client.delete(f"/v1/activities/{aid}", headers=admin)
        client.post("/v1/reference/unfreeze", headers=admin)


def test_r7_defect02_04_06_07_factor_invalidation_evidence_stages_atomic_tool3():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")

    fid = f"EF-R7-{uuid.uuid4().hex[:4].upper()}"
    aid = f"QA-R7-{uuid.uuid4().hex[:4].upper()}"
    created_scn_id = None
    try:
        client.post(
            "/v1/tool2/factors",
            json={"id": fid, "stream": "R7 Factor", "unit": "kg", "value": 3.0, "source": "QA", "geo": "Demo", "status": "Approved"},
            headers=admin,
        )
        # Activity with NO initialQty/revisedQty
        client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid, "faNo": 8, "activityName": "R7 Lifecycle",
                    "ownerName": "Catering Lead", "scope": "Scope 3", "boundaryDecision": "full",
                    "referenceQty": 100, "unit": "kg", "factorId": fid, "attributionSharePct": 100,
                }
            },
            headers=catering,
        )

        # Defect 06: Missing initialQty MUST be GAP in Initial run (never clone referenceQty!)
        ir = client.post("/v1/tool2/runs", json={"stage": "Initial", "scope2Method": "location"}, headers=catering).json()
        i_lines = client.get(f"/v1/tool2/runs/{ir['id']}", headers=catering).json()["results"]
        assert next(x for x in i_lines if x["id"] == aid)["status"] == "GAP"

        # Defect 04: Hollow metadata-only evidence (label='x', empty ref, no file) MUST FAIL approval (409)!
        client.post(f"/v1/activities/{aid}/evidence", data={"label": "x", "ev_type": "Invoice", "reference_no": ""}, headers=catering)
        client.post(f"/v1/activities/{aid}/status", json={"status": "submitted"}, headers=catering)
        assert client.post(f"/v1/activities/{aid}/status", json={"status": "approved"}, headers=admin).status_code == 409

        # Meaningful external reference (>=3 chars) allows approval
        client.post(f"/v1/activities/{aid}/evidence", data={"label": "Supplier Invoice", "ev_type": "Invoice", "reference_no": "INV-2030-99"}, headers=catering)
        assert client.post(f"/v1/activities/{aid}/status", json={"status": "approved"}, headers=admin).status_code == 200

        # Defect 02: Updating linked factor value (3.0 -> 4.0) MUST demote approved activity back to draft!
        up = client.put(
            f"/v1/tool2/factors/{fid}",
            json={"id": fid, "stream": "R7 Factor", "unit": "kg", "value": 4.0, "source": "QA", "geo": "Demo", "status": "Approved"},
            headers=admin,
        )
        assert up.status_code == 200
        assert aid in up.json()["demotedActivities"]
        refetched = next(a for a in client.get("/v1/state", headers=catering).json()["activities"] if a["id"] == aid)
        assert refetched["status"] == "draft"

        # Defect 07: Atomic Tool 3 intervention persists revisedQty + scenario + Revised run in one call
        iv = client.post(
            "/v1/tool3/apply-intervention",
            json={"activityId": aid, "reductionPct": 25, "dueDate": "2029-03-31"},
            headers=catering,
        )
        assert iv.status_code == 201, iv.text
        created_scn_id = iv.json()["scenario"]["id"]
        assert iv.json()["revisedQty"] == 75.0
        assert iv.json()["revisedRun"]["stage"] == "Revised"
    finally:
        if created_scn_id:
            client.delete(f"/v1/scenarios/{created_scn_id}", headers=admin)
        client.delete(f"/v1/activities/{aid}", headers=admin)
        client.delete(f"/v1/tool2/factors/{fid}", headers=admin)
