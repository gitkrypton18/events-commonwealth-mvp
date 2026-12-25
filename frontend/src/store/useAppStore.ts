import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";
import { INITIAL_APP_STATE } from "../data/demoSeed";
import {
  ActivityRecord,
  AppState,
  BoundaryDecision,
  CategoryChecklistItem,
  EvidenceItem,
  MonitoringPlan,
  ReductionScenario,
} from "../types";

const STORAGE_KEY = "ew_amdavad2030_mvp_v3";

function loadInitial(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_APP_STATE;
    const parsed = JSON.parse(raw) as AppState;
    if (!parsed.activities || !parsed.eventMeta) return INITIAL_APP_STATE;
    return parsed;
  } catch {
    return INITIAL_APP_STATE;
  }
}

export function useAppStore(authedBackend: boolean) {
  const [state, setState] = useState<AppState>(loadInitial);
  const [syncError, setSyncError] = useState<string>("");

  const clearSyncError = useCallback(() => setSyncError(""), []);

  // Save to localStorage only when in offline demo mode
  useEffect(() => {
    if (authedBackend) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state, authedBackend]);

  const refreshFromBackend = useCallback(async () => {
    try {
      const serverState = await api.getState();
      setState({
        eventMeta: serverState.eventMeta || INITIAL_APP_STATE.eventMeta,
        activities: serverState.activities || [],
        scenarios: serverState.scenarios || [],
        registerDecisions: serverState.registerDecisions || {},
        categoryChecklist: serverState.categoryChecklist || {},
        auditLog: serverState.auditLog || [],
      });
      setSyncError("");
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : "Failed to load backend state");
    }
  }, []);

  // Automatically pull server-scoped state when signed in
  useEffect(() => {
    if (authedBackend) {
      void refreshFromBackend();
    } else {
      setState(loadInitial());
    }
  }, [authedBackend, refreshFromBackend]);

  const appendAudit = (
    prev: AppState,
    actor: string,
    action: string,
    target: string,
    detail: string
  ) => [
    {
      id: `AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString().slice(0, 16).replace("T", " "),
      actor,
      action,
      target,
      detail,
    },
    ...prev.auditLog.slice(0, 99),
  ];

  const upsertActivity = useCallback(
    async (record: ActivityRecord, actor: string, isNew: boolean) => {
      if (authedBackend) {
        try {
          if (isNew) {
            await api.createActivity(record);
          } else {
            await api.updateActivity(record.id, record, record.version);
          }
          await refreshFromBackend();
          return;
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : "Save rejected by backend");
          return;
        }
      }
      setState((prev) => {
        const exists = prev.activities.some((a) => a.id === record.id);
        const activities = exists
          ? prev.activities.map((a) => (a.id === record.id ? record : a))
          : [record, ...prev.activities];
        return {
          ...prev,
          activities,
          auditLog: appendAudit(
            prev,
            actor,
            isNew ? "ACTIVITY_CREATED" : "ACTIVITY_UPDATED",
            record.id,
            `${record.activityName} (${record.boundaryDecision}, ${record.scope}, owner: ${record.ownerName})`
          ),
        };
      });
    },
    [authedBackend, refreshFromBackend]
  );

  const updateActivityStatus = useCallback(
    async (id: string, status: ActivityRecord["status"], reviewNote: string, actor: string) => {
      if (authedBackend) {
        try {
          await api.changeStatus(id, status, reviewNote);
          await refreshFromBackend();
          return;
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : "Status change denied by backend");
          return;
        }
      }
      setState((prev) => ({
        ...prev,
        activities: prev.activities.map((a) =>
          a.id === id ? { ...a, status, reviewNote } : a
        ),
        auditLog: appendAudit(
          prev,
          actor,
          `STATUS_${status.toUpperCase()}`,
          id,
          reviewNote || `Marked as ${status}`
        ),
      }));
    },
    [authedBackend, refreshFromBackend]
  );

  const setRegisterDecision = useCallback(
    async (
      rowId: string,
      boundaryDecision: BoundaryDecision,
      ownerName: string,
      note: string,
      evidenceRef: string,
      actor: string
    ) => {
      if (authedBackend) {
        try {
          const faNo = Number(rowId.split("-")[0].replace("FA", "")) || 0;
          await api.upsertRegisterDecision(rowId, faNo, boundaryDecision, ownerName, note, evidenceRef);
          await refreshFromBackend();
          return;
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : "Register decision rejected by backend");
          return;
        }
      }
      setState((prev) => ({
        ...prev,
        registerDecisions: {
          ...prev.registerDecisions,
          [rowId]: {
            boundaryDecision,
            ownerName,
            note,
            evidenceRef,
            updatedAt: new Date().toISOString().slice(0, 10),
          },
        },
        auditLog: appendAudit(
          prev,
          actor,
          "REGISTER_BOUNDARY_SET",
          rowId,
          `Set to ${boundaryDecision} (owner: ${ownerName || "unassigned"})`
        ),
      }));
    },
    [authedBackend, refreshFromBackend]
  );

  const updateEventMeta = useCallback(
    async (meta: AppState["eventMeta"], actor: string) => {
      if (authedBackend) {
        try {
          await api.updateEventMeta(meta);
          await refreshFromBackend();
          return;
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : "Event config update rejected");
          return;
        }
      }
      setState((prev) => ({
        ...prev,
        eventMeta: meta,
        auditLog: appendAudit(
          prev,
          actor,
          "EVENT_BOUNDARY_CONFIG_UPDATED",
          "amdavad-2030",
          `Control=${meta.controlApproach} | Period=${meta.assessmentPeriod}`
        ),
      }));
    },
    [authedBackend, refreshFromBackend]
  );

  const freezeReference = useCallback(
    async (actor: string) => {
      if (authedBackend) {
        try {
          await api.freezeReference();
          await refreshFromBackend();
          return;
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : "Freeze rejected by backend");
          return;
        }
      }
      setState((prev) => ({
        ...prev,
        eventMeta: {
          ...prev.eventMeta,
          referenceFrozen: true,
          referenceFrozenAt: new Date().toISOString().slice(0, 16).replace("T", " "),
          activeStage: "Reference",
        },
        auditLog: appendAudit(
          prev,
          actor,
          "REFERENCE_FROZEN",
          "Event Baseline",
          "Pinned Reference Snapshot — baseline cannot be overwritten; future actuals create new revisions."
        ),
      }));
    },
    [authedBackend, refreshFromBackend]
  );

  const addScenario = useCallback(
    async (scn: ReductionScenario, actor: string) => {
      if (authedBackend) {
        try {
          await api.addScenario(scn);
          await refreshFromBackend();
          return;
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : "Scenario creation rejected by backend");
          return;
        }
      }
      setState((prev) => ({
        ...prev,
        scenarios: [scn, ...prev.scenarios],
        auditLog: appendAudit(
          prev,
          actor,
          "SCENARIO_CREATED",
          scn.id,
          `${scn.title} (−${scn.reductionPct}%, owner: ${scn.owner})`
        ),
      }));
    },
    [authedBackend, refreshFromBackend]
  );

  const deleteActivity = useCallback(
    async (id: string, actor: string) => {
      if (authedBackend) {
        try {
          await api.deleteActivity(id);
          await refreshFromBackend();
          return;
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : "Delete rejected by backend");
          return;
        }
      }
      setState((prev) => ({
        ...prev,
        activities: prev.activities.filter((a) => a.id !== id),
        auditLog: appendAudit(prev, actor, "ACTIVITY_DELETED", id, "Removed draft activity record."),
      }));
    },
    [authedBackend, refreshFromBackend]
  );

  const addEvidence = useCallback(
    async (activityId: string, item: EvidenceItem, actor: string, rawFile?: File) => {
      if (authedBackend) {
        try {
          await api.uploadEvidence(activityId, item.label, item.type, item.referenceNo, rawFile);
          await refreshFromBackend();
          return;
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : "Evidence upload failed");
          return;
        }
      }
      setState((prev) => ({
        ...prev,
        activities: prev.activities.map((a) =>
          a.id === activityId ? { ...a, evidence: [item, ...a.evidence] } : a
        ),
        auditLog: appendAudit(
          prev,
          actor,
          "EVIDENCE_ADDED",
          activityId,
          `Attached ${item.type}: ${item.label} (${item.referenceNo})`
        ),
      }));
    },
    [authedBackend, refreshFromBackend]
  );

  const removeEvidence = useCallback(
    async (activityId: string, evidenceId: string, actor: string) => {
      if (authedBackend) {
        try {
          await api.deleteEvidence(activityId, evidenceId);
          await refreshFromBackend();
          return;
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : "Evidence delete failed");
          return;
        }
      }
      setState((prev) => ({
        ...prev,
        activities: prev.activities.map((a) =>
          a.id === activityId ? { ...a, evidence: a.evidence.filter((e) => e.id !== evidenceId) } : a
        ),
        auditLog: appendAudit(prev, actor, "EVIDENCE_REMOVED", activityId, `Removed evidence ${evidenceId}`),
      }));
    },
    [authedBackend, refreshFromBackend]
  );

  const updateMonitoringPlan = useCallback(
    async (activityId: string, plan: MonitoringPlan, actor: string, note: string) => {
      const today = new Date().toISOString().slice(0, 10);
      if (authedBackend) {
        const cur = state.activities.find((a) => a.id === activityId);
        if (!cur) return;
        const prevHist = cur.monitoringPlan.changeHistory || [
          { date: cur.monitoringPlan.lastUpdated, actor: "Initial Seed", note: cur.monitoringPlan.changeNote },
        ];
        const updated: ActivityRecord = {
          ...cur,
          monitoringPlan: {
            ...plan,
            lastUpdated: today,
            changeNote: note,
            changeHistory: [{ date: today, actor, note }, ...prevHist],
          },
        };
        try {
          await api.updateActivity(activityId, updated, cur.version);
          await refreshFromBackend();
          return;
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : "Monitoring plan save failed");
          return;
        }
      }
      setState((prev) => ({
        ...prev,
        activities: prev.activities.map((a) => {
          if (a.id !== activityId) return a;
          const prevHist = a.monitoringPlan.changeHistory || [
            { date: a.monitoringPlan.lastUpdated, actor: "Initial Seed", note: a.monitoringPlan.changeNote },
          ];
          return {
            ...a,
            monitoringPlan: {
              ...plan,
              lastUpdated: today,
              changeNote: note,
              changeHistory: [{ date: today, actor, note }, ...prevHist],
            },
          };
        }),
        auditLog: appendAudit(prev, actor, "MONITORING_PLAN_UPDATED", activityId, note),
      }));
    },
    [authedBackend, refreshFromBackend, state.activities]
  );

  const updateCategoryChecklist = useCallback(
    async (iocCategoryId: string, item: CategoryChecklistItem, actor: string) => {
      if (authedBackend) {
        try {
          await api.upsertChecklist(iocCategoryId, item);
          await refreshFromBackend();
          return;
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : "Checklist save denied by backend");
          return;
        }
      }
      setState((prev) => ({
        ...prev,
        categoryChecklist: {
          ...(prev.categoryChecklist || {}),
          [iocCategoryId]: item,
        },
        auditLog: appendAudit(
          prev,
          actor,
          "CATEGORY_CHECKLIST_UPDATED",
          `IOC ${iocCategoryId}`,
          `${item.status} · ${item.responsibilitySphere} · Owner: ${item.assignedFaOwner}`
        ),
      }));
    },
    [authedBackend, refreshFromBackend]
  );

  const resetDemo = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    if (authedBackend) {
      void refreshFromBackend();
    } else {
      setState(INITIAL_APP_STATE);
    }
  }, [authedBackend, refreshFromBackend]);

  const exportJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `amdavad-2030-mvp-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [state]);

  return {
    state,
    syncError,
    clearSyncError,
    refreshFromBackend,
    upsertActivity,
    deleteActivity,
    addEvidence,
    removeEvidence,
    updateMonitoringPlan,
    updateCategoryChecklist,
    updateActivityStatus,
    setRegisterDecision,
    updateEventMeta,
    freezeReference,
    addScenario,
    resetDemo,
    exportJson,
  };
}
