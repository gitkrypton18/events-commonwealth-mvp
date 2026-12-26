import React from "react";
import { ApprovalStatus, BoundaryDecision, ScopeType } from "../types";

export function ScopeBadge({ scope }: { scope: ScopeType | string }) {
  const cls =
    scope === "Scope 1"
      ? "bg-amber-50 text-amber-800 border-amber-200"
      : scope === "Scope 2"
      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
      : "bg-sky-50 text-sky-800 border-sky-200";
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${cls}`}>
      {scope}
    </span>
  );
}

export function BoundaryBadge({ decision }: { decision: BoundaryDecision | string }) {
  const map: Record<string, { label: string; cls: string }> = {
    full: { label: "Full Include", cls: "bg-[#D9F0DC] text-[#0F3D2E] border-[#22A652]/30" },
    partial: { label: "Partial Share", cls: "bg-amber-50 text-amber-800 border-amber-300" },
    excluded: { label: "Excluded", cls: "bg-slate-100 text-slate-600 border-slate-300" },
    unresolved: { label: "Unresolved Gap", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  };
  const cfg = map[decision] || map.unresolved;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function RatingBadge({ rating }: { rating: string }) {
  const map: Record<string, string> = {
    High: "bg-rose-50 text-rose-700 border-rose-200",
    Medium: "bg-amber-50 text-amber-800 border-amber-200",
    Low: "bg-slate-50 text-slate-600 border-slate-200",
    Shared: "bg-indigo-50 text-indigo-700 border-indigo-200",
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${map[rating] || map.Low}`}>
      {rating}
    </span>
  );
}

export function StatusBadge({ status }: { status: ApprovalStatus }) {
  const map: Record<ApprovalStatus, { label: string; cls: string }> = {
    draft: { label: "Draft", cls: "bg-slate-100 text-slate-700 border-slate-300" },
    submitted: { label: "Submitted", cls: "bg-sky-50 text-sky-800 border-sky-200" },
    tech_reviewed: { label: "Tech Reviewed", cls: "bg-indigo-50 text-indigo-800 border-indigo-200" },
    fa_approved: { label: "FA Approved · Locked", cls: "bg-[#0F3D2E] text-white border-[#0F3D2E]" },
    approved: { label: "Approved", cls: "bg-[#D9F0DC] text-[#0F3D2E] border-[#22A652]/40" },
    verified: { label: "Externally Verified", cls: "bg-[#22A652] text-white border-[#22A652]" },
    returned: { label: "Returned", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  };
  const cfg = map[status] || map.draft;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function SyntheticPill() {
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-300">
      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
      Synthetic Demo Data · Not Live Inventory
    </span>
  );
}
