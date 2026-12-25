import os
import tempfile
from pathlib import Path

_tmp_dir = Path(tempfile.mkdtemp(prefix="ew_cwg_tool2_"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_tmp_dir / 'tool2_test.db').as_posix()}"

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402
from app.seed import seed_all  # noqa: E402

client = TestClient(app)


def setup_module():
    seed_all()


def login(email: str, password: str) -> dict:
    r = client.post("/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_factor_registry_and_catering_465_exact():
    hdr_cat = login("catering@amdavad2030.local", "EwCatering@2030!")
    reg = client.get("/v1/tool2/factor-registry", headers=hdr_cat).json()
    assert len(reg["gases"]) == 7
    assert len(reg["factors"]) >= 10

    run = client.post(
        "/v1/tool2/runs",
        headers=hdr_cat,
        json={"stage": "Reference", "scope2Method": "location", "reTariffPct": 0},
    )
    assert run.status_code == 200
    assert run.json()["totalKg"] == 465.0  # Exact Prototype Proposal p.12 worked example!

    # Verify lineage detail endpoint returns pinned source rows scoped to Catering (FA 08)
    detail = client.get(f"/v1/tool2/runs/{run.json()['id']}", headers=hdr_cat)
    assert detail.status_code == 200
    rows = detail.json()["results"]
    assert len(rows) == 5
    assert all(r["faNo"] == 8 for r in rows)
    assert round(sum(r["kgCO2e"] for r in rows if r["kgCO2e"] is not None), 2) == 465.0


def test_office_admin_ref_and_actual_exact():
    hdr_off = login("office@amdavad2030.local", "EwOffice@2030!")
    ref = client.post(
        "/v1/tool2/runs",
        headers=hdr_off,
        json={"stage": "Reference", "scope2Method": "location"},
    ).json()
    assert ref["totalKg"] == 4650.0  # Prototype Proposal p.14 exact

    act = client.post(
        "/v1/tool2/runs",
        headers=hdr_off,
        json={"stage": "Actual", "scope2Method": "location"},
    ).json()
    assert act["totalKg"] == 4335.0  # Prototype Proposal p.14 exact


def test_csv_commit_rejects_unit_mismatch():
    hdr_admin = login("admin@amdavad2030.local", "EwAdmin@2030!")
    csv_text = "activity_id,qty,unit\nACT-CAT-01,105,kg\nACT-OFF-02,500,kWh\n"
    res = client.post(
        "/v1/tool2/csv-commit",
        headers=hdr_admin,
        json={"csvText": csv_text, "field": "actualQty"},
    ).json()
    assert len(res["committed"]) == 1
    assert res["committed"][0]["id"] == "ACT-CAT-01"
    assert len(res["rejected"]) == 1
    assert "UNIT MISMATCH" in res["rejected"][0]["reason"]
