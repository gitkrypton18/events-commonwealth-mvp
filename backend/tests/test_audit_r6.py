"""Round-6 regression tests closing frozen dashboard drift, embedded factor block, evidence gate, and scoped report counts."""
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


def test_r6_frozen_dashboard_immutable_and_404_missing_run():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")

    # Nonexistent run_id returns 404 (not 200!)
    assert client.get("/v1/tool2/dashboard-summary?run_id=RUN-NOPE", headers=admin).status_code == 404

    client.post("/v1/reference/unfreeze", headers=admin)
    frz = client.post("/v1/reference/freeze", headers=admin).json()
    frozen_id = frz["frozenRunId"]
    frozen_total = frz["totalKg"]

    aid = f"QA-R6-{uuid.uuid4().hex[:5].upper()}"
    try:
        # Add +200 kg live activity AFTER freeze
        client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid, "faNo": 8, "activityName": "Post-Freeze +200kg",
                    "ownerName": "Catering Lead", "scope": "Scope 3", "boundaryDecision": "full",
                    "referenceQty": 100, "unit": "kg", "demoFactorKgPerUnit": 2.0, "attributionSharePct": 100,
                }
            },
            headers=catering,
        )

        # Frozen dashboard summary MUST stay EXACTLY frozen_total (NOT +200!)
        snap = client.get(f"/v1/tool2/dashboard-summary?run_id={frozen_id}", headers=admin).json()
        assert snap["sourceMode"] == "snapshot"
        assert snap["refTotalKg"] == frozen_total

        # Explicit live mode reflects +200 kg
        live = client.get("/v1/tool2/dashboard-summary?run_id=live", headers=admin).json()
        assert live["sourceMode"] == "live_working"
        assert round(live["refTotalKg"] - frozen_total, 2) == 200.0

        # Scoped Catering Markdown export reports ONLY Catering's line count (5), NOT global (40)!
        md = client.get(f"/v1/tool5/export/ioc?format=md&run_id={frozen_id}", headers=catering).text
        assert "(5 records)" in md
    finally:
        client.delete(f"/v1/activities/{aid}", headers=admin)
        client.post("/v1/reference/unfreeze", headers=admin)


def test_r6_evidence_gate_on_approve_and_approved_only_blocks_embedded():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")

    aid = f"QA-EMB-{uuid.uuid4().hex[:5].upper()}"
    try:
        client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid, "faNo": 8, "activityName": "Embedded Factor No Proof",
                    "ownerName": "Catering Lead", "scope": "Scope 3", "boundaryDecision": "full",
                    "referenceQty": 100, "unit": "kg", "demoFactorKgPerUnit": 2.0, "attributionSharePct": 100,
                }
            },
            headers=catering,
        )
        # Submit
        assert client.post(f"/v1/activities/{aid}/status", json={"status": "submitted"}, headers=catering).status_code == 200
        # Approve WITHOUT evidence -> 409 Conflict!
        assert client.post(f"/v1/activities/{aid}/status", json={"status": "approved"}, headers=admin).status_code == 409

        # Attach substantive evidence (meaningful external reference) -> Approve succeeds
        client.post(f"/v1/activities/{aid}/evidence", data={"label": "Proof", "ev_type": "Invoice", "reference_no": "INV-EMB-01"}, headers=catering)
        assert client.post(f"/v1/activities/{aid}/status", json={"status": "approved"}, headers=admin).status_code == 200

        # approved_only run MUST reject embedded (unregistered) factor as GAP!
        rm = client.post("/v1/tool2/runs", json={"stage": "Reference", "scope2Method": "location", "runPolicy": "approved_only"}, headers=catering).json()
        rr = client.get(f"/v1/tool2/runs/{rm['id']}", headers=catering).json()["results"]
        line = next(x for x in rr if x["id"] == aid)
        assert line["status"] == "GAP"
        assert "factorId" in (line.get("reason") or "")
    finally:
        client.delete(f"/v1/activities/{aid}", headers=admin)
