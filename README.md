# Amdavad 2030 · Event Sustainability & Carbon OS

A standalone, full-stack **Scope 1, 2 & 3 Event Sustainability and GHG Management Platform** built for the proposed **Amdavad 2030 Commonwealth Games** (EnviroWealth).

Powered by **FastAPI + SQLAlchemy 2.x + SQLite** (PostgreSQL-ready via `DATABASE_URL`) and **React 18 + Vite 6 + TypeScript + Tailwind CSS**, modeled on EnviroWealth's brand design system (`Manrope` + `DM Sans`, transparent logo, `#F8FBF6` emerald gridlines) and production backend patterns from `CCTS-VERSION-2.0`.

> **Visual User Guide:** Open [`Amdavad_2030_User_Guide.pdf`](./Amdavad_2030_User_Guide.pdf) (8-page landscape PDF with red callout boxes and arrows captured from the live running app).
>
> **Demo Credentials Directory:** Open [`Amdavad_2030_Demo_Logins.xlsx`](./Amdavad_2030_Demo_Logins.xlsx) in the repo root (all passwords are Argon2-hashed inside SQLite; never reuse demo credentials in production).

---

## System Architecture

```mermaid
flowchart TD
    U[Admin / FA Owners / Multi-Service Partners / Verifier / Leadership] --> E[EntryGate Login UI<br/>Argon2 + Role Tabs]
    E --> API[FastAPI Backend :8000<br/>RBAC · Rate Limit 429 · 30MB Guard 413 · Security Headers]
    API --> T1[Tool 1: Boundary & Monitoring Plan<br/>40 FAs · 29 Categories · Table 30 · Register Engine]
    API --> T2[Tool 2: 4-Stage Carbon Ledger<br/>Decimal Engine · Factor CRUD · Immutable Runs]
    API --> T3[Tool 3: Reduction Plan & Simulator<br/>Versioned Levers · Scenario Approvals · Gatekeeper]
    API --> T4[Tool 4: Procurement & Data Intake<br/>Bid Scoring · Code Gate · 21-Day RFP Guard · Reuse]
    API --> T5[Tool 5: Assurance & Audit Vault<br/>Validation/Verification · Segregated Registry · PDF]
    T1 & T2 & T3 & T4 & T5 --> DB[(SQLite: backend/amdavad2030.db<br/>Postgres-ready via DATABASE_URL)]
    T5 --> EXP[ReportLab PDF · Markdown · CSV · JSON<br/>SHA-256 Digest + Append-Only Audit Log]
```

---

## Repository Structure

