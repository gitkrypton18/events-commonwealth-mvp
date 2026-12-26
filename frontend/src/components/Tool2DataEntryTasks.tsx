import React, { useState } from "react";
import { CheckCircle2, FileUp, Lock, Send, UploadCloud } from "lucide-react";
import { api, getStoredToken } from "../api/client";
import { ActivityRecord, DemoUser } from "../types";
import { isCountable } from "../utils/calculations";
import { StatusBadge } from "./Badge";

interface Props {
  activities: ActivityRecord[];
  currentUser: DemoUser;
  onRefresh: () => void;
}

/**
 * Plain-English inline Data Entry & Bill Upload workspace for:
 * - Auto-provisioned scoped Tool 2 logins (External Suppliers & Internal Coordinators)
 * - Functional Area leads wanting a simple 1-2-3 entry flow without carbon jargon.
 */
export default function Tool2DataEntryTasks({ activities, currentUser, onRefresh }: Props) {
  const [qtyDraft, setQtyDraft] = useState<Record<string, string>>({});
  const [refDraft, setRefDraft] = useState<Record<string, string>>({});
  const [fileDraft, setFileDraft] = useState<Record<string, File | null>>({});
  const [busyId, setBusyId] = useState<string>("");
  const [msg, setMsg] = useState<Record<string, { ok: boolean; text: string }>>({});

  if (!getStoredToken()) return null;

  const isSupplier = currentUser.role === "data_entry";
  const actionable = activities.filter((a) => isCountable(a) || a.boundaryDecision === "unresolved");
  if (actionable.length === 0) return null;

  const setNotice = (id: string, ok: boolean, text: string) =>
    setMsg((p) => ({ ...p, [id]: { ok, text } }));

  const handleSaveAndUpload = async (a: ActivityRecord, alsoSubmit: boolean) => {
    setBusyId(a.id);
    try {
      const rawQty = qtyDraft[a.id];
      const nextActual =
        rawQty !== undefined && rawQty.trim() !== ""
          ? Number(rawQty)
          : a.actualQty;
      if (alsoSubmit && (nextActual === null || nextActual === undefined || Number.isNaN(nextActual) || nextActual < 0)) {
        setNotice(a.id, false, "Enter a valid non-negative reading before submitting.");
        return;
      }

      // 1. Update actual quantity if entered/changed
      if (rawQty !== undefined && rawQty.trim() !== "" && !Number.isNaN(Number(rawQty))) {
        await api.updateActivity(
          a.id,
          { ...a, actualQty: Number(rawQty) },
          a.version
        );
      }

      // 2. Upload bill / meter proof if attached or ref # typed
      const refText = (refDraft[a.id] || "").trim();
      const file = fileDraft[a.id] || undefined;
      if (file || refText) {
        await api.uploadEvidence(
          a.id,
          file ? file.name.replace(/\.[^.]+$/, "") : `Bill / Meter Proof ${refText}`,
          "Invoice",
          refText || "ATTACHED",
          file
        );
        setFileDraft((p) => ({ ...p, [a.id]: null }));
        setRefDraft((p) => ({ ...p, [a.id]: "" }));
      }

      // 3. Submit to FA Head if requested
      if (alsoSubmit) {
        await api.changeStatus(
          a.id,
          "submitted",
          `Submitted by ${currentUser.name} via Tool 2 Data Entry workspace.`
        );
        setNotice(a.id, true, "Saved, proof linked & sent to Functional Area Owner for approval.");
      } else {
        setNotice(a.id, true, "Saved draft reading & proof.");
      }
      onRefresh();
    } catch (err) {
      setNotice(a.id, false, err instanceof Error ? err.message : "Could not save entry.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="ew-card p-5 space-y-3 border-[#22A652]/35 bg-[#F8FBF6]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-kicker text-[#22A652]">
            {isSupplier ? "Your Assigned Data Entry Tasks" : "Quick Data Entry Flow (3 Simple Steps)"}
          </p>
          <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
            1. Enter reading → 2. Upload bill / meter photo → 3. Send to FA Owner
          </h2>
          <p className="text-xs text-[#526B63]">
            {isSupplier
              ? "You only see streams assigned to your login. Your FA Owner must approve your entry before it reaches the external auditor."
              : "Suppliers auto-created in Tool 1 see this exact screen when they sign in. Use it here to test data entry & bill upload directly."}
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-white border border-[#DCE9E0] text-[11px] font-semibold text-[#0F3D2E]">
          {actionable.length} stream{actionable.length === 1 ? "" : "s"}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {(isSupplier ? actionable : actionable.slice(0, 6)).map((a) => {
          const locked = ["fa_approved", "approved", "verified"].includes(a.status) || Boolean(a.isLocked);
          const curQty = qtyDraft[a.id] ?? (a.actualQty === null || a.actualQty === undefined ? "" : String(a.actualQty));
          const notice = msg[a.id];
          const busy = busyId === a.id;
          return (
            <div key={a.id} className="bg-white rounded-xl border border-[#DCE9E0] p-3.5 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-heading font-bold text-[#0F3D2E] truncate">{a.activityName}</div>
                  <div className="text-[10.5px] text-[#526B63] truncate">
                    FA {String(a.faNo).padStart(2, "0")} · {a.sourceStream || a.emissionSource} · Unit: <strong>{a.unit}</strong>
                  </div>
                </div>
                <StatusBadge status={a.status} />
              </div>

              {locked ? (
                <div className="flex items-center gap-1.5 p-2 rounded-lg bg-[#D9F0DC]/40 text-[11px] font-semibold text-[#0F3D2E]">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Locked after approval. Contact Sustainability Admin to reopen if a correction is needed.</span>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="space-y-0.5">
                      <span className="text-[10.5px] font-semibold text-[#526B63]">
                        Step 1 · Actual reading ({a.unit})
                      </span>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={curQty}
                        onChange={(e) => setQtyDraft((p) => ({ ...p, [a.id]: e.target.value }))}
                        placeholder={`e.g., ${a.referenceQty || 100}`}
                        className="w-full rounded-lg border border-[#DCE9E0] px-2.5 py-1.5 bg-white"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10.5px] font-semibold text-[#526B63]">
                        Step 2 · Bill / Invoice Ref #
                      </span>
                      <input
                        value={refDraft[a.id] ?? ""}
                        onChange={(e) => setRefDraft((p) => ({ ...p, [a.id]: e.target.value }))}
                        placeholder="e.g., BILL-2029-041"
                        className="w-full rounded-lg border border-[#DCE9E0] px-2.5 py-1.5 bg-white"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0F3D2E] cursor-pointer px-2.5 py-1.5 rounded-lg border border-dashed border-[#22A652]/60 bg-[#F8FBF6] hover:bg-[#D9F0DC]/40">
                      <UploadCloud className="w-3.5 h-3.5 text-[#22A652]" />
                      <span className="truncate max-w-[160px]">
                        {fileDraft[a.id]?.name || "Attach PDF / JPG / CSV"}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.csv,.xlsx"
                        className="hidden"
                        onChange={(e) => setFileDraft((p) => ({ ...p, [a.id]: e.target.files?.[0] || null }))}
                      />
                    </label>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveAndUpload(a, false)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCE9E0] bg-white font-semibold text-[#0F3D2E] hover:border-[#22A652] disabled:opacity-50"
                      >
                        <FileUp className="w-3.5 h-3.5" /> Save Draft
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveAndUpload(a, true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#22A652] hover:bg-[#1E9448] text-white font-semibold disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" /> Submit
                      </button>
                    </div>
                  </div>

                  <div className="text-[10px] text-[#526B63]">
                    Proofs attached: <strong>{a.evidence.length}</strong>
                    {a.evidence[0] ? ` (latest: ${a.evidence[0].referenceNo || a.evidence[0].label})` : " — attach at least 1 bill/reference before approval."}
                  </div>
                </>
              )}

              {notice && (
                <div className={`text-[10.5px] font-semibold flex items-center gap-1 ${notice.ok ? "text-[#22A652]" : "text-rose-700"}`}>
                  {notice.ok && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                  <span>{notice.text}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {!isSupplier && actionable.length > 6 && (
        <div className="text-[11px] text-[#526B63]">
          Showing first 6 streams above for quick entry. Use the table or dropdown below to edit all {actionable.length} records.
        </div>
      )}
    </div>
  );
}
