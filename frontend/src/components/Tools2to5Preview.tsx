import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sliders,
} from "lucide-react";
import { GAMES_BENCHMARKS } from "../data/demoSeed";
import { ActivityRecord, AppState, DemoUser, ReductionScenario } from "../types";
import { calcActualKg, calcReferenceKg, formatKg, isCountable } from "../utils/calculations";
import { BoundaryBadge, ScopeBadge, StatusBadge } from "./Badge";

interface Props {
  mode: "tool2" | "tool3" | "tool4" | "tool5";
  state: AppState;
  currentUser: DemoUser;
  onUpsertActivity: (rec: ActivityRecord, isNew: boolean) => void;
  onUpdateStatus: (id: string, status: ActivityRecord["status"], note: string) => void;
  onFreezeReference: () => void;
  onAddScenario: (scn: ReductionScenario) => void;
}

export default function Tools2to5Preview({
  mode,
  state,
  currentUser,
  onUpsertActivity,
  onUpdateStatus,
  onFreezeReference,
  onAddScenario,
}: Props) {
  const visible = useMemo(() => {
    if (currentUser.assignedFaNos.length === 0) return state.activities;
    return state.activities.filter((a) => currentUser.assignedFaNos.includes(a.faNo));
  }, [state.activities, currentUser]);

  const [newScnTitle, setNewScnTitle] = useState("");
  const [newScnPct, setNewScnPct] = useState(15);
  const [newScnActivityId, setNewScnActivityId] = useState("ACT-OFF-01");
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  // ===================== TOOL 2: 4-STAGE CARBON LEDGER =====================
  if (mode === "tool2") {
    const countable = visible.filter(isCountable);
    const totalRef = countable.reduce((s, a) => s + calcReferenceKg(a), 0);
    const withBuffer = totalRef * (1 + state.eventMeta.uncertaintyBufferPct / 100);
    const cateringTotal = state.activities
      .filter((a) => a.faNo === 8 && isCountable(a))
      .reduce((s, a) => s + calcReferenceKg(a), 0);

    return (
      <div className="space-y-5">
        <div className="ew-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-kicker text-[#22A652]">Tool 2 · Deterministic Carbon Ledger</p>
            <h1 className="font-heading text-2xl font-bold text-[#0F3D2E]">
              4-Stage Carbon Ledger &amp; Reference Snapshot
            </h1>
            <p className="text-xs text-[#526B63] mt-1">
              Formula: <code>kgCO₂e = quantity × pinned_demo_factor × (attribution_share / 100)</code>. Baseline is never overwritten.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {state.eventMeta.referenceFrozen ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#D9F0DC] text-[#0F3D2E] text-xs font-bold border border-[#22A652]/30">
                <Lock className="w-3.5 h-3.5" />
                Reference Frozen ({state.eventMeta.referenceFrozenAt})
              </span>
            ) : (
              <button
                onClick={onFreezeReference}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F3D2E] hover:bg-[#175742] text-white text-xs font-semibold"
              >
                <Lock className="w-3.5 h-3.5" /> Freeze Reference Snapshot
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="ew-card p-4">
            <div className="text-xs text-[#526B63]">Scoped Reference Total</div>
            <div className="font-heading text-2xl font-bold text-[#0F3D2E] mt-1">{formatKg(totalRef)}</div>
            <div className="text-[11px] text-[#526B63]">Synthetic demo factors only</div>
          </div>
          <div className="ew-card p-4">
            <div className="text-xs text-[#526B63]">+{state.eventMeta.uncertaintyBufferPct}% Pre-Games Buffer</div>
            <div className="font-heading text-2xl font-bold text-[#F2A51A] mt-1">{formatKg(withBuffer)}</div>
            <div className="text-[11px] text-[#526B63]">Modeled on Birmingham 2022 30% buffer</div>
          </div>
          <div className="ew-card p-4">
            <div className="text-xs text-[#526B63]">Catering Worked Example (FA 08)</div>
            <div className="font-heading text-2xl font-bold text-[#22A652] mt-1">{cateringTotal.toFixed(1)} kg</div>
            <div className="text-[11px] text-[#526B63]">Expected exact match: 465.0 kg CO₂e</div>
          </div>
        </div>

        <div className="ew-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FBF6] border-b border-[#DCE9E0] text-left text-[#526B63]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Activity</th>
                  <th className="py-2.5 px-3 font-semibold">Scope</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Ref Qty</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Share</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Demo Factor</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Ref kgCO₂e</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actual kgCO₂e</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE9E0]/60">
                {visible.map((a) => {
                  const refKg = calcReferenceKg(a);
                  const actKg = calcActualKg(a);
                  return (
                    <tr key={a.id} className="hover:bg-[#F8FBF6]">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-[#102A2A]">{a.activityName}</div>
                        <div className="text-[10px] text-[#526B63]">FA {String(a.faNo).padStart(2, "0")} · {a.factorLabel}</div>
                      </td>
                      <td className="py-2.5 px-3"><ScopeBadge scope={a.scope} /></td>
                      <td className="py-2.5 px-3 text-right">{a.referenceQty.toLocaleString("en-IN")} {a.unit}</td>
                      <td className="py-2.5 px-3 text-right">{a.attributionSharePct}%</td>
                      <td className="py-2.5 px-3 text-right">{a.demoFactorKgPerUnit}</td>
                      <td className="py-2.5 px-3 text-right font-heading font-bold text-[#0F3D2E]">
                        {a.boundaryDecision === "unresolved" ? "Gap" : a.boundaryDecision === "excluded" || a.isSharedReference ? "—" : refKg.toFixed(1)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-heading font-bold text-[#3FA9E8]">
                        {actKg === null ? "—" : actKg.toFixed(1)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // ===================== TOOL 3: REDUCTION STRATEGY =====================
  if (mode === "tool3") {
    const totalAvoided = state.scenarios.reduce(
      (s, x) => s + (x.baselineKg * x.reductionPct) / 100,
      0
    );
    const handleAdd = (e: React.FormEvent) => {
      e.preventDefault();
      if (!newScnTitle.trim()) return;
      const act = state.activities.find((a) => a.id === newScnActivityId) || state.activities[0];
      if (!act) return;
      onAddScenario({
        id: `SCN-${Math.floor(100 + Math.random() * 899)}`,
        title: newScnTitle.trim(),
        faNo: act.faNo,
        faName: act.faName,
        activityId: act.id,
        isoType: "Changes in consumption",
        baselineKg: calcReferenceKg(act) || 100,
        reductionPct: newScnPct,
        owner: act.ownerName,
        dueDate: "2028-12-31",
        status: "Proposed",
        benchmarkNote: "Modeled scenario only — does not alter gross actual inventory.",
      });
      setNewScnTitle("");
    };
    return (
      <div className="space-y-5">
        <div className="ew-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <p className="text-kicker text-[#22A652]">Tool 3 · ISO 14068-1 Reduce-First Hierarchy</p>
            <h1 className="font-heading text-2xl font-bold text-[#0F3D2E]">
              Abatement Scenarios &amp; Action Log
            </h1>
            <p className="text-xs text-[#526B63]">
              Modeled savings stay strictly separated from gross actuals and carbon credits.
            </p>
          </div>
          <div className="bg-[#D9F0DC] rounded-xl px-4 py-2.5 border border-[#22A652]/30">
            <div className="text-[11px] text-[#0F3D2E]">Total Modeled Avoidance</div>
            <div className="font-heading text-xl font-bold text-[#0F3D2E]">{formatKg(totalAvoided)}</div>
          </div>
        </div>

        <form onSubmit={handleAdd} className="ew-card p-4 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs items-end">
          <label className="md:col-span-2 space-y-1">
            <span className="font-semibold">New Reduction Action</span>
            <input
              value={newScnTitle}
              onChange={(e) => setNewScnTitle(e.target.value)}
              placeholder="e.g., Switch generators to HVO biodiesel"
              className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Target Reduction: {newScnPct}%</span>
            <input
              type="range"
              min={5}
              max={80}
              value={newScnPct}
              onChange={(e) => setNewScnPct(Number(e.target.value))}
              className="w-full accent-[#22A652]"
            />
          </label>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#22A652] text-white font-semibold hover:bg-[#1E9448]"
          >
            <Plus className="w-4 h-4" /> Add Scenario
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {state.scenarios.map((s) => {
            const avoided = (s.baselineKg * s.reductionPct) / 100;
            return (
              <div key={s.id} className="ew-card p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-kicker text-[#22A652]">{s.id}</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#F8FBF6] border border-[#DCE9E0] font-semibold">
                    {s.status}
                  </span>
                </div>
                <h3 className="font-heading text-sm font-bold text-[#0F3D2E]">{s.title}</h3>
                <div className="text-[#526B63]">
                  FA {String(s.faNo).padStart(2, "0")} · {s.isoType} · Owner: <strong>{s.owner}</strong>
                </div>
                <div className="flex items-center justify-between bg-[#F8FBF6] p-2.5 rounded-lg border border-[#DCE9E0]">
                  <span>Modeled −{s.reductionPct}%</span>
                  <span className="font-heading font-bold text-[#22A652]">−{formatKg(avoided)}</span>
                </div>
                <div className="text-[11px] text-[#526B63]">{s.benchmarkNote}</div>
              </div>
            );
          })}
        </div>

        <div className="ew-card p-5 space-y-3">
          <div className="font-heading text-sm font-bold text-[#0F3D2E] flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#22A652]" />
            Glasgow 2026 Verified Reduction Levers (19,021 tCO₂e Avoided — Drive Benchmark)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
            {GAMES_BENCHMARKS.glasgow2026.avoidanceLevers.map((l) => (
              <div key={l.lever} className="flex items-center justify-between p-2.5 rounded-lg bg-[#F8FBF6] border border-[#DCE9E0]">
                <span className="text-[#102A2A]">{l.lever}</span>
                <span className="font-heading font-bold text-[#0F3D2E]">{l.tco2e.toLocaleString("en-IN")} t</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ===================== TOOL 4: ONBOARDING & ACTUAL DATA ENTRY =====================
  if (mode === "tool4") {
    return (
      <div className="space-y-5">
        <div className="ew-card p-5">
          <p className="text-kicker text-[#22A652]">Tool 4 · Multi-Login Data Collection</p>
          <h1 className="font-heading text-2xl font-bold text-[#0F3D2E]">
            Actuals Entry &amp; Evidence Submission ({currentUser.roleLabel})
          </h1>
          <p className="text-xs text-[#526B63] mt-1">
            Enter actual period quantities below. Submitting updates the activity revision for Reviewer verification in Tool 5 (baseline remains locked).
          </p>
        </div>

        <div className="ew-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FBF6] border-b border-[#DCE9E0] text-left text-[#526B63]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Activity</th>
                  <th className="py-2.5 px-3 font-semibold">Ref Qty</th>
                  <th className="py-2.5 px-3 font-semibold">Actual Qty Input</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Submit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE9E0]/60">
                {visible.filter(isCountable).map((a) => (
                  <tr key={a.id} className="hover:bg-[#F8FBF6]">
                    <td className="py-3 px-3">
                      <div className="font-semibold text-[#102A2A]">{a.activityName}</div>
                      <div className="text-[10px] text-[#526B63]">FA {String(a.faNo).padStart(2, "0")} · {a.ownerName}</div>
                    </td>
                    <td className="py-3 px-3">{a.referenceQty} {a.unit}</td>
                    <td className="py-3 px-3">
                      <input
                        type="number"
                        step="any"
                        value={a.actualQty ?? ""}
                        onChange={(e) =>
                          onUpsertActivity(
                            {
                              ...a,
                              actualQty: e.target.value === "" ? null : Number(e.target.value),
                              status: "draft",
                            },
                            false
                          )
                        }
                        placeholder="Enter actual"
                        className="w-28 rounded-lg border border-[#DCE9E0] px-2.5 py-1.5"
                      />{" "}
                      <span className="text-[#526B63]">{a.unit}</span>
                    </td>
                    <td className="py-3 px-3"><StatusBadge status={a.status} /></td>
                    <td className="py-3 px-3 text-right">
                      <button
                        onClick={() => onUpdateStatus(a.id, "submitted", "Submitted actual quantity for MRV review.")}
                        className="px-3 py-1.5 rounded-lg bg-[#0F3D2E] text-white text-[11px] font-semibold hover:bg-[#175742]"
                      >
                        Submit for Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // ===================== TOOL 5: MRV REVIEWER INBOX, CRCAP & AUDIT VAULT =====================
  return (
    <div className="space-y-5">
      <div className="ew-card p-5">
        <p className="text-kicker text-[#22A652]">Tool 5 · ISO 14064-3 MRV, CRCAP Legacy &amp; Offset Guardrails</p>
        <h1 className="font-heading text-2xl font-bold text-[#0F3D2E]">
          Reviewer Inbox &amp; Audit Vault
        </h1>
        <p className="text-xs text-[#526B63] mt-1">
          Approve or return exact submissions with rationale. Every action appends to the immutable audit log below.
        </p>
      </div>

      {/* Claim & Integrity Guardrails from Drive Research */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="ew-card p-4 border-emerald-200 bg-emerald-50/40 space-y-1">
          <div className="font-heading font-bold text-[#0F3D2E]">Glasgow 2026 Offset Precedent</div>
          <p className="text-[#526B63]">
            All <strong>40,907 tCO₂e</strong> offset with Verra VCS credits from a <strong>100 MW wind farm in Jamnagar, Gujarat</strong> (via EDF).
          </p>
        </div>
        <div className="ew-card p-4 border-amber-200 bg-amber-50/50 space-y-1">
          <div className="font-heading font-bold text-amber-900 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" /> carbon compliance &amp; Green Credit Caveat
          </div>
          <p className="text-amber-900/80">
            Voluntary buy-and-retire of India&apos;s <strong>voluntary carbon credits</strong> is not yet confirmed (trading expected Mar–Apr 2027). <strong>Green Credits ≠ carbon offsets</strong>.
          </p>
        </div>
        <div className="ew-card p-4 border-sky-200 bg-sky-50/50 space-y-1">
          <div className="font-heading font-bold text-sky-900">Nature Legacy ≠ Offset Credit</div>
          <p className="text-sky-900/80">
            Birmingham 2022&apos;s <strong>2,022-acre Legacy Forest</strong> (~35 yr sequestration) is tracked separately from retired Verra/GS credits.
          </p>
        </div>
      </div>

      {/* Reviewer Queue */}
      <div className="ew-card p-5 space-y-3">
        <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
          Verification Queue ({visible.length} items)
        </h2>
        <div className="space-y-2">
          {visible.map((a) => (
            <div
              key={a.id}
              className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 rounded-xl border border-[#DCE9E0] bg-[#F8FBF6]/50 text-xs"
            >
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-heading font-bold text-[#0F3D2E]">{a.id}</span>
                  <span className="font-semibold text-[#102A2A]">{a.activityName}</span>
                  <BoundaryBadge decision={a.boundaryDecision} />
                  <StatusBadge status={a.status} />
                </div>
                <div className="text-[11px] text-[#526B63]">
                  Owner: {a.ownerName} · Evidence: {a.evidence.length} · Note: {a.reviewNote || "—"}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={reviewNotes[a.id] ?? ""}
                  onChange={(e) => setReviewNotes((p) => ({ ...p, [a.id]: e.target.value }))}
                  placeholder="Review comment..."
                  className="rounded-lg border border-[#DCE9E0] px-2.5 py-1.5 text-xs bg-white w-44"
                />
                <button
                  onClick={() =>
                    onUpdateStatus(
                      a.id,
                      "approved",
                      reviewNotes[a.id] || `Approved by ${currentUser.name}`
                    )
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#22A652] text-white font-semibold hover:bg-[#1E9448]"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                </button>
                <button
                  onClick={() =>
                    onUpdateStatus(
                      a.id,
                      "returned",
                      reviewNotes[a.id] || "Returned for additional evidence/clarification."
                    )
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold hover:bg-rose-100"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Return
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Audit Trail */}
      <div className="ew-card p-5 space-y-3">
        <div className="font-heading text-base font-bold text-[#0F3D2E] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#22A652]" />
          Append-Only Audit Trail ({state.auditLog.length})
        </div>
        <div className="max-h-60 overflow-y-auto divide-y divide-[#DCE9E0]/60 text-xs">
          {state.auditLog.map((e) => (
            <div key={e.id} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <div>
                <span className="font-semibold text-[#0F3D2E]">{e.action}</span>{" "}
                <span className="text-[#526B63]">on {e.target}</span> — {e.detail}
              </div>
              <div className="text-[10px] text-[#526B63] whitespace-nowrap">
                {e.actor} · {e.timestamp}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