```text
events-commonwealth-mvp/
├── backend/
│   ├── app/
│   │   ├── config.py                # Pydantic settings (SQLite default, Postgres-ready)
│   │   ├── db.py                    # SQLAlchemy 2.x models (14 tables) & WAL/FK setup
│   │   ├── main.py                  # FastAPI app, CORS, security/trace headers, /health, /ready
│   │   ├── manage.py                # CLI user manager (list-users, create-user, reset-password)
│   │   ├── security.py              # Argon2 hashing, sessions, RBAC, 429 login rate limiter
│   │   ├── seed.py                  # Idempotent DB seeder + Excel credentials generator
│   │   ├── data/
│   │   │   ├── excel_register.json  # 553 FA × GHG rows (324 booked + 229 Shared dedupe links)
│   │   │   └── excel_categories.json# 23 GHG Protocol categories (units, data, factor sources)
│   │   └── routes/
│   │       ├── auth.py              # Login/logout/me + Admin User Management CRUD
│   │       ├── data.py              # Activities, optimistic locking, checklist, freeze, scenarios
│   │       ├── register_engine.py   # 1-click Matrix/Register → Tool 1 plan generator
│   │       ├── evidence.py          # Real binary file upload/download (SHA-256 verified)
│   │       ├── tool2.py             # Decimal engine, Factor CRUD, CSV commit, run lineage
│   │       ├── tools345.py          # Tool 3 config, Tool 4 bids/assets, Tool 5 registry & PDF
│   │       └── audit.py             # Append-only audit log reader
│   ├── tests/                       # 17 automated pytest tests across 4 modules
│   ├── pytest.ini
│   ├── run.ps1                      # One-command Windows startup script
│   └── .env.example                 # Environment variable template (incl. Postgres URL)
├── frontend/
│   ├── public/                      # Offline Manrope & DM Sans fonts + EnviroWealth logos
│   └── src/
│       ├── api/client.ts            # Typed fetch client + Bearer/Cookie session handling
│       ├── components/
│       │   ├── EntryGate.tsx        # Login-first CCTS-style 440px entry screen
│       │   ├── AdminUsersModal.tsx  # In-app Admin User & FA scope management
│       │   ├── DemoWalkthroughDrawer.tsx # 7–10 min AMC presenter checklist
│       │   ├── OverviewView.tsx     # Calm executive KPIs, Scope 1/2/3 bars & shortcuts
│       │   ├── Tool1Hub.tsx         # Boundary, 8-Q Tree, Table 30, Materiality, Monitoring
│       │   ├── ExcelWorkbookViews.tsx # 40×23 Matrix, Heatmap, Read me & 1-click Generator
│       │   ├── Tool2Ledger.tsx      # 2A–2E, Factor CRUD, CSV commit & Lineage viewer
│       │   ├── Tool3Reductions.tsx  # Simulator, 3-way proof, live scenario approvals
│       │   ├── Tool4Procurement.tsx # Bid scoring, Code gate, 21-day RFP guard, reuse sliders
│       │   └── Tool5AuditVault.tsx  # Assurance queue, Registry, CRCAP, PDF/CSV/MD/JSON exports
│       ├── data/                    # Excel JSON exports, IOC 29 categories, 20 mapped FAs
│       ├── store/useAppStore.ts     # Server-synced state + offline preview fallback
│       └── utils/                   # Calculations & role-based UI permission helpers
├── Amdavad_2030_Demo_Logins.xlsx    # Local demo login directory (auto-generated by seed.py)
├── Amdavad_2030_User_Guide.pdf      # 8-page annotated visual user guide
└── README.md
```

---

## Quick Start (Windows / PowerShell + Anaconda)

### 1. Start the Backend (`http://127.0.0.1:8000`)
```powershell
cd x:\WEBSITES\events-commonwealth-mvp\backend
.\run.ps1            # optional: add -Lan to share on trusted office Wi-Fi
```
- Creates & idempotently seeds **SQLite** (`backend/amdavad2030.db`):
  - **9 Argon2-hashed user accounts**
  - **44 activities across 20 mapped Functional Areas**
  - **29 IOC category checklist rows**
  - **12 emission factors** (including CEA 2023–24 CO₂ `0.727 kg/kWh` and IPCC AR6 R32 `GWP 771` reference rows)
  - **3 procurement bids**, **4 asset reuse records**, **4 segregated registry entries**
- Interactive Swagger API docs: `http://127.0.0.1:8000/docs`
- Health & DB readiness checks: `GET /health` and `GET /ready`

### 2. Start the Frontend (`http://localhost:5173`)
```powershell
cd x:\WEBSITES\events-commonwealth-mvp\frontend
npm run dev
```
- Vite proxies `/v1` and `/health` straight to `http://127.0.0.1:8000`.
- Opens directly to the calm **login-first `EntryGate`**.

### 3. CLI User Management (`manage.py`)
```powershell
cd x:\WEBSITES\events-commonwealth-mvp\backend
python -m app.manage list-users
python -m app.manage create-user --email lead@amdavad2030.local --name "Lead Name" --role fa_owner --fas 14 --password "StrongPassword@1"
python -m app.manage reset-password --email office@amdavad2030.local --password "NewPassword@1"
```
*(Admins can also perform all user management directly inside the app via **Manage Users** in the sidebar.)*

---

## Roles & Access Control (RBAC)

