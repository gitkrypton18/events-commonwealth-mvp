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
}

export default function OverviewView({ state, currentUser, onNavigate }: OverviewProps) {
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
  const gapCount = summary ? summary.gapCount : scoped.filter(isUnresolvedOrMissingFactor).length;
  const approvedCount = summary ? summary.approvedCount : scoped.filter((a) => a.status === "approved").length;
  const countableCount = summary ? summary.countableTotal : scoped.filter(isCountable).length;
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
  }> = [
    {
      key: "tool1",
      step: "Step 1",
      title: "Boundary & Monitoring Plan",
      metric: `${scoped.length} activities`,
      icon: <ShieldCheck className="w-4 h-4 text-[#22A652]" />,
    },
    {
      key: "tool2",
      step: "Step 2",
      title: "Carbon Ledger & Factors",
      metric: state.eventMeta.referenceFrozen ? "Baseline frozen" : "Open for edits",
      icon: <Flame className="w-4 h-4 text-[#22A652]" />,
    },
    {
      key: "tool3",
      step: "Step 3",
      title: "Reduction Plan & Simulator",
      metric: `${approvedScenarios} active action(s)`,
      icon: <TrendingDown className="w-4 h-4 text-[#22A652]" />,
    },
    {
      key: "tool4",
      step: "Step 4",
      title: "Procurement & Data Intake",
      metric: "Bids & actuals",
      icon: <Database className="w-4 h-4 text-[#22A652]" />,
    },
    {
      key: "tool5",
      step: "Step 5",
      title: "Audit Vault & PDF Reports",
      metric: `${approvedCount} approved`,
      icon: <FileCheck2 className="w-4 h-4 text-[#22A652]" />,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Calm Header Card */}
      <div className="ew-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-xl font-bold text-[#0F3D2E]">
            Welcome, {currentUser.name.split(" (")[0]}
          </h1>
          <p className="text-xs text-[#526B63] mt-0.5">
            {currentUser.assignedFaNos.length > 0
              ? `Showing activities assigned to FA ${currentUser.assignedFaNos.map((n) => String(n).padStart(2, "0")).join(", ")}.`
              : "Overview of all 40 Functional Areas across Steps 1–5."}
          </p>
        </div>
        <button
          onClick={() => onNavigate("tool1")}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F3D2E] hover:bg-[#175742] text-white text-xs font-semibold shrink-0"
        >
          Open Boundary Hub <ArrowRight className="w-3.5 h-3.5" />
        </button>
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
          <div className="text-[11px] font-semibold text-[#526B63]">Open Data Gaps</div>
          <div className={`font-heading text-2xl font-bold mt-1 ${gapCount > 0 ? "text-amber-600" : "text-[#22A652]"}`}>
            {gapCount}
          </div>
          <div className="text-[10.5px] text-[#526B63] mt-0.5">Missing factors / unresolved</div>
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
