import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Database,
  Lock,
  Plane,
  Play,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { api, getStoredToken } from "../api/client";
import { AppState, DemoUser } from "../types";
import { calcActualKg, calcReferenceKg, formatKg, isCountable } from "../utils/calculations";
import { canFreeze, isAdmin } from "../utils/permissions";
import { ScopeBadge } from "./Badge";

const KYOTO_GASES = [
  { gas: "CO₂", name: "Carbon Dioxide", status: "Active (Combustion / Grid)", gwpDemo: 1 },
  { gas: "CH₄", name: "Methane", status: "Active (Waste / Biogas / Fuels)", gwpDemo: 27.9 },
  { gas: "N₂O", name: "Nitrous Oxide", status: "Active (Combustion / Medical)", gwpDemo: 273 },
  { gas: "HFCs", name: "Hydrofluorocarbons", status: "Active (AC / Cold Storage Leaks)", gwpDemo: 1000 },
  { gas: "PFCs", name: "Perfluorocarbons", status: "Screened (0 in demo)", gwpDemo: 7380 },
  { gas: "SF₆", name: "Sulphur Hexafluoride", status: "Screened (Switchgear check)", gwpDemo: 24300 },
  { gas: "NF₃", name: "Nitrogen Trifluoride", status: "Screened (0 in demo)", gwpDemo: 17400 },
];

const FACTOR_REGISTRY = [
  { id: "EF-DEMO-FOOD-01", stream: "Purchased food (ingredient-only)", unit: "kg", value: 3.0, source: "SYNTHETIC DEMO (Prototype p.12)", geo: "Demo", status: "Approved (Demo)" },
  { id: "EF-DEMO-LPG-01", stream: "Controlled LPG combustion", unit: "kg", value: 3.0, source: "SYNTHETIC DEMO (Prototype p.12)", geo: "Demo", status: "Approved (Demo)" },
  { id: "EF-DEMO-GRID-01", stream: "Purchased grid electricity (Location)", unit: "kWh", value: 0.7, source: "SYNTHETIC DEMO (Replace w/ CEA v20)", geo: "India Placeholder", status: "Approved (Demo)" },
  { id: "EF-DEMO-GRID-MKT", stream: "Renewable tariff electricity (Market)", unit: "kWh", value: 0.0, source: "RE Tariff / I-REC Demo", geo: "Market-based", status: "Approved (Demo)" },
  { id: "EF-DEMO-REF-01", stream: "Refrigerant leakage (HFC blend)", unit: "kg", value: 1000, source: "SYNTHETIC DEMO (Placeholder GWP)", geo: "Demo", status: "Pending Species" },
  { id: "EF-DEMO-DSL-01", stream: "Standby Diesel Generator", unit: "L", value: 2.7, source: "SYNTHETIC DEMO (Prototype p.14)", geo: "Demo", status: "Approved (Demo)" },
  { id: "EF-DEMO-COM-01", stream: "Employee Commute (avg mode)", unit: "pkm", value: 0.05, source: "SYNTHETIC DEMO (Prototype p.14)", geo: "Demo", status: "Approved (Demo)" },
  { id: "EF-DEMO-HTL-01", stream: "Hotel room stay (guest-night)", unit: "guest-night", value: 15.0, source: "SYNTHETIC DEMO (Placeholder)", geo: "Demo", status: "Approved (Demo)" },
  { id: "EF-DEMO-WST-01", stream: "Blended municipal solid waste", unit: "t", value: 85.0, source: "SYNTHETIC DEMO (Placeholder)", geo: "Demo", status: "Approved (Demo)" },
  { id: "EF-DEMO-FRT-01", stream: "Road freight haulage", unit: "tonne-km", value: 0.12, source: "SYNTHETIC DEMO (Placeholder)", geo: "Demo", status: "Approved (Demo)" },
];

type Tool2Sub = "2a" | "2b" | "2c" | "2d" | "2e";