| Role | Login Email(s) | Authority Scope | Write / Approve Permissions |
|---|---|---|---|
| **Sustainability Admin** | `admin@amdavad2030.local` | All 40 FAs | Full CRUD across Tools 1–5, Manage Users, Factor Registry, Freeze Baseline |
| **Reviewer / Verifier** | `reviewer@amdavad2030.local` | All 40 FAs | ISO 14064-3 Approve/Return, Freeze Baseline, Tool 3 config & scenarios, Tool 5 registry |
| **Leadership** | `leadership@amdavad2030.local` | All 40 FAs | Read-only executive dashboard & report exports (`403` on writes) |
| **FA Data Owners (5)** | `office`, `catering`, `accommodation`, `venue`, `transport` `@amdavad2030.local` | Assigned FA only | Edit/submit own FA only (`403` on cross-FA access) |
| **Delivery Partner** | `partner@amdavad2030.local` | FA 08, 11 & 22 | Single login, 3 isolated service tabs (Catering, Waste, Freight) |

---

## Functional Modules (Tools 1–5)

| Tool | Key Operational Capabilities | Database Tables |
|---|---|---|
| **Tool 1 · Boundary & Monitoring Plan** | 40 FA master register, 553-row Excel `Register` + 23 GHG `Categories` **1-click `Generate Plan` engine** (auto-marks `Shared` rows `isSharedReference=True` / `0%` attribution), 8-Q IOC Boundary Tree, IOC Table 30 4-path classifier, 29-category checklist, 5×5 materiality matrix, "No Owner, No Save", binary SHA-256 evidence locker, editable ISO 14064-3 Monitoring Plans, optimistic locking (`v{n}`) | `activities`, `evidence_files`, `category_checklist`, `register_decisions`, `event_meta` |
| **Tool 2 · 4-Stage Carbon Ledger** | **2A:** Physical templates + CSV dry-run/commit (rejects unit mismatches) + GL EEIO spend fallback · **2B:** Spectator & visiting-team sampling estimator · **2C:** 7 Kyoto gases + dual Location/Market Scope 2 + **DB-backed Emission Factor CRUD** · **2D:** IOC Table 5 DQ grading + 10–50% buffer slider · **2E:** Python `Decimal` formula proof + immutable `InventoryRun` snapshots + clickable **View Lineage** drilldown | `emission_factors`, `inventory_runs`, `activities` |
| **Tool 3 · Reduction Plan & Simulator** | Interactive what-if abatement simulator (persisted `v{n}` config), **3-way `Reference (4.650 t) vs Revised (4.235 t) vs Actual (4.335 t)` proof**, live action log with **Approve / In Progress / Delete** workflow, ISO 14068:2026 Offset Gatekeeper (`≥ 2` active actions), verified Glasgow 2026 `19,021 tCO₂e` breakdown | `abatement_config`, `scenarios` |
| **Tool 4 · Procurement & Supplier Data** | Supplier actuals intake (updates Tool 1/2 live), **ISO 20400 bid scoring CRUD** (default 20% sustainability weight), mandatory **Sourcing Code Go/No-Go gate**, **Forward RFP Schedule** with **21-day minimum bid window guard** & MSME/Social Value tracking, circular asset reuse sliders | `procurement_bids`, `asset_reuse_records`, `activities` |
| **Tool 5 · CRCAP & Audit Vault** | **ISO 14064-3 Assurance Queue** with **Pre-Games Validation (Forecasts)** vs **Post-Games Verification (Actuals)** toggles, append-only audit log, **segregated Carbon Credit / Nature Legacy / Green Credit CSR registry** (hard `422` block if Green Credits are logged as carbon offsets), CRCAP 2030 + **SWM Rules 2026** + **Lok Sabha Q2326** alignment, **ReportLab PDF**, `.md`, `.csv`, and `.json` exports with `X-Content-SHA256` | `credit_registry_entries`, `audit_log` |

### Verified Worked Calculations (Exact `pytest` Assertions)
- **Catering (FA 08, 5 separate streams):** `300 (food) + 30 (LPG) + 14 (microwave) + 21 (fridge) + 100 (refrigerant) =` **`465.0 kg CO₂e`**
- **Office Administration (FA 25):** Reference **`4,650.0 kg CO₂e`** (`4.650 t`), Revised Scenario **`4.235 t`**, Reviewed Actual **`4,335.0 kg CO₂e`** (`4.335 t`, `−0.315 t` vs. Reference / `+0.100 t` vs. Revised)

