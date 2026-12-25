import React, { useMemo, useState } from "react";
import { BookOpen, Grid3x3, LayoutGrid, Sparkles, X } from "lucide-react";
import { api, getStoredToken } from "../api/client";
import excelFasRaw from "../data/excel_fas.json";
import excelMatrixRaw from "../data/excel_matrix.json";
import excelReadmeRaw from "../data/excel_readme.json";
import { ExcelFA } from "../types";
import { RatingBadge, ScopeBadge } from "./Badge";

interface MatrixCell {
  header: string;
  scopeBand: string;
  text: string;
  rating: string;
}

interface MatrixRow {
  faNo: number;
  faName: string;
  cells: MatrixCell[];
}

interface MatrixData {
  columns: string[];
  scopeBands: string[];
  rows: MatrixRow[];
}

const MATRIX = excelMatrixRaw as MatrixData;
const FAS = excelFasRaw as ExcelFA[];
const README = excelReadmeRaw as Array<{ key: string; value: string }>;

function cellStyle(rating: string): string {
  switch (rating) {
    case "High":
      return "bg-rose-100 text-rose-900 border-rose-300 hover:bg-rose-200";
    case "Medium":
      return "bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200";
    case "Low":
      return "bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100";
    case "Shared":
      return "bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100";
    default:
      return "bg-slate-50/70 text-slate-300 border-slate-200 hover:bg-slate-100";
  }
}

function shortRating(rating: string): string {
  switch (rating) {
    case "High":
      return "H";
    case "Medium":
      return "M";
    case "Low":
      return "L";
    case "Shared":
      return "S";
    default:
      return "–";
  }
}