export default function Tool2Ledger({
  state,
  currentUser,
  onFreezeReference,
  onRefreshState,
}: {
  state: AppState;
  currentUser: DemoUser;
  onFreezeReference: () => void;
  onRefreshState?: () => void;
}) {
  const [sub, setSub] = useState<Tool2Sub>("2e");
  const [stage, setStage] = useState<"Initial" | "Reference" | "Revised" | "Actual">("Reference");
  const [runPolicy, setRunPolicy] = useState<"working_draft" | "submitted_only" | "approved_only">("working_draft");
  const [scope2Method, setScope2Method] = useState<"location" | "market">("location");
  const [reTariffPct, setReTariffPct] = useState(41); // Glasgow 2026 hotel benchmark
  const [gases, setGases] = useState(KYOTO_GASES);
  const [factors, setFactors] = useState(FACTOR_REGISTRY);
  const [engineVer, setEngineVer] = useState("ew-cwg-engine-1.0.0");
  const [selectedRun, setSelectedRun] = useState<{
    id: string;
    stage: string;
    scope2Method: string;
    engineVersion: string;
    totalKg: number;
    bufferPct: number;
    bufferKg: number;
    createdBy: string;
    createdAt: string;
    results: Array<{
      id: string;
      faNo: number;
      activityName: string;
      scope: string;
      qty?: number;
      unit?: string;
      factor?: number;
      sharePct?: number;
      status: string;
      kgCO2e: number | null;
    }>;
  } | null>(null);
  const [runs, setRuns] = useState<
    Array<{
      id: string;
      stage: string;
      scope2Method: string;
      totalKg: number;
      bufferKg: number;
      createdBy: string;
      createdAt: string;
      lineCount: number;
    }>
  >([]);
  const [runMsg, setRunMsg] = useState("");
  const [csvCommitMsg, setCsvCommitMsg] = useState("");
  const [newEfId, setNewEfId] = useState("");
  const [newEfStream, setNewEfStream] = useState("");
  const [newEfUnit, setNewEfUnit] = useState("kWh");
  const [newEfVal, setNewEfVal] = useState("0.727");
  const [newEfSource, setNewEfSource] = useState("");
  const [efMsg, setEfMsg] = useState("");
  const [editActId, setEditActId] = useState<string>("");
  const [editFactorId, setEditFactorId] = useState<string>("");
  const [editInitQty, setEditInitQty] = useState<string>("");
  const [editRefQty, setEditRefQty] = useState<string>("");
  const [editRevQty, setEditRevQty] = useState<string>("");
  const [editActQty, setEditActQty] = useState<string>("");
  const adminMode = isAdmin(currentUser);

  const handleOpenQuickEdit = (a: typeof state.activities[number]) => {
    setEditActId(a.id);
    setEditFactorId((a as unknown as { factorId?: string }).factorId || "");
    // Defect 06 (P1): Do NOT silently prefill missing Initial/Revised quantities with referenceQty!
    const rawInit = (a as unknown as { initialQty?: number | null }).initialQty;
    const rawRev = (a as unknown as { revisedQty?: number | null }).revisedQty;
    setEditInitQty(rawInit === null || rawInit === undefined ? "" : String(rawInit));
    setEditRefQty(String(a.referenceQty ?? 0));
    setEditRevQty(rawRev === null || rawRev === undefined ? "" : String(rawRev));
    setEditActQty(a.actualQty === null || a.actualQty === undefined ? "" : String(a.actualQty));
  };

  const handleSaveQuickEdit = async () => {
    const act = state.activities.find((a) => a.id === editActId);
    if (!act) return;
    try {
      const payload = {
        ...act,
        factorId: editFactorId || undefined,
        initialQty: editInitQty === "" ? undefined : Number(editInitQty),
        referenceQty: Number(editRefQty || 0),
        revisedQty: editRevQty === "" ? undefined : Number(editRevQty),
        actualQty: editActQty === "" ? null : Number(editActQty),
      } as typeof act;
      await api.updateActivity(act.id, payload, act.version);
      setRunMsg(`Saved 4-stage quantities & factorId (${editFactorId || "embedded"}) for ${act.id}.`);
      setEditActId("");
      onRefreshState?.();
    } catch (err) {
      setRunMsg(err instanceof Error ? err.message : "Save failed");
    }
  };

  const handleAddFactor = async (e: React.FormEvent) => {
    e.preventDefault();
    setEfMsg("");
    try {
      const created = await api.createFactor({
        id: newEfId.trim().toUpperCase(),
        stream: newEfStream.trim(),
        unit: newEfUnit.trim(),
        value: Number(newEfVal),
        source: newEfSource.trim() || "Admin Entry",
        geo: "India",
        status: "Approved",
      });
      setFactors((prev) => [...prev, created]);
      setNewEfId("");
      setNewEfStream("");
      setNewEfSource("");
      setEfMsg(`Saved factor ${created.id} to SQLite.`);
    } catch (err) {
      setEfMsg(err instanceof Error ? err.message : "Failed to save factor");
    }
  };

  const handleDeleteFactor = async (id: string) => {
    setEfMsg("");
    try {
      await api.deleteFactor(id);
      setFactors((prev) => prev.filter((f) => f.id !== id));
      setEfMsg(`Deleted factor ${id}.`);
    } catch (err) {
      setEfMsg(err instanceof Error ? err.message : "Delete failed");
    }
  };

  useEffect(() => {
    if (!getStoredToken()) return;
    api
      .listTool2Runs()
      .then((r) => setRuns(r.runs))
      .catch(() => {});
    api
      .getFactorRegistry()
      .then((reg) => {
        if (reg.gases?.length) setGases(reg.gases);
        if (reg.factors?.length) setFactors(reg.factors);
        if (reg.engineVersion) setEngineVer(reg.engineVersion);
      })
      .catch(() => {});
  }, [currentUser.id]);

  const handleInspectRun = async (runId: string) => {
    try {
      const detail = await api.getTool2RunDetail(runId);
      setSelectedRun(detail);
    } catch (err) {
      setRunMsg(err instanceof Error ? err.message : "Failed to load run lineage");
    }
  };

  const handleRunEngine = async () => {
    setRunMsg("");
    if (!getStoredToken()) {
      setRunMsg("Sign in via 'API Sign In' to persist immutable InventoryRun snapshots to SQLite.");
      return;
    }
    try {
      const res = await api.createTool2Run(stage, scope2Method, reTariffPct, runPolicy);
      const list = await api.listTool2Runs();
      setRuns(list.runs);
      setRunMsg(`Saved immutable run ${res.id} (${res.stage}, ${res.runPolicy}, ${formatKg(res.totalKg)}, ${res.gapCount} gaps, ${res.coveragePct}% coverage) to SQLite!`);
    } catch (err) {
      setRunMsg(err instanceof Error ? err.message : "Run failed");
    }
  };

  const handleCsvCommit = async () => {
    setCsvCommitMsg("");
    if (!getStoredToken()) {
      setCsvCommitMsg("Sign in via 'API Sign In' to commit validated CSV rows into SQLite.");
      return;
    }
    try {
      const res = await api.commitTool2Csv(csvText, "actualQty");
      setCsvCommitMsg(`Committed ${res.committed.length} valid row(s); rejected ${res.rejected.length}.`);
      if (res.committed.length > 0) {
        onRefreshState?.();
      }
    } catch (err) {
      setCsvCommitMsg(err instanceof Error ? err.message : "CSV commit failed");
    }
  };

  // 2A Unit Mismatch Validator + CSV dry-run
  const [csvText, setCsvText] = useState(
    "activity_id,qty,unit\nACT-CAT-01,100,kg\nACT-OFF-02,500,kWh\nACT-OFF-01,10000,kWh"
  );

  // 2B Out-of-Purview Spectator Travel & Stay Estimator
  const [spectators, setSpectators] = useState(450000);
  const [intlPct, setIntlPct] = useState(12);
  const [avgDomesticKm, setAvgDomesticKm] = useState(380);
  const [avgIntlKm, setAvgIntlKm] = useState(4800);
  const [publicTransitPct, setPublicTransitPct] = useState(67);
  const [avgHotelNights, setAvgHotelNights] = useState(3.2);
  // 2A Financial Spend Fallback (EEIO mop-up)
  const [spendLakh, setSpendLakh] = useState(25);
  const [eeioKgPerLakh, setEeioKgPerLakh] = useState(180);
  // 2B Visiting Team / CGA Representative Sampling
  const [sampledCgas, setSampledCgas] = useState(3);
  const [avgTeamKg, setAvgTeamKg] = useState(4200);
  const totalCgas = 74;
  // 2C Biogenic CO2 memo line (Excel Read me rule: separate from Scopes 1-3)
  const [hvoLitres, setHvoLitres] = useState(15000);
  // 2D Interactive Uncertainty Buffer
  const [bufferPct, setBufferPct] = useState(state.eventMeta.uncertaintyBufferPct || 30);

  const visible = useMemo(() => {
    if (currentUser.assignedFaNos.length === 0) return state.activities;
    return state.activities.filter((a) => currentUser.assignedFaNos.includes(a.faNo));
  }, [state.activities, currentUser]);

  const countable = visible.filter(isCountable);
  // Defect D (P1): Single canonical preview factor resolver matching backend status/unit rules
  const resolvePreviewFactor = (a: (typeof visible)[number]): { value: number; id: string } | null => {
    const fid = (a as unknown as { factorId?: string }).factorId;
    if (fid) {
      const ef = factors.find((f) => f.id === fid);
      if (!ef) return null;
      const st = ef.status.toLowerCase();
      if (st !== "approved" && st !== "approved (demo)") return null;
      if (ef.unit.toLowerCase() !== (a.unit || "").toLowerCase()) return null;
      return { value: ef.value, id: ef.id };
    }
    return a.demoFactorKgPerUnit > 0 ? { value: a.demoFactorKgPerUnit, id: "embedded" } : null;
  };
  const adjustedKg = (a: (typeof visible)[number]) => {
    if (!isCountable(a)) return 0;
    const rf = resolvePreviewFactor(a);
    if (!rf) return 0;
    const base = a.referenceQty * rf.value * (a.attributionSharePct / 100);
    if (scope2Method === "market" && a.scope === "Scope 2") {
      return Number((base * (1 - reTariffPct / 100)).toFixed(2));
    }
    return base;
  };
  const resolvedActualKg = (a: (typeof visible)[number]): number | null => {
    if (!isCountable(a) || a.actualQty === null || a.actualQty === undefined) return null;
    const rf = resolvePreviewFactor(a);
    if (!rf) return null;
    const base = a.actualQty * rf.value * (a.attributionSharePct / 100);
    return scope2Method === "market" && a.scope === "Scope 2"
      ? Number((base * (1 - reTariffPct / 100)).toFixed(2))
      : base;
  };
  const totalRef = countable.reduce((s, a) => s + adjustedKg(a), 0);
  const withBuffer = totalRef * (1 + bufferPct / 100);
  const cateringTotal = state.activities
    .filter((a) => a.faNo === 8 && isCountable(a))
    .reduce((s, a) => s + adjustedKg(a), 0);

  // 2A CSV Dry-Run Validation
  const csvResults = useMemo(() => {
    const lines = csvText.trim().split(/\r?\n/).slice(1);
    return lines
      .filter(Boolean)
      .map((line, i) => {
        const [id, qtyStr, unit] = line.split(",").map((s) => (s || "").trim());
        const match = state.activities.find((a) => a.id === id);
        if (!match) return { line: i + 2, id, status: "error", msg: `Unknown activity ID "${id}"` };
        if (isNaN(Number(qtyStr)) || Number(qtyStr) < 0)
          return { line: i + 2, id, status: "error", msg: `Invalid quantity "${qtyStr}"` };
        if (match.unit.toLowerCase() !== (unit || "").toLowerCase())
          return {
            line: i + 2,
            id,
            status: "error",
            msg: `UNIT MISMATCH: received "${unit}", pinned factor requires "${match.unit}"`,
          };
        return { line: i + 2, id, status: "ok", msg: `Valid: ${qtyStr} ${unit} → matches ${match.activityName}` };
      });
  }, [csvText, state.activities]);

  // 2B Spectator Estimate (synthetic factors)
  const outOfPurviewCalc = useMemo(() => {
    const intlCount = (spectators * intlPct) / 100;
    const domCount = spectators - intlCount;
    const intlKg = intlCount * avgIntlKm * 0.15; // demo flight factor
    const domKg =
      domCount * avgDomesticKm * ((publicTransitPct / 100) * 0.04 + ((100 - publicTransitPct) / 100) * 0.14);
    const hotelKg = (spectators * 0.35) * avgHotelNights * 15;
    return {
      intlT: intlKg / 1000,
      domT: domKg / 1000,
      hotelT: hotelKg / 1000,
      totalT: (intlKg + domKg + hotelKg) / 1000,
    };
  }, [spectators, intlPct, avgDomesticKm, avgIntlKm, publicTransitPct, avgHotelNights]);

  // 2D Data Quality breakdown
  const dqCounts = useMemo(() => {
    const high = countable.filter((a) => a.dataQuality === "High").length;
    const med = countable.filter((a) => a.dataQuality === "Medium").length;
    const low = countable.filter((a) => a.dataQuality === "Low").length;
    const denom = Math.max(1, countable.length);
    return {
      high,
      med,
      low,
      highPct: Math.round((high / denom) * 100),
      medPct: Math.round((med / denom) * 100),
      lowPct: Math.round((low / denom) * 100),
    };
  }, [countable]);

  const subs: Array<{ k: Tool2Sub; label: string; icon: React.ReactNode }> = [
    { k: "2e", label: "2E · Ledger & Formula Proof", icon: <Calculator className="w-4 h-4" /> },
    { k: "2a", label: "2A · Intake & Unit Validator", icon: <Upload className="w-4 h-4" /> },
    { k: "2b", label: "2B · Spectator Estimator", icon: <Plane className="w-4 h-4" /> },
    { k: "2c", label: "2C · 7 Gases & Factor Registry", icon: <Database className="w-4 h-4" /> },
    { k: "2d", label: "2D · Data Quality & Buffer", icon: <ShieldCheck className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-5">
      <div className="ew-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-kicker text-[#22A652]">Tool 2 · Sub-Tools 2A–2E · Deterministic Engine</p>
          <h1 className="font-heading text-2xl font-bold text-[#0F3D2E]">
            4-Stage Carbon Ledger &amp; Uncertainty Engine
          </h1>
          <p className="text-xs text-[#526B63] mt-1">
            Formula: <code>kgCO₂e = quantity × pinned_factor × (share/100)</code>. Dual Scope 2 accounting, 7 Kyoto gases, and unit-mismatch validation.
          </p>
        </div>
        {state.eventMeta.referenceFrozen ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#D9F0DC] text-[#0F3D2E] text-xs font-bold border border-[#22A652]/30 shrink-0">
            <Lock className="w-3.5 h-3.5" /> Reference Frozen ({state.eventMeta.referenceFrozenAt})
          </span>
        ) : canFreeze(currentUser) ? (
          <button
            onClick={onFreezeReference}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F3D2E] hover:bg-[#175742] text-white text-xs font-semibold shrink-0"
          >
            <Lock className="w-3.5 h-3.5" /> Freeze Reference Snapshot
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F8FBF6] text-[#526B63] text-xs font-semibold border border-[#DCE9E0] shrink-0">
            <Lock className="w-3.5 h-3.5" /> Draft Baseline (Admin/Reviewer freezes)
          </span>
        )}
      </div>

      {/* Sub-tool Pills */}
      <div className="flex flex-wrap gap-2">
        {subs.map((s) => (
          <button
            key={s.k}
            onClick={() => setSub(s.k)}
            className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border ${
              sub === s.k
                ? "bg-[#0F3D2E] text-white border-[#0F3D2E]"
                : "bg-white text-[#102A2A] border-[#DCE9E0] hover:border-[#22A652]"
            }`}
          >
            {s.icon} {s.label}
          </button>
        ))}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="ew-card p-4">
          <div className="text-[11px] text-[#526B63]">Scoped Ref ({scope2Method})</div>
          <div className="font-heading text-xl font-bold text-[#0F3D2E] mt-1">{formatKg(totalRef)}</div>
        </div>
        <div className="ew-card p-4">
          <div className="text-[11px] text-[#526B63]">+{bufferPct}% Buffer</div>
          <div className="font-heading text-xl font-bold text-[#F2A51A] mt-1">{formatKg(withBuffer)}</div>
        </div>
        <div className="ew-card p-4">
          <div className="text-[11px] text-[#526B63]">Catering Check (FA 08)</div>
          <div className="font-heading text-xl font-bold text-[#22A652] mt-1">{cateringTotal.toFixed(1)} kg</div>
          <div className="text-[10px] text-[#526B63]">Target: 465.0 kg exact</div>
        </div>
        <div className="ew-card p-4">
          <div className="text-[11px] text-[#526B63]">Scope 2 Accounting Toggle</div>
          <div className="flex gap-1.5 mt-1.5">
            <button onClick={() => setScope2Method("location")} className={`px-2 py-1 rounded text-[11px] font-semibold border ${scope2Method === "location" ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white border-[#DCE9E0]"}`}>Location</button>
            <button onClick={() => setScope2Method("market")} className={`px-2 py-1 rounded text-[11px] font-semibold border ${scope2Method === "market" ? "bg-[#22A652] text-white border-[#22A652]" : "bg-white border-[#DCE9E0]"}`}>Market ({reTariffPct}% RE)</button>
          </div>
        </div>
      </div>

      {/* 2E: Calculation Formula Proof */}
      {sub === "2e" && (
        <div className="space-y-4">
        <div className="ew-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#526B63]">Lifecycle Stage:</span>
            {(["Initial", "Reference", "Revised", "Actual"] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStage(st)}
                className={`px-2.5 py-1 rounded-lg font-semibold border ${
                  stage === st ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white border-[#DCE9E0] text-[#526B63]"
                }`}
              >
                {st}
              </button>
            ))}
            <select
              value={runPolicy}
              onChange={(e) => setRunPolicy(e.target.value as "working_draft" | "submitted_only" | "approved_only")}
              className="rounded-lg border border-[#DCE9E0] bg-white px-2 py-1 text-[11px] font-semibold text-[#0F3D2E]"
              title="Run eligibility policy"
            >
              <option value="working_draft">Policy: Working Draft (All)</option>
              <option value="submitted_only">Policy: Submitted + Approved</option>
              <option value="approved_only">Policy: Approved Only</option>
            </select>
          </div>
          <button
            onClick={() => void handleRunEngine()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#22A652] hover:bg-[#1E9448] text-white font-semibold"
          >
            <Play className="w-3.5 h-3.5" /> Run Immutable Snapshot ({stage})
          </button>
        </div>
        {runMsg && (
          <div className="p-3 rounded-xl bg-[#D9F0DC]/50 border border-[#22A652]/30 text-xs font-semibold text-[#0F3D2E]">
            {runMsg}
          </div>
        )}
        {/* Round-6: In-UI 4-Stage Quantities & Approved Factor Registry Picker */}
        {getStoredToken() && visible.some(isCountable) && (
          <div className="ew-card p-4 bg-[#F8FBF6] border-[#DCE9E0] space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-heading font-bold text-[#0F3D2E]">
                Configure 4-Stage Quantities &amp; Linked Factor ID (Live SQLite)
              </span>
              <select
                value={editActId}
                onChange={(e) => {
                  const found = visible.find((x) => x.id === e.target.value);
                  if (found) handleOpenQuickEdit(found);
                  else setEditActId("");
                }}
                className="rounded-lg border border-[#DCE9E0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F3D2E] max-w-[320px]"
              >
                <option value="">Select activity to edit stages / factor...</option>
                {visible.filter(isCountable).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id} — {a.activityName} ({a.unit})
                  </option>
                ))}
              </select>
            </div>
            {editActId && (() => {
              const editAct = visible.find((x) => x.id === editActId);
              const actUnit = (editAct?.unit || "").toLowerCase();
              // Defect 08 (P1): Filter Factor Picker strictly to Approved + matching unit!
              const compatibleFactors = factors.filter((f) => {
                const st = f.status.toLowerCase();
                const isApp = st === "approved" || st === "approved (demo)";
                const unitOk = !actUnit || f.unit.toLowerCase() === actUnit;
                return isApp && unitOk;
              });
              return (
              <div className="grid grid-cols-2 md:grid-cols-6 gap-2 items-end pt-1">
                <label className="md:col-span-2 space-y-0.5">
                  <span className="text-[10.5px] font-semibold text-[#526B63]">
                    Approved Factor ID ({editAct?.unit} only · {compatibleFactors.length} match)
                  </span>
                  <select
                    value={editFactorId}
                    onChange={(e) => setEditFactorId(e.target.value)}
                    className="w-full rounded-lg border border-[#DCE9E0] bg-white px-2 py-1.5"
                  >
                    <option value="">(Select approved {editAct?.unit} factor)</option>
                    {compatibleFactors.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.id} · {f.value}/{f.unit} ({f.status})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10.5px] font-semibold text-[#526B63]">Initial</span>
                  <input type="number" min={0} step="any" placeholder="Missing" value={editInitQty} onChange={(e) => setEditInitQty(e.target.value)} className="w-full rounded-lg border border-[#DCE9E0] bg-white px-2 py-1.5" />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10.5px] font-semibold text-[#526B63]">Reference</span>
                  <input type="number" min={0} step="any" value={editRefQty} onChange={(e) => setEditRefQty(e.target.value)} className="w-full rounded-lg border border-[#DCE9E0] bg-white px-2 py-1.5" />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10.5px] font-semibold text-[#526B63]">Revised</span>
                  <input type="number" min={0} step="any" placeholder="Missing" value={editRevQty} onChange={(e) => setEditRevQty(e.target.value)} className="w-full rounded-lg border border-[#DCE9E0] bg-white px-2 py-1.5" />
                </label>
                <div className="flex gap-1.5 items-end">
                  <label className="flex-1 space-y-0.5">
                    <span className="text-[10.5px] font-semibold text-[#526B63]">Actual</span>
                    <input type="number" min={0} step="any" placeholder="Gap" value={editActQty} onChange={(e) => setEditActQty(e.target.value)} className="w-full rounded-lg border border-[#DCE9E0] bg-white px-2 py-1.5" />
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleSaveQuickEdit()}
                    className="px-3 py-1.5 rounded-lg bg-[#0F3D2E] hover:bg-[#175742] text-white font-semibold whitespace-nowrap"
                  >
                    Save
                  </button>
                </div>
              </div>
              );
            })()}
          </div>
        )}
        <div className="ew-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FBF6] border-b border-[#DCE9E0] text-left text-[#526B63]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Activity &amp; Formula Proof</th>
                  <th className="py-2.5 px-3 font-semibold">Scope</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Ref kgCO₂e</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actual kgCO₂e</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Variance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE9E0]/60">
                {visible.map((a) => {
                  const refKg = adjustedKg(a);
                  const actKg = resolvedActualKg(a);
                  const rf = resolvePreviewFactor(a);
                  const diff = actKg !== null ? actKg - refKg : null;
                  return (
                    <tr key={a.id} className="hover:bg-[#F8FBF6]">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-[#102A2A]">{a.activityName}</div>
                        <div className="text-[10px] text-[#526B63]">
                          {isCountable(a) && rf
                            ? `${a.referenceQty} ${a.unit} × ${rf.value} (${rf.id}) × ${a.attributionSharePct}%`
                            : a.factorLabel}
                        </div>
                      </td>
                      <td className="py-2.5 px-3"><ScopeBadge scope={a.scope} /></td>
                      <td className="py-2.5 px-3 text-right font-heading font-bold text-[#0F3D2E]">
                        {a.boundaryDecision === "unresolved" ? "Gap" : a.boundaryDecision === "excluded" || a.isSharedReference ? "—" : refKg.toFixed(1)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-heading font-bold text-[#3FA9E8]">
                        {actKg === null ? "—" : actKg.toFixed(1)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-semibold ${diff === null ? "text-slate-400" : diff < 0 ? "text-[#22A652]" : "text-rose-600"}`}>
                        {diff === null ? "—" : `${diff > 0 ? "+" : ""}${diff.toFixed(1)} kg`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        {runs.length > 0 && (
          <div className="ew-card p-4 space-y-2 text-xs">
            <div className="font-heading text-sm font-bold text-[#0F3D2E]">
              Saved Immutable Calculation Runs (SQLite · {runs.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F8FBF6] border-b border-[#DCE9E0] text-left text-[#526B63]">
                  <tr>
                    <th className="py-2 px-3">Run ID</th>
                    <th className="py-2 px-3">Stage / Method</th>
                    <th className="py-2 px-3 text-right">Total CO₂e</th>
                    <th className="py-2 px-3 text-right">+Buffer</th>
                    <th className="py-2 px-3">Run By / Time</th>
                    <th className="py-2 px-3 text-right">Lineage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE9E0]/60">
                  {runs.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 px-3 font-bold text-[#0F3D2E]">{r.id}</td>
                      <td className="py-2 px-3">{r.stage} · {r.scope2Method} ({r.lineCount} lines)</td>
                      <td className="py-2 px-3 text-right font-heading font-bold">{formatKg(r.totalKg)}</td>
                      <td className="py-2 px-3 text-[#526B63] text-right">{formatKg(r.bufferKg)}</td>
                      <td className="py-2 px-3 text-[#526B63]">{r.createdBy} · {r.createdAt}</td>
                      <td className="py-2 px-3 text-right">
                        <button
                          onClick={() => void handleInspectRun(r.id)}
                          className="px-2.5 py-1 rounded-lg bg-[#D9F0DC]/70 hover:bg-[#D9F0DC] text-[#0F3D2E] font-semibold text-[11px]"
                        >
                          View Lineage
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {selectedRun && (
              <div className="mt-3 p-4 rounded-xl bg-[#F8FBF6] border border-[#22A652]/30 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-heading font-bold text-[#0F3D2E]">
                      Pinned Lineage: {selectedRun.id} ({selectedRun.stage} · {selectedRun.scope2Method})
                    </span>
                    <span className="ml-2 text-[10px] text-[#526B63]">
                      Engine: {selectedRun.engineVersion} · {selectedRun.results.length} rows
                    </span>
                  </div>
                  <button
                    onClick={() => setSelectedRun(null)}
                    className="text-[11px] font-semibold text-[#526B63] hover:text-rose-700"
                  >
                    Close
                  </button>
                </div>
                <div className="max-h-60 overflow-y-auto bg-white rounded-lg border border-[#DCE9E0]">
                  <table className="w-full text-[11px]">
                    <thead className="bg-[#F8FBF6] border-b border-[#DCE9E0] text-left text-[#526B63]">
                      <tr>
                        <th className="py-1.5 px-2">ID</th>
                        <th className="py-1.5 px-2">Activity</th>
                        <th className="py-1.5 px-2">Formula</th>
                        <th className="py-1.5 px-2 text-right">kgCO₂e</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE9E0]/50">
                      {selectedRun.results.map((ln) => (
                        <tr key={ln.id}>
                          <td className="py-1.5 px-2 font-semibold text-[#0F3D2E]">{ln.id}</td>
                          <td className="py-1.5 px-2">{ln.activityName}</td>
                          <td className="py-1.5 px-2 text-[#526B63]">
                            {ln.status === "OK"
                              ? `${ln.qty} ${ln.unit} × ${ln.factor} × ${ln.sharePct}%`
                              : "Data Gap (no factor)"}
                          </td>
                          <td className="py-1.5 px-2 text-right font-bold text-[#0F3D2E]">
                            {ln.kgCO2e === null ? "GAP" : ln.kgCO2e.toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
        </div>
      )}

      {/* 2A: CSV Intake & Unit-Mismatch Guard */}
      {sub === "2a" && (
        <div className="ew-card p-5 space-y-4 text-xs">
          <div>
            <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
              2A · CSV Dry-Run Intake &amp; Unit-Mismatch Validator
            </h2>
            <p className="text-[#526B63]">
              Paste CSV lines (<code>activity_id,qty,unit</code>). Notice line 3 intentionally triggers a <strong>UNIT MISMATCH</strong> guard (`ACT-OFF-02` expects `L`, not `kWh`).
            </p>
          </div>
          <textarea
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full rounded-xl border border-[#DCE9E0] p-3 font-mono text-xs bg-[#F8FBF6]"
          />
          <div className="space-y-1.5">
            {csvResults.map((r) => (
              <div
                key={r.line}
                className={`p-2.5 rounded-lg border flex items-center gap-2 ${
                  r.status === "ok"
                    ? "bg-[#D9F0DC]/40 border-[#22A652]/40 text-[#0F3D2E]"
                    : "bg-rose-50 border-rose-300 text-rose-800"
                }`}
              >
                {r.status === "ok" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                <span><strong>Row {r.line}:</strong> {r.msg}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              onClick={() => void handleCsvCommit()}
              className="px-4 py-2 rounded-xl bg-[#0F3D2E] hover:bg-[#175742] text-white font-semibold"
            >
              Commit Valid Rows to SQLite (Skip Errors)
            </button>
            {csvCommitMsg && <span className="font-semibold text-[#0F3D2E]">{csvCommitMsg}</span>}
          </div>

          {/* 2A GL Financial-Spend Fallback (EEIO Mop-Up) */}
          <div className="pt-4 border-t border-[#DCE9E0] space-y-3">
            <div>
              <h3 className="font-heading text-sm font-bold text-[#0F3D2E]">
                GL Financial-Spend Fallback (EEIO Overhead &ldquo;Mop-Up&rdquo; · Low DQ)
              </h3>
              <p className="text-[#526B63]">
                Used only when physical data (kWh, kg, L) is unavailable. Flagged <strong>Low DQ</strong> until replaced with primary invoices/meters.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center bg-[#F8FBF6] p-3 rounded-xl border border-[#DCE9E0]">
              <label className="space-y-1">
                <span className="font-semibold">Spend (₹ Lakh)</span>
                <input type="number" min={0} value={spendLakh} onChange={(e) => setSpendLakh(Math.max(0, Number(e.target.value)))} className="w-full rounded-lg border border-[#DCE9E0] px-2.5 py-1.5 bg-white" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">EEIO Demo Factor (kgCO₂e/₹ Lakh)</span>
                <input type="number" min={0} value={eeioKgPerLakh} onChange={(e) => setEeioKgPerLakh(Math.max(0, Number(e.target.value)))} className="w-full rounded-lg border border-[#DCE9E0] px-2.5 py-1.5 bg-white" />
              </label>
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                <div className="text-[10px] text-amber-800 font-bold uppercase">Provisional Estimate (Low DQ)</div>
                <div className="font-heading text-lg font-bold text-amber-900">{formatKg(spendLakh * eeioKgPerLakh)}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2B: Out-of-Purview Spectator Travel Estimator */}
      {sub === "2b" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
          <div className="lg:col-span-2 ew-card p-5 space-y-3">
            <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
              2B · Out-of-Purview Estimator (Spectator Travel &amp; Hotel Stays)
            </h2>
            <p className="text-[#526B63]">
              Modeled on Birmingham 2022&apos;s Visitor Survey (1,026) &amp; Ticketmaster Survey (22,000+). All factors are synthetic demo placeholders.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="space-y-1">
                <span className="font-semibold">Total Spectators / Tickets: {spectators.toLocaleString("en-IN")}</span>
                <input type="range" min={100000} max={1200000} step={25000} value={spectators} onChange={(e) => setSpectators(Number(e.target.value))} className="w-full accent-[#22A652]" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">International Share: {intlPct}%</span>
                <input type="range" min={2} max={35} value={intlPct} onChange={(e) => setIntlPct(Number(e.target.value))} className="w-full accent-[#22A652]" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Local Public Transit Share: {publicTransitPct}%</span>
                <input type="range" min={20} max={90} value={publicTransitPct} onChange={(e) => setPublicTransitPct(Number(e.target.value))} className="w-full accent-[#22A652]" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Avg Hotel Nights (35% staying): {avgHotelNights}</span>
                <input type="range" min={1} max={7} step={0.2} value={avgHotelNights} onChange={(e) => setAvgHotelNights(Number(e.target.value))} className="w-full accent-[#22A652]" />
              </label>
            </div>
          </div>
          <div className="ew-card p-5 bg-[#0F3D2E] text-white space-y-3 border-0">
            <div className="text-kicker text-[#D9F0DC]">Estimated Associated (Scope 3)</div>
            <div className="font-heading text-3xl font-bold">{Math.round(outOfPurviewCalc.totalT).toLocaleString("en-IN")} tCO₂e</div>
            <div className="space-y-1.5 text-[#D9F0DC]/90 border-t border-white/15 pt-2.5">
              <div className="flex justify-between"><span>International flights:</span><strong>{Math.round(outOfPurviewCalc.intlT).toLocaleString("en-IN")} t</strong></div>
              <div className="flex justify-between"><span>Domestic travel:</span><strong>{Math.round(outOfPurviewCalc.domT).toLocaleString("en-IN")} t</strong></div>
              <div className="flex justify-between"><span>Spectator hotels:</span><strong>{Math.round(outOfPurviewCalc.hotelT).toLocaleString("en-IN")} t</strong></div>
            </div>
            <div className="pt-3 border-t border-white/15 space-y-1.5">
              <div className="text-[10px] font-bold uppercase text-[#D9F0DC]">
                Visiting Teams / CGA Sampling ({sampledCgas} → {totalCgas} CGAs)
              </div>
              <div className="flex gap-2 items-center text-[11px]">
                <input type="number" min={1} max={10} value={sampledCgas} onChange={(e) => setSampledCgas(Math.max(1, Number(e.target.value)))} className="w-12 rounded bg-white/15 px-1.5 py-0.5 text-white border border-white/20" />
                <span>teams ×</span>
                <input type="number" step={100} value={avgTeamKg} onChange={(e) => setAvgTeamKg(Math.max(0, Number(e.target.value)))} className="w-16 rounded bg-white/15 px-1.5 py-0.5 text-white border border-white/20" />
                <span>kg</span>
              </div>
              <div className="text-sm font-heading font-bold">
                Extrapolated: {((avgTeamKg * totalCgas) / 1000).toFixed(1)} tCO₂e
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2C: 7 Kyoto Gases & Pinned Factor Registry */}
      {sub === "2c" && (
        <div className="space-y-4">
          <div className="ew-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
                ISO 14064-1 · 7 Kyoto / IPCC Gases Ledger Readiness
              </h2>
              <label className="text-xs flex items-center gap-2">
                <span>Market-based RE Tariff %:</span>
                <input type="number" min={0} max={100} value={reTariffPct} onChange={(e) => setReTariffPct(Number(e.target.value))} className="w-16 rounded border border-[#DCE9E0] px-2 py-1" />
              </label>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
              {gases.map((g) => (
                <div key={g.gas} className="p-2.5 rounded-xl bg-[#F8FBF6] border border-[#DCE9E0]">
                  <div className="font-heading font-bold text-sm text-[#0F3D2E]">{g.gas}</div>
                  <div className="text-[10px] font-semibold text-[#102A2A]">{g.name}</div>
                  <div className="text-[10px] text-[#526B63] mt-0.5">GWP: {g.gwpDemo}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="ew-card p-5 space-y-3">
            <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
              Pinned Emission Factor Registry ({engineVer} · {factors.length} Factors)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F8FBF6] border-b border-[#DCE9E0] text-left text-[#526B63]">
                  <tr>
                    <th className="py-2 px-3">Factor ID</th>
                    <th className="py-2 px-3">Stream</th>
                    <th className="py-2 px-3 text-right">Value</th>
                    <th className="py-2 px-3">Source / Geography</th>
                    <th className="py-2 px-3">Status</th>
                    {adminMode && getStoredToken() && <th className="py-2 px-3 text-right">Remove</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE9E0]/60">
                  {factors.map((f) => (
                    <tr key={f.id}>
                      <td className="py-2 px-3 font-semibold text-[#0F3D2E]">{f.id}</td>
                      <td className="py-2 px-3">{f.stream}</td>
                      <td className="py-2 px-3 text-right font-bold">{f.value} / {f.unit}</td>
                      <td className="py-2 px-3 text-[#526B63]">{f.source} · {f.geo}</td>
                      <td className="py-2 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${f.status.includes("Pending") ? "bg-amber-50 text-amber-800 border-amber-200" : f.status.includes("Reference") ? "bg-sky-50 text-sky-800 border-sky-200" : "bg-[#D9F0DC] text-[#0F3D2E] border-[#22A652]/30"}`}>
                          {f.status}
                        </span>
                      </td>
                      {adminMode && getStoredToken() && (
                        <td className="py-2 px-3 text-right">
                          <button onClick={() => void handleDeleteFactor(f.id)} className="text-rose-600 hover:text-rose-800" title="Delete factor">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {adminMode && getStoredToken() && (
              <form onSubmit={handleAddFactor} className="pt-3 border-t border-[#DCE9E0] grid grid-cols-1 md:grid-cols-6 gap-2 text-xs items-end">
                <input required value={newEfId} onChange={(e) => setNewEfId(e.target.value)} placeholder="ID (e.g. EF-CEA-25)" className="rounded-lg border border-[#DCE9E0] px-2 py-1.5" />
                <input required value={newEfStream} onChange={(e) => setNewEfStream(e.target.value)} placeholder="Stream description" className="md:col-span-2 rounded-lg border border-[#DCE9E0] px-2 py-1.5" />
                <input required type="number" step="any" min={0} value={newEfVal} onChange={(e) => setNewEfVal(e.target.value)} placeholder="Value" className="rounded-lg border border-[#DCE9E0] px-2 py-1.5" />
                <input required value={newEfUnit} onChange={(e) => setNewEfUnit(e.target.value)} placeholder="Unit" className="rounded-lg border border-[#DCE9E0] px-2 py-1.5" />
                <button type="submit" className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-[#22A652] hover:bg-[#1E9448] text-white font-semibold">
                  <Plus className="w-3.5 h-3.5" /> Add Factor
                </button>
                <input value={newEfSource} onChange={(e) => setNewEfSource(e.target.value)} placeholder="Source citation (e.g. CEA Baseline v20, DEFRA 2026)" className="md:col-span-6 rounded-lg border border-[#DCE9E0] px-2 py-1.5" />
              </form>
            )}
            {efMsg && <div className="text-xs font-semibold text-[#0F3D2E]">{efMsg}</div>}
          </div>
          <div className="ew-card p-5 space-y-2 border-emerald-200 bg-emerald-50/40 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-heading text-sm font-bold text-[#0F3D2E]">
                  Biogenic CO₂ Memo Line (Separate from Scopes 1–3 · Excel `Read me` Rule)
                </h3>
                <p className="text-[#526B63]">
                  Report biogenic CO₂ from <strong>HVO, biodiesel, or biogas</strong> separately outside Scopes 1, 2, and 3 totals.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5">
                  <span>HVO / Biodiesel (L):</span>
                  <input type="number" step={1000} value={hvoLitres} onChange={(e) => setHvoLitres(Math.max(0, Number(e.target.value)))} className="w-24 rounded border border-[#DCE9E0] px-2 py-1 bg-white" />
                </label>
                <span className="font-heading font-bold text-[#0F3D2E] bg-white px-2.5 py-1 rounded-lg border border-[#DCE9E0]">
                  Memo: {formatKg(hvoLitres * 2.5)} CO₂ (bio)
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2D: Data Quality & Uncertainty Buffer */}
      {sub === "2d" && (
        <div className="ew-card p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
              2D · Data Quality Grading (IOC Table 5) vs Glasgow 2026 Actual
            </h2>
            <label className="flex items-center gap-2 bg-[#F8FBF6] px-3 py-1.5 rounded-lg border border-[#DCE9E0]">
              <span className="font-semibold text-[#0F3D2E]">Uncertainty Buffer: {bufferPct}%</span>
              <input type="range" min={10} max={50} step={5} value={bufferPct} onChange={(e) => setBufferPct(Number(e.target.value))} className="w-24 accent-[#F2A51A]" />
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-3">
              <div className="font-semibold text-[#0F3D2E]">Amdavad 2030 Demo Seed ({countable.length} Countable Items)</div>
              {[
                { label: "High (Primary meters / logs)", pct: dqCounts.highPct, count: dqCounts.high, cls: "bg-[#22A652]" },
                { label: "Medium (Activity factor / invoice)", pct: dqCounts.medPct, count: dqCounts.med, cls: "bg-[#3FA9E8]" },
                { label: "Low (Spend proxy / placeholder)", pct: dqCounts.lowPct, count: dqCounts.low, cls: "bg-[#F2A51A]" },
              ].map((d) => (
                <div key={d.label} className="space-y-1">
                  <div className="flex justify-between"><span>{d.label}</span><strong>{d.pct}% ({d.count})</strong></div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden"><div className={`h-full ${d.cls}`} style={{ width: `${d.pct}%` }} /></div>
                </div>
              ))}
            </div>
            <div className="space-y-3">
              <div className="font-semibold text-[#0F3D2E]">Glasgow 2026 Verified Benchmark (Drive Appendix)</div>
              {[
                { label: "High Quality", pct: 11, cls: "bg-[#22A652]" },
                { label: "Medium Quality", pct: 81, cls: "bg-[#3FA9E8]" },
                { label: "Low Quality", pct: 7, cls: "bg-[#F2A51A]" },
              ].map((d) => (
                <div key={d.label} className="space-y-1">
                  <div className="flex justify-between"><span>{d.label}</span><strong>{d.pct}%</strong></div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden"><div className={`h-full ${d.cls}`} style={{ width: `${d.pct}%` }} /></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
