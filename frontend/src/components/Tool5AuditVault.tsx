import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Leaf,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { api, CreditRegistryItem, getStoredToken } from "../api/client";
import { GAMES_BENCHMARKS } from "../data/demoSeed";
import { ActivityRecord, AppState, DemoUser } from "../types";
import { calcReferenceKg, formatKg, summarizeByScope } from "../utils/calculations";
import { canReview, isAdmin } from "../utils/permissions";
import { BoundaryBadge, StatusBadge } from "./Badge";

export default function Tool5AuditVault({
  state,
  currentUser,
  onUpdateStatus,
  onExportJson,
}: {
  state: AppState;
  currentUser: DemoUser;
  onUpdateStatus: (id: string, status: ActivityRecord["status"], note: string) => void;
  onExportJson: () => void;
}) {
  const [sub, setSub] = useState<"inbox" | "offsets" | "crcap" | "reports">("inbox");
  const [assuranceMode, setAssuranceMode] = useState<"all" | "validation" | "verification">("all");
  const [claimsPolicy, setClaimsPolicy] = useState<"contribution" | "neutral">("contribution");
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [registry, setRegistry] = useState<CreditRegistryItem[]>([]);
  const [regType, setRegType] = useState<CreditRegistryItem["entryType"]>("credit_retirement");
  const [regStandard, setRegStandard] = useState("Verra VCS");
  const [regProject, setRegProject] = useState("");
  const [regVol, setRegVol] = useState(0);
  const [regErr, setRegErr] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [availableRuns, setAvailableRuns] = useState<Array<{ id: string; stage: string; totalKg: number; createdAt: string }>>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [verifierQueuePolicy, setVerifierQueuePolicy] = useState<string>("");
  const [verifierIds, setVerifierIds] = useState<Set<string> | null>(null);

  useEffect(() => {
    if (!getStoredToken()) return;
    let cancelled = false;
    api
      .listRegistry()
      .then((res) => {
        if (!cancelled) setRegistry(res.entries);
      })
      .catch(() => {
        // Offline fallback
      });
    api
      .listTool2Runs()
      .then((res) => {
        if (!cancelled) setAvailableRuns(res.runs || []);
      })
      .catch(() => {});
    if (canReview(currentUser)) {
      api
        .getVerifierQueue()
        .then((vq) => {
          if (cancelled) return;
          setVerifierQueuePolicy(vq.queuePolicy);
          setVerifierIds(new Set(vq.records.map((r) => r.id)));
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [currentUser.id, state.activities]);

  const handleAddRegistry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regProject.trim()) return;
    setRegErr(null);
    try {
      const created = await api.createRegistryEntry({
        entryType: regType,
        standard: regStandard,
        projectName: regProject.trim(),
        projectId: "USER-ENTRY",
        volumeTco2e: regVol,
        vintage: "2026–2030",
        serialRange: regType === "credit_retirement" ? "Pending verification" : "N/A — Non-offset",
        retirementDate: "",
        correspondingAdjustment: regType === "credit_retirement" ? "Pending disclosure" : "Not applicable",
        status: "Proposed",
      });
      setRegistry((prev) => [...prev, created]);
      setRegProject("");
      setRegVol(0);
    } catch (err: unknown) {
      setRegErr(err instanceof Error ? err.message : "Failed to save registry entry");
    }
  };

  const handleDeleteRegistry = async (id: string) => {
    setRegErr(null);
    try {
      await api.deleteRegistryEntry(id);
      setRegistry((prev) => prev.filter((r) => r.id !== id));
    } catch (err: unknown) {
      setRegErr(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const handleServerExport = async (kind: "ioc" | "gri" | "scorecard" | "csv", format: "md" | "pdf" = "md") => {
    setExportStatus(null);
    if (getStoredToken()) {
      try {
        const { blob, sha256, filename } = await api.exportReport(kind, format, selectedRunId || undefined);
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setExportStatus(`Exported ${filename} (SHA-256: ${sha256.slice(0, 16)}...) — logged to Audit Trail.`);
        return;
      } catch (err: unknown) {
        setExportStatus(`Export failed: ${err instanceof Error ? err.message : "error"}`);
        return;
      }
    }
    if (kind !== "csv") downloadMarkdownReport(kind);
  };

  const visible = useMemo(() => {
    let base = currentUser.assignedFaNos.length === 0
      ? state.activities
      : state.activities.filter((a) => currentUser.assignedFaNos.includes(a.faNo));
    // Item 5: External ISO 14064-3 Verifier ONLY sees FA-approved locked (or verified) records!
    if (currentUser.role === "reviewer") {
      base = verifierIds
        ? base.filter((a) => verifierIds.has(a.id))
        : base.filter((a) => ["fa_approved", "approved", "verified"].includes(a.status));
    }
    return base;
  }, [state.activities, currentUser, verifierIds]);

  const scopeSummary = summarizeByScope(state.activities);
  const totalRefKg = state.activities.reduce((s, a) => s + calcReferenceKg(a), 0);

  const downloadMarkdownReport = (kind: "ioc" | "gri" | "scorecard") => {
    const title =
      kind === "ioc"
        ? "Amdavad 2030 — Draft IOC Carbon Footprint Report (Tables 6 & 7)"
        : kind === "gri"
        ? "Amdavad 2030 — Draft ISO 20121 + GRI Sustainability Disclosure"
        : "Amdavad 2030 — Public Credibility & Legacy Scorecard";
    const md = [
      `# ${title}`,
      `**Status:** SYNTHETIC DEMO DRAFT — Not Independently Verified`,
      `**Claims Policy:** ${claimsPolicy === "contribution" ? "Climate Contribution (Paris 2024 / ADEME aligned)" : "Carbon Neutrality (ISO 14068:2026 pending full verification)"}`,
      `**Total Synthetic Reference Inventory:** ${formatKg(totalRefKg)}`,
      "",
      "## Scope Breakdown",
      ...scopeSummary.map((s) => `- **${s.scope}:** ${formatKg(s.refKg)} (${s.count} countable sources)`),
      "",
      "## Benchmark Context (Verified Drive Sources)",
      "- Birmingham 2022: 201,800 tCO₂e (97.2% Scope 3) — 2,022-acre Legacy Forest (nature legacy)",
      "- Glasgow 2026: 40,907 tCO₂e actual (19,021 tCO₂e avoided) — offset via Verra VCS 100 MW wind farm, Jamnagar, Gujarat",
      "- Gold Coast 2018: 1,667 tCO₂-e diesel · 932 tCO₂-e landfilled waste (5 streams)",
      "",
      "## Guardrails",
      "- Residual carbon credit retirements require verified registry serial numbers and corresponding adjustment disclosure.",
      "- Green Credits are NOT carbon offsets and are segregated into the Legacy/CSR layer.",
    ].join("\n");
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `amdavad-2030-${kind}-draft.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="ew-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <p className="text-kicker text-[#22A652]">Tool 5 · ISO 14064-3 Assurance · ISO 14068:2026 Registry · CRCAP 2030</p>
          <h1 className="font-heading text-2xl font-bold text-[#0F3D2E]">
            Ahmedabad CRCAP &amp; Audit Vault
          </h1>
          <p className="text-xs text-[#526B63] mt-1">
            Independent verifier inbox, segregated offset &amp; nature-legacy registries, CRCAP mapping, and 3-standard draft report export.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button
            onClick={() => setClaimsPolicy("contribution")}
            className={`px-3 py-1.5 rounded-lg font-semibold border ${claimsPolicy === "contribution" ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white border-[#DCE9E0]"}`}
          >
            Claim: Climate Contribution
          </button>
          <button
            onClick={() => setClaimsPolicy("neutral")}
            className={`px-3 py-1.5 rounded-lg font-semibold border ${claimsPolicy === "neutral" ? "bg-amber-600 text-white border-amber-600" : "bg-white border-[#DCE9E0]"}`}
          >
            Claim: Carbon Neutral
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { k: "inbox" as const, label: "ISO 14064-3 Verifier Inbox" },
          { k: "offsets" as const, label: "Offset & Nature Legacy Registry" },
          { k: "crcap" as const, label: "CRCAP 2030 Legacy Mapper" },
          { k: "reports" as const, label: "3-Standard Report Generator" },
        ].map((t) => (
          <button
            key={t.k}
            onClick={() => setSub(t.k)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border ${
              sub === t.k ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white text-[#102A2A] border-[#DCE9E0]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {sub === "inbox" && (
        <div className="space-y-4">
          <div className="ew-card p-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
                  External ISO 14064-3 Audit Queue ({visible.length} records)
                </h2>
                {verifierQueuePolicy === "fa_approved_only" && (
                  <p className="text-[11px] text-[#22A652] font-semibold">
                    Internal Approval Gate Active: Unapproved internal drafts are withheld. Only FA-approved locked records appear here.
                  </p>
                )}
              </div>
              <div className="flex gap-1.5 text-[11px]">
                {[
                  { k: "all" as const, label: "All Records" },
                  { k: "validation" as const, label: "Pre-Games Validation (Forecasts)" },
                  { k: "verification" as const, label: "Post-Games Verification (Actuals)" },
                ].map((m) => (
                  <button
                    key={m.k}
                    onClick={() => setAssuranceMode(m.k)}
                    className={`px-2.5 py-1 rounded-lg font-semibold border ${
                      assuranceMode === m.k ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white text-[#526B63] border-[#DCE9E0]"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            {visible
              .filter((a) =>
                assuranceMode === "all"
                  ? true
                  : assuranceMode === "verification"
                  ? a.actualQty !== null && a.actualQty !== undefined
                  : a.actualQty === null || a.actualQty === undefined
              )
              .map((a) => (
              <div key={a.id} className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 rounded-xl border border-[#DCE9E0] bg-[#F8FBF6]/50 text-xs">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-heading font-bold text-[#0F3D2E]">{a.id}</span>
                    <span className="font-semibold">{a.activityName}</span>
                    <BoundaryBadge decision={a.boundaryDecision} />
                    <StatusBadge status={a.status} />
                  </div>
                  <div className="text-[11px] text-[#526B63] mt-0.5">
                    Owner: {a.ownerName} · Proof: {a.evidence.length} · Note: {a.reviewNote || "—"}
                  </div>
                </div>
                {canReview(currentUser) ? (
                  a.status === "verified" ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#22A652] px-3 py-1.5 rounded-lg bg-[#D9F0DC]/60 border border-[#22A652]/30">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Verified &amp; Locked
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={reviewNotes[a.id] ?? ""}
                        onChange={(e) => setReviewNotes((p) => ({ ...p, [a.id]: e.target.value }))}
                        placeholder="Reviewer note..."
                        className="rounded-lg border border-[#DCE9E0] px-2.5 py-1.5 bg-white w-40"
                      />
                      <button
                        onClick={() =>
                          onUpdateStatus(
                            a.id,
                            currentUser.role === "reviewer" || a.status === "fa_approved" ? "verified" : "approved",
                            reviewNotes[a.id] || `Verified by ${currentUser.name}`
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#22A652] text-white font-semibold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> {currentUser.role === "reviewer" || a.status === "fa_approved" ? "Verify" : "Approve"}
                      </button>
                      <button
                        onClick={() => onUpdateStatus(a.id, "returned", reviewNotes[a.id] || "Returned for additional evidence.")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Return
                      </button>
                    </div>
                  )
                ) : (
                  <span className="text-[11px] font-semibold text-[#526B63] px-2.5 py-1 rounded-lg bg-white border border-[#DCE9E0]">
                    Read-only view
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="ew-card p-5 space-y-2">
            <div className="font-heading text-sm font-bold text-[#0F3D2E] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#22A652]" />
              Append-Only Audit Trail ({state.auditLog.length})
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-[#DCE9E0]/60 text-xs">
              {state.auditLog.map((e) => (
                <div key={e.id} className="py-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <span><strong className="text-[#0F3D2E]">{e.action}</strong> ({e.target}) — {e.detail}</span>
                  <span className="text-[10px] text-[#526B63] whitespace-nowrap">{e.actor} · {e.timestamp}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {sub === "offsets" && (
        <div className="space-y-4 text-xs">
          <div className="ew-card p-4 bg-amber-50/60 border-amber-300 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong className="text-amber-900">Strict Claim Segregation Rule:</strong> Residual carbon credit retirements require independent registry serial numbers and corresponding adjustment disclosure.{" "}
              <strong>Green Credits</strong> are non-tradable plantation units and must <strong>never</strong> appear in a tCO₂e offset claim.
            </div>
          </div>

          <div className="ew-card p-5 space-y-3">
            <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
              Verified Carbon Credit Retirement Registry (Precedent + Template)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F8FBF6] border-b border-[#DCE9E0] text-left text-[#526B63]">
                  <tr>
                    <th className="py-2 px-3">Registry / Standard</th>
                    <th className="py-2 px-3">Project</th>
                    <th className="py-2 px-3 text-right">Volume</th>
                    <th className="py-2 px-3">Serial / Vintage / Date</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE9E0]/60">
                  {registry.filter((r) => r.entryType === "credit_retirement").length > 0 ? (
                    registry
                      .filter((r) => r.entryType === "credit_retirement")
                      .map((r) => (
                        <tr key={r.id}>
                          <td className="py-2.5 px-3 font-semibold text-[#0F3D2E]">{r.standard}</td>
                          <td className="py-2.5 px-3">{r.projectName}</td>
                          <td className="py-2.5 px-3 text-right font-bold">
                            {r.volumeTco2e > 0 ? `${r.volumeTco2e.toLocaleString("en-IN")} tCO₂e` : "TBD"}
                          </td>
                          <td className="py-2.5 px-3 text-[#526B63]">{r.serialRange}</td>
                          <td className="py-2.5 px-3 flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-full bg-[#D9F0DC] text-[#0F3D2E] font-semibold">{r.status}</span>
                            {isAdmin(currentUser) && (
                              <button onClick={() => handleDeleteRegistry(r.id)} className="text-rose-600 hover:text-rose-800" title="Remove entry">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                  ) : (
                    <>
                      <tr>
                        <td className="py-2.5 px-3 font-semibold text-[#0F3D2E]">Verra VCS (Reference)</td>
                        <td className="py-2.5 px-3">100 MW Wind Farm, Jamnagar, Gujarat (Glasgow 2026 via EDF)</td>
                        <td className="py-2.5 px-3 text-right font-bold">40,907 tCO₂e</td>
                        <td className="py-2.5 px-3 text-[#526B63]">Publish ID / serial #s / retirement date on Amdavad 2030</td>
                        <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full bg-[#D9F0DC] text-[#0F3D2E] font-semibold">Precedent</span></td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-semibold text-[#0F3D2E]">Verra / Gold Standard (2030 Slot)</td>
                        <td className="py-2.5 px-3">Amdavad 2030 Residual Portfolio (High-Integrity / Removal Mix)</td>
                        <td className="py-2.5 px-3 text-right font-bold">TBD (2028–29)</td>
                        <td className="py-2.5 px-3 text-[#526B63]">Corresponding adjustment disclosure required</td>
                        <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">Open Slot</span></td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
            {canReview(currentUser) && getStoredToken() && (
              <form onSubmit={handleAddRegistry} className="pt-3 border-t border-[#DCE9E0] grid grid-cols-1 md:grid-cols-5 gap-2 items-end">
                <select value={regType} onChange={(e) => setRegType(e.target.value as CreditRegistryItem["entryType"])} className="rounded-lg border border-[#DCE9E0] px-2 py-1.5 bg-white">
                  <option value="credit_retirement">Carbon Credit Retirement</option>
                  <option value="nature_legacy">Nature Legacy (Non-Offset)</option>
                  <option value="green_credit_csr">Green Credit CSR (Non-Offset)</option>
                </select>
                <input value={regStandard} onChange={(e) => setRegStandard(e.target.value)} placeholder="Standard" className="rounded-lg border border-[#DCE9E0] px-2.5 py-1.5" />
                <input value={regProject} onChange={(e) => setRegProject(e.target.value)} placeholder="Project name..." className="md:col-span-2 rounded-lg border border-[#DCE9E0] px-2.5 py-1.5" />
                <div className="flex gap-2">
                  <input type="number" min={0} value={regVol} onChange={(e) => setRegVol(Number(e.target.value))} placeholder="tCO₂e" className="w-20 rounded-lg border border-[#DCE9E0] px-2 py-1.5" />
                  <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F3D2E] text-white font-semibold">
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
              </form>
            )}
            {regErr && <div className="text-rose-700 font-semibold">{regErr}</div>}
          </div>

          <div className="ew-card p-5 space-y-2 border-emerald-200 bg-emerald-50/30">
            <h3 className="font-heading text-sm font-bold text-[#0F3D2E] flex items-center gap-2">
              <Leaf className="w-4 h-4 text-[#22A652]" />
              Nature Legacy &amp; Green Credit Layer (Separate — NOT Carbon Credits)
            </h3>
            <ul className="list-disc pl-5 text-[#526B63] space-y-1">
              {registry.filter((r) => r.entryType !== "credit_retirement").length > 0 ? (
                registry
                  .filter((r) => r.entryType !== "credit_retirement")
                  .map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2">
                      <span><strong>{r.standard}:</strong> {r.projectName} ({r.status})</span>
                      {isAdmin(currentUser) && (
                        <button onClick={() => handleDeleteRegistry(r.id)} className="text-rose-600 hover:text-rose-800" title="Remove">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </li>
                  ))
              ) : (
                <>
                  <li><strong>Birmingham 2022 Precedent:</strong> 2,022-acre Legacy Forest (~35 yr sequestration via Severn Trent) + 72 Tiny Forests.</li>
                  <li><strong>Ahmedabad AMC Opportunity:</strong> 5 million trees (₹403.82 Cr proposed budget) &amp; Green Credit CSR plantation projects — reported strictly outside the Games tCO₂e offset claim.</li>
                </>
              )}
            </ul>
          </div>
        </div>
      )}

      {sub === "crcap" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="ew-card p-5 space-y-3">
            <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
              Ahmedabad CRCAP Net-Zero Pathway (July 2023)
            </h2>
            <div className="grid grid-cols-3 gap-2">
              <div className="p-3 rounded-xl bg-[#D9F0DC]/50 border border-[#22A652]/30 text-center">
                <div className="text-[10px] text-[#0F3D2E]">2030 Target</div>
                <div className="font-heading text-xl font-bold text-[#0F3D2E]">−55.7%</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FBF6] border border-[#DCE9E0] text-center">
                <div className="text-[10px] text-[#526B63]">2050 Target</div>
                <div className="font-heading text-xl font-bold text-[#0F3D2E]">−79.2%</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FBF6] border border-[#DCE9E0] text-center">
                <div className="text-[10px] text-[#526B63]">2070 Net Zero</div>
                <div className="font-heading text-xl font-bold text-[#0F3D2E]">−91.0%</div>
              </div>
            </div>
            <ul className="space-y-1.5 text-[#526B63] list-disc pl-4">
              <li><strong>Buildings &amp; Cooling:</strong> Up to <strong>85% renewable energy</strong> demand target.</li>
              <li><strong>Green Cover Carbon Sinks:</strong> <strong>0.60 Mt CO₂e</strong> by 2030 · <strong>1.24 Mt</strong> by 2050 · <strong>1.52 Mt</strong> by 2070.</li>
              <li><strong>Waste &amp; Water:</strong> 100% segregated SWM &amp; scientific sewage processing.</li>
              <li><strong>India Solid Waste Management Rules, 2026 (MoEFCC):</strong> Track source-segregated weights by stream, handlers &amp; treatment route.</li>
              <li><strong>Lok Sabha Q2326 (15 Dec 2025):</strong> Confirms Games bid sustainability aligns with Ahmedabad SUMP &amp; CRCAP.</li>
            </ul>
          </div>
          <div className="ew-card p-5 space-y-2.5">
            <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
              AMC FY 2026–27 Proposed Provisions
            </h2>
            {GAMES_BENCHMARKS.crcap2030.budgetItems.map((b) => (
              <div key={b.item} className="flex justify-between py-1 border-b border-[#DCE9E0]/50 last:border-0">
                <span className="text-[#102A2A]">{b.item}</span>
                <strong className="text-[#0F3D2E]">₹{b.amountCr} Cr</strong>
              </div>
            ))}
          </div>
        </div>
      )}

      {sub === "reports" && (
        <div className="space-y-3 text-xs">
          {availableRuns.length > 0 && (
            <div className="ew-card p-3.5 bg-[#F8FBF6] flex flex-wrap items-center justify-between gap-3">
              <span className="font-semibold text-[#0F3D2E]">
                Snapshot Source for Reports &amp; CSV:
              </span>
              <select
                value={selectedRunId}
                onChange={(e) => setSelectedRunId(e.target.value)}
                className="rounded-lg border border-[#DCE9E0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F3D2E]"
              >
                <option value="">Default (Frozen Baseline or Live)</option>
                {availableRuns.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} — {r.stage} ({(r.totalKg / 1000).toFixed(3)} t) · {r.createdAt}
                  </option>
                ))}
              </select>
            </div>
          )}
          {exportStatus && (
            <div className="ew-card p-3 bg-[#D9F0DC]/40 border-[#22A652]/30 text-[#0F3D2E] font-semibold">
              {exportStatus}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { k: "ioc" as const, title: "IOC Carbon Footprint Report", desc: "Tables 6 & 7 synchronized snapshot across Scopes 1, 2 & 3." },
              { k: "gri" as const, title: "ISO 20121 + GRI Report", desc: "Governance, procurement, and material disclosures." },
              { k: "scorecard" as const, title: "Public Legacy Scorecard", desc: "Plain-language citizen view with benchmarks & guardrails." },
              { k: "csv" as const, title: "Activity Ledger CSV", desc: "Server-computed inventory rows with SHA-256 digest." },
            ].map((r) => (
              <div key={r.k} className="ew-card p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="font-heading text-sm font-bold text-[#0F3D2E]">{r.title}</div>
                  <p className="text-[#526B63] mt-1">{r.desc}</p>
                </div>
                {r.k === "csv" ? (
                  <button
                    onClick={() => handleServerExport(r.k)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F3D2E] text-white font-semibold hover:bg-[#175742]"
                  >
                    <Download className="w-3.5 h-3.5" /> Export CSV
                  </button>
                ) : (
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => handleServerExport(r.k, "pdf")}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-[#0F3D2E] text-white font-semibold hover:bg-[#175742]"
                    >
                      <Download className="w-3.5 h-3.5" /> PDF
                    </button>
                    <button
                      onClick={() => handleServerExport(r.k, "md")}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border border-[#DCE9E0] bg-white text-[#0F3D2E] font-semibold hover:border-[#22A652]"
                    >
                      .md
                    </button>
                  </div>
                )}
              </div>
            ))}
            <div className="ew-card p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="font-heading text-sm font-bold text-[#0F3D2E]">Complete State JSON</div>
                <p className="text-[#526B63] mt-1">Full reproducible audit vault snapshot (activities, checklist, audit trail).</p>
              </div>
              <button
                onClick={onExportJson}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#22A652] text-white font-semibold hover:bg-[#1E9448]"
              >
                <Download className="w-3.5 h-3.5" /> Export JSON
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
