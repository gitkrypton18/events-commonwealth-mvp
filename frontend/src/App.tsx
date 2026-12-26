import React, { useEffect, useState } from "react";
import {
  Check,
  Compass,
  Download,
  LayoutDashboard,
  LogOut,
  RotateCcw,
  Users,
} from "lucide-react";
import AdminUsersModal from "./components/AdminUsersModal";
import DemoWalkthroughDrawer from "./components/DemoWalkthroughDrawer";
import EntryGate from "./components/EntryGate";
import { api, getStoredToken } from "./api/client";
import { DEMO_USERS } from "./data/demoSeed";
import { useAppStore } from "./store/useAppStore";
import { DemoUser, ToolKey } from "./types";
import OverviewView from "./components/OverviewView";
import Tool1Hub from "./components/Tool1Hub";
import Tool2Ledger from "./components/Tool2Ledger";
import Tool3Reductions from "./components/Tool3Reductions";
import Tool4Procurement from "./components/Tool4Procurement";
import Tool5AuditVault from "./components/Tool5AuditVault";
import { SyntheticPill } from "./components/Badge";
import { allowedNavKeys } from "./utils/permissions";

export default function App() {
  const [activeTool, setActiveTool] = useState<ToolKey>("overview");
  const [currentUser, setCurrentUser] = useState<DemoUser>(DEMO_USERS[0]);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);
  const [authedBackend, setAuthedBackend] = useState(false);
  const [offlineBypass, setOfflineBypass] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [showWalkthrough, setShowWalkthrough] = useState(false);
  const [showUsersModal, setShowUsersModal] = useState(false);
  const [advancedMode, setAdvancedMode] = useState(false);
  const store = useAppStore(authedBackend);

  useEffect(() => {
    api
      .health()
      .then(async () => {
        setBackendOnline(true);
        if (getStoredToken()) {
          try {
            const r = await api.me();
            setCurrentUser(r.user);
            setAuthedBackend(true);
          } catch {
            // Token expired or invalid; stay on EntryGate
          }
        }
      })
      .catch(() => setBackendOnline(false))
      .finally(() => setCheckingAuth(false));
  }, []);

  const allowedKeys = allowedNavKeys(currentUser);

  useEffect(() => {
    if (!allowedKeys.includes(activeTool)) {
      setActiveTool(allowedKeys[0] || "tool1");
    }
  }, [currentUser.role, activeTool, allowedKeys]);

  // Login-first gate enterprise architecture
  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-ew-grid flex items-center justify-center">
        <div className="text-xs font-semibold text-[#526B63]">Loading Amdavad 2030 workspace...</div>
      </div>
    );
  }

  if (!authedBackend && !offlineBypass) {
    return (
      <EntryGate
        backendOnline={backendOnline}
        onSignedIn={(u) => {
          setCurrentUser(u);
          setAuthedBackend(true);
          setOfflineBypass(false);
          setActiveTool(u.role === "data_entry" ? "tool2" : "overview");
        }}
        onOfflineExplore={() => {
          setOfflineBypass(true);
          setCurrentUser(DEMO_USERS[0]);
        }}
      />
    );
  }

  // Step-by-step completion indicators (structured calm progress dots)
  const approvedScenarios = store.state.scenarios.filter(
    (s) => s.status === "Approved" || s.status === "In Progress" || s.status === "Completed"
  ).length;
  const approvedActs = store.state.activities.filter((a) =>
    ["approved", "fa_approved", "verified"].includes(a.status)
  ).length;

  const workflowSteps: Array<{
    key: ToolKey;
    stepNum: number;
    label: string;
    hint: string;
    status: "done" | "part" | "idle";
  }> = (
    [
      {
        key: "tool1" as ToolKey,
        stepNum: 1,
        label: "Plan Activities",
        hint: `${store.state.activities.length} added`,
        status: (store.state.activities.length > 0 ? "done" : "idle") as "done" | "part" | "idle",
      },
      {
        key: "tool2" as ToolKey,
        stepNum: 2,
        label: "Enter Bills",
        hint: store.state.eventMeta.referenceFrozen ? "Baseline locked" : "Readings & proofs",
        status: (store.state.eventMeta.referenceFrozen ? "done" : "part") as "done" | "part" | "idle",
      },
      {
        key: "tool3" as ToolKey,
        stepNum: 3,
        label: "Cut Emissions",
        hint: `${approvedScenarios} active action(s)`,
        status: (approvedScenarios >= 2 ? "done" : approvedScenarios > 0 ? "part" : "idle") as "done" | "part" | "idle",
      },
      {
        key: "tool4" as ToolKey,
        stepNum: 4,
        label: "Suppliers",
        hint: "Bids & actuals",
        status: "part" as "done" | "part" | "idle",
      },
      {
        key: "tool5" as ToolKey,
        stepNum: 5,
        label: "Verify & Reports",
        hint: `${approvedActs} approved · PDF`,
        status: (approvedActs > 0 ? "part" : "idle") as "done" | "part" | "idle",
      },
    ]
  ).filter((s) => allowedKeys.includes(s.key));

  const pageTitleMap: Record<ToolKey, { kicker: string; title: string }> = {
    overview: { kicker: "Home", title: "Amdavad 2030 Carbon Overview" },
    tool1: { kicker: "Step 1 of 5", title: "Plan Activities & Assign Owners" },
    tool2: { kicker: "Step 2 of 5", title: "Enter Bills, Readings & Proofs" },
    tool3: { kicker: "Step 3 of 5", title: "Plan Emission Reductions" },
    tool4: { kicker: "Step 4 of 5", title: "Suppliers & Circular Reuse" },
    tool5: { kicker: "Step 5 of 5", title: "Verification & Final Reports" },
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-ew-grid">
      {/* Calm, sticky 252px sidebar enterprise architecture */}
      <aside className="lg:w-[252px] lg:sticky lg:top-0 lg:h-screen bg-white border-b lg:border-b-0 lg:border-r border-[#DCE9E0] flex flex-col shrink-0 no-print overflow-y-auto px-3 py-4">
        {/* Brand */}
        <div className="px-2 pb-4 border-b border-[#DCE9E0]">
          <img
            src="/images/ew-logo-transparent.webp"
            alt="EnviroWealth"
            className="h-8 w-auto object-contain object-left"
          />
          <div className="text-[10px] font-heading font-bold text-[#526B63] tracking-[0.12em] uppercase mt-1.5">
            Amdavad 2030 · Carbon OS
          </div>
        </div>

        {/* Clean `who` identity block (carbon compliance style) */}
        <div className="px-2 py-3 border-b border-[#DCE9E0] space-y-0.5">
          <div className="text-[13px] font-bold text-[#0F3D2E] leading-snug">{currentUser.name}</div>
          <div className="text-[11px] text-[#526B63]">{currentUser.roleLabel}</div>
          <div className="text-[10.5px] text-[#526B63]">
            {currentUser.assignedFaNos.length > 0
              ? `Access: FA ${currentUser.assignedFaNos.map((n) => String(n).padStart(2, "0")).join(", ")}`
              : "Access: All 40 Functional Areas"}
          </div>
          {!authedBackend && (
            <select
              value={currentUser.id}
              onChange={(e) => {
                const u = DEMO_USERS.find((x) => x.id === e.target.value);
                if (u) setCurrentUser(u);
              }}
              className="mt-2 w-full text-[11px] font-semibold rounded-lg border border-[#DCE9E0] bg-[#F8FBF6] px-2 py-1.5 text-[#0F3D2E]"
            >
              {DEMO_USERS.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.roleLabel} — {u.name.split(" (")[0]}
                </option>
              ))}
            </select>
          )}
          <div className="pt-1.5">
            <button
              onClick={async () => {
                if (authedBackend) {
                  await api.logout();
                  setAuthedBackend(false);
                }
                setOfflineBypass(false);
                setCurrentUser(DEMO_USERS[0]);
              }}
              className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#22A652] hover:text-rose-700"
            >
              <LogOut className="w-3 h-3" /> {authedBackend ? "Sign out" : "Back to Sign in"}
            </button>
          </div>
        </div>

        {/* Grouped Step-by-Step Navigation */}
        <nav className="flex-1 py-2 space-y-1">
          {allowedKeys.includes("overview") && (
            <>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#526B63] px-2 pt-2 pb-1">
                Overview
              </div>
              <button
                onClick={() => setActiveTool("overview")}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-[13px] transition-colors ${
                  activeTool === "overview"
                    ? "bg-[#D9F0DC]/65 text-[#0F3D2E] font-semibold"
                    : "text-[#102A2A] hover:bg-[#F8FBF6]"
                }`}
              >
                <LayoutDashboard className="w-4 h-4 text-[#22A652] shrink-0" />
                <span>Executive Dashboard</span>
              </button>
            </>
          )}

          <div className="text-[10px] font-bold uppercase tracking-wider text-[#526B63] px-2 pt-3 pb-1">
            Workflow
          </div>
          {workflowSteps.map((s) => {
            const active = activeTool === s.key;
            return (
              <button
                key={s.key}
                onClick={() => setActiveTool(s.key)}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors ${
                  active
                    ? "bg-[#D9F0DC]/65 text-[#0F3D2E] font-semibold"
                    : "text-[#102A2A] hover:bg-[#F8FBF6]"
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-[10px] font-bold border ${
                    s.status === "done"
                      ? "bg-[#22A652] border-[#22A652] text-white"
                      : s.status === "part"
                      ? "border-[#22A652] text-[#0F3D2E] bg-white"
                      : "border-[#DCE9E0] text-[#526B63] bg-white"
                  }`}
                >
                  {s.status === "done" ? <Check className="w-3 h-3" /> : s.stepNum}
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] leading-tight truncate">{s.label}</div>
                  <div className="text-[10px] text-[#526B63] truncate">{s.hint}</div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Minimal Footer */}
        <div className="pt-3 border-t border-[#DCE9E0] space-y-1.5">
          {currentUser.role !== "data_entry" && (
            <button
              type="button"
              onClick={() => setAdvancedMode((v) => !v)}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[11.5px] font-semibold border transition-colors ${
                advancedMode
                  ? "bg-[#0F3D2E] text-white border-[#0F3D2E]"
                  : "bg-[#F8FBF6] text-[#0F3D2E] border-[#DCE9E0] hover:border-[#22A652]"
              }`}
              title="Toggle reference sheets, Excel matrix, GHG codes, CSV dry-run and advanced Chapter 9 fields"
            >
              <span>{advancedMode ? "View: Advanced / Full" : "View: Simple Mode"}</span>
              <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${advancedMode ? "bg-white/20" : "bg-[#D9F0DC] text-[#0F3D2E]"}`}>
                {advancedMode ? "ON" : "OFF"}
              </span>
            </button>
          )}
          {authedBackend && currentUser.role === "admin" && (
            <button
              onClick={() => setShowUsersModal(true)}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold text-[#0F3D2E] hover:bg-[#F8FBF6]"
            >
              <Users className="w-3.5 h-3.5 text-[#22A652]" /> Manage Users
            </button>
          )}
          <button
            onClick={() => setShowWalkthrough(true)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold text-[#0F3D2E] hover:bg-[#F8FBF6]"
          >
            <Compass className="w-3.5 h-3.5 text-[#22A652]" /> Guided Walkthrough
          </button>
          <button
            onClick={store.exportJson}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-[#526B63] hover:text-[#0F3D2E] hover:bg-[#F8FBF6]"
          >
            <Download className="w-3.5 h-3.5" /> Export Snapshot
          </button>
          {!authedBackend && (
            <button
              onClick={() => {
                if (window.confirm("Reset local preview data back to initial seeded state?")) {
                  store.resetDemo();
                }
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-[#526B63] hover:text-rose-700"
            >
              <RotateCcw className="w-3 h-3" /> Reset Preview Data
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0">
        {/* Clean slim top bar for orientation */}
        <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-[#DCE9E0] px-5 lg:px-7 py-2.5 flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-heading font-bold uppercase tracking-wider text-[#22A652]">
              {pageTitleMap[activeTool].kicker}
            </span>
            <span className="text-[#DCE9E0]">/</span>
            <span className="text-sm font-heading font-bold text-[#0F3D2E] truncate">
              {pageTitleMap[activeTool].title}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#526B63]">
              <span className={`w-1.5 h-1.5 rounded-full ${authedBackend ? "bg-[#22A652]" : "bg-amber-500"}`} />
              {authedBackend ? "SQLite Live" : "Offline Preview"}
            </span>
            <SyntheticPill />
          </div>
        </header>

        <div className="p-4 sm:p-6 lg:p-7 max-w-[1380px] mx-auto space-y-4">
          {store.syncError && (
            <div className="ew-card p-3 bg-rose-50 border-rose-300 flex items-center justify-between gap-3 text-xs text-rose-800">
              <span><strong>Backend Error:</strong> {store.syncError}</span>
              <button onClick={store.clearSyncError} className="font-semibold underline">Dismiss</button>
            </div>
          )}

          {activeTool === "overview" && (
            <OverviewView
              state={store.state}
              currentUser={currentUser}
              onNavigate={setActiveTool}
              allowedKeys={allowedKeys}
            />
          )}

          {activeTool === "tool1" && (
            <Tool1Hub
              state={store.state}
              currentUser={currentUser}
              advancedMode={advancedMode}
              onToggleAdvanced={() => setAdvancedMode((v) => !v)}
              onUpsertActivity={(rec, isNew) => store.upsertActivity(rec, currentUser.name, isNew)}
              onDeleteActivity={(id) => store.deleteActivity(id, currentUser.name)}
              onAddEvidence={(actId, ev, file) => store.addEvidence(actId, ev, currentUser.name, file)}
              onRemoveEvidence={(actId, evId) => store.removeEvidence(actId, evId, currentUser.name)}
              onUpdateMonitoringPlan={(actId, plan, note) =>
                store.updateMonitoringPlan(actId, plan, currentUser.name, note)
              }
              onUpdateCategoryChecklist={(iocId, item) =>
                store.updateCategoryChecklist(iocId, item, currentUser.name)
              }
              onSetRegisterDecision={(id, dec, owner, note, ev) =>
                store.setRegisterDecision(id, dec, owner, note, ev, currentUser.name)
              }
              onUpdateEventMeta={(meta) => store.updateEventMeta(meta, currentUser.name)}
              onRefreshState={() => void store.refreshFromBackend()}
            />
          )}

          {activeTool === "tool2" && (
            <Tool2Ledger
              state={store.state}
              currentUser={currentUser}
              advancedMode={advancedMode}
              onToggleAdvanced={() => setAdvancedMode((v) => !v)}
              onFreezeReference={() => store.freezeReference(currentUser.name)}
              onRefreshState={() => void store.refreshFromBackend()}
            />
          )}

          {activeTool === "tool3" && (
            <Tool3Reductions
              state={store.state}
              currentUser={currentUser}
              onAddScenario={(scn) => store.addScenario(scn, currentUser.name)}
              onRefreshState={() => void store.refreshFromBackend()}
            />
          )}

          {activeTool === "tool4" && (
            <Tool4Procurement
              state={store.state}
              currentUser={currentUser}
              onUpsertActivity={(rec, isNew) => store.upsertActivity(rec, currentUser.name, isNew)}
              onUpdateStatus={(id, status, note) =>
                store.updateActivityStatus(id, status, note, currentUser.name)
              }
            />
          )}

          {activeTool === "tool5" && (
            <Tool5AuditVault
              state={store.state}
              currentUser={currentUser}
              onUpdateStatus={(id, status, note) =>
                store.updateActivityStatus(id, status, note, currentUser.name)
              }
              onExportJson={store.exportJson}
            />
          )}
        </div>
      </main>

      {showUsersModal && <AdminUsersModal onClose={() => setShowUsersModal(false)} />}
      {showWalkthrough && (
        <DemoWalkthroughDrawer
          onJump={(tool) => setActiveTool(tool)}
          onClose={() => setShowWalkthrough(false)}
        />
      )}
    </div>
  );
}
