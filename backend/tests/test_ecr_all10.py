"""Comprehensive automated verification for ALL 10 Engineering Change Request items."""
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


def test_ecr_1_2_automap_and_inline_gates():
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    aid = f"QA-ECR1-{uuid.uuid4().hex[:4].upper()}"
    aid_ne = f"QA-ECR2-{uuid.uuid4().hex[:4].upper()}"
    try:
        # Item 1: Plain-English activity auto-maps to IOC category & Scope without user picking codes
        r = client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid, "faNo": 8, "activityName": "Kitchen LPG Cooking Stoves",
                    "ownerName": "Catering Lead", "boundaryDecision": "full",
                    "autoMap": True, "referenceQty": 20, "unit": "kg",
                    "factorId": "EF-DEFRA-LPG-01", "attributionSharePct": 100,
                }
            },
            headers=catering,
        )
        assert r.status_code == 201, r.text
        assert r.json()["iocCategoryId"] == "1.10"
        assert r.json()["scope"] == "Scope 1"

        # Item 2: Gate 1 Non-Emitting requires one-line justification (422 if missing)
        bad = client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid_ne, "faNo": 8, "activityName": "Admin Desk Review",
                    "ownerName": "Catering Lead", "boundaryDecision": "excluded",
                    "exclusionReason": "",
                    "screening": {"inGamesScope": True, "generatesEmissions": False, "nonEmittingJustification": ""},
                }
            },
            headers=catering,
        )
        assert bad.status_code == 422
        good = client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid_ne, "faNo": 8, "activityName": "Admin Desk Review",
                    "ownerName": "Catering Lead", "boundaryDecision": "excluded",
                    "exclusionReason": "Purely clerical review, zero energy/fuel use.",
                    "screening": {"inGamesScope": True, "generatesEmissions": False, "nonEmittingJustification": "Purely clerical review, zero energy/fuel use."},
                }
            },
            headers=catering,
        )
        assert good.status_code == 201, good.text
    finally:
        client.delete(f"/v1/activities/{aid}", headers=admin)
        client.delete(f"/v1/activities/{aid_ne}", headers=admin)


