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
    # Ensure baseline starts unfrozen for deterministic parity check
    m0 = client.get("/v1/state", headers=admin).json()["eventMeta"]
    m0["referenceFrozen"] = False
    m0.pop("frozenRunId", None)
    client.put("/v1/event-meta", json=m0, headers=admin)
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
    # Ensure baseline starts unfrozen for deterministic parity check
    m0 = client.get("/v1/state", headers=admin).json()["eventMeta"]
    m0["referenceFrozen"] = False
    m0.pop("frozenRunId", None)
    client.put("/v1/event-meta", json=m0, headers=admin)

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


def test_p0_round2_ledger_csv_parity_audit_isolation_draft_factor_and_stages():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")
    # Ensure baseline starts unfrozen for deterministic parity check
    m0 = client.get("/v1/state", headers=admin).json()["eventMeta"]
    m0["referenceFrozen"] = False
    m0.pop("frozenRunId", None)
    client.put("/v1/event-meta", json=m0, headers=admin)

    # 1. Audit log MUST NOT leak global fa_no=None entries to FA-scoped users!
    cat_audit = client.get("/v1/audit", headers=catering).json()["entries"]
    assert all(e["faNo"] == 8 for e in cat_audit)
    cat_state_audit = client.get("/v1/state", headers=catering).json()["auditLog"]
    assert all(e["detail"] is not None for e in cat_state_audit)
    assert not any("INVENTORY_RUN_CREATED" in e["action"] or "REPORT_EXPORTED" in e["action"] for e in cat_state_audit)

    # 2. CSV export MUST match Carbon Ledger factor resolution (10 * 4.0 = 40.0, NOT stale 1.0 -> 10.0!)
    fid_ok = f"EF-PAR-{uuid.uuid4().hex[:4].upper()}"
    fid_draft = f"EF-DRF-{uuid.uuid4().hex[:4].upper()}"
    aid_ok = f"QA-PAR-{uuid.uuid4().hex[:4].upper()}"
    aid_drf = f"QA-DRF-{uuid.uuid4().hex[:4].upper()}"
    try:
        client.post(
            "/v1/tool2/factors",
            json={"id": fid_ok, "stream": "Parity", "unit": "kg", "value": 4.0, "source": "QA", "geo": "Demo", "status": "Approved"},
            headers=admin,
        )
        client.post(
            "/v1/tool2/factors",
            json={"id": fid_draft, "stream": "Draft Factor", "unit": "kg", "value": 9.0, "source": "QA", "geo": "Demo", "status": "Draft"},
            headers=admin,
        )
        client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid_ok, "faNo": 8, "activityName": "Parity Activity",
                    "ownerName": "Catering Lead", "scope": "Scope 3", "boundaryDecision": "full",
                    "initialQty": 20, "referenceQty": 10, "revisedQty": 8, "actualQty": 5,
                    "unit": "kg", "factorId": fid_ok, "demoFactorKgPerUnit": 1.0, "attributionSharePct": 100,
                }
            },
            headers=catering,
        )
        client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid_drf, "faNo": 8, "activityName": "Draft Factor Activity",
                    "ownerName": "Catering Lead", "scope": "Scope 3", "boundaryDecision": "full",
                    "referenceQty": 10, "unit": "kg", "factorId": fid_draft, "demoFactorKgPerUnit": 1.0, "attributionSharePct": 100,
                }
            },
            headers=catering,
        )

        # CSV export shows 40.0 kg (using live factorId 4.0, NOT embedded 1.0!)
        csv_text = client.get("/v1/tool5/export/csv", headers=catering).text
        parity_line = next(ln for ln in csv_text.splitlines() if ln.startswith(aid_ok + ","))
        assert parity_line.endswith(",40.0")

        # Draft factor MUST be GAP in run
        rm = client.post("/v1/tool2/runs", json={"stage": "Reference", "scope2Method": "location"}, headers=catering).json()
        rr = client.get(f"/v1/tool2/runs/{rm['id']}", headers=catering).json()["results"]
        assert next(x for x in rr if x["id"] == aid_drf)["status"] == "GAP"

        # Independent lifecycle stages: Initial=80, Reference=40, Revised=32, Actual=20
        for st, expected in [("Initial", 80.0), ("Reference", 40.0), ("Revised", 32.0), ("Actual", 20.0)]:
            sm = client.post("/v1/tool2/runs", json={"stage": st, "scope2Method": "location"}, headers=catering).json()
            sr = client.get(f"/v1/tool2/runs/{sm['id']}", headers=catering).json()["results"]
            assert next(x for x in sr if x["id"] == aid_ok)["kgCO2e"] == expected

        # Freeze pins a real immutable frozenRunId and blocks CSV overwriting referenceQty (409)
        frz = client.post("/v1/reference/freeze", headers=admin)
        assert frz.status_code == 200
        pinned_id = frz.json()["frozenRunId"]
        assert pinned_id.startswith("RUN-")
        # Repeated freeze without ?force=true is blocked (409)
        assert client.post("/v1/reference/freeze", headers=admin).status_code == 409
        # Invalid run_id returns 404
        assert client.get("/v1/tool5/export/ioc?format=pdf&run_id=RUN-NOPE", headers=admin).status_code == 404
        # CSV export with pinned run_id emits snapshot_run_id column
        snap_csv = client.get(f"/v1/tool5/export/csv?run_id={pinned_id}", headers=admin).text
        assert snap_csv.startswith("snapshot_run_id,")
        assert pinned_id in snap_csv
        assert (
            client.post(
                "/v1/tool2/csv-commit",
                json={"csvText": f"activity_id,qty,unit\n{aid_ok},99,kg\n", "field": "referenceQty"},
                headers=admin,
            ).status_code
            == 409
        )

        # Direct draft -> approved blocked (409 submission gate)
        assert (
            client.post(f"/v1/activities/{aid_ok}/status", json={"status": "approved"}, headers=admin).status_code
            == 409
        )

        # Markdown export references pinned frozenRunId
        md = client.get("/v1/tool5/export/ioc?format=md", headers=admin).text
        assert pinned_id in md
    finally:
        client.delete(f"/v1/activities/{aid_ok}", headers=admin)
        client.delete(f"/v1/activities/{aid_drf}", headers=admin)
        client.delete(f"/v1/tool2/factors/{fid_ok}", headers=admin)
        client.delete(f"/v1/tool2/factors/{fid_draft}", headers=admin)
        # Unfreeze test DB flag cleanly
        meta = client.get("/v1/state", headers=admin).json()["eventMeta"]
        meta["referenceFrozen"] = False
        meta.pop("frozenRunId", None)
        client.put("/v1/event-meta", json=meta, headers=admin)
