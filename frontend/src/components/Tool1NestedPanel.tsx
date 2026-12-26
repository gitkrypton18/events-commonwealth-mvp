import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  Layers,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  Unlock,
  UserPlus,
} from "lucide-react";
import { api, getStoredToken } from "../api/client";
import {
  ActivityRecord,
  DemoUser,
  Tool1SourceRecord,
  WizardAnswers,
} from "../types";
import { canFaApprove, canReview, canTechReview, canWriteFa, isAdmin } from "../utils/permissions";

interface Props {
  activity: ActivityRecord;
  currentUser: DemoUser;
  onRefresh: () => void;
  onUpdateActivity: (rec: ActivityRecord) => void;
}

const DEFAULT_WIZ: WizardAnswers = {
  isOcogFunded: true,
  isDirectConsequence: true,
  hasOcogInfluence: true,
  isMaterialEmission: true,
  hasHighStakeholderInterest: false,
  canEstimateReasonably: true,
  isPreElectionPlanned: false,
  hasPreElectionApprovalAndFunding: false,
};

export default function Tool1NestedPanel({
  activity,
  currentUser,
  onRefresh,
  onUpdateActivity,
}: Props) {
  const [sources, setSources] = useState<Tool1SourceRecord[]>([]);
  const [defaultApName, setDefaultApName] = useState(activity.ownerName);
  const [defaultApEmail, setDefaultApEmail] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [createdLogin, setCreatedLogin] = useState<{ email: string; tempPw: string | null; role: string } | null>(null);

  // Item 2: Inline Gate 1 & Gate 2 state
  const initScreen = activity.screening || {
    inGamesScope: activity.boundaryDecision === "unresolved" ? null : activity.boundaryDecision !== "excluded",
    generatesEmissions: activity.boundaryDecision === "unresolved" ? null : activity.boundaryDecision !== "excluded",
    isNonEmitting: false,
    nonEmittingJustification: activity.exclusionReason || "",
  };
  const [inScope, setInScope] = useState<boolean | null>(initScreen.inGamesScope);
  const [genEm, setGenEm] = useState<boolean | null>(initScreen.generatesEmissions);
  const [nonEmJust, setNonEmJust] = useState(initScreen.nonEmittingJustification || "");
  const [wiz, setWiz] = useState<WizardAnswers>(activity.wizardAnswers || DEFAULT_WIZ);

  // Item 3: Nested Emission Source -> Stream -> Metering forms
  const [newSrcName, setNewSrcName] = useState("");
  const [newSrcMode, setNewSrcMode] = useState<"purchased" | "rented">("purchased");
  const [newSrcLifeDays, setNewSrcLifeDays] = useState("3650");
  const [newSrcUsedDays, setNewSrcUsedDays] = useState("30");

  const [streamDraftSrc, setStreamDraftSrc] = useState<string>("");
  const [newStrName, setNewStrName] = useState("");
  const [newStrType, setNewStrType] = useState("material");
  const [newStrUnit, setNewStrUnit] = useState("kg");
  const [newStrBio, setNewStrBio] = useState(false);
  const [newStrHydro, setNewStrHydro] = useState(false);
  const [newStrCertType, setNewStrCertType] = useState("");
  const [newStrCertRef, setNewStrCertRef] = useState("");

  // Item 4: Metering & Auto-Login provisioning
  const [meterDraftStr, setMeterDraftStr] = useState<string>("");
  const [mMethod, setMMethod] = useState("Invoice");
  const [mFreq, setMFreq] = useState("Monthly");
  const [mMeterId, setMMeterId] = useState("");
  const [deType, setDeType] = useState<"internal_coordinator" | "external_supplier">("external_supplier");
  const [deName, setDeName] = useState("");
  const [deEmail, setDeEmail] = useState("");
  const [apName, setApName] = useState("");
  const [apEmail, setApEmail] = useState("");

  // Item 5: Multi-step unlock
  const [unlockReason, setUnlockReason] = useState("");

  const canEdit = canWriteFa(currentUser, activity.faNo) && !["fa_approved", "verified"].includes(activity.status);
  const isLocked = ["fa_approved", "verified"].includes(activity.status) || Boolean(activity.isLocked);

  const loadHierarchy = () => {
    if (!getStoredToken()) return;
    api
      .getActivityHierarchy(activity.id)
      .then((res) => {
        setSources(res.emissionSources || []);
        setDefaultApName(res.defaultApproverName || activity.ownerName);
        setDefaultApEmail(res.defaultApproverEmail || "");
        if (!apName) setApName(res.defaultApproverName || activity.ownerName);
        if (!apEmail) setApEmail(res.defaultApproverEmail || "");
      })
      .catch(() => {});
  };

  useEffect(() => {
    setCreatedLogin(null);
    setMsg("");
    setErr("");
  }, [activity.id]);

  useEffect(() => {
    const s = activity.screening || {
      inGamesScope: activity.boundaryDecision === "unresolved" ? null : activity.boundaryDecision !== "excluded",
      generatesEmissions: activity.boundaryDecision === "unresolved" ? null : activity.boundaryDecision !== "excluded",
      nonEmittingJustification: activity.exclusionReason || "",
    };
    setInScope(s.inGamesScope);
    setGenEm(s.generatesEmissions);
    setNonEmJust(s.nonEmittingJustification || "");
    setWiz(activity.wizardAnswers || DEFAULT_WIZ);
    loadHierarchy();
  }, [activity.id, activity.version]);

  // Save Gate 1 + Gate 2 inline screening decision
  const handleSaveScreening = async () => {
    setErr("");
    setMsg("");
    if (inScope === null || genEm === null) {
      setErr("Complete both Gate 1 pre-screening questions first.");
      return;
    }
    const isNonEm = inScope === false || genEm === false;
    if (isNonEm && !nonEmJust.trim()) {
      setErr("Gate 1 requires a one-line justification for Non-Emitting / Out-of-Scope activities.");
      return;
    }
    let bd: ActivityRecord["boundaryDecision"] = activity.boundaryDecision;
    let inc: ActivityRecord["inclusionState"] = activity.inclusionState;
    let sphere: ActivityRecord["responsibilitySphere"] = activity.responsibilitySphere;
    let share = activity.attributionSharePct;

    if (isNonEm) {
      bd = "excluded";
      inc = "excluded";
      sphere = "Not Owned";
      share = 0;
    } else if (wiz.isPreElectionPlanned && wiz.hasPreElectionApprovalAndFunding) {
      bd = "excluded";
      inc = "excluded";
      sphere = "Not Owned";
      share = 0;
    } else if (wiz.isOcogFunded) {
      bd = "full";
      inc = "include_ocog";
      sphere = "OC";
      share = 100;
    } else if (wiz.isDirectConsequence && wiz.hasOcogInfluence && (wiz.isMaterialEmission || wiz.hasHighStakeholderInterest) && wiz.canEstimateReasonably) {
      bd = "partial";
      inc = "partial";
      sphere = "Shared";
      share = share > 0 && share < 100 ? share : 50;
    } else if (wiz.isDirectConsequence && !wiz.hasOcogInfluence && (wiz.isMaterialEmission || wiz.hasHighStakeholderInterest) && wiz.canEstimateReasonably) {
      bd = "full";
      inc = "include_associated";
      sphere = "Delivery Partner";
      share = 100;
    } else if (wiz.isDirectConsequence && !wiz.canEstimateReasonably) {
      bd = "unresolved";
      inc = "unresolved";
    } else {
      bd = "excluded";
      inc = "excluded";
      share = 0;
    }

    onUpdateActivity({
      ...activity,
      boundaryDecision: bd,
      inclusionState: inc,
      responsibilitySphere: sphere,
      attributionSharePct: share,
      exclusionReason: isNonEm ? nonEmJust.trim() : activity.exclusionReason,
      screening: {
        inGamesScope: inScope,
        generatesEmissions: genEm,
        isNonEmitting: isNonEm,
        nonEmittingJustification: nonEmJust.trim(),
      },
      wizardAnswers: isNonEm ? undefined : wiz,
    });
    setMsg(`Saved inline Gates 1 & 2 -> ${bd.toUpperCase()} (${sphere}, ${share}%)`);
  };

  const handleStatusStep = async (next: ActivityRecord["status"], note: string) => {
    setErr("");
    setMsg("");
    try {
      await api.changeStatus(activity.id, next, note);
      setMsg(`Workflow moved to '${next}'.`);
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Workflow step failed");
    }
  };

  return (
    <div className="space-y-4 pt-3 border-t border-[#DCE9E0]">
      {msg && (
        <div className="p-2 rounded-lg bg-[#D9F0DC]/60 border border-[#22A652]/40 text-[11px] font-semibold text-[#0F3D2E] flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#22A652] shrink-0" />
          <span>{msg}</span>
        </div>
      )}
      {err && (
        <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-800">
          {err}
        </div>
      )}

      {/* ITEM 5: Multi-Step Sign-Off Chain (Internal FA Approval -> Lock -> External ISO 14064-3 Verifier) */}
      <div className="p-3 rounded-xl bg-[#F8FBF6] border border-[#DCE9E0] space-y-2 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-[#0F3D2E] flex items-center gap-1.5">
            {isLocked ? <Lock className="w-3.5 h-3.5 text-[#0F3D2E]" /> : <ShieldCheck className="w-3.5 h-3.5 text-[#22A652]" />}
            Sign-Off Chain (ISO 14064-3)
          </span>
          <span className="px-2 py-0.5 rounded-full bg-white border border-[#DCE9E0] font-semibold text-[#0F3D2E]">
            {activity.status}
            {isLocked ? " · LOCKED" : ""}
          </span>
        </div>
        <div className="text-[10px] text-[#526B63]">
          Data Entry → Optional Tech Review → <strong>FA Owner Approve (Locks)</strong> → External Verifier Queue
        </div>
        <div className="flex flex-wrap gap-1.5">
          {canEdit && activity.status === "draft" && (
            <button
              type="button"
              onClick={() => void handleStatusStep("submitted", "Submitted for internal review")}
              className="px-2.5 py-1 rounded bg-sky-600 text-white font-semibold"
            >
              1. Submit
            </button>
          )}
          {canTechReview(currentUser) && activity.status === "submitted" && (
            <button
              type="button"
              onClick={() => void handleStatusStep("tech_reviewed", "Technical check completed")}
              className="px-2.5 py-1 rounded bg-indigo-600 text-white font-semibold"
            >
              2. Tech Review
            </button>
          )}
          {canFaApprove(currentUser, activity.faNo) && ["submitted", "tech_reviewed"].includes(activity.status) && (
            <button
              type="button"
              onClick={() => void handleStatusStep("fa_approved", `FA Owner approved & locked by ${currentUser.name}`)}
              className="px-2.5 py-1 rounded bg-[#0F3D2E] text-white font-semibold"
            >
              3. FA Approve &amp; Lock
            </button>
          )}
          {canReview(currentUser) && ["fa_approved", "approved"].includes(activity.status) && (
            <button
              type="button"
              onClick={() => void handleStatusStep("verified", `Verified externally by ${currentUser.name}`)}
              className="px-2.5 py-1 rounded bg-[#22A652] text-white font-semibold"
            >
              4. External Verify
            </button>
          )}
          {isAdmin(currentUser) && isLocked && (
            <div className="w-full flex gap-1.5 pt-1">
              <input
                value={unlockReason}
                onChange={(e) => setUnlockReason(e.target.value)}
                placeholder="Unlock reason (>=10 chars)..."
                className="flex-1 rounded border border-[#DCE9E0] bg-white px-2 py-1 text-[10px]"
              />
              <button
                type="button"
                onClick={async () => {
                  setErr("");
                  try {
                    await api.unlockActivity(activity.id, unlockReason);
                    setUnlockReason("");
                    setMsg("Unlocked to draft.");
                    onRefresh();
                  } catch (e) {
                    setErr(e instanceof Error ? e.message : "Unlock failed");
                  }
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-600 text-white font-semibold"
              >
                <Unlock className="w-3 h-3" /> Unlock
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ITEM 2: Gate 1 (Pre-Screening) + Gate 2 (Inline 8-Question IOC Boundary Tree) */}
      <div className="p-3 rounded-xl bg-white border border-[#DCE9E0] space-y-2.5 text-[11px]">
        <div className="font-bold text-[#0F3D2E]">
          Mandatory Decision Gates (Inline)
        </div>
        <div className="space-y-1.5 bg-[#F8FBF6] p-2.5 rounded-lg border border-[#DCE9E0]">
          <div className="font-semibold text-[#102A2A]">Gate 1 — Pre-Screening</div>
          <div className="flex items-center justify-between gap-2">
            <span>(a) In Commonwealth Games reporting scope?</span>
            <div className="flex gap-1">
              <button type="button" disabled={!canEdit} onClick={() => setInScope(true)} className={`px-2 py-0.5 rounded border ${inScope === true ? "bg-[#22A652] text-white border-[#22A652]" : "bg-white border-[#DCE9E0]"}`}>Yes</button>
              <button type="button" disabled={!canEdit} onClick={() => setInScope(false)} className={`px-2 py-0.5 rounded border ${inScope === false ? "bg-slate-700 text-white border-slate-700" : "bg-white border-[#DCE9E0]"}`}>No</button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>(b) Does this activity generate any emissions?</span>
            <div className="flex gap-1">
              <button type="button" disabled={!canEdit} onClick={() => setGenEm(true)} className={`px-2 py-0.5 rounded border ${genEm === true ? "bg-[#22A652] text-white border-[#22A652]" : "bg-white border-[#DCE9E0]"}`}>Yes</button>
              <button type="button" disabled={!canEdit} onClick={() => setGenEm(false)} className={`px-2 py-0.5 rounded border ${genEm === false ? "bg-slate-700 text-white border-slate-700" : "bg-white border-[#DCE9E0]"}`}>No</button>
            </div>
          </div>
          {(inScope === false || genEm === false) && (
            <div className="pt-1 space-y-1">
              <div className="text-[10px] font-bold text-slate-700">
                Marked Non-Emitting / Administrative Activity — Gate 2 skipped.
              </div>
              <input
                disabled={!canEdit}
                value={nonEmJust}
                onChange={(e) => setNonEmJust(e.target.value)}
                placeholder="Required one-line justification..."
                className="w-full rounded border border-[#DCE9E0] bg-white px-2 py-1 text-[11px]"
              />
            </div>
          )}
        </div>

        {inScope === true && genEm === true && (
          <div className="space-y-1 bg-[#F8FBF6] p-2.5 rounded-lg border border-[#DCE9E0]">
            <div className="font-semibold text-[#102A2A]">Gate 2 — 8-Question IOC Boundary Tree</div>
            {([
              ["isOcogFunded", "Q1. Funded/controlled by OC (Organising Committee)?"],
              ["isDirectConsequence", "Q2. Direct consequence of hosting the Games?"],
              ["hasOcogInfluence", "Q3. Does the OC have meaningful influence?"],
              ["isMaterialEmission", "Q4. Material emission source?"],
              ["hasHighStakeholderInterest", "Q5. High public/stakeholder interest?"],
              ["canEstimateReasonably", "Q6. Can it be estimated reasonably?"],
              ["isPreElectionPlanned", "Q7. Pre-planned city project pre-election?"],
              ["hasPreElectionApprovalAndFunding", "Q8. Approved permits & funding pre-election?"],
            ] as Array<[keyof WizardAnswers, string]>).map(([k, label]) => (
              <label key={k} className="flex items-center justify-between gap-2 text-[10.5px]">
                <span>{label}</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={Boolean(wiz[k])}
                  onChange={(e) => setWiz({ ...wiz, [k]: e.target.checked })}
                  className="accent-[#22A652]"
                />
              </label>
            ))}
          </div>
        )}

        {canEdit && (
          <button
            type="button"
            onClick={() => void handleSaveScreening()}
            className="w-full py-1.5 rounded-lg bg-[#0F3D2E] hover:bg-[#175742] text-white font-semibold"
          >
            Save Inline Gate Decisions
          </button>
        )}
      </div>

      {/* ITEM 3 & ITEM 4: True Nested Hierarchy (Emission Sources -> Source Streams -> Metering + Auto-Login) */}
      {getStoredToken() && (
        <div className="p-3 rounded-xl bg-white border border-[#DCE9E0] space-y-2.5 text-[11px]">
          <div className="font-bold text-[#0F3D2E] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#22A652]" />
            Nested Sources, Streams &amp; Metering ({sources.length} Sources)
          </div>

          {createdLogin && (
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-300 text-[10.5px] space-y-0.5">
              <div className="font-bold text-emerald-900 flex items-center gap-1">
                <KeyRound className="w-3 h-3" /> Scoped Tool 2 Login Ready ({createdLogin.role})
              </div>
              <div>Email: <code>{createdLogin.email}</code></div>
              {createdLogin.tempPw ? (
                <div>Temp Password (copy once): <code className="font-bold text-[#0F3D2E]">{createdLogin.tempPw}</code></div>
              ) : (
                <div className="text-[#526B63]">Existing account linked to this stream.</div>
              )}
            </div>
          )}

          {sources.map((src) => (
            <div key={src.id} className="rounded-lg border border-[#DCE9E0] bg-[#F8FBF6] p-2.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-[#0F3D2E]">{src.name}</div>
                  <div className="text-[10px] text-[#526B63]">
                    {src.equipmentType} ·{" "}
                    <span className={`font-semibold ${src.ownershipMode === "rented" ? "text-amber-700" : "text-[#0F3D2E]"}`}>
                      {src.ownershipMode === "rented"
                        ? `Rented (${src.eventUsedDays ?? 30}/${src.assetLifeDays ?? 3650}d Games share)`
                        : "Purchased"}
                    </span>
                  </div>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteEmissionSource(src.id);
                      loadHierarchy();
                    }}
                    className="text-slate-400 hover:text-rose-600"
                    title="Delete source"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Source Streams */}
              <div className="pl-2.5 border-l-2 border-[#22A652]/40 space-y-1.5">
                {src.sourceStreams.map((st) => (
                  <div key={st.id} className="bg-white rounded border border-[#DCE9E0] p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#102A2A]">{st.name}</span>{" "}
                        <span className="text-[10px] text-[#526B63]">
                          ({st.streamType} · {st.unit}
                          {st.isBiogenic ? " · BIOGENIC" : ""}
                          {st.reCertType ? ` · ${st.reCertType}` : ""})
                        </span>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          aria-label={`Delete source stream ${st.name}`}
                          onClick={async () => {
                            await api.deleteSourceStream(st.id);
                            loadHierarchy();
                          }}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {/* Metering Methods & Item 4 Governance */}
                    {st.meteringMethods.map((m) => (
                      <div key={m.id} className="pl-2 border-l border-sky-300 text-[10px] text-[#526B63] space-y-0.5">
                        <div className="font-semibold text-[#0F3D2E]">
                          {m.method} · {m.frequency} {m.meterId ? `(Meter: ${m.meterId})` : ""}
                        </div>
                        <div>
                          Entry ({m.dataEntryType === "external_supplier" ? "External Supplier" : "Internal"}):{" "}
                          <strong className="text-[#102A2A]">{m.dataEntryName}</strong> ({m.dataEntryEmail})
                        </div>
                        <div>
                          Approver (FA Owner): <strong className="text-[#0F3D2E]">{m.approverName}</strong> ({m.approverEmail || "default FA owner"})
                        </div>
                      </div>
                    ))}

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => setMeterDraftStr(meterDraftStr === st.id ? "" : st.id)}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#22A652] hover:underline"
                      >
                        <UserPlus className="w-3 h-3" /> + Add Metering &amp; Auto-Login
                      </button>
                    )}

                    {meterDraftStr === st.id && canEdit && (
                      <div className="p-2 rounded bg-[#F8FBF6] border border-[#DCE9E0] space-y-1.5 text-[10px]">
                        <div className="grid grid-cols-2 gap-1.5">
                          <select value={mMethod} onChange={(e) => setMMethod(e.target.value)} className="rounded border border-[#DCE9E0] bg-white px-1.5 py-1">
                            <option value="Invoice">Invoice</option>
                            <option value="Meter">Meter</option>
                            <option value="Log">Log</option>
                            <option value="Weighbridge">Weighbridge</option>
                            <option value="Survey">Survey</option>
                          </select>
                          <input value={mMeterId} onChange={(e) => setMMeterId(e.target.value)} placeholder="Meter/Ref ID" className="rounded border border-[#DCE9E0] bg-white px-1.5 py-1" />
                        </div>
                        <select value={deType} onChange={(e) => setDeType(e.target.value as typeof deType)} className="w-full rounded border border-[#DCE9E0] bg-white px-1.5 py-1">
                          <option value="external_supplier">Data Entry: External Supplier (Auto-Login)</option>
                          <option value="internal_coordinator">Data Entry: Internal Coordinator (Auto-Login)</option>
                        </select>
                        <input value={deName} onChange={(e) => setDeName(e.target.value)} placeholder="Data Entry Name *" className="w-full rounded border border-[#DCE9E0] bg-white px-1.5 py-1" />
                        <input value={deEmail} onChange={(e) => setDeEmail(e.target.value)} placeholder="Data Entry Email * (scoped Tool 2 login)" className="w-full rounded border border-[#DCE9E0] bg-white px-1.5 py-1" />
                        <input value={apName} onChange={(e) => setApName(e.target.value)} placeholder={`Approver Name (Default: ${defaultApName})`} className="w-full rounded border border-[#DCE9E0] bg-white px-1.5 py-1" />
                        <input value={apEmail} onChange={(e) => setApEmail(e.target.value)} placeholder={`Approver Email (Default: ${defaultApEmail})`} className="w-full rounded border border-[#DCE9E0] bg-white px-1.5 py-1" />
                        <button
                          type="button"
                          onClick={async () => {
                            setErr("");
                            try {
                              const res = await api.addMeteringAndProvision(st.id, {
                                method: mMethod,
                                frequency: mFreq,
                                meterId: mMeterId,
                                dataEntryType: deType,
                                dataEntryName: deName,
                                dataEntryEmail: deEmail,
                                approverName: apName,
                                approverEmail: apEmail,
                                autoProvisionLogin: true,
                              });
                              if (res.provisionedLogin) {
                                setCreatedLogin({
                                  email: res.provisionedLogin.email,
                                  tempPw: res.provisionedLogin.temporaryPassword,
                                  role: res.provisionedLogin.role,
                                });
                              }
                              setDeName("");
                              setDeEmail("");
                              setMeterDraftStr("");
                              setMsg("Metering saved & scoped Tool 2 login provisioned.");
                              loadHierarchy();
                              onRefresh();
                            } catch (e) {
                              setErr(e instanceof Error ? e.message : "Provisioning failed");
                            }
                          }}
                          className="w-full py-1 rounded bg-[#0F3D2E] text-white font-semibold"
                        >
                          Save Metering &amp; Create Scoped Login
                        </button>
                      </div>
                    )}
                  </div>
                ))}

                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setStreamDraftSrc(streamDraftSrc === src.id ? "" : src.id)}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0F3D2E] hover:underline"
                  >
                    <Plus className="w-3 h-3" /> Add Fuel / Power / Material Stream
                  </button>
                )}

                {streamDraftSrc === src.id && canEdit && (
                  <div className="p-2 rounded bg-white border border-[#DCE9E0] space-y-1.5 text-[10px]">
                    <input value={newStrName} onChange={(e) => setNewStrName(e.target.value)} placeholder="Stream name (e.g. LPG, HVO, Grid kWh) *" className="w-full rounded border border-[#DCE9E0] px-1.5 py-1" />
                    <div className="grid grid-cols-2 gap-1.5">
                      <select value={newStrType} onChange={(e) => setNewStrType(e.target.value)} className="rounded border border-[#DCE9E0] bg-white px-1.5 py-1">
                        <option value="fuel">Fuel</option>
                        <option value="electricity">Electricity</option>
                        <option value="material">Material</option>
                        <option value="refrigerant">Refrigerant</option>
                        <option value="transport">Transport</option>
                        <option value="waste">Waste</option>
                        <option value="spend">Financial Spend</option>
                      </select>
                      <input value={newStrUnit} onChange={(e) => setNewStrUnit(e.target.value)} placeholder="Unit (kg, kWh, L)" className="rounded border border-[#DCE9E0] px-1.5 py-1" />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <label className="flex items-center gap-1">
                        <input type="checkbox" checked={newStrBio} onChange={(e) => setNewStrBio(e.target.checked)} className="accent-[#22A652]" />
                        <span>Biogenic (Sec 9.3)</span>
                      </label>
                      {newStrType === "electricity" && (
                        <label className="flex items-center gap-1">
                          <input type="checkbox" checked={newStrHydro} onChange={(e) => setNewStrHydro(e.target.checked)} className="accent-rose-600" />
                          <span>Large Hydro (Blocked)</span>
                        </label>
                      )}
                    </div>
                    {newStrType === "electricity" && !newStrHydro && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <select value={newStrCertType} onChange={(e) => setNewStrCertType(e.target.value)} className="rounded border border-[#DCE9E0] bg-white px-1.5 py-1">
                          <option value="">No RE Cert (Location)</option>
                          <option value="I-REC">I-REC</option>
                          <option value="REC">REC</option>
                          <option value="PPA">PPA</option>
                        </select>
                        <input value={newStrCertRef} onChange={(e) => setNewStrCertRef(e.target.value)} placeholder="Cert Ref #" className="rounded border border-[#DCE9E0] px-1.5 py-1" />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        setErr("");
                        try {
                          await api.addSourceStream(src.id, {
                            name: newStrName,
                            streamType: newStrType,
                            unit: newStrUnit,
                            isBiogenic: newStrBio,
                            isLargeHydro: newStrHydro,
                            reCertType: newStrCertType,
                            reCertRef: newStrCertRef,
                            ownershipMode: src.ownershipMode,
                          });
                          setNewStrName("");
                          setStreamDraftSrc("");
                          loadHierarchy();
                        } catch (e) {
                          setErr(e instanceof Error ? e.message : "Failed to add stream");
                        }
                      }}
                      className="w-full py-1 rounded bg-[#22A652] text-white font-semibold"
                    >
                      Save Source Stream
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}

          {canEdit && (
            <div className="p-2.5 rounded-lg border border-dashed border-[#22A652]/50 bg-[#F8FBF6] space-y-1.5 text-[10px]">
              <div className="font-semibold text-[#0F3D2E]">+ Add Equipment / Emission Source</div>
              <input value={newSrcName} onChange={(e) => setNewSrcName(e.target.value)} placeholder="e.g., Standby DG Set #2, AV Broadcast Rig..." className="w-full rounded border border-[#DCE9E0] bg-white px-2 py-1" />
              <div className="flex flex-wrap gap-1.5 items-center">
                <select value={newSrcMode} onChange={(e) => setNewSrcMode(e.target.value as "purchased" | "rented")} className="rounded border border-[#DCE9E0] bg-white px-1.5 py-1">
                  <option value="purchased">Purchased Asset</option>
                  <option value="rented">Rented / Hired (Ch. 9.2)</option>
                </select>
                {newSrcMode === "rented" && (
                  <>
                    <input value={newSrcUsedDays} onChange={(e) => setNewSrcUsedDays(e.target.value)} placeholder="Used d" className="w-14 rounded border border-[#DCE9E0] bg-white px-1.5 py-1" />
                    <span>/</span>
                    <input value={newSrcLifeDays} onChange={(e) => setNewSrcLifeDays(e.target.value)} placeholder="Life d" className="w-14 rounded border border-[#DCE9E0] bg-white px-1.5 py-1" />
                    <span>days</span>
                  </>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    if (!newSrcName.trim()) return;
                    setErr("");
                    try {
                      await api.addEmissionSource(activity.id, {
                        name: newSrcName.trim(),
                        ownershipMode: newSrcMode,
                        eventUsedDays: newSrcMode === "rented" ? Number(newSrcUsedDays || 30) : null,
                        assetLifeDays: newSrcMode === "rented" ? Number(newSrcLifeDays || 3650) : null,
                      });
                      setNewSrcName("");
                      loadHierarchy();
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : "Failed to add source");
                    }
                  }}
                  className="ml-auto px-2.5 py-1 rounded bg-[#0F3D2E] text-white font-semibold"
                >
                  Add Source
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
