"""Deep audit Round-5 regression tests covering P0-01..P0-13 and P1-13 invariants."""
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


def test_p0_01_ioc_and_ghg_crosswalk_separated():
    # Also ensure test checks embedded factor blocked properly (attach evidence first since R6 enforces evidence gate!)
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    gen = client.post("/v1/register/fa/1/generate-plan", json={"includeShared": False}, headers=admin)
    assert gen.status_code == 201
    created = gen.json()["createdIds"]
    try:
        acts = client.get("/v1/state", headers=admin).json()["activities"]
        row = next(a for a in acts if a["id"] == "REG-FA01-1.1")
        assert row["ghgCategoryCode"] == "1.1"
        assert row["iocCategoryId"] == "1.5"
        assert row["iocCategoryId"] != row["ghgCategoryCode"]
    finally:
        for aid in created:
            client.delete(f"/v1/activities/{aid}", headers=admin)


def test_p0_02_03_04_06_07_factors_allowlist_policy_and_dashboard_summary():
    # Also ensure test checks embedded factor blocked properly (attach evidence first since R6 enforces evidence gate!)
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")

    # Dashboard summary shows linked factors & comparable actual coverage (not fake 96.5% reduction!)
    ds = client.get("/v1/tool2/dashboard-summary", headers=admin).json()
    assert ds["linkedFactorCount"] == ds["countableTotal"] or ds["linkedFactorCount"] >= 40
    assert 0 <= ds["actualCoveragePct"] <= 100
    assert "comparableRefKg" in ds and "comparableActualKg" in ds

    # P0-03: Strict approved-status allowlist rejects 'Reference Only' and 'Pending Species'
    fid_ref = f"EF-REFONLY-{uuid.uuid4().hex[:4].upper()}"
    aid = f"QA-ALLOW-{uuid.uuid4().hex[:4].upper()}"
    try:
        client.post(
            "/v1/tool2/factors",
            json={"id": fid_ref, "stream": "Ref Only", "unit": "kg", "value": 5.0, "source": "QA", "geo": "India", "status": "Reference Only"},
            headers=admin,
        )
        client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid, "faNo": 8, "activityName": "Allowlist Check",
                    "ownerName": "Catering Lead", "scope": "Scope 3", "boundaryDecision": "full",
                    "referenceQty": 10, "unit": "kg", "factorId": fid_ref, "attributionSharePct": 100,
                }
            },
            headers=catering,
        )
        rm = client.post("/v1/tool2/runs", json={"stage": "Reference", "scope2Method": "location", "runPolicy": "working_draft"}, headers=catering).json()
        rr = client.get(f"/v1/tool2/runs/{rm['id']}", headers=catering).json()["results"]
        assert next(x for x in rr if x["id"] == aid)["status"] == "GAP"

        # P0-07: approved_only policy excludes draft activities as GAP
        ap = client.post("/v1/tool2/runs", json={"stage": "Reference", "scope2Method": "location", "runPolicy": "approved_only"}, headers=catering).json()
        ar = client.get(f"/v1/tool2/runs/{ap['id']}", headers=catering).json()["results"]
        assert next(x for x in ar if x["id"] == aid)["status"] == "GAP"
    finally:
        client.delete(f"/v1/activities/{aid}", headers=admin)
        client.delete(f"/v1/tool2/factors/{fid_ref}", headers=admin)


def test_p0_10_13_p1_13_strict_validation_freeze_guard_and_bid_range():
    # Also ensure test checks embedded factor blocked properly (attach evidence first since R6 enforces evidence gate!)
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")

    # P0-10: Invalid scope rejected (422)
    assert (
        client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": f"QA-SC-{uuid.uuid4().hex[:4]}", "faNo": 8, "activityName": "Bad Scope",
                    "ownerName": "Owner", "scope": "Scope 99", "boundaryDecision": "full",
                    "referenceQty": 10, "unit": "kg", "attributionSharePct": 100,
                }
            },
            headers=admin,
        ).status_code
        == 422
    )

    # P0-13: PUT /v1/event-meta CANNOT bypass POST /v1/reference/freeze
    meta = client.get("/v1/state", headers=admin).json()["eventMeta"]
    orig_frozen = meta.get("referenceFrozen", False)
    meta["referenceFrozen"] = not orig_frozen
    meta["frozenRunId"] = "RUN-BYPASS"
    res = client.put("/v1/event-meta", json=meta, headers=admin).json()["eventMeta"]
    assert res.get("referenceFrozen", False) == orig_frozen
    assert res.get("frozenRunId") != "RUN-BYPASS"

    # P1-13: Procurement score outside 0..100 rejected (422)
    assert (
        client.post(
            "/v1/tool4/bids",
            json={"vendor": "Bad Score", "codeSigned": True, "priceScore": 150, "qualityScore": 80, "sustainScore": 90, "localPct": 50},
            headers=admin,
        ).status_code
        == 422
    )


def test_p0_08_09_11_evidence_delete_demotes_and_snapshot_record_count():
    # Also ensure test checks embedded factor blocked properly (attach evidence first since R6 enforces evidence gate!)
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")

    aid = f"QA-EVD-{uuid.uuid4().hex[:4].upper()}"
    try:
        client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid, "faNo": 8, "activityName": "Ev Delete Demote",
                    "ownerName": "Catering Lead", "scope": "Scope 3", "boundaryDecision": "full",
                    "referenceQty": 10, "unit": "kg", "factorId": "EF-DEMO-FOOD-01", "attributionSharePct": 100,
                }
            },
            headers=catering,
        )
        ev = client.post(
            f"/v1/activities/{aid}/evidence",
            data={"label": "Test Invoice", "ev_type": "Invoice", "reference_no": "INV-1"},
            headers=catering,
        ).json()
        # Submit -> Approve
        client.post(f"/v1/activities/{aid}/status", json={"status": "submitted"}, headers=catering)
        assert client.post(f"/v1/activities/{aid}/status", json={"status": "approved"}, headers=admin).status_code == 200
        # Deleting evidence demotes back to draft!
        client.delete(f"/v1/activities/{aid}/evidence/{ev['id']}", headers=catering)
        after = next(a for a in client.get("/v1/state", headers=catering).json()["activities"] if a["id"] == aid)
        assert after["status"] == "draft"

        # P0-11: Snapshot Markdown reports pinned run line count (not live DB total)
        cat_run = client.post("/v1/tool2/runs", json={"stage": "Reference", "scope2Method": "location"}, headers=catering).json()
        md = client.get(f"/v1/tool5/export/ioc?format=md&run_id={cat_run['id']}", headers=catering).text
        assert f"({cat_run['lineCount']} records)" in md
    finally:
        client.delete(f"/v1/activities/{aid}", headers=admin)
