import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  FileCheck2,
  Flame,
  Lock,
  ShieldCheck,
  TrendingDown,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, DashboardSummary, getStoredToken } from "../api/client";
import { GAMES_BENCHMARKS } from "../data/demoSeed";
import { AppState, DemoUser, ToolKey } from "../types";
import {
  calcReferenceKg,
  formatKg,
  isCountable,
  isUnresolvedOrMissingFactor,
  summarizeByScope,
} from "../utils/calculations";

interface OverviewProps {
  state: AppState;
  currentUser: DemoUser;
  onNavigate: (tool: ToolKey) => void;
  allowedKeys?: ToolKey[];
}

export default function OverviewView({ state, currentUser, onNavigate, allowedKeys }: OverviewProps) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);

  useEffect(() => {
    if (!getStoredToken()) {
      setSummary(null);
      return;
    }
    let cancelled = false;
    api
      .getDashboardSummary()
      .then((res) => {
        if (!cancelled) setSummary(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentUser.id, state.activities, state.eventMeta.frozenRunId]);

  const scoped =
    currentUser.assignedFaNos.length === 0
      ? state.activities
      : state.activities.filter((a) => currentUser.assignedFaNos.includes(a.faNo));

  const fallbackScopes = summarizeByScope(scoped);
  const scopeSummary = summary
    ? (["Scope 1", "Scope 2", "Scope 3"] as const).map((sc) => ({
        scope: sc,
        refKg: summary.refScopeKg[sc] || 0,
        count: fallbackScopes.find((x) => x.scope === sc)?.count || 0,
      }))
    : fallbackScopes;
  const totalRefKg = summary ? summary.refTotalKg : scoped.reduce((s, a) => s + calcReferenceKg(a), 0);
  const unresolvedCount = scoped.filter((a) => a.boundaryDecision === "unresolved").length;
  const gapCount = summary ? Math.max(summary.gapCount, unresolvedCount) : scoped.filter(isUnresolvedOrMissingFactor).length;
  const approvedCount = scoped.filter((a) => ["approved", "fa_approved", "verified"].includes(a.status)).length;
  const countableCount = summary ? summary.countableTotal : scoped.filter(isCountable).length;
  const actualSubmittedCount = scoped.filter((a) => a.actualQty !== null && a.actualQty !== undefined).length;
  const isBlankStart = scoped.length === 0;
  const approvedScenarios = state.scenarios.filter(
    (s) => s.status === "Approved" || s.status === "In Progress" || s.status === "Completed"
  ).length;

  const benchmarkChart = [
    { name: "Birmingham 2022", tco2e: GAMES_BENCHMARKS.birmingham2022.totalTco2e },
    { name: "Glasgow 2026 (Forecast)", tco2e: GAMES_BENCHMARKS.glasgow2026.baselineForecastTco2e },
    { name: "Glasgow 2026 (Actual)", tco2e: GAMES_BENCHMARKS.glasgow2026.totalTco2e },
  ];

  const steps: Array<{
    key: ToolKey;
    step: string;
    title: string;
    metric: string;
    icon: React.ReactNode;
  }> = (
    [
      {
        key: "tool1" as ToolKey,
        step: "Step 1",
        title: "Plan Activities",
        metric: `${scoped.length} added`,
        icon: <ShieldCheck className="w-4 h-4 text-[#22A652]" />,
      },
      {
        key: "tool2" as ToolKey,
        step: "Step 2",
        title: "Enter Bills & Readings",
        metric: `${actualSubmittedCount} with actuals`,
        icon: <Flame className="w-4 h-4 text-[#22A652]" />,
      },
      {
        key: "tool3" as ToolKey,
        step: "Step 3",
        title: "Cut Emissions",
        metric: `${approvedScenarios} active action(s)`,
        icon: <TrendingDown className="w-4 h-4 text-[#22A652]" />,
      },
      {
        key: "tool4" as ToolKey,
        step: "Step 4",
        title: "Suppliers & Reuse",
        metric: "Bids & actuals",
        icon: <Database className="w-4 h-4 text-[#22A652]" />,
      },
      {
        key: "tool5" as ToolKey,
        step: "Step 5",
        title: "Verify & Reports",
        metric: `${approvedCount} approved / verified`,
        icon: <FileCheck2 className="w-4 h-4 text-[#22A652]" />,
      },
    ]
  ).filter((st) => !allowedKeys || allowedKeys.includes(st.key));

  return (
    <div className="space-y-5">
      {/* Calm Action-First Welcome Card */}
      <div className="ew-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-heading text-xl font-bold text-[#0F3D2E]">
              Welcome, {currentUser.name.split(" (")[0]}
            </h1>
            <p className="text-xs text-[#526B63] mt-0.5">
              {isBlankStart
                ? "Start fresh in 3 steps: add your first activity, assign a bill owner, then review & download your report."
                : currentUser.assignedFaNos.length > 0
                ? `Your workspace for FA ${currentUser.assignedFaNos.map((n) => String(n).padStart(2, "0")).join(", ")}. Pick an action below to begin.`
                : "Everything across all 40 Functional Areas in one clean workspace. Pick an action below."}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {(!allowedKeys || allowedKeys.includes("tool1")) && (
            <button
              onClick={() => onNavigate("tool1")}
              className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-[#0F3D2E] hover:bg-[#175742] text-white text-xs font-semibold transition-colors"
            >
              <span>1. Add or Plan Activities</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          )}
          {(!allowedKeys || allowedKeys.includes("tool2")) && (
            <button
              onClick={() => onNavigate("tool2")}
              className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-[#22A652] hover:bg-[#1E9448] text-white text-xs font-semibold transition-colors"
            >
              <span>2. Enter Bills &amp; Readings</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          )}
          {(!allowedKeys || allowedKeys.includes("tool5")) && (
            <button
              onClick={() => onNavigate("tool5")}
              className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-white hover:bg-[#F8FBF6] text-[#0F3D2E] border border-[#DCE9E0] text-xs font-semibold transition-colors"
            >
              <span>3. Verify &amp; Download Report</span>
              <ArrowRight className="w-4 h-4 shrink-0 text-[#22A652]" />
            </button>
          )}
        </div>
      </div>

      {/* Getting Started Checklist (shown clearly on blank DB or while setup is incomplete) */}
      <div className="ew-card p-4 bg-[#F8FBF6] border-[#DCE9E0]">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="text-xs font-heading font-bold text-[#0F3D2E]">
            {isBlankStart ? "Day-1 Setup Checklist (Start Here)" : "Progress Across All Steps"}
          </div>
          <span className="text-[11px] text-[#526B63]">
            Simple Mode is ON — switch to <strong>Advanced</strong> in the bottom-left sidebar for Excel sheets &amp; technical codes.
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
          {[
            { done: scoped.length > 0, label: "Activities added", hint: `${scoped.length} planned`, go: "tool1" as ToolKey },
            { done: actualSubmittedCount > 0, label: "Bills / readings entered", hint: `${actualSubmittedCount} submitted`, go: "tool2" as ToolKey },
            { done: approvedCount > 0, label: "Approved & locked", hint: `${approvedCount} signed off`, go: "tool5" as ToolKey },
            { done: Boolean(state.eventMeta.referenceFrozen), label: "Baseline locked", hint: state.eventMeta.referenceFrozen ? "Frozen" : "Optional lock", go: "tool2" as ToolKey },
          ].map((c) => (
            <button
              key={c.label}
              onClick={() => (!allowedKeys || allowedKeys.includes(c.go)) && onNavigate(c.go)}
              className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-colors ${
                c.done ? "bg-[#D9F0DC]/45 border-[#22A652]/35" : "bg-white border-[#DCE9E0] hover:border-[#22A652]"
              }`}
            >
              <CheckCircle2 className={`w-4 h-4 shrink-0 ${c.done ? "text-[#22A652]" : "text-slate-300"}`} />
              <div className="min-w-0">
                <div className="font-semibold text-[#0F3D2E] truncate">{c.label}</div>
                <div className="text-[10.5px] text-[#526B63]">{c.hint}</div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 4 Live KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="ew-card p-4">
          <div className="text-[11px] font-semibold text-[#526B63]">Reference Total</div>
          <div className="font-heading text-2xl font-bold text-[#0F3D2E] mt-1">
            {formatKg(totalRefKg)}
          </div>
          <div className="text-[10.5px] text-[#526B63] mt-0.5">{countableCount} countable sources</div>
        </div>
        <div className="ew-card p-4">
          <div className="text-[11px] font-semibold text-[#526B63]">Mapped Activities</div>
          <div className="font-heading text-2xl font-bold text-[#0F3D2E] mt-1">{scoped.length}</div>
          <div className="text-[10.5px] text-[#526B63] mt-0.5">553 rows in Register</div>
        </div>
        <div className="ew-card p-4">
          <div className="text-[11px] font-semibold text-[#526B63]">Approved</div>
          <div className="font-heading text-2xl font-bold text-[#22A652] mt-1 flex items-center gap-1.5">
            {approvedCount} / {scoped.length}
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div className="text-[10.5px] text-[#526B63] mt-0.5">Verified in audit inbox</div>
        </div>
        <div className="ew-card p-4">
          <div className="text-[11px] font-semibold text-[#526B63]">Missing / Unresolved</div>
          <div className={`font-heading text-2xl font-bold mt-1 ${gapCount > 0 ? "text-amber-600" : "text-[#22A652]"}`}>
            {gapCount}
          </div>
          <div className="text-[10.5px] text-[#526B63] mt-0.5">Needs reading or decision</div>
        </div>
      </div>

      {/* Live Scope 1 / 2 / 3 Breakdown */}
      <div className="ew-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-heading text-sm font-bold text-[#0F3D2E]">
              Canonical Scope 1 / 2 / 3 Breakdown
            </h2>
            {summary?.sourceMode === "snapshot" && summary.selectedRunId ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#D9F0DC] text-[#0F3D2E] border border-[#22A652]/30">
                <Lock className="w-2.5 h-2.5" />{" "}
                {summary.runPolicy === "approved_only" ? "Approved Frozen Baseline" : "Frozen Working Reference"}: {summary.selectedRunId}
              </span>
            ) : (
              summary && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  Live Working Inventory
                </span>
              )
            )}
          </div>
          <span className="text-[11px] text-[#526B63]">
            {summary
              ? `Backend engine (${summary.engineVersion}) · ${summary.linkedFactorCount}/${summary.countableTotal} factor-linked`
              : "Offline preview"}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {scopeSummary.map((s) => {
            const pct = totalRefKg > 0 ? (s.refKg / totalRefKg) * 100 : 0;
            return (
              <div key={s.scope} className="p-3.5 rounded-xl bg-[#F8FBF6] border border-[#DCE9E0] space-y-1.5">
                <div className="flex justify-between text-xs font-semibold text-[#102A2A]">
                  <span>{s.scope}</span>
                  <span>{pct.toFixed(1)}%</span>
                </div>
                <div className="font-heading text-lg font-bold text-[#0F3D2E]">{formatKg(s.refKg)}</div>
                <div className="h-2 rounded-full bg-white border border-[#DCE9E0] overflow-hidden">
                  <div className="h-full bg-[#22A652]" style={{ width: `${Math.min(100, pct)}%` }} />
                </div>
                <div className="text-[10.5px] text-[#526B63]">{s.count} source(s)</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Comparable Actuals Coverage Guardrail (prevents misleading 96.5% reduction claims!) */}
      {summary && (
        <div className={`ew-card p-4 border-l-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs ${summary.actualCoveragePct < 100 ? "border-l-amber-500 bg-amber-50/40" : "border-l-[#22A652] bg-[#D9F0DC]/25"}`}>
          <div className="flex items-start gap-2">
            <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${summary.actualCoveragePct < 100 ? "text-amber-600" : "text-[#22A652]"}`} />
            <div>
              <div className="font-heading font-bold text-[#0F3D2E]">
                Actual Data Coverage: {summary.actualCoveragePct.toFixed(1)}% ({summary.actualReadyCount} of {summary.countableTotal} countable sources reported)
              </div>
              <div className="text-[#526B63] mt-0.5">
                {summary.actualCoveragePct < 100
                  ? `${summary.actualAwaitingCount} source(s) still awaiting actuals. Missing actuals are NOT zero emissions — compare only on the ${summary.actualReadyCount} matched records below.`
                  : "All countable sources have reported actual quantities."}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0 text-[11px]">
            <div className="bg-white rounded-lg border border-[#DCE9E0] px-3 py-1.5">
              <div className="text-[#526B63]">Comparable Ref</div>
              <div className="font-heading font-bold text-[#0F3D2E]">{formatKg(summary.comparableRefKg)}</div>
            </div>
            <div className="bg-white rounded-lg border border-[#DCE9E0] px-3 py-1.5">
              <div className="text-[#526B63]">Comparable Actual</div>
              <div className="font-heading font-bold text-[#0F3D2E]">{formatKg(summary.comparableActualKg)}</div>
            </div>
            <div className="bg-white rounded-lg border border-[#DCE9E0] px-3 py-1.5">
              <div className="text-[#526B63]">Matched Variance</div>
              <div className={`font-heading font-bold ${summary.comparableVarianceKg <= 0 ? "text-[#22A652]" : "text-rose-600"}`}>
                {summary.comparableVarianceKg > 0 ? "+" : ""}{formatKg(summary.comparableVarianceKg)}
                {summary.comparableVariancePct !== null ? ` (${summary.comparableVariancePct > 0 ? "+" : ""}${summary.comparableVariancePct}%)` : ""}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Clean 5-Step Tool Shortcuts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {steps.map((st) => (
          <button
            key={st.key}
            onClick={() => onNavigate(st.key)}
            className="ew-card p-4 text-left hover:border-[#22A652] transition-colors flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#22A652]">
                {st.step}
              </span>
              {st.icon}
            </div>
            <div>
              <div className="font-heading text-xs font-bold text-[#0F3D2E] leading-snug">
                {st.title}
              </div>
              <div className="text-[10.5px] text-[#526B63] mt-1">{st.metric}</div>
            </div>
          </button>
        ))}
      </div>

      {/* Historical Reference Collapsed by Default (Zero Clutter) */}
      <details className="ew-card p-4 group">
        <summary className="cursor-pointer text-xs font-semibold text-[#526B63] hover:text-[#0F3D2E] flex items-center justify-between">
          <span>Reference: Past Commonwealth Games Benchmarks (Optional Context)</span>
          <span className="text-[10.5px] text-[#22A652]">Click to expand</span>
        </summary>
        <div className="pt-4 h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={benchmarkChart} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#DCE9E0" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#526B63" }} />
              <YAxis tick={{ fontSize: 11, fill: "#526B63" }} />
              <Tooltip
                formatter={(v: number) => [`${v.toLocaleString("en-IN")} tCO₂e`, "Footprint"]}
                contentStyle={{ borderRadius: 12, borderColor: "#DCE9E0", fontSize: 12 }}
              />
              <Bar dataKey="tco2e" fill="#0F3D2E" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </details>
    </div>
  );
}
