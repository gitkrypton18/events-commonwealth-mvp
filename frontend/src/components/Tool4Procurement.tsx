import React, { useEffect, useMemo, useState } from "react";
import { Award, CheckCircle2, Database, Plus, Recycle, Scale, Trash2 } from "lucide-react";
import { api, AssetReuseItem, getStoredToken, ProcurementBid } from "../api/client";
import { ActivityRecord, AppState, DemoUser } from "../types";
import { isCountable } from "../utils/calculations";
import { isAdmin } from "../utils/permissions";
import { StatusBadge } from "./Badge";

export default function Tool4Procurement({
  state,
  currentUser,
  onUpsertActivity,
  onUpdateStatus,
}: {
  state: AppState;
  currentUser: DemoUser;
  onUpsertActivity: (rec: ActivityRecord, isNew: boolean) => void;
  onUpdateStatus: (id: string, status: ActivityRecord["status"], note: string) => void;
}) {
  const [sub, setSub] = useState<"intake" | "scoring" | "schedule" | "decomm">("intake");
  const [rfpWindowDays, setRfpWindowDays] = useState(21);

  // ISO 20400 Weighted Bid Scoring Engine (default 20% Sustainability — Glasgow 2026 catering benchmark)
  const [sustainWeight, setSustainWeight] = useState(20);
  const [priceWeight, setPriceWeight] = useState(50);
  const qualityWeight = Math.max(0, 100 - sustainWeight - priceWeight);

  const [bids, setBids] = useState<ProcurementBid[]>([
    { id: "BID-A", packageName: "Catering Services RFP", vendor: "Sabarmati Green Catering (Local MSME)", codeSigned: true, priceScore: 82, qualityScore: 86, sustainScore: 92, localPct: 85 },
    { id: "BID-B", packageName: "Catering Services RFP", vendor: "Metro National Foods Ltd.", codeSigned: true, priceScore: 94, qualityScore: 80, sustainScore: 48, localPct: 35 },
    { id: "BID-C", packageName: "Catering Services RFP", vendor: "Unscreened Low-Cost Supplier", codeSigned: false, priceScore: 98, qualityScore: 70, sustainScore: 25, localPct: 20 },
  ]);

  // Post-contract circular reuse tracker (75%+ target)
  const [assets, setAssets] = useState<AssetReuseItem[]>([
    { id: "AST-01", asset: "Modular Temporary Grandstands & Fencing", mode: "Hired & Returned", qtyPct: 96, target: "≥ 90% (Glasgow 2026: 96%)", owner: "Venue Development Lead" },
    { id: "AST-02", asset: "Venue Branding & Signage (Recycled)", mode: "Resold / Upcycled", qtyPct: 74, target: "≥ 75% (Glasgow 2026: 74%)", owner: "Brand & Look Lead" },
    { id: "AST-03", asset: "Catering Cold-Chain & AV Gear", mode: "Leased from Supplier", qtyPct: 88, target: "Hire over buy", owner: "Catering Lead" },
    { id: "AST-04", asset: "Athlete Village Furnishings", mode: "Student Hostel Legacy", qtyPct: 100, target: "Amdavad 2030 commitment", owner: "Accommodation Lead" },
  ]);

  const [newVendor, setNewVendor] = useState("");
  const [newLocalPct, setNewLocalPct] = useState(70);
  const [newSustainScore, setNewSustainScore] = useState(80);
  const [dbErr, setDbErr] = useState<string | null>(null);
  const adminMode = isAdmin(currentUser);

  useEffect(() => {
    if (!getStoredToken()) return;
    let cancelled = false;
    Promise.all([api.listBids(), api.listAssets()])
      .then(([bRes, aRes]) => {
        if (cancelled) return;
        if (bRes.bids.length > 0) setBids(bRes.bids);
        if (aRes.assets.length > 0) setAssets(aRes.assets);
      })
      .catch(() => {
        // Offline fallback keeps seed
      });
    return () => {
      cancelled = true;
    };
  }, [currentUser.id]);

  const handleToggleCode = async (b: ProcurementBid) => {
    setDbErr(null);
    const updated = { ...b, codeSigned: !b.codeSigned };
    if (getStoredToken() && adminMode) {
      try {
        const res = await api.updateBid(b.id, updated);
        setBids((prev) => prev.map((x) => (x.id === b.id ? res : x)));
        return;
      } catch (e: unknown) {
        setDbErr(e instanceof Error ? e.message : "Update failed");
        return;
      }
    }
    setBids((prev) => prev.map((x) => (x.id === b.id ? updated : x)));
  };

  const handleAddBid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVendor.trim()) return;
    setDbErr(null);
    const payload = {
      packageName: "Catering Services RFP",
      vendor: newVendor.trim(),
      codeSigned: true,
      priceScore: 85,
      qualityScore: 82,
      sustainScore: newSustainScore,
      localPct: newLocalPct,
    };
    if (getStoredToken() && adminMode) {
      try {
        const created = await api.createBid(payload);
        setBids((prev) => [...prev, created]);
        setNewVendor("");
        return;
      } catch (err: unknown) {
        setDbErr(err instanceof Error ? err.message : "Create failed");
        return;
      }
    }
    setBids((prev) => [...prev, { id: `BID-${Math.floor(100 + Math.random() * 899)}`, ...payload }]);
    setNewVendor("");
  };

  const handleDeleteBid = async (id: string) => {
    setDbErr(null);
    if (getStoredToken() && adminMode) {
      try {
        await api.deleteBid(id);
        setBids((prev) => prev.filter((x) => x.id !== id));
        return;
      } catch (err: unknown) {
        setDbErr(err instanceof Error ? err.message : "Delete failed");
        return;
      }
    }
    setBids((prev) => prev.filter((x) => x.id !== id));
  };

  const handleAssetPct = async (a: AssetReuseItem, nextPct: number) => {
    setDbErr(null);
    const updated = { ...a, qtyPct: Math.max(0, Math.min(100, nextPct)) };
    setAssets((prev) => prev.map((x) => (x.id === a.id ? updated : x)));
    if (getStoredToken() && adminMode) {
      try {
        await api.updateAsset(a.id, updated);
      } catch (err: unknown) {
        setDbErr(err instanceof Error ? err.message : "Asset update failed");
      }
    }
  };

  const visible = useMemo(() => {
    if (currentUser.assignedFaNos.length === 0) return state.activities;
    return state.activities.filter((a) => currentUser.assignedFaNos.includes(a.faNo));
  }, [state.activities, currentUser]);

  return (
    <div className="space-y-5">
      <div className="ew-card p-5">
        <p className="text-kicker text-[#22A652]">Tool 4 · ISO 20400:2017 &amp; ISO 20121 Clause 8.3</p>
        <h1 className="font-heading text-2xl font-bold text-[#0F3D2E]">
          Sustainable Procurement &amp; Supplier Data Portal
        </h1>
        <p className="text-xs text-[#526B63] mt-1">
          Embeds mandatory <strong>Sourcing Code Go/No-Go gates</strong>, <strong>weighted sustainability bid scoring</strong>, primary data intake, and circular decommissioning audits.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { k: "intake" as const, label: "Supplier Actuals Intake", icon: <Database className="w-4 h-4" /> },
          { k: "scoring" as const, label: "ISO 20400 Bid Scoring & Code Gate", icon: <Scale className="w-4 h-4" /> },
          { k: "schedule" as const, label: "Forward RFP Schedule & MSME / Social Value", icon: <Award className="w-4 h-4" /> },
          { k: "decomm" as const, label: "Decommissioning & Asset Reuse", icon: <Recycle className="w-4 h-4" /> },
        ].map((t) => (
          <button
            key={t.k}
            onClick={() => setSub(t.k)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border ${
              sub === t.k ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white text-[#102A2A] border-[#DCE9E0]"
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {sub === "intake" && (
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
                {visible.filter(isCountable).map((a) => {
                  const isLocked = ["fa_approved", "approved", "verified"].includes(a.status) || Boolean(a.isLocked);
                  return (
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
                        disabled={isLocked}
                        value={a.actualQty ?? ""}
                        onChange={(e) =>
                          onUpsertActivity(
                            { ...a, actualQty: e.target.value === "" ? null : Number(e.target.value), status: "draft" },
                            false
                          )
                        }
                        placeholder="Enter actual"
                        className="w-28 rounded-lg border border-[#DCE9E0] px-2.5 py-1.5 disabled:bg-slate-100 disabled:text-slate-500"
                      />{" "}
                      <span className="text-[#526B63]">{a.unit}</span>
                    </td>
                    <td className="py-3 px-3"><StatusBadge status={a.status} /></td>
                    <td className="py-3 px-3 text-right">
                      {isLocked ? (
                        <span className="text-[11px] font-semibold text-[#526B63]">Locked</span>
                      ) : (
                        <button
                          onClick={() => onUpdateStatus(a.id, "submitted", "Submitted supplier actuals for Tool 5 MRV review.")}
                          className="px-3 py-1.5 rounded-lg bg-[#0F3D2E] text-white text-[11px] font-semibold hover:bg-[#175742]"
                        >
                          Submit for Review
                        </button>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {sub === "scoring" && (
        <div className="ew-card p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-base font-bold text-[#0F3D2E] flex items-center gap-2">
                <Award className="w-4 h-4 text-[#22A652]" />
                Weighted Bid Evaluation (Demo Tender: Catering Services)
              </h2>
              <p className="text-[#526B63]">
                Default <strong>20% Sustainability weight</strong> matches Glasgow 2026 catering RFPs. Mandatory <strong>Sustainable Sourcing Code</strong> acts as a Go/No-Go gate.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-1.5">
                <span>Sustainability %:</span>
                <input type="number" min={0} max={50} value={sustainWeight} onChange={(e) => setSustainWeight(Number(e.target.value))} className="w-14 rounded border border-[#DCE9E0] px-2 py-1" />
              </label>
              <label className="flex items-center gap-1.5">
                <span>Price %:</span>
                <input type="number" min={10} max={80} value={priceWeight} onChange={(e) => setPriceWeight(Number(e.target.value))} className="w-14 rounded border border-[#DCE9E0] px-2 py-1" />
              </label>
              <span className="self-center font-semibold text-[#0F3D2E]">Quality: {qualityWeight}%</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FBF6] border-b border-[#DCE9E0] text-left text-[#526B63]">
                <tr>
                  <th className="py-2.5 px-3">Vendor</th>
                  <th className="py-2.5 px-3">Sourcing Code Gate</th>
                  <th className="py-2.5 px-3 text-right">Price ({priceWeight}%)</th>
                  <th className="py-2.5 px-3 text-right">Quality ({qualityWeight}%)</th>
                  <th className="py-2.5 px-3 text-right">Sustain ({sustainWeight}%)</th>
                  <th className="py-2.5 px-3 text-right">Weighted Total</th>
                  {adminMode && <th className="py-2.5 px-3 text-right">Remove</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE9E0]/60">
                {bids.map((b) => {
                  const total = (b.priceScore * priceWeight + b.qualityScore * qualityWeight + b.sustainScore * sustainWeight) / 100;
                  return (
                    <tr key={b.id} className={!b.codeSigned ? "bg-rose-50/40" : ""}>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-[#102A2A]">{b.vendor}</div>
                        <div className="text-[10px] text-[#526B63]">Local Gujarat/MSME content: {b.localPct}%</div>
                      </td>
                      <td className="py-3 px-3">
                        <button
                          onClick={() => handleToggleCode(b)}
                          disabled={!!getStoredToken() && !adminMode}
                          className={`px-2 py-1 rounded-full text-[10px] font-bold border disabled:opacity-60 ${
                            b.codeSigned ? "bg-[#D9F0DC] text-[#0F3D2E] border-[#22A652]/30" : "bg-rose-100 text-rose-800 border-rose-300"
                          }`}
                        >
                          {b.codeSigned ? "GO · Signed" : "NO-GO · Unsigned"}
                        </button>
                      </td>
                      <td className="py-3 px-3 text-right">{b.priceScore}</td>
                      <td className="py-3 px-3 text-right">{b.qualityScore}</td>
                      <td className="py-3 px-3 text-right font-semibold text-[#22A652]">{b.sustainScore}</td>
                      <td className="py-3 px-3 text-right font-heading font-bold text-[#0F3D2E]">
                        {b.codeSigned ? total.toFixed(1) : "DISQUALIFIED"}
                      </td>
                      {adminMode && (
                        <td className="py-3 px-3 text-right">
                          <button onClick={() => handleDeleteBid(b.id)} className="text-rose-600 hover:text-rose-800" title="Delete bid">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {dbErr && <div className="text-rose-700 font-semibold">{dbErr}</div>}
          {adminMode && (
            <form onSubmit={handleAddBid} className="pt-3 border-t border-[#DCE9E0] flex flex-wrap gap-2 items-end">
              <label className="flex-1 min-w-[200px] space-y-1">
                <span className="font-semibold text-[#526B63]">Add Supplier Bid (DB-Persisted)</span>
                <input value={newVendor} onChange={(e) => setNewVendor(e.target.value)} placeholder="Vendor name..." className="w-full rounded-lg border border-[#DCE9E0] px-2.5 py-1.5" />
              </label>
              <label className="w-24 space-y-1">
                <span className="font-semibold text-[#526B63]">Sustain</span>
                <input type="number" min={0} max={100} value={newSustainScore} onChange={(e) => setNewSustainScore(Number(e.target.value))} className="w-full rounded-lg border border-[#DCE9E0] px-2 py-1.5" />
              </label>
              <label className="w-24 space-y-1">
                <span className="font-semibold text-[#526B63]">Local %</span>
                <input type="number" min={0} max={100} value={newLocalPct} onChange={(e) => setNewLocalPct(Number(e.target.value))} className="w-full rounded-lg border border-[#DCE9E0] px-2 py-1.5" />
              </label>
              <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#22A652] text-white font-semibold hover:bg-[#1E9448]">
                <Plus className="w-3.5 h-3.5" /> Add Bid
              </button>
            </form>
          )}
        </div>
      )}

      {sub === "schedule" && (
        <div className="space-y-4 text-xs">
          <div className={`ew-card p-4 border-l-4 flex flex-wrap items-center justify-between gap-3 ${rfpWindowDays >= 21 ? "border-l-[#22A652] bg-[#D9F0DC]/25" : "border-l-rose-500 bg-rose-50/50"}`}>
            <div>
              <div className="font-heading font-bold text-[#0F3D2E]">
                Fair-Competition Guardrail (ISO 20400 — Minimum 3-Week Bid Response Window)
              </div>
              <div className="text-[#526B63]">
                {rfpWindowDays >= 21
                  ? `PASS: ${rfpWindowDays} days allows local Ahmedabad / Gujarat MSMEs adequate preparation time.`
                  : `WARNING: ${rfpWindowDays} days is below the 21-day minimum response window recommended in the Blueprint.`}
              </div>
            </div>
            <label className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-[#DCE9E0]">
              <span className="font-semibold">RFP Window (days):</span>
              <input
                type="number"
                min={7}
                max={90}
                value={rfpWindowDays}
                onChange={(e) => setRfpWindowDays(Math.max(1, Number(e.target.value)))}
                className="w-16 rounded border border-[#DCE9E0] px-2 py-1"
              />
            </label>
          </div>

          <div className="ew-card p-5 space-y-3">
            <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
              Forward Procurement Schedule &amp; Local MSME Capability Workshops (Planned)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F8FBF6] border-b border-[#DCE9E0] text-left text-[#526B63]">
                  <tr>
                    <th className="py-2 px-3">Package</th>
                    <th className="py-2 px-3">Auto-Injected Low-Carbon Spec (from Tool 3)</th>
                    <th className="py-2 px-3">MSME Readiness</th>
                    <th className="py-2 px-3">Target Window</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE9E0]/60">
                  <tr>
                    <td className="py-2.5 px-3 font-semibold text-[#0F3D2E]">Temporary Overlay &amp; AV</td>
                    <td className="py-2.5 px-3">Hire-over-buy (≥90% hired target); circular return plan</td>
                    <td className="py-2.5 px-3">Gujarat MSME briefing scheduled</td>
                    <td className="py-2.5 px-3 text-[#526B63]">2028 Q3–Q4</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-semibold text-[#0F3D2E]">Catering &amp; Concessions</td>
                    <td className="py-2.5 px-3">20% sustainability weight, menu carbon labels, reusable serveware</td>
                    <td className="py-2.5 px-3">Local F&amp;B supplier workshop</td>
                    <td className="py-2.5 px-3 text-[#526B63]">2029 Q1</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-semibold text-[#0F3D2E]">Games Fleet &amp; Shuttles</td>
                    <td className="py-2.5 px-3">EV/CNG fleet share target + telematic trip logs for Tool 2A</td>
                    <td className="py-2.5 px-3">Fleet operator readiness clinic</td>
                    <td className="py-2.5 px-3 text-[#526B63]">2029 Q2</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-semibold text-[#0F3D2E]">Temporary Power</td>
                    <td className="py-2.5 px-3">Grid-first + battery/HVO hybrid; metered fuel logs</td>
                    <td className="py-2.5 px-3">Vendor MRV onboarding</td>
                    <td className="py-2.5 px-3 text-[#526B63]">2029 Q2</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-[#526B63]">
              Social Value tracking benchmarked on Birmingham 2022’s 33-contractor Social Value Portal (local hiring, apprenticeships &amp; MSME spend share). Dates are illustrative pending approved RFP calendar.
            </p>
          </div>
        </div>
      )}

      {sub === "decomm" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {assets.map((as) => (
            <div key={as.id} className="ew-card p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-heading font-bold text-[#0F3D2E]">{as.asset}</span>
                <CheckCircle2 className="w-4 h-4 text-[#22A652]" />
              </div>
              <div className="text-[#526B63]">Post-Games Pathway: <strong>{as.mode}</strong> · Owner: {as.owner}</div>
              <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full bg-[#22A652]" style={{ width: `${as.qtyPct}%` }} />
              </div>
              {adminMode && (
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={as.qtyPct}
                  onChange={(e) => handleAssetPct(as, Number(e.target.value))}
                  className="w-full accent-[#22A652]"
                />
              )}
              <div className="flex justify-between text-[11px]">
                <span>Tracked reuse/circularity: <strong>{as.qtyPct}%</strong></span>
                <span className="text-[#526B63]">{as.target}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