def test_ecr_3_4_5_hierarchy_autologin_sod_lock_and_external_verifier_queue():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")
    reviewer = _login("reviewer@amdavad2030.local", "EwReview@2030!")
    aid = f"QA-ECR345-{uuid.uuid4().hex[:4].upper()}"
    supplier_email = f"sup.{uuid.uuid4().hex[:5]}@vendor.local"
    try:
        r = client.post(
            "/v1/activities",
            json={
                "record": {
                    "id": aid, "faNo": 8, "activityName": "Venue Catering Hub",
                    "ownerName": "Catering Lead", "boundaryDecision": "full",
                    "autoMap": True, "referenceQty": 50, "unit": "kg",
                    "factorId": "EF-DEFRA-FOOD-01", "attributionSharePct": 100,
                }
            },
            headers=catering,
        )
        assert r.status_code == 201, r.text

        # Item 3: Nested hierarchy: Activity -> Emission Source -> Source Stream -> Metering
        s = client.post(
            f"/v1/tool1/activities/{aid}/sources",
            json={"name": "Mobile Induction Kitchen", "ownershipMode": "rented", "eventUsedDays": 30, "assetLifeDays": 300},
            headers=catering,
        )
        assert s.status_code == 201, s.text
        src_id = s.json()["id"]

        st = client.post(
            f"/v1/tool1/sources/{src_id}/streams",
            json={"name": "Purchased Food Ingredients", "streamType": "material", "unit": "kg"},
            headers=catering,
        )
        assert st.status_code == 201, st.text
        str_id = st.json()["id"]

        # Item 4: Self-approval separation-of-duties MUST block matching entry & approver email
        bad_mm = client.post(
            f"/v1/tool1/streams/{str_id}/metering",
            json={
                "method": "Invoice",
                "dataEntryType": "external_supplier",
                "dataEntryName": "Same Person",
                "dataEntryEmail": "catering@amdavad2030.local",
                "approverEmail": "catering@amdavad2030.local",
            },
            headers=catering,
        )
        assert bad_mm.status_code == 422

        # Auto-provision scoped Tool 2 login for external supplier
        mm = client.post(
            f"/v1/tool1/streams/{str_id}/metering",
            json={
                "method": "Invoice",
                "dataEntryType": "external_supplier",
                "dataEntryName": "Vendor Co",
                "dataEntryEmail": supplier_email,
                "approverName": "Catering Lead",
                "approverEmail": "catering@amdavad2030.local",
                "autoProvisionLogin": True,
            },
            headers=catering,
        )
        assert mm.status_code == 201, mm.text
        prov = mm.json()["provisionedLogin"]
        assert prov["created"] is True
        sup_hdr = _login(supplier_email, prov["temporaryPassword"])

        # Scoped supplier ONLY sees assigned activity in /v1/state!
        sup_state = client.get("/v1/state", headers=sup_hdr).json()
        assert [a["id"] for a in sup_state["activities"]] == [aid]

        # Supplier uploads proof & submits
        ev = client.post(
            f"/v1/activities/{aid}/evidence",
            data={"label": "Vendor Invoice", "ev_type": "Invoice", "reference_no": "INV-SUP-99"},
            headers=sup_hdr,
        )
        assert ev.status_code == 200
        assert client.post(f"/v1/activities/{aid}/status", json={"status": "submitted"}, headers=sup_hdr).status_code == 200

        # Item 5: External Verifier MUST NOT see unapproved submitted record in verifier queue!
        vq_before = client.get("/v1/tool5/verifier-queue", headers=reviewer).json()
        assert aid not in [x["id"] for x in vq_before["records"]]

        # FA Owner approves -> LOCKED!
        fa_app = client.post(f"/v1/activities/{aid}/status", json={"status": "fa_approved"}, headers=catering)
        assert fa_app.status_code == 200, fa_app.text
        assert fa_app.json()["status"] == "fa_approved"

        # Editing locked record MUST return 409!
        assert client.put(f"/v1/activities/{aid}", json={"record": fa_app.json()}, headers=catering).status_code == 409

        # External Verifier NOW sees the FA-approved locked record and can verify it!
        vq_after = client.get("/v1/tool5/verifier-queue", headers=reviewer).json()
        assert aid in [x["id"] for x in vq_after["records"]]
        ver = client.post(f"/v1/activities/{aid}/status", json={"status": "verified", "reviewNote": "Checked."}, headers=reviewer)
        assert ver.status_code == 200, ver.text
        assert ver.json()["status"] == "verified"
    finally:
        client.delete(f"/v1/activities/{aid}", headers=admin)


