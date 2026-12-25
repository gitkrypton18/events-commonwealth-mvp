"""Tests for Tools 3, 4, and 5 DB-backed APIs, RBAC, anti-greenwashing guardrail, and SHA-256 exports."""
from fastapi.testclient import TestClient

from app.main import app
from app.seed import seed_all

seed_all()
client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    r = client.post("/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_tool3_config_persistence_and_rbac():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")

    # Read config
    g = client.get("/v1/tool3/config", headers=admin)
    assert g.status_code == 200
    orig = g.json()
    assert orig["baselineGamesT"] == 200000

    # FA owner blocked from modifying official abatement config
    bad = client.put("/v1/tool3/config", json={**orig, "venueReusePct": 99}, headers=catering)
    assert bad.status_code == 403

    # Admin saves config and version increments
    updated = {**orig, "ebusFleetPct": 75, "reGridPct": 90}
    p = client.put("/v1/tool3/config", json=updated, headers=admin)
    assert p.status_code == 200
    assert p.json()["ebusFleetPct"] == 75
    assert p.json()["reGridPct"] == 90
    assert p.json()["version"] == orig["version"] + 1

    # Restore default for clean demo state
    client.put("/v1/tool3/config", json=orig, headers=admin)


def test_tool4_bids_crud_and_assets_update():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    office = _login("office@amdavad2030.local", "EwOffice@2030!")

    r = client.get("/v1/tool4/bids", headers=admin)
    assert r.status_code == 200
    assert len(r.json()["bids"]) >= 3

    # FA owner cannot create/edit bids
    assert (
        client.post(
            "/v1/tool4/bids",
            json={"vendor": "Unauthorized Vendor", "codeSigned": True},
            headers=office,
        ).status_code
        == 403
    )

    # Admin creates, updates, and deletes a bid
    cr = client.post(
        "/v1/tool4/bids",
        json={
            "packageName": "Shuttle Operations RFP",
            "vendor": "Gujarat EV Mobility Pvt Ltd",
            "codeSigned": False,
            "priceScore": 84,
            "qualityScore": 90,
            "sustainScore": 95,
            "localPct": 90,
        },
        headers=admin,
    )
    assert cr.status_code == 201, cr.text
    bid = cr.json()
    bid_id = bid["id"]

    up = client.put(
        f"/v1/tool4/bids/{bid_id}",
        json={**bid, "codeSigned": True},
        headers=admin,
    )
    assert up.status_code == 200
    assert up.json()["codeSigned"] is True

    dl = client.delete(f"/v1/tool4/bids/{bid_id}", headers=admin)
    assert dl.status_code == 200

    # Asset reuse update
    assets = client.get("/v1/tool4/assets", headers=admin).json()["assets"]
    assert len(assets) >= 4
    first = assets[0]
    a_up = client.put(
        f"/v1/tool4/assets/{first['id']}",
        json={**first, "qtyPct": 97},
        headers=admin,
    )
    assert a_up.status_code == 200
    assert a_up.json()["qtyPct"] == 97
    # Restore
    client.put(f"/v1/tool4/assets/{first['id']}", json=first, headers=admin)


def test_tool5_registry_anti_greenwashing_and_sha256_exports():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")

    # Registry read
    reg = client.get("/v1/tool5/registry", headers=admin)
    assert reg.status_code == 200
    assert len(reg.json()["entries"]) >= 4

    # FA owner blocked from adding registry entries
    assert (
        client.post(
            "/v1/tool5/registry",
            json={
                "entryType": "credit_retirement",
                "standard": "Verra VCS",
                "projectName": "Unauthorized Entry",
            },
            headers=catering,
        ).status_code
        == 403
    )

    # Hard 422 anti-greenwashing guardrail: Green Credit CANNOT be logged as carbon offset
    bad = client.post(
        "/v1/tool5/registry",
        json={
            "entryType": "credit_retirement",
            "standard": "India Green Credit Programme",
            "projectName": "AMC Plantation Green Credit",
            "volumeTco2e": 5000,
        },
        headers=admin,
    )
    assert bad.status_code == 422
    assert "Green Credits are NOT carbon offsets" in bad.json()["detail"]

    # Allowed inside green_credit_csr
    ok = client.post(
        "/v1/tool5/registry",
        json={
            "entryType": "green_credit_csr",
            "standard": "India Green Credit Programme",
            "projectName": "Test CSR Plantation",
            "volumeTco2e": 0,
            "status": "Proposed",
        },
        headers=admin,
    )
    assert ok.status_code == 201
    created_id = ok.json()["id"]
    assert client.delete(f"/v1/tool5/registry/{created_id}", headers=admin).status_code == 200

    # Server-side exports return X-Content-SHA256 and write REPORT_EXPORTED audit entry
    for kind in ("ioc", "gri", "scorecard", "csv"):
        exp = client.get(f"/v1/tool5/export/{kind}", headers=admin)
        assert exp.status_code == 200, f"{kind}: {exp.text}"
        sha = exp.headers.get("X-Content-SHA256")
        assert sha and len(sha) == 64
        assert len(exp.content) > 50

    # Verify audit log captured REPORT_EXPORTED
    state = client.get("/v1/state", headers=admin).json()
    actions = [e["action"] for e in state["auditLog"]]
    assert "REPORT_EXPORTED" in actions