export function ExcelMatrixView({
  assignedFaNos,
  onPromoteCell,
}: {
  assignedFaNos: number[];
  onPromoteCell: (faNo: number, faName: string, header: string, scopeBand: string, text: string, rating: string) => void;
}) {
  const [selected, setSelected] = useState<{ row: MatrixRow; cell: MatrixCell } | null>(null);
  const [ratingOnly, setRatingOnly] = useState<string>("all");
  const [genFaNo, setGenFaNo] = useState<number>(assignedFaNos[0] || 3);
  const [includeShared, setIncludeShared] = useState(false);
  const [genMsg, setGenMsg] = useState("");
  const [genBusy, setGenBusy] = useState(false);

  const visibleRows = useMemo(() => {
    if (assignedFaNos.length === 0) return MATRIX.rows;
    return MATRIX.rows.filter((r) => assignedFaNos.includes(r.faNo));
  }, [assignedFaNos]);

  const handleGenerate = async () => {
    setGenMsg("");
    if (!getStoredToken()) {
      setGenMsg("Sign in via 'API Sign In' to generate real Activity rows in SQLite.");
      return;
    }
    setGenBusy(true);
    try {
      const res = await api.generateFaPlanFromRegister(genFaNo, includeShared, false);
      setGenMsg(
        `FA ${String(res.faNo).padStart(2, "0")}: Created ${res.createdCount} real activity record(s) from Register (skipped ${res.skippedCount} existing). Refresh Tool 1 list to inspect.`
      );
    } catch (err) {
      setGenMsg(err instanceof Error ? err.message : "Failed to generate FA plan");
    } finally {
      setGenBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <Grid3x3 className="w-4 h-4 text-[#22A652]" />
          <span className="font-heading font-bold text-[#0F3D2E]">
            Excel `Matrix` Sheet — {visibleRows.length} FAs × {MATRIX.columns.length} GHG Categories ({visibleRows.length * MATRIX.columns.length} cells)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {["all", "High", "Medium", "Low", "Shared"].map((r) => (
            <button
              key={r}
              onClick={() => setRatingOnly(r)}
              className={`px-2 py-1 rounded-md border text-[11px] font-semibold ${
                ratingOnly === r
                  ? "bg-[#0F3D2E] text-white border-[#0F3D2E]"
                  : "bg-white text-[#526B63] border-[#DCE9E0]"
              }`}
            >
              {r === "all" ? "All" : r}
            </button>
          ))}
        </div>
      </div>

      <div className="ew-card p-3.5 bg-[#F8FBF6] border-[#22A652]/30 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 text-xs">
        <div className="flex items-start gap-2">
          <Sparkles className="w-4 h-4 text-[#22A652] shrink-0 mt-0.5" />
          <div>
            <div className="font-heading font-bold text-[#0F3D2E]">
              Generate Live Tool 1 Data-Request Plan from Excel Register (All 40 FAs)
            </div>
            <div className="text-[11px] text-[#526B63]">
              Reads booked <strong>High/Medium/Low</strong> rows + <strong>Categories</strong> units/factor sources into SQLite. Optional <strong>Shared</strong> rows auto-link to <code>bookedUnderFaNo</code> (0% attribution — no double count).
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={genFaNo}
            onChange={(e) => setGenFaNo(Number(e.target.value))}
            className="rounded-lg border border-[#DCE9E0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F3D2E] max-w-[220px]"
          >
            {visibleRows.map((r) => (
              <option key={r.faNo} value={r.faNo}>
                FA {String(r.faNo).padStart(2, "0")} — {r.faName}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#526B63]">
            <input
              type="checkbox"
              checked={includeShared}
              onChange={(e) => setIncludeShared(e.target.checked)}
              className="accent-[#22A652]"
            />
            Include Shared
          </label>
          <button
            type="button"
            disabled={genBusy}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22A652] hover:bg-[#1E9448] text-white font-semibold disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {genBusy ? "Generating..." : "Generate Plan"}
          </button>
        </div>
      </div>
      {genMsg && (
        <div className="p-2.5 rounded-lg bg-[#D9F0DC]/50 border border-[#22A652]/30 text-xs font-semibold text-[#0F3D2E]">
          {genMsg}
        </div>
      )}

      <div className="flex flex-wrap gap-3 text-[11px] text-[#526B63]">
        <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-rose-200 border border-rose-300" /> H = High (47)</span>
        <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-200 border border-amber-300" /> M = Medium (129)</span>
        <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-100 border border-emerald-300" /> L = Low (148)</span>
        <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-indigo-100 border border-indigo-300" /> S = Shared / Deduped (229)</span>
        <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-slate-100 border border-slate-200" /> – = Not expected</span>
      </div>

      <div className="overflow-auto max-h-[520px] border border-[#DCE9E0] rounded-xl bg-white">
        <table className="border-collapse text-[10px]">
          <thead className="sticky top-0 z-20">
            <tr>
              <th className="sticky left-0 z-30 bg-[#0F3D2E] text-white px-2.5 py-2 text-left border-b border-r border-[#0F3D2E] min-w-[210px]">
                Functional Area (40)
              </th>
              {MATRIX.columns.map((col, idx) => {
                const band = MATRIX.scopeBands[idx];
                const bandCls = band.includes("1")
                  ? "bg-amber-700"
                  : band.includes("2")
                  ? "bg-[#22A652]"
                  : "bg-sky-700";
                const shortCode = col.split(":")[0].trim();
                return (
                  <th
                    key={idx}
                    title={`${band} — ${col}`}
                    className={`${bandCls} text-white px-1.5 py-2 text-center border-b border-r border-white/20 min-w-[44px] max-w-[60px]`}
                  >
                    {shortCode.replace("Cat ", "C")}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.faNo} className="hover:bg-[#F8FBF6]">
                <td className="sticky left-0 z-10 bg-white font-semibold text-[#102A2A] px-2.5 py-1.5 border-b border-r border-[#DCE9E0] whitespace-nowrap">
                  <span className="text-[#526B63] mr-1.5">{String(row.faNo).padStart(2, "0")}</span>
                  {row.faName}
                </td>
                {row.cells.map((cell, ci) => {
                  const dimmed = ratingOnly !== "all" && cell.rating !== ratingOnly;
                  return (
                    <td
                      key={ci}
                      onClick={() => cell.rating !== "Not expected" && setSelected({ row, cell })}
                      title={`${row.faName} · ${cell.header}\n${cell.text}`}
                      className={`text-center font-bold border-b border-r px-1 py-1.5 select-none transition-colors ${cellStyle(
                        cell.rating
                      )} ${cell.rating !== "Not expected" ? "cursor-pointer" : ""} ${
                        dimmed ? "opacity-20" : ""
                      }`}
                    >
                      {shortRating(cell.rating)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="ew-card p-4 border-[#22A652]/50 bg-[#D9F0DC]/25 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-heading font-bold text-[#0F3D2E]">
                FA {String(selected.row.faNo).padStart(2, "0")} · {selected.row.faName}
              </span>
              <ScopeBadge scope={selected.cell.scopeBand.includes("1") ? "Scope 1" : selected.cell.scopeBand.includes("2") ? "Scope 2" : "Scope 3"} />
              <RatingBadge rating={selected.cell.rating} />
            </div>
            <div className="font-semibold text-[#102A2A]">{selected.cell.header}</div>
            <div className="text-[#526B63]">{selected.cell.text}</div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                onPromoteCell(
                  selected.row.faNo,
                  selected.row.faName,
                  selected.cell.header,
                  selected.cell.scopeBand,
                  selected.cell.text,
                  selected.cell.rating
                );
                setSelected(null);
              }}
              className="px-3.5 py-2 rounded-xl bg-[#0F3D2E] text-white text-xs font-semibold hover:bg-[#175742]"
            >
              Promote to Tool 1 Activity
            </button>
            <button
              onClick={() => setSelected(null)}
              className="p-2 rounded-xl border border-[#DCE9E0] bg-white text-[#526B63]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ExcelHeatmapView({ assignedFaNos }: { assignedFaNos: number[] }) {
  const [sortBy, setSortBy] = useState<"faNo" | "highCount" | "totalRows">("highCount");
  const rows = useMemo(() => {
    const base = assignedFaNos.length === 0 ? FAS : FAS.filter((f) => assignedFaNos.includes(f.faNo));
    return [...base].sort((a, b) => (sortBy === "faNo" ? a.faNo - b.faNo : b[sortBy] - a[sortBy]));
  }, [assignedFaNos, sortBy]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <LayoutGrid className="w-4 h-4 text-[#22A652]" />
          <span className="font-heading font-bold text-[#0F3D2E]">
            Excel `Heatmap` Sheet — Priority Comparison Across {rows.length} FAs
          </span>
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="rounded-lg border border-[#DCE9E0] px-2.5 py-1.5 bg-white"
        >
          <option value="highCount">Sort by High-Impact Sources</option>
          <option value="totalRows">Sort by Total Mapped Rows</option>
          <option value="faNo">Sort by FA Number (01–40)</option>
        </select>
      </div>
      <div className="overflow-auto max-h-[500px] border border-[#DCE9E0] rounded-xl bg-white">
        <table className="w-full text-xs">
          <thead className="bg-[#F8FBF6] border-b border-[#DCE9E0] text-left text-[#526B63] sticky top-0">
            <tr>
              <th className="py-2 px-3 font-semibold">FA</th>
              <th className="py-2 px-2 text-center font-semibold text-rose-700">High</th>
              <th className="py-2 px-2 text-center font-semibold text-amber-700">Med</th>
              <th className="py-2 px-2 text-center font-semibold text-emerald-700">Low</th>
              <th className="py-2 px-2 text-center font-semibold text-indigo-700">Shared</th>
              <th className="py-2 px-3 text-center font-semibold">S1 / S2 / S3</th>
              <th className="py-2 px-3 font-semibold min-w-[140px]">Density</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DCE9E0]/60">
            {rows.map((f) => (
              <tr key={f.faNo} className="hover:bg-[#F8FBF6]">
                <td className="py-2 px-3 font-semibold text-[#102A2A]">
                  <span className="text-[#526B63] mr-1.5">{String(f.faNo).padStart(2, "0")}</span>
                  {f.name}
                </td>
                <td className={`py-2 px-2 text-center font-bold ${f.highCount > 0 ? "bg-rose-50 text-rose-800" : "text-slate-300"}`}>
                  {f.highCount}
                </td>
                <td className={`py-2 px-2 text-center font-semibold ${f.mediumCount > 0 ? "bg-amber-50 text-amber-800" : "text-slate-300"}`}>
                  {f.mediumCount}
                </td>
                <td className={`py-2 px-2 text-center ${f.lowCount > 0 ? "bg-emerald-50/70 text-emerald-800" : "text-slate-300"}`}>
                  {f.lowCount}
                </td>
                <td className={`py-2 px-2 text-center ${f.sharedCount > 0 ? "bg-indigo-50/70 text-indigo-800" : "text-slate-300"}`}>
                  {f.sharedCount}
                </td>
                <td className="py-2 px-3 text-center text-[11px] text-[#526B63]">
                  {f.scope1Count} / {f.scope2Count} / {f.scope3Count}
                </td>
                <td className="py-2 px-3">
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
                    <div className="bg-rose-500 h-full" style={{ width: `${(f.highCount / 18) * 100}%` }} />
                    <div className="bg-amber-400 h-full" style={{ width: `${(f.mediumCount / 18) * 100}%` }} />
                    <div className="bg-emerald-400 h-full" style={{ width: `${(f.lowCount / 18) * 100}%` }} />
                    <div className="bg-indigo-400 h-full" style={{ width: `${(f.sharedCount / 18) * 100}%` }} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ExcelReadmeView() {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs">
        <BookOpen className="w-4 h-4 text-[#22A652]" />
        <span className="font-heading font-bold text-[#0F3D2E]">
          Excel `Read me` Sheet — Boundary Assumptions &amp; Methodology Notes ({README.length} entries)
        </span>
      </div>
      <div className="divide-y divide-[#DCE9E0] border border-[#DCE9E0] rounded-xl bg-white">
        {README.map((r, i) => (
          <div key={i} className="grid grid-cols-1 md:grid-cols-4 gap-2 p-3 text-xs">
            <div className="font-heading font-bold text-[#0F3D2E]">{r.key}</div>
            <div className="md:col-span-3 text-[#526B63]">{r.value || "—"}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