def test_ecr_6_7_8_9_10_stages_ch9_register_tool3_and_factors():
    admin = _login("admin@amdavad2030.local", "EwAdmin@2030!")
    catering = _login("catering@amdavad2030.local", "EwCatering@2030!")

    # Item 10: No EF-DEMO placeholders remain in factor registry; CEA & DEFRA & EEIO exist
    reg = client.get("/v1/tool2/factor-registry", headers=admin).json()
    fids = {f["id"] for f in reg["factors"]}
    assert not any(fid.startswith("EF-DEMO") for fid in fids)
    assert "EF-CEA-GRID-V20" in fids
    assert "EF-DEFRA-HVO-01" in fids
    assert "EF-EEIO-GEN-01" in fids

    # Item 6: Spend-only Actual blocked without override; side-by-side 4-stage comparison works
    sc = client.get("/v1/tool2/stage-comparison", headers=admin)
    assert sc.status_code == 200
    assert set(sc.json()["stages"].keys()) == {"Initial", "Reference", "Revised", "Actual"}

    aid_spend = f"QA-SPEND-{uuid.uuid4().hex[:4].upper()}"
    aid_bio = f"QA-BIO-{uuid.uuid4().hex[:4].upper()}"
    aid_rent = f"QA-RENT-{uuid.uuid4().hex[:4].upper()}"
    aid_hydro = f"QA-HYD-{uuid.uuid4().hex[:4].upper()}"
    try:
        # Spend-only Actual blocked
        client.post(
            "/v1/activities",
            json={"record": {
                "id": aid_spend, "faNo": 8, "activityName": "Misc Spend",
                "ownerName": "Catering Lead", "boundaryDecision": "full",
                "unit": "INR-L", "factorId": "EF-EEIO-GEN-01",
                "referenceQty": 10, "actualQty": 8, "attributionSharePct": 100,
                "stageConfigs": {"Actual": {"qty": 8, "unit": "INR-L", "factorId": "EF-EEIO-GEN-01", "dataQuality": "Low"}},
            }},
            headers=catering,
        )
        run_act = client.post("/v1/tool2/runs", json={"stage": "Actual", "scope2Method": "location"}, headers=catering).json()
        spend_ln = next(ln for ln in client.get(f"/v1/tool2/runs/{run_act['id']}", headers=catering).json()["results"] if ln["id"] == aid_spend)
        assert spend_ln["status"] == "GAP"

        # Item 7 Sec 9.3: Biogenic CO2 reported outside Scopes 1-3
        client.post(
            "/v1/activities",
            json={"record": {
                "id": aid_bio, "faNo": 8, "activityName": "HVO Biofuel",
                "ownerName": "Catering Lead", "boundaryDecision": "full",
                "scope": "Scope 1", "unit": "L", "factorId": "EF-DEFRA-HVO-01",
                "referenceQty": 100, "attributionSharePct": 100, "ch9": {"isBiogenic": True},
            }},
            headers=catering,
        )
        run_bio = client.post("/v1/tool2/runs", json={"stage": "Reference", "scope2Method": "location"}, headers=catering).json()
        assert run_bio["biogenicKg"] == 250.0  # 100 L * 2.5 kg CO2 bio/L outside Scopes!

        # Item 7 Sec 9.2: Rented asset time-proportion allocation (30/300 = 10%)
        client.post(
            "/v1/activities",
            json={"record": {
                "id": aid_rent, "faNo": 8, "activityName": "Hired Food Chiller",
                "ownerName": "Catering Lead", "boundaryDecision": "full",
                "scope": "Scope 3", "unit": "kg", "factorId": "EF-DEFRA-FOOD-01",
                "referenceQty": 100, "attributionSharePct": 100,
                "ch9": {"ownershipMode": "rented", "eventUsedDays": 30, "assetLifeDays": 300},
            }},
            headers=catering,
        )
        run_rent = client.post("/v1/tool2/runs", json={"stage": "Reference", "scope2Method": "location"}, headers=catering).json()
        rent_ln = next(ln for ln in client.get(f"/v1/tool2/runs/{run_rent['id']}", headers=catering).json()["results"] if ln["id"] == aid_rent)
        assert rent_ln["kgCO2e"] == 30.0  # 100 * 3.0 * (30/300)

        # Item 7 Sec 9.1: Large hydro blocked from market-based green power!
        assert client.post(
            "/v1/activities",
            json={"record": {
                "id": aid_hydro, "faNo": 8, "activityName": "Hydro Power",
                "ownerName": "Catering Lead", "boundaryDecision": "full",
                "scope": "Scope 2", "unit": "kWh", "factorId": "EF-CEA-GRID-2024",
                "isLargeHydro": True, "scope2Claim": "market", "referenceQty": 100,
            }},
            headers=catering,
        ).status_code == 422

        # Item 9: Tool 3 live baseline reads directly from SQLite Reference totals
        lb = client.get("/v1/tool3/live-baseline", headers=admin)
        assert lb.status_code == 200
        assert lb.json()["totalRefKg"] > 0
        assert lb.json()["cateringKg"] > 0

        # Item 8: Spectator travel consolidation check (FA 37 Ticketing -> FA 31 Spectator Services)
        gen = client.post("/v1/register/fa/37/generate-plan", json={"includeShared": True}, headers=admin)
        assert gen.status_code == 201
        acts_37 = [a for a in client.get("/v1/state", headers=admin).json()["activities"] if a["id"] == "REG-FA37-3.9"]
        assert acts_37 and acts_37[0]["isSharedReference"] is True and acts_37[0]["iocCategoryId"] == "3.2"
        for a in [x for x in client.get("/v1/state", headers=admin).json()["activities"] if x["id"].startswith("REG-FA37-")]:
            client.delete(f"/v1/activities/{a['id']}", headers=admin)
    finally:
        for x in (aid_spend, aid_bio, aid_rent, aid_hydro):
            client.delete(f"/v1/activities/{x}", headers=admin)