---

## Core API Endpoints

- **Health:** `GET /health`, `GET /ready`
- **Auth & Admin Users:** `POST /v1/auth/login`, `POST /v1/auth/logout`, `GET /v1/auth/me`, `GET /v1/auth/users`, `POST /v1/auth/users`, `PATCH /v1/auth/users/{id}/active`, `POST /v1/auth/users/{id}/reset-password`
- **Register Engine:** `GET /v1/register/categories`, `GET /v1/register/fa/{fa_no}/summary`, `POST /v1/register/fa/{fa_no}/generate-plan`
- **Tool 1 & Shared State:** `GET /v1/state`, `POST/PUT/DELETE /v1/activities`, `POST /v1/activities/{id}/status`, `POST/GET/DELETE /v1/activities/{id}/evidence`, `PUT /v1/checklist/{id}`, `PUT /v1/register-decisions/{row_id}`, `PUT /v1/event-meta`, `POST /v1/reference/freeze`
- **Tool 2:** `GET /v1/tool2/factor-registry`, `POST/PUT/DELETE /v1/tool2/factors`, `POST/GET /v1/tool2/runs`, `GET /v1/tool2/runs/{run_id}`, `POST /v1/tool2/csv-commit`
- **Tool 3:** `GET/PUT /v1/tool3/config`, `POST /v1/scenarios`, `PATCH /v1/scenarios/{id}/status`, `DELETE /v1/scenarios/{id}`
- **Tool 4:** `GET/POST/PUT/DELETE /v1/tool4/bids`, `GET/PUT /v1/tool4/assets`
- **Tool 5 & Audit:** `GET/POST/DELETE /v1/tool5/registry`, `GET /v1/tool5/export/{ioc|gri|scorecard|csv}?format=pdf|md`, `GET /v1/audit`

---

## Standards, Security & Integrity Guardrails

- **Standards Stack:** `ISO 20121:2024` · `ISO 14064-1:2018` · `ISO 14064-3:2019` · `ISO 14068:2026` *(replaces withdrawn `ISO 14068-1:2023`)* · `ISO 20400:2017`
- **Indian Regulatory Context:** India Solid Waste Management Rules, 2026 (MoEFCC) · Lok Sabha Q2326 (15 Dec 2025, SUMP + CRCAP alignment)
- **Claim Guardrails:**
  - Voluntary buy-and-retire of India's **CCTS CCCs** is **not yet confirmed** (trading expected Mar–Apr 2027).
  - **Green Credits are NOT carbon offsets** — enforced server-side with HTTP `422`.
  - Default public claim posture: **Climate Contribution** (rather than unverified "Carbon Neutral").
- **Security Hardening:** Argon2id password hashing, brute-force login limiter (`429` after 10 failures / 5 min), `30 MB` body-size guard (`413`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Request-ID`, `X-Content-SHA256` on exports and binary evidence.
- **Data Labeling:** Starter Amdavad 2030 quantities are clearly marked **Synthetic Demo Data**; historical benchmarks (Birmingham 2022, Glasgow 2026, Gold Coast 2018, CRCAP) are cited from official records.

---

## Testing & Verification

```powershell
# Backend test suite (17 tests: RBAC, exact math, CSV guard, factors, PDFs, register engine, security guards)
cd backend
python -m pytest -v

# Frontend TypeScript check & production build
cd ..\frontend
npm run build
```

## Cloud Deployment Note (Switching SQLite → PostgreSQL)

No code changes are needed to move from local SQLite to managed PostgreSQL:
1. Set `DATABASE_URL=postgresql+psycopg://user:password@host:5432/amdavad2030` in `backend/.env`.
2. Set `COOKIE_SECURE=true` and update `CORS_ORIGINS` to your production frontend origin.
3. Run `python -m app.seed` (or leave empty for clean production boot).
4. Verify readiness via `GET /ready` (returns `{"status": "ready", "database": "postgresql"}`).
