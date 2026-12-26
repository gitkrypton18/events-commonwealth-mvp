import React, { useState } from "react";
import { Building2, CheckCircle2, Flame, ShieldAlert } from "lucide-react";
import { IOC_CATEGORIES } from "../data/iocCategories";
import {
  ActivityRecord,
  CategoryChecklistItem,
  DemoUser,
} from "../types";
import { calcReferenceKg, formatKg } from "../utils/calculations";
import { BoundaryBadge, ScopeBadge } from "./Badge";

// ===================== 1. IOC TABLE 30 INFRASTRUCTURE CLASSIFIER =====================
export function InfraTable30Classifier({
  onApplyToWizard,
}: {
  onApplyToWizard: (payload: {
    name: string;
    decision: "full" | "partial" | "excluded";
    sharePct: number;
    rationale: string;
  }) => void;
}) {
  const [infraName, setInfraName] = useState("Sardar Patel Sports Enclave Upgrade (Demo)");
  const [pathType, setPathType] = useState<
    "existing_overlay" | "upgraded_existing" | "new_additional" | "pre_planned_city"
  >("upgraded_existing");
  const [legacyApportionPct, setLegacyApportionPct] = useState(100);
  const [hasPermits, setHasPermits] = useState(true);
  const [hasFunding, setHasFunding] = useState(true);
  const [hasLegacyPlan, setHasLegacyPlan] = useState(false);

  const compute = () => {
    if (pathType === "existing_overlay") {
      return {
        label: "COUNT OVERLAY ONLY (Exclude Existing Structure)",
        decision: "partial" as const,
        sharePct: 100,
        cls: "bg-[#D9F0DC]/60 border-[#22A652]/40 text-[#0F3D2E]",
        rationale:
          "Existing venue already built prior to Games. Exclude historical construction; count 100% of temporary overlay hire/installation only (IOC Table 30).",
      };
    }
    if (pathType === "upgraded_existing") {
      return {
        label: "COUNT UPGRADE WORKS ONLY",
        decision: "partial" as const,
        sharePct: 100,
        cls: "bg-amber-50 border-amber-300 text-amber-900",
        rationale:
          "Count only new Games-required upgrade/refurbishment works (cf. Glasgow 2026: 1,466 tCO₂e emitted vs 15,142 tCO₂e avoided by not building 3 new venues).",
      };
    }
    if (pathType === "new_additional") {
      return {
        label: `COUNT FULL LIFECYCLE (${legacyApportionPct}% Apportioned)`,
        decision: legacyApportionPct < 100 ? ("partial" as const) : ("full" as const),
        sharePct: legacyApportionPct,
        cls: "bg-sky-50 border-sky-300 text-sky-900",
        rationale:
          legacyApportionPct < 100
            ? `New venue built for Games with documented shared legacy apportionment (${legacyApportionPct}%, cf. Birmingham 2022 Alexander Stadium / Sandwell Aquatics Centre).`
            : "New additional venue built solely for Games: include 100% full lifecycle embodied construction carbon (A1–A5 + end-of-life).",
      };
    }
    // pre_planned_city
    const allThree = hasPermits && hasFunding && hasLegacyPlan;
    if (allThree) {
      return {
        label: "EXCLUDE — Valid Pre-Planned City Project",
        decision: "excluded" as const,
        sharePct: 0,
        cls: "bg-slate-100 border-slate-300 text-slate-800",
        rationale:
          "Passes all 3 IOC Table 30 pre-election gates (permits + secured funding + legacy plan existed prior to host election). Upload proof to Evidence Locker.",
      };
    }
    return {
      label: "INCLUDE — Failed Pre-Election Exclusion Gate",
      decision: "partial" as const,
      sharePct: 50,
      cls: "bg-rose-50 border-rose-300 text-rose-900",
      rationale:
        "Missing at least one mandatory pre-election requirement (permits, secured funding, or legacy plan). Cannot be excluded as normal city growth; assess Games-attributable increment.",
    };
  };

  const out = compute();

  return (
    <div className="ew-card p-5 space-y-4">
      <div className="flex items-center gap-2">
        <Building2 className="w-4 h-4 text-[#22A652]" />
        <h3 className="font-heading text-base font-bold text-[#0F3D2E]">
          IOC Table 30 — Permanent Infrastructure &amp; Legacy Rule Classifier
        </h3>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <label className="space-y-1">
          <span className="font-semibold text-[#102A2A]">Venue / Infrastructure Project</span>
          <input
            value={infraName}
            onChange={(e) => setInfraName(e.target.value)}
            className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-[#102A2A]">Infrastructure Pathway</span>
          <select
            value={pathType}
            onChange={(e) => setPathType(e.target.value as typeof pathType)}
            className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2 bg-white"
          >
            <option value="existing_overlay">1. Existing Venue + Temporary Overlay</option>
            <option value="upgraded_existing">2. Upgraded Existing Venue</option>
            <option value="new_additional">3. New &ldquo;Additional&rdquo; Games Venue</option>
            <option value="pre_planned_city">4. Pre-Planned City / Transport Project</option>
          </select>
        </label>
      </div>

      {pathType === "new_additional" && (
        <div className="text-xs bg-[#F8FBF6] p-3 rounded-xl border border-[#DCE9E0] space-y-1">
          <div className="flex justify-between font-semibold">
            <span>Games-Attributable Legacy Apportionment</span>
            <span className="text-[#0F3D2E]">{legacyApportionPct}%</span>
          </div>
          <input
            type="range"
            min={20}
            max={100}
            step={5}
            value={legacyApportionPct}
            onChange={(e) => setLegacyApportionPct(Number(e.target.value))}
            className="w-full accent-[#22A652]"
          />
        </div>
      )}

      {pathType === "pre_planned_city" && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          {[
            { label: "Approved permits pre-election", checked: hasPermits, set: setHasPermits },
            { label: "Secured funding pre-election", checked: hasFunding, set: setHasFunding },
            { label: "Approved legacy plan pre-election", checked: hasLegacyPlan, set: setHasLegacyPlan },
          ].map((g) => (
            <label
              key={g.label}
              className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer ${
                g.checked ? "bg-[#D9F0DC]/40 border-[#22A652]/40" : "bg-white border-[#DCE9E0]"
              }`}
            >
              <input type="checkbox" checked={g.checked} onChange={(e) => g.set(e.target.checked)} className="accent-[#22A652]" />
              <span className="font-medium text-[#102A2A]">{g.label}</span>
            </label>
          ))}
        </div>
      )}

      <div className={`rounded-xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 ${out.cls}`}>
        <div className="space-y-1">
          <div className="font-heading text-sm font-bold">{out.label}</div>
          <p className="text-xs opacity-90">{out.rationale}</p>
        </div>
        <button
          onClick={() =>
            onApplyToWizard({
              name: infraName,
              decision: out.decision,
              sharePct: out.sharePct,
              rationale: out.rationale,
            })
          }
          className="px-3.5 py-2 rounded-xl bg-[#0F3D2E] text-white text-xs font-semibold hover:bg-[#175742] shrink-0"
        >
          Send to Wizard Form
        </button>
      </div>
    </div>
  );
}

// ===================== 2. ISO 14064-1 MATERIALITY MATRIX =====================
export function MaterialityMatrix({ activities }: { activities: ActivityRecord[] }) {
  const getScore = (a: ActivityRecord) => {
    if (a.materiality) return a.materiality;
    const refKg = calcReferenceKg(a);
    const carbonImpact = refKg >= 2000 ? 5 : refKg >= 500 ? 4 : refKg >= 100 ? 3 : refKg > 0 ? 2 : 1;
    const ocogInfluence = a.scope === "Scope 1" ? 5 : a.scope === "Scope 2" ? 4 : a.boundaryDecision === "excluded" ? 1 : 3;
    const stakeholderInterest = a.scope === "Scope 1" || a.boundaryDecision === "unresolved" ? 4 : 3;
    return { carbonImpact, ocogInfluence, stakeholderInterest };
  };

  const hotspots = activities.filter((a) => {
    const s = getScore(a);
    return s.carbonImpact >= 4 || (s.carbonImpact >= 3 && s.stakeholderInterest >= 4);
  });

  return (
    <div className="ew-card p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="font-heading text-base font-bold text-[#0F3D2E] flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#F2A51A]" />
            ISO 14064-1 Carbon Hotspot Materiality Matrix
          </h2>
          <p className="text-xs text-[#526B63]">
            Plots <strong>Carbon Impact (1–5)</strong> × <strong>OC (Organising Committee) Influence (1–5)</strong>, flagging <strong>Stakeholder Interest</strong>. Blocks silently excluding material indirect sources.
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-semibold">
          {hotspots.length} Priority Hotspots Flagged
        </span>
      </div>

      {/* 5x5 Visual Grid */}
      <div className="overflow-x-auto">
        <div className="min-w-[540px]">
          <div className="grid grid-cols-6 gap-1.5 text-[10px]">
            <div />
            {[1, 2, 3, 4, 5].map((inf) => (
              <div key={inf} className="text-center font-bold text-[#526B63] pb-1">
                Influence {inf}
              </div>
            ))}
            {[5, 4, 3, 2, 1].map((imp) => (
              <React.Fragment key={imp}>
                <div className="flex items-center justify-end pr-2 font-bold text-[#526B63]">
                  Impact {imp}
                </div>
                {[1, 2, 3, 4, 5].map((inf) => {
                  const cellItems = activities.filter((a) => {
                    const s = getScore(a);
                    return s.carbonImpact === imp && s.ocogInfluence === inf;
                  });
                  const highZone = imp >= 4 && inf >= 3;
                  const medZone = imp >= 3 && inf >= 2;
                  const bg = highZone
                    ? "bg-rose-50 border-rose-200"
                    : medZone
                    ? "bg-amber-50/60 border-amber-200"
                    : "bg-[#F8FBF6] border-[#DCE9E0]";
                  return (
                    <div
                      key={`${imp}-${inf}`}
                      className={`min-h-[60px] rounded-lg border p-1.5 flex flex-wrap gap-1 content-start ${bg}`}
                    >
                      {cellItems.map((it) => (
                        <span
                          key={it.id}
                          title={`${it.activityName} (${formatKg(calcReferenceKg(it))})`}
                          className="px-1.5 py-0.5 rounded bg-[#0F3D2E] text-white text-[9px] font-semibold truncate max-w-full"
                        >
                          {it.id.replace("ACT-", "")}
                        </span>
                      ))}
                    </div>
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>

      {/* Materiality Risk List */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
        {hotspots.map((a) => {
          const s = getScore(a);
          const warnExclude = a.boundaryDecision === "excluded" && s.carbonImpact >= 3;
          return (
            <div
              key={a.id}
              className={`p-2.5 rounded-xl border ${
                warnExclude ? "bg-rose-50 border-rose-300" : "bg-[#F8FBF6] border-[#DCE9E0]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#102A2A] truncate">{a.activityName}</span>
                <ScopeBadge scope={a.scope} />
              </div>
              <div className="text-[10px] text-[#526B63] mt-1 flex items-center justify-between">
                <span>
                  Impact {s.carbonImpact}/5 · Influence {s.ocogInfluence}/5 · Interest {s.stakeholderInterest}/5
                </span>
                <BoundaryBadge decision={a.boundaryDecision} />
              </div>
              {warnExclude && (
                <div className="text-[10px] text-rose-700 font-semibold mt-1 flex items-center gap-1">
                  <ShieldAlert className="w-3 h-3" /> ISO 14064-1 review needed before exclusion
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ===================== 3. LIVE 29-CATEGORY MASTER CHECKLIST =====================
export function Category29Checklist({
  checklist,
  currentUser,
  onSave,
}: {
  checklist: Record<string, CategoryChecklistItem>;
  currentUser: DemoUser;
  onSave: (iocCategoryId: string, item: CategoryChecklistItem) => void;
}) {
  const [sphereFilter, setSphereFilter] = useState<string>("all");
  const filtered = IOC_CATEGORIES.filter((c) => sphereFilter === "all" || c.sphere === sphereFilter);

  const defaultFor = (id: string, defaultFa: string): CategoryChecklistItem => ({
    iocCategoryId: id,
    status: id === "1.1" || id === "1.10" || id === "1.17" ? "Mapped" : id === "1.2" || id === "1.13" || id === "1.16" ? "In Scoping" : "Not Started",
    responsibilitySphere: id.startsWith("3.") ? "Not Owned" : id.startsWith("2.") ? "Shared" : "OC",
    assignedFaOwner: defaultFa,
    allocationRule: id.startsWith("2.") ? "Apply IOC Table 30 legacy rule" : "Canonical source once — no double count",
    updatedAt: "2026-12-25",
  });

  const mappedCount = IOC_CATEGORIES.filter((c) => {
    const cur = checklist[c.id] || defaultFor(c.id, c.defaultFa);
    return cur.status === "Mapped" || cur.status === "Approved" || cur.status === "Excluded";
  }).length;

  return (
    <div className="ew-card p-5 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-base font-bold text-[#0F3D2E] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#22A652]" />
            29-Category Master Checklist (3 Spheres × 4 Responsibility Spheres)
          </h2>
          <p className="text-xs text-[#526B63]">
            Live persisted checklist covering <strong>Preparations &amp; Ops (19)</strong>, <strong>Permanent Infra (3)</strong>, and <strong>Associated (7)</strong>.{" "}
            <strong className="text-[#0F3D2E]">{mappedCount}/29</strong> progressed past scoping.
          </p>
        </div>
        <select
          value={sphereFilter}
          onChange={(e) => setSphereFilter(e.target.value)}
          className="rounded-lg border border-[#DCE9E0] px-3 py-1.5 text-xs bg-white"
        >
          <option value="all">All 3 Spheres (29)</option>
          <option value="Preparations & Operations">1. Preparations &amp; Ops (19)</option>
          <option value="Permanent Infrastructure">2. Permanent Infra (3)</option>
          <option value="Associated Activities">3. Associated Activities (7)</option>
        </select>
      </div>

      <div className="overflow-x-auto max-h-[500px] border border-[#DCE9E0] rounded-xl">
        <table className="w-full text-xs">
          <thead className="bg-[#F8FBF6] border-b border-[#DCE9E0] text-left text-[#526B63] sticky top-0 z-10">
            <tr>
              <th className="py-2.5 px-3 font-semibold">IOC Category</th>
              <th className="py-2.5 px-3 font-semibold">Responsibility Sphere (4)</th>
              <th className="py-2.5 px-3 font-semibold">Status</th>
              <th className="py-2.5 px-3 font-semibold">Assigned FA Owner</th>
              <th className="py-2.5 px-3 font-semibold">Double-Counting Rule</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DCE9E0]/60">
            {filtered.map((cat) => {
              const cur = checklist[cat.id] || defaultFor(cat.id, cat.defaultFa);
              return (
                <tr key={cat.id} className="hover:bg-[#F8FBF6]">
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-[#0F3D2E]">
                      {cat.id} · {cat.label}
                    </div>
                    <div className="text-[10px] text-[#526B63]">{cat.sphere}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <select
                      value={cur.responsibilitySphere}
                      onChange={(e) =>
                        onSave(cat.id, {
                          ...cur,
                          responsibilitySphere: e.target.value as CategoryChecklistItem["responsibilitySphere"],
                          updatedAt: new Date().toISOString().slice(0, 10),
                        })
                      }
                      className="rounded-lg border border-[#DCE9E0] px-2 py-1 text-[11px] bg-white"
                    >
                      <option value="OC">OC (Organising Committee)</option>
                      <option value="Shared">Shared</option>
                      <option value="Delivery Partner">Delivery Partner</option>
                      <option value="Not Owned">Not Owned</option>
                    </select>
                  </td>
                  <td className="py-2.5 px-3">
                    <select
                      value={cur.status}
                      onChange={(e) =>
                        onSave(cat.id, {
                          ...cur,
                          status: e.target.value as CategoryChecklistItem["status"],
                          updatedAt: new Date().toISOString().slice(0, 10),
                        })
                      }
                      className="rounded-lg border border-[#DCE9E0] px-2 py-1 text-[11px] bg-white"
                    >
                      <option value="Not Started">Not Started</option>
                      <option value="In Scoping">In Scoping</option>
                      <option value="Mapped">Mapped</option>
                      <option value="Approved">Approved</option>
                      <option value="Excluded">Excluded</option>
                    </select>
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      value={cur.assignedFaOwner}
                      onChange={(e) =>
                        onSave(cat.id, {
                          ...cur,
                          assignedFaOwner: e.target.value,
                          updatedAt: new Date().toISOString().slice(0, 10),
                        })
                      }
                      className="rounded-lg border border-[#DCE9E0] px-2 py-1 text-[11px] w-44"
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      value={cur.allocationRule}
                      onChange={(e) =>
                        onSave(cat.id, {
                          ...cur,
                          allocationRule: e.target.value,
                          updatedAt: new Date().toISOString().slice(0, 10),
                        })
                      }
                      className="rounded-lg border border-[#DCE9E0] px-2 py-1 text-[11px] w-56"
                      title={`Edited by ${currentUser.name}`}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
