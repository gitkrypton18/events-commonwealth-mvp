"""Tests for operational Excel Register + Categories engine (no Excel dumping — live DB generation)."""
from fastapi.testclient import TestClient

from app.main import app
from app.seed import seed_all

seed_all()
client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    r = client.post("/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_register_categories_and_fa3_vs_fa23_disambiguation():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    cats = client.get("/v1/register/categories", headers=admin)
    assert cats.status_code == 200
    assert cats.json()["count"] == 23

    fa3 = client.get("/v1/register/fa/3/summary", headers=admin).json()
    fa23 = client.get("/v1/register/fa/23/summary", headers=admin).json()
    assert fa3["bookedCount"] == 4 and fa3["sharedCount"] == 8
    assert fa23["bookedCount"] == 9 and fa23["sharedCount"] == 4


def test_generate_fa_plan_idempotent_double_count_safe_and_rbac():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")

    # Catering (FA 08) cannot generate FA 03 plan
    assert (
        client.post("/v1/register/fa/3/generate-plan", json={"includeShared": True}, headers=catering).status_code
        == 403
    )

    # Admin generates FA 03 (Anti-Doping) plan including Shared dedupe references
    gen1 = client.post("/v1/register/fa/3/generate-plan", json={"includeShared": True}, headers=admin)
    assert gen1.status_code == 201, gen1.text
    body1 = gen1.json()
    assert body1["createdCount"] + body1["skippedCount"] == 12

    # Idempotent: calling again creates 0 duplicates
    gen2 = client.post("/v1/register/fa/3/generate-plan", json={"includeShared": True}, headers=admin)
    assert gen2.status_code == 201
    assert gen2.json()["createdCount"] == 0

    # Verify Shared rows cannot double count (isSharedReference=True & attributionSharePct=0)
    state = client.get("/v1/state", headers=admin).json()
    fa3_shared = [
        a for a in state["activities"]
        if a["faNo"] == 3 and a["id"].startswith("REG-FA03-") and a.get("excelRating") == "Shared"
    ]
    assert len(fa3_shared) == 8
    assert all(a["isSharedReference"] is True and a["attributionSharePct"] == 0 for a in fa3_shared)

    # Cleanup generated QA rows so seed stays pristine (44 original rows)
    for aid in body1["createdIds"]:
        client.delete(f"/v1/activities/{aid}", headers=admin)
