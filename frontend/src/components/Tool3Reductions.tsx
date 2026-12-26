import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Lock, Plus, Save, ShieldCheck, Sliders, Trash2, TrendingDown } from "lucide-react";
import { api, DashboardSummary, getStoredToken } from "../api/client";
import { GAMES_BENCHMARKS } from "../data/demoSeed";
import { AppState, DemoUser, ReductionScenario } from "../types";
import { calcReferenceKg, formatKg } from "../utils/calculations";
import { canReview, isAdmin } from "../utils/permissions";

export default function Tool3Reductions({
  state,
  currentUser,
  onAddScenario,
  onRefreshState,
}: {
  state: AppState;
  currentUser?: DemoUser;
  onAddScenario: (scn: ReductionScenario) => void;
  onRefreshState?: () => void;
}) {
  // Interactive What-If Abatement Simulator (calibrated on Birmingham 2022 + Glasgow 2026 + CRCAP 2030)
  const [baselineGamesT, setBaselineGamesT] = useState(200000); // rough Amdavad 2030 working assumption (~2 lakh t)
  const [creditPriceInr, setCreditPriceInr] = useState(750); // ₹500–₹1,000/t working range
  const [venueReusePct, setVenueReusePct] = useState(80);
  const [ebusFleetPct, setEbusFleetPct] = useState(66);
  const [reGridPct, setReGridPct] = useState(85); // CRCAP target
  const [transitPct, setTransitPct] = useState(70);
  const [plantForwardPct, setPlantForwardPct] = useState(40);
  const [hiredOverlayPct, setHiredOverlayPct] = useState(96);
  const [cfgVersion, setCfgVersion] = useState<number | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dashSummary, setDashSummary] = useState<DashboardSummary | null>(null);
  const [liveBaseline, setLiveBaseline] = useState<{
    venueReuseKg: number;
    fleetKg: number;
    electricityKg: number;
    spectatorTransitKg: number;
    cateringKg: number;
    overlayKg: number;
    totalRefKg: number;
  } | null>(null);
  const [selectedHotspotId, setSelectedHotspotId] = useState<string>("");
  const [hotspotCutPct, setHotspotCutPct] = useState<number>(20);
  const [applyingIntervention, setApplyingIntervention] = useState(false);

  const canSaveConfig = currentUser ? canReview(currentUser) : false;

  useEffect(() => {
    if (!getStoredToken()) return;
    let cancelled = false;
    api
      .getTool3Config()
      .then((cfg) => {
        if (cancelled) return;
        if (typeof cfg.baselineGamesT === "number") setBaselineGamesT(cfg.baselineGamesT);
        if (typeof cfg.creditPriceInr === "number") setCreditPriceInr(cfg.creditPriceInr);
        if (typeof cfg.venueReusePct === "number") setVenueReusePct(cfg.venueReusePct);
        if (typeof cfg.ebusFleetPct === "number") setEbusFleetPct(cfg.ebusFleetPct);
        if (typeof cfg.reGridPct === "number") setReGridPct(cfg.reGridPct);
        if (typeof cfg.transitPct === "number") setTransitPct(cfg.transitPct);
        if (typeof cfg.plantForwardPct === "number") setPlantForwardPct(cfg.plantForwardPct);
        if (typeof cfg.hiredOverlayPct === "number") setHiredOverlayPct(cfg.hiredOverlayPct);
        if (typeof cfg.version === "number") setCfgVersion(cfg.version);
      })
      .catch(() => {
        // Offline fallback keeps defaults
      });
    api
      .getDashboardSummary()
      .then((s) => {
        if (cancelled) return;
        setDashSummary(s);
        if (s.topHotspots.length > 0 && !selectedHotspotId) {
          setSelectedHotspotId(s.topHotspots[0].id);
        }
      })
      .catch(() => {});
    api
      .getTool3LiveBaseline()
      .then((lb) => {
        if (!cancelled) setLiveBaseline(lb);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, state.activities]);

  const handleSaveConfig = async () => {
    setSaveErr(null);
    setSaveMsg(null);
    setSaving(true);
    try {
      const saved = await api.saveTool3Config({
        baselineGamesT,
        creditPriceInr,
        venueReusePct,
        ebusFleetPct,
        reGridPct,
        transitPct,
        plantForwardPct,
        hiredOverlayPct,
      });
      setCfgVersion(saved.version ?? null);
      setSaveMsg(`Saved v${saved.version ?? 1} to SQLite`);
    } catch (e: unknown) {
      setSaveErr(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  // Action Log quick-add
  const [newTitle, setNewTitle] = useState("");
  const [newPct, setNewPct] = useState(15);
  const [newIsoType, setNewIsoType] = useState<ReductionScenario["isoType"]>("Low-carbon substitution");

  // Item 9: Wire ALL What-If sliders directly to LIVE SQLite Tool 2 Reference totals!
  const sim = useMemo(() => {
    const lb = liveBaseline;
    const usingLive = Boolean(lb && lb.totalRefKg > 0);
    const venueBaseT = usingLive ? (lb!.venueReuseKg || lb!.totalRefKg * 0.25) / 1000 : baselineGamesT * 0.08;
    const fleetBaseT = usingLive ? (lb!.fleetKg || lb!.totalRefKg * 0.12) / 1000 : baselineGamesT * 0.12;
    const reBaseT = usingLive ? lb!.electricityKg / 1000 : baselineGamesT * 0.03;
    const transitBaseT = usingLive ? (lb!.spectatorTransitKg || lb!.totalRefKg * 0.2) / 1000 : baselineGamesT * 0.45;
    const foodBaseT = usingLive ? lb!.cateringKg / 1000 : baselineGamesT * 0.07;
    const overlayBaseT = usingLive ? (lb!.overlayKg || lb!.totalRefKg * 0.05) / 1000 : baselineGamesT * 0.03;
    const activeBaselineT = usingLive ? lb!.totalRefKg / 1000 : baselineGamesT;

    const venueSaved = venueBaseT * 0.5 * (venueReusePct / 100);
    const fleetSaved = fleetBaseT * 0.55 * (ebusFleetPct / 100);
    const reSaved = reBaseT * (reGridPct / 100);
    const transitSaved = transitBaseT * 0.35 * (transitPct / 100);
    const foodSaved = foodBaseT * 0.4 * (plantForwardPct / 100);
    const overlaySaved = overlayBaseT * 0.7 * (hiredOverlayPct / 100);
    const totalSaved = venueSaved + fleetSaved + reSaved + transitSaved + foodSaved + overlaySaved;
    const residual = Math.max(0, activeBaselineT - totalSaved);
    const savedCr = (totalSaved * creditPriceInr) / 1e7;
    const residualCr = (residual * creditPriceInr) / 1e7;
    return {
      usingLive,
      activeBaselineT,
      venueBaseT,
      fleetBaseT,
      reBaseT,
      transitBaseT,
      foodBaseT,
      overlayBaseT,
      venueSaved,
      fleetSaved,
      reSaved,
      transitSaved,
      foodSaved,
      overlaySaved,
      totalSaved,
      residual,
      savedCr,
      residualCr,
    };
  }, [liveBaseline, baselineGamesT, creditPriceInr, venueReusePct, ebusFleetPct, reGridPct, transitPct, plantForwardPct, hiredOverlayPct]);

  const approvedActionsCount = state.scenarios.filter((s) => s.status === "Approved" || s.status === "In Progress").length;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const act = state.activities[0];
    onAddScenario({
      id: `SCN-${Math.floor(100 + Math.random() * 899)}`,
      title: newTitle.trim(),
      faNo: act?.faNo || 25,
      faName: act?.faName || "Office Administration",
      activityId: act?.id || "ACT-OFF-01",
      isoType: newIsoType,
      baselineKg: act ? calcReferenceKg(act) || 500 : 500,
      reductionPct: newPct,
      owner: act?.ownerName || "Sustainability Admin",
      dueDate: "2028-12-31",
      status: "Proposed",
      benchmarkNote: "Modeled abatement action — does not alter gross actual inventory.",
    });
    setNewTitle("");
  };

  return (
    <div className="space-y-5">
      <div className="ew-card p-5 bg-gradient-to-r from-[#0F3D2E] to-[#175742] text-white border-0 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-kicker text-[#D9F0DC]">Tool 3 · ISO 14068:2026 Reduce-First Hierarchy</p>
          <h1 className="font-heading text-2xl font-bold">Abatement Simulator &amp; Offset Gatekeeper</h1>
          <p className="text-xs text-[#D9F0DC]/85 mt-1">
            Simulate proven Commonwealth + Ahmedabad CRCAP levers before considering residual carbon credits.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 shrink-0">
          <div className="bg-white/10 rounded-xl px-3.5 py-2 border border-white/15">
            <div className="text-[10px] text-[#D9F0DC]">
              {sim.usingLive ? "Live DB Avoided" : "Modeled Avoided"}
            </div>
            <div className="font-heading text-xl font-bold">{sim.totalSaved.toFixed(1)} t</div>
            <div className="text-[10px] text-emerald-200">
              From {sim.activeBaselineT.toFixed(1)} t Ref · ₹{sim.savedCr.toFixed(4)} Cr
            </div>
          </div>
          <div className="bg-amber-400/20 rounded-xl px-3.5 py-2 border border-amber-300/30">
            <div className="text-[10px] text-amber-100">Projected Residual</div>
            <div className="font-heading text-xl font-bold text-amber-100">{sim.residual.toFixed(1)} t</div>
            <div className="text-[10px] text-amber-200">≈ ₹{sim.residualCr.toFixed(4)} Cr credits</div>
          </div>
        </div>
      </div>

      {/* Canonical Inventory-Linked Hotspot Reduction Modeler */}
      {dashSummary && dashSummary.topHotspots.length > 0 && (() => {
        const hs = dashSummary.topHotspots.find((h) => h.id === selectedHotspotId) || dashSummary.topHotspots[0];
        const revisedQty = hs.referenceQty * (1 - hotspotCutPct / 100);
        const savedKg = hs.refKg * (hotspotCutPct / 100);
        const revisedKg = hs.refKg - savedKg;
        return (
          <div className="ew-card p-5 space-y-3 border-[#22A652]/40 bg-[#F8FBF6]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
                  Inventory-Linked Hotspot Intervention (Canonical Backend Data)
                </h2>
                <p className="text-xs text-[#526B63]">
                  Linked directly to SQLite Reference activities &amp; approved <code>factorId</code> versions ({dashSummary.frozenRunId || "Live Unfrozen"}).
                </p>
              </div>
              <select
                value={hs.id}
                onChange={(e) => setSelectedHotspotId(e.target.value)}
                className="rounded-lg border border-[#DCE9E0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F3D2E]"
              >
                {dashSummary.topHotspots.map((h) => (
                  <option key={h.id} value={h.id}>
                    FA {String(h.faNo).padStart(2, "0")} · {h.activityName} ({formatKg(h.refKg)})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs items-center">
              <div className="md:col-span-2 space-y-1">
                <div className="flex justify-between font-semibold">
                  <span>Quantity Reduction Target</span>
                  <span className="text-[#22A652]">−{hotspotCutPct}% ({hs.referenceQty} → {revisedQty.toFixed(1)} {hs.unit})</span>
                </div>
                <input type="range" min={0} max={80} value={hotspotCutPct} onChange={(e) => setHotspotCutPct(Number(e.target.value))} className="w-full accent-[#22A652]" />
                <div className="text-[10px] text-[#526B63]">Factor: {hs.factorId} ({hs.factor} kg/{hs.unit}) · Share: {hs.sharePct}%</div>
              </div>
              <div className="bg-white p-3 rounded-xl border border-[#DCE9E0]">
                <div className="text-[10px] text-[#526B63]">Reference → Revised</div>
                <div className="font-heading font-bold text-[#0F3D2E]">{formatKg(hs.refKg)} → {formatKg(revisedKg)}</div>
              </div>
              <div className="bg-[#D9F0DC]/60 p-3 rounded-xl border border-[#22A652]/30 space-y-1.5">
                <div className="text-[10px] text-[#0F3D2E]">Projected Savings</div>
                <div className="font-heading text-base font-bold text-[#22A652]">−{formatKg(savedKg)}</div>
                {getStoredToken() && (
                  <button
                    type="button"
                    disabled={applyingIntervention}
                    onClick={async () => {
                      setApplyingIntervention(true);
                      setSaveErr(null);
                      setSaveMsg(null);
                      try {
                        const res = await api.applyInterventionAtomic({
                          activityId: hs.id,
                          reductionPct: hotspotCutPct,
                          baselineRunId: dashSummary.frozenRunId,
                        });
                        setSaveMsg(
                          `Atomic save: revisedQty=${res.revisedQty.toFixed(1)} ${hs.unit}, scenario ${res.scenario.id} logged, Revised run ${res.revisedRun.id} (${formatKg(res.revisedRun.totalKg)}) created!`
                        );
                        onRefreshState?.();
                      } catch (err: unknown) {
                        setSaveErr(err instanceof Error ? err.message : "Failed to apply intervention");
                      } finally {
                        setApplyingIntervention(false);
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F3D2E] hover:bg-[#175742] text-white text-[10.5px] font-semibold disabled:opacity-50"
                  >
                    {applyingIntervention ? "Applying..." : "Apply to Revised Plan"}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Interactive Sliders */}
      <div className="ew-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-base font-bold text-[#0F3D2E] flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#22A652]" />
            Executive What-If Levers ({sim.usingLive ? "Live SQLite Tool 2 Reference" : "Offline Illustrative Baseline"})
          </h2>
          <div className="flex flex-wrap gap-3 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="text-[#526B63]">Baseline (tCO₂e):</span>
              <input type="number" step={10000} value={baselineGamesT} onChange={(e) => setBaselineGamesT(Math.max(40000, Number(e.target.value)))} className="w-24 rounded border border-[#DCE9E0] px-2 py-1" />
            </label>
            <label className="flex items-center gap-1.5">
              <span className="text-[#526B63]">Credit ₹/t:</span>
              <input type="number" step={50} value={creditPriceInr} onChange={(e) => setCreditPriceInr(Math.max(100, Number(e.target.value)))} className="w-20 rounded border border-[#DCE9E0] px-2 py-1" />
            </label>
            {cfgVersion !== null && (
              <span className="self-center px-2 py-0.5 rounded-full bg-[#D9F0DC] text-[#0F3D2E] font-semibold">
                v{cfgVersion}
              </span>
            )}
            {canSaveConfig && getStoredToken() && (
              <button
                type="button"
                onClick={handleSaveConfig}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0F3D2E] text-white font-semibold hover:bg-[#175742] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? "Saving..." : "Save to DB"}
              </button>
            )}
          </div>
        </div>
        {(saveMsg || saveErr) && (
          <div className={`text-xs flex items-center gap-1.5 ${saveErr ? "text-rose-700" : "text-[#22A652]"}`}>
            {!saveErr && <CheckCircle2 className="w-3.5 h-3.5" />}
            <span>{saveErr || saveMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {[
            { label: "Existing Venue Reuse %", val: venueReusePct, set: setVenueReusePct, saved: sim.venueSaved, ref: `Live base: ${sim.venueBaseT.toFixed(2)} tCO₂e (FA 39 / IOC 2.1–2.2)` },
            { label: "E-Bus / EV Games Fleet %", val: ebusFleetPct, set: setEbusFleetPct, saved: sim.fleetSaved, ref: `Live base: ${sim.fleetBaseT.toFixed(2)} tCO₂e (FA 38 / IOC 1.15)` },
            { label: "Renewable Electricity %", val: reGridPct, set: setReGridPct, saved: sim.reSaved, ref: `Live base: ${sim.reBaseT.toFixed(2)} tCO₂e (Scope 2 kWh)` },
            { label: "Ticket-Linked Public Transit %", val: transitPct, set: setTransitPct, saved: sim.transitSaved, ref: `Live base: ${sim.transitBaseT.toFixed(2)} tCO₂e (IOC 3.2 / Commute)` },
            { label: "Plant-Forward Catering %", val: plantForwardPct, set: setPlantForwardPct, saved: sim.foodSaved, ref: `Live base: ${sim.foodBaseT.toFixed(2)} tCO₂e (FA 08 / IOC 1.10)` },
            { label: "Hired Temporary Overlay %", val: hiredOverlayPct, set: setHiredOverlayPct, saved: sim.overlaySaved, ref: `Live base: ${sim.overlayBaseT.toFixed(2)} tCO₂e (IOC 1.3 Hired)` },
          ].map((l) => (
            <div key={l.label} className="p-3.5 rounded-xl bg-[#F8FBF6] border border-[#DCE9E0] space-y-1.5">
              <div className="flex justify-between font-semibold text-[#102A2A]">
                <span>{l.label}</span>
                <span className="text-[#0F3D2E]">{l.val}%</span>
              </div>
              <input type="range" min={0} max={100} value={l.val} onChange={(e) => l.set(Number(e.target.value))} className="w-full accent-[#22A652]" />
              <div className="flex justify-between text-[10px]">
                <span className="text-[#526B63]">{l.ref}</span>
                <span className="font-bold text-[#22A652]">−{l.saved.toFixed(2)} t</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Prototype Proposal p.15: 3-Way Reference vs Revised Scenario vs Actual Comparison */}
      <div className="ew-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
              Reference vs. Revised Scenario vs. Actual (Office Admin Worked Proof — p. 15)
            </h2>
            <p className="text-xs text-[#526B63]">
              Illustrative synthetic comparison demonstrating why <strong>actual minus reference</strong> is a variance, not proof of achieved abatement.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
            <span className="px-2.5 py-1 rounded-full bg-[#D9F0DC] text-[#0F3D2E]">
              Actual vs Reference: −0.315 t
            </span>
            <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
              Actual vs Revised: +0.100 t (commuting rose)
            </span>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {[
            { label: "Reference Forecast", t: 4.650, pct: 100, color: "bg-slate-500", sub: "HQ 2.800 t · DG 1.350 t · Commute 0.500 t" },
            { label: "Revised Scenario (−10% HQ & DG)", t: 4.235, pct: 91.1, color: "bg-[#22A652]", sub: "HQ 2.520 t · DG 1.215 t · Commute 0.500 t" },
            { label: "Reviewed Actual Sample", t: 4.335, pct: 93.2, color: "bg-[#0F3D2E]", sub: "HQ 2.520 t · DG 1.215 t · Commute 0.600 t (+0.100 t)" },
          ].map((b) => (
            <div key={b.label} className="p-3.5 rounded-xl bg-[#F8FBF6] border border-[#DCE9E0] space-y-2">
              <div className="flex justify-between items-baseline">
                <span className="font-semibold text-[#102A2A]">{b.label}</span>
                <span className="font-heading text-lg font-bold text-[#0F3D2E]">{b.t.toFixed(3)} t</span>
              </div>
              <div className="h-2.5 rounded-full bg-white border border-[#DCE9E0] overflow-hidden">
                <div className={`h-full ${b.color}`} style={{ width: `${b.pct}%` }} />
              </div>
              <div className="text-[10px] text-[#526B63]">{b.sub}</div>
            </div>
          ))}
        </div>
      </div>

      {/* ISO 14068:2026 Residual vs Unabated Gatekeeper */}
      <div className={`ew-card p-4 border-l-4 ${approvedActionsCount >= 2 ? "border-l-[#22A652] bg-[#D9F0DC]/20" : "border-l-amber-500 bg-amber-50/40"} flex flex-wrap items-center justify-between gap-3 text-xs`}>
        <div className="flex items-center gap-2">
          {approvedActionsCount >= 2 ? <ShieldCheck className="w-4 h-4 text-[#22A652]" /> : <Lock className="w-4 h-4 text-amber-600" />}
          <span>
            <strong>ISO 14068:2026 Offset Gatekeeper:</strong>{" "}
            {approvedActionsCount >= 2
              ? `UNABATED vs RESIDUAL separated — ${approvedActionsCount} reduction actions Approved / In Progress. Residual emissions eligible for Tool 5 registry screening.`
              : `Blocked: approve at least 2 internal reduction actions before authorizing residual offset claims.`}
          </span>
        </div>
      </div>

      {/* Live Action Log */}
      <form onSubmit={handleAdd} className="ew-card p-4 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs items-end">
        <label className="md:col-span-2 space-y-1">
          <span className="font-semibold">Add Live Reduction Action</span>
          <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="e.g., 100% HVO fuel for backup generators" className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2" />
        </label>
        <label className="space-y-1">
          <span className="font-semibold">ISO 14068:2026 Type &amp; −{newPct}%</span>
          <select value={newIsoType} onChange={(e) => setNewIsoType(e.target.value as ReductionScenario["isoType"])} className="w-full rounded-lg border border-[#DCE9E0] px-2 py-2 bg-white">
            <option value="Changes in consumption">Changes in consumption</option>
            <option value="Emission reduction technology">Emission reduction technology</option>
            <option value="Low-carbon substitution">Low-carbon substitution</option>
          </select>
        </label>
        <button type="submit" className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#22A652] text-white font-semibold hover:bg-[#1E9448]">
          <Plus className="w-4 h-4" /> Log Action
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {state.scenarios.map((s) => (
          <div key={s.id} className="ew-card p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-kicker text-[#22A652]">{s.id}</span>
              <span className={`px-2 py-0.5 rounded-full border font-semibold ${s.status === "Approved" || s.status === "Completed" ? "bg-[#D9F0DC] text-[#0F3D2E] border-[#22A652]/30" : "bg-[#F8FBF6] border-[#DCE9E0]"}`}>{s.status}</span>
            </div>
            <div className="font-heading text-sm font-bold text-[#0F3D2E]">{s.title}</div>
            <div className="text-[#526B63]">FA {String(s.faNo).padStart(2, "0")} · {s.isoType} · Owner: <strong>{s.owner}</strong></div>
            <div className="flex justify-between bg-[#F8FBF6] p-2 rounded-lg border border-[#DCE9E0]">
              <span>Modeled −{s.reductionPct}%</span>
              <span className="font-heading font-bold text-[#22A652]">−{formatKg((s.baselineKg * s.reductionPct) / 100)}</span>
            </div>
            {canSaveConfig && getStoredToken() && (
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-[#DCE9E0]/60">
                <div className="flex gap-1">
                  {s.status !== "Approved" && (
                    <button
                      onClick={async () => {
                        await api.updateScenarioStatus(s.id, "Approved");
                        onRefreshState?.();
                      }}
                      className="px-2 py-1 rounded bg-[#22A652] text-white text-[10px] font-semibold hover:bg-[#1E9448]"
                    >
                      Approve
                    </button>
                  )}
                  {s.status !== "In Progress" && (
                    <button
                      onClick={async () => {
                        await api.updateScenarioStatus(s.id, "In Progress");
                        onRefreshState?.();
                      }}
                      className="px-2 py-1 rounded bg-[#0F3D2E] text-white text-[10px] font-semibold hover:bg-[#175742]"
                    >
                      In Progress
                    </button>
                  )}
                </div>
                {currentUser && isAdmin(currentUser) && (
                  <button
                    onClick={async () => {
                      await api.deleteScenario(s.id);
                      onRefreshState?.();
                    }}
                    className="text-rose-600 hover:text-rose-800"
                    title="Delete action"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="ew-card p-5 space-y-3">
        <div className="font-heading text-sm font-bold text-[#0F3D2E] flex items-center gap-2">
          <TrendingDown className="w-4 h-4 text-[#22A652]" />
          Glasgow 2026 Verified Avoidance Levers ({GAMES_BENCHMARKS.glasgow2026.avoidanceLevers.reduce((s, l) => s + l.tco2e, 0).toLocaleString("en-IN")} tCO₂e Total — Official Drive Data)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
          {GAMES_BENCHMARKS.glasgow2026.avoidanceLevers.map((l) => (
            <div key={l.lever} className="flex justify-between gap-2 p-2.5 rounded-lg bg-[#F8FBF6] border border-[#DCE9E0]">
              <span>{l.lever}</span>
              <strong className="text-[#0F3D2E] whitespace-nowrap">{l.tco2e.toLocaleString("en-IN")} t</strong>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-[#526B63]">
          Note: Separate from the 19,021 tCO₂e total above (Glasgow Appendix Sec. 3.8), the redesigned <strong>King’s Baton Relay</strong> avoided an estimated <strong>{GAMES_BENCHMARKS.glasgow2026.kingsBatonRelayAvoidedTco2e} tCO₂e</strong>. Avoided emissions are never deducted a second time from the actual inventory.
        </p>
      </div>
    </div>
  );
}
