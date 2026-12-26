"""Round-8 regression tests closing Defects A, B, C, and E."""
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


def test_r8_defect_a_tool3_uses_immutable_baseline_and_blocks_excluded_or_bad_run():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")

    fid = f"EF-R8A-{uuid.uuid4().hex[:4].upper()}"
    aid = f"QA-R8A-{uuid.uuid4().hex[:4].upper()}"
    aid_exc = f"QA-R8E-{uuid.uuid4().hex[:4].upper()}"
    scn_id = None
    try:
        client.post(
            "/v1/tool2/factors",
            json={"id": fid, "stream": "R8A", "unit": "kg", "value": 3.0, "source": "QA-Src", "geo": "IN", "status": "Approved"},
            headers=admin,
        )
        client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid, "faNo": 8, "activityName": "R8A Baseline",
                    "ownerName": "Catering Lead", "scope": "Scope 3", "boundaryDecision": "full",
                    "referenceQty": 100, "unit": "kg", "factorId": fid, "attributionSharePct": 100,
                }
            },
            headers=catering,
        )
        client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid_exc, "faNo": 8, "activityName": "R8E Excluded",
                    "ownerName": "Catering Lead", "scope": "Scope 3", "boundaryDecision": "excluded",
                    "exclusionReason": "Test excluded activity rationale.", "evidence": [{"label": "Proof", "type": "Invoice", "referenceNo": "EXC-1"}],
                    "referenceQty": 50, "unit": "kg", "factorId": fid, "attributionSharePct": 100,
                }
            },
            headers=catering,
        )
        # Freeze baseline while factor=3.0 (100 * 3 = 300 kg)
        client.post("/v1/reference/unfreeze", headers=admin)
        frz = client.post("/v1/reference/freeze?run_policy=working_draft", headers=admin).json()
        frozen_id = frz["frozenRunId"]

        # Update live factor 3.0 -> 4.0
        client.put(
            f"/v1/tool2/factors/{fid}",
            json={"id": fid, "stream": "R8A", "unit": "kg", "value": 4.0, "source": "QA-Src", "geo": "IN", "status": "Approved"},
            headers=admin,
        )

        # Invalid baselineRunId -> 404
        assert (
            client.post("/v1/tool3/apply-intervention", json={"activityId": aid, "reductionPct": 25, "baselineRunId": "RUN-BAD"}, headers=catering).status_code
            == 404
        )
        # Excluded activity -> 422
        assert (
            client.post("/v1/tool3/apply-intervention", json={"activityId": aid_exc, "reductionPct": 25, "baselineRunId": frozen_id}, headers=catering).status_code
            == 422
        )

        # Valid call MUST compute baselineKg from FROZEN snapshot (300.0 kg), NOT live factor (400.0 kg)!
        iv = client.post(
            "/v1/tool3/apply-intervention",
            json={"activityId": aid, "reductionPct": 25, "baselineRunId": frozen_id},
            headers=catering,
        )
        assert iv.status_code == 201, iv.text
        scn_id = iv.json()["scenario"]["id"]
        assert iv.json()["scenario"]["baselineKg"] == 300.0
    finally:
        if scn_id:
            client.delete(f"/v1/scenarios/{scn_id}", headers=admin)
        client.delete(f"/v1/activities/{aid}", headers=admin)
        client.delete(f"/v1/activities/{aid_exc}", headers=admin)
        client.post("/v1/reference/unfreeze", headers=admin)


def test_r8_defect_b_c_factor_delete_blocked_source_geo_demotes_and_policy_protected():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")

    fid = f"EF-R8B-{uuid.uuid4().hex[:4].upper()}"
    aid = f"QA-R8B-{uuid.uuid4().hex[:4].upper()}"
    try:
        client.post(
            "/v1/tool2/factors",
            json={"id": fid, "stream": "R8B", "unit": "kg", "value": 2.0, "source": "Src-V1", "geo": "IN", "status": "Approved"},
            headers=admin,
        )
        client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid, "faNo": 8, "activityName": "R8B Protected Factor",
                    "ownerName": "Catering Lead", "scope": "Scope 3", "boundaryDecision": "full",
                    "referenceQty": 100, "unit": "kg", "factorId": fid, "attributionSharePct": 100,
                }
            },
            headers=catering,
        )
        client.post(f"/v1/activities/{aid}/evidence", data={"label": "Bill", "ev_type": "Invoice", "reference_no": "INV-R8B"}, headers=catering)
        client.post(f"/v1/activities/{aid}/status", json={"status": "submitted"}, headers=catering)
        assert client.post(f"/v1/activities/{aid}/status", json={"status": "approved"}, headers=admin).status_code == 200

        # Defect B1: Deleting a referenced factor MUST fail with 409 Conflict!
        assert client.delete(f"/v1/tool2/factors/{fid}", headers=admin).status_code == 409

        # Defect B2: Changing source/geo alone MUST demote approved dependent activity to draft!
        up = client.put(
            f"/v1/tool2/factors/{fid}",
            json={"id": fid, "stream": "R8B", "unit": "kg", "value": 2.0, "source": "Src-V2", "geo": "GJ", "status": "Approved"},
            headers=admin,
        )
        assert up.status_code == 200
        assert aid in up.json()["demotedActivities"]

        # Defect C: frozenRunPolicy cannot be spoofed via PUT /v1/event-meta!
        client.post("/v1/reference/unfreeze", headers=admin)
        frz = client.post("/v1/reference/freeze?run_policy=working_draft", headers=admin).json()
        meta = client.get("/v1/state", headers=admin).json()["eventMeta"]
        meta["frozenRunPolicy"] = "approved_only"
        put_meta = client.put("/v1/event-meta", json=meta, headers=admin).json()["eventMeta"]
        assert put_meta["frozenRunPolicy"] == "working_draft"
        ds = client.get(f"/v1/tool2/dashboard-summary?run_id={frz['frozenRunId']}", headers=admin).json()
        assert ds["frozenRunPolicy"] == "working_draft"
    finally:
        client.delete(f"/v1/activities/{aid}", headers=admin)
        client.post("/v1/reference/unfreeze", headers=admin)
