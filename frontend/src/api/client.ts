import {
  ActivityRecord,
  AppState,
  BoundaryDecision,
  CategoryChecklistItem,
  DemoUser,
  EvidenceItem,
  ReductionScenario,
  Tool1MeteringRecord,
  Tool1SourceRecord,
  Tool1StreamRecord,
} from "../types";

const TOKEN_KEY = "ew_cwg_bearer_token";

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (!(init.body instanceof FormData) && !headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      detail = data.detail || detail;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export interface DashboardSummary {
  sourceMode?: "snapshot" | "live_working";
  runStage?: string;
  runPolicy?: string;
  frozenRunPolicy?: string;
  liveCoveragePct?: number;
  liveCountableTotal?: number;
  engineVersion: string;
  referenceFrozen: boolean;
  frozenRunId: string | null;
  selectedRunId: string | null;
  totalActivities: number;
  countableTotal: number;
  approvedCount: number;
  linkedFactorCount: number;
  gapCount: number;
  refTotalKg: number;
  refScopeKg: Record<string, number>;
  actualReadyCount: number;
  actualAwaitingCount: number;
  actualCoveragePct: number;
  comparableRefKg: number;
  comparableActualKg: number;
  comparableVarianceKg: number;
  comparableVariancePct: number | null;
  topHotspots: Array<{
    id: string;
    faNo: number;
    activityName: string;
    scope: string;
    unit: string;
    referenceQty: number;
    actualQty: number | null;
    factor: number;
    factorId: string;
    sharePct: number;
    refKg: number;
  }>;
}

export interface AdminUserRow extends DemoUser {
  isActive: boolean;
  designation: string;
}

export interface EmissionFactorRow {
  id: string;
  stream: string;
  unit: string;
  value: number;
  source: string;
  geo: string;
  status: string;
  version?: number;
  updatedBy?: string;
}

export interface Tool3Config {
  baselineGamesT: number;
  creditPriceInr: number;
  venueReusePct: number;
  ebusFleetPct: number;
  reGridPct: number;
  transitPct: number;
  plantForwardPct: number;
  hiredOverlayPct: number;
  version?: number;
}

export interface ProcurementBid {
  id: string;
  packageName: string;
  vendor: string;
  codeSigned: boolean;
  priceScore: number;
  qualityScore: number;
  sustainScore: number;
  localPct: number;
  updatedBy?: string;
}

export interface AssetReuseItem {
  id: string;
  asset: string;
  mode: string;
  qtyPct: number;
  target: string;
  owner: string;
}

export interface CreditRegistryItem {
  id: string;
  entryType: "credit_retirement" | "nature_legacy" | "green_credit_csr";
  standard: string;
  projectName: string;
  projectId: string;
  volumeTco2e: number;
  vintage: string;
  serialRange: string;
  retirementDate: string;
  correspondingAdjustment: string;
  status: string;
}

export const api = {
  health: () => apiFetch<{ status: string }>("/health"),
  directory: () => apiFetch<{ users: DemoUser[] }>("/v1/auth/directory"),
  login: async (email: string, password: string) => {
    const res = await apiFetch<{ token: string; user: DemoUser }>("/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.token);
    return res;
  },
  logout: async () => {
    try {
      await apiFetch("/v1/auth/logout", { method: "POST" });
    } finally {
      setStoredToken(null);
    }
  },
  me: () => apiFetch<{ user: DemoUser }>("/v1/auth/me"),
  getState: () => apiFetch<AppState & { eventMetaVersion?: number }>("/v1/state"),
  createActivity: (record: ActivityRecord) =>
    apiFetch<ActivityRecord>("/v1/activities", {
      method: "POST",
      body: JSON.stringify({ record }),
    }),
  updateActivity: (id: string, record: ActivityRecord, expectedVersion?: number) =>
    apiFetch<ActivityRecord>(`/v1/activities/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ record, expectedVersion }),
    }),
  deleteActivity: (id: string) =>
    apiFetch<{ ok: boolean }>(`/v1/activities/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  changeStatus: (id: string, status: ActivityRecord["status"], reviewNote: string) =>
    apiFetch<ActivityRecord>(`/v1/activities/${encodeURIComponent(id)}/status`, {
      method: "POST",
      body: JSON.stringify({ status, reviewNote }),
    }),
  uploadEvidence: (activityId: string, label: string, evType: string, referenceNo: string, file?: File) => {
    const fd = new FormData();
    fd.append("label", label);
    fd.append("ev_type", evType);
    fd.append("reference_no", referenceNo);
    if (file) fd.append("file", file);
    return apiFetch<EvidenceItem>(`/v1/activities/${encodeURIComponent(activityId)}/evidence`, {
      method: "POST",
      body: fd,
    });
  },
  deleteEvidence: (activityId: string, evidenceId: string) =>
    apiFetch<{ ok: boolean }>(
      `/v1/activities/${encodeURIComponent(activityId)}/evidence/${encodeURIComponent(evidenceId)}`,
      { method: "DELETE" }
    ),
  upsertRegisterDecision: (
    rowId: string,
    faNo: number,
    boundaryDecision: BoundaryDecision,
    ownerName: string,
    note: string,
    evidenceRef: string
  ) =>
    apiFetch(`/v1/register-decisions/${encodeURIComponent(rowId)}`, {
      method: "PUT",
      body: JSON.stringify({ faNo, boundaryDecision, ownerName, note, evidenceRef }),
    }),
  upsertChecklist: (iocCategoryId: string, item: CategoryChecklistItem) =>
    apiFetch(`/v1/checklist/${encodeURIComponent(iocCategoryId)}`, {
      method: "PUT",
      body: JSON.stringify(item),
    }),
  freezeReference: () =>
    apiFetch<{ eventMeta: AppState["eventMeta"] }>("/v1/reference/freeze", { method: "POST" }),
  updateEventMeta: (eventMeta: AppState["eventMeta"]) =>
    apiFetch<{ eventMeta: AppState["eventMeta"] }>("/v1/event-meta", {
      method: "PUT",
      body: JSON.stringify(eventMeta),
    }),
  addScenario: (scn: ReductionScenario) =>
    apiFetch<ReductionScenario>("/v1/scenarios", {
      method: "POST",
      body: JSON.stringify(scn),
    }),
  updateScenarioStatus: (id: string, status: ReductionScenario["status"]) =>
    apiFetch<ReductionScenario>(`/v1/scenarios/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  deleteScenario: (id: string) =>
    apiFetch<{ ok: boolean }>(`/v1/scenarios/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  listTool2Runs: () =>
    apiFetch<{
      runs: Array<{
        id: string;
        stage: string;
        scope2Method: string;
        reTariffPct: number;
        engineVersion: string;
        totalKg: number;
        bufferPct: number;
        bufferKg: number;
        scopeTotals: Record<string, number>;
        dqSummary: Record<string, number>;
        createdBy: string;
        createdAt: string;
        lineCount: number;
      }>;
    }>("/v1/tool2/runs"),
  getFactorRegistry: () =>
    apiFetch<{
      engineVersion: string;
      gases: Array<{ gas: string; name: string; status: string; gwpDemo: number }>;
      factors: Array<{ id: string; stream: string; unit: string; value: number; source: string; geo: string; status: string }>;
    }>("/v1/tool2/factor-registry"),
  getTool2RunDetail: (runId: string) =>
    apiFetch<{
      id: string;
      stage: string;
      scope2Method: string;
      engineVersion: string;
      totalKg: number;
      bufferPct: number;
      bufferKg: number;
      createdBy: string;
      createdAt: string;
      results: Array<{
        id: string;
        faNo: number;
        activityName: string;
        scope: string;
        qty?: number;
        unit?: string;
        factor?: number;
        sharePct?: number;
        status: string;
        kgCO2e: number | null;
      }>;
    }>(`/v1/tool2/runs/${encodeURIComponent(runId)}`),
  createTool2Run: (
    stage: string,
    scope2Method: "location" | "market",
    reTariffPct: number,
    runPolicy: "working_draft" | "submitted_only" | "approved_only" = "working_draft"
  ) =>
    apiFetch<{
      id: string;
      stage: string;
      runPolicy: string;
      totalKg: number;
      bufferKg: number;
      gapCount: number;
      coveragePct: number;
      createdAt: string;
    }>("/v1/tool2/runs", {
      method: "POST",
      body: JSON.stringify({ stage, scope2Method, reTariffPct, runPolicy }),
    }),
  getDashboardSummary: (runId?: string) =>
    apiFetch<DashboardSummary>(
      runId ? `/v1/tool2/dashboard-summary?run_id=${encodeURIComponent(runId)}` : "/v1/tool2/dashboard-summary"
    ),
  commitTool2Csv: (csvText: string, field: "actualQty" | "referenceQty") =>
    apiFetch<{
      committed: Array<{ line: number; id: string; qty: number; unit: string }>;
      rejected: Array<{ line: number; id?: string; reason: string }>;
    }>("/v1/tool2/csv-commit", {
      method: "POST",
      body: JSON.stringify({ csvText, field }),
    }),
  getTool3Config: () => apiFetch<Tool3Config>("/v1/tool3/config"),
  saveTool3Config: (cfg: Tool3Config) =>
    apiFetch<Tool3Config>("/v1/tool3/config", {
      method: "PUT",
      body: JSON.stringify(cfg),
    }),
  applyInterventionAtomic: (payload: {
    activityId: string;
    reductionPct: number;
    dueDate?: string;
    title?: string;
    baselineRunId?: string | null;
  }) =>
    apiFetch<{
      scenario: ReductionScenario;
      activityId: string;
      revisedQty: number;
      revisedRun: { id: string; totalKg: number; stage: string };
    }>("/v1/tool3/apply-intervention", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listBids: () => apiFetch<{ bids: ProcurementBid[] }>("/v1/tool4/bids"),
  createBid: (bid: Omit<ProcurementBid, "id">) =>
    apiFetch<ProcurementBid>("/v1/tool4/bids", {
      method: "POST",
      body: JSON.stringify(bid),
    }),
  updateBid: (id: string, bid: ProcurementBid) =>
    apiFetch<ProcurementBid>(`/v1/tool4/bids/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(bid),
    }),
  deleteBid: (id: string) =>
    apiFetch<{ ok: boolean }>(`/v1/tool4/bids/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  listAssets: () => apiFetch<{ assets: AssetReuseItem[] }>("/v1/tool4/assets"),
  updateAsset: (id: string, asset: AssetReuseItem) =>
    apiFetch<AssetReuseItem>(`/v1/tool4/assets/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(asset),
    }),
  listRegistry: () => apiFetch<{ entries: CreditRegistryItem[] }>("/v1/tool5/registry"),
  createRegistryEntry: (entry: Omit<CreditRegistryItem, "id">) =>
    apiFetch<CreditRegistryItem>("/v1/tool5/registry", {
      method: "POST",
      body: JSON.stringify(entry),
    }),
  deleteRegistryEntry: (id: string) =>
    apiFetch<{ ok: boolean }>(`/v1/tool5/registry/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  exportReport: async (kind: "ioc" | "gri" | "scorecard" | "csv", format: "md" | "pdf" = "md", runId?: string) => {
    const token = getStoredToken();
    const headers = new Headers();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const params = new URLSearchParams();
    if (kind !== "csv") params.set("format", format);
    if (runId) params.set("run_id", runId);
    const qs = params.toString() ? `?${params.toString()}` : "";
    const res = await fetch(`/v1/tool5/export/${kind}${qs}`, {
      method: "GET",
      headers,
      credentials: "include",
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const d = await res.json();
        detail = d.detail || detail;
      } catch {
        // ignore
      }
      throw new Error(detail);
    }
    const blob = await res.blob();
    const sha256 = res.headers.get("X-Content-SHA256") || "";
    const cd = res.headers.get("Content-Disposition") || "";
    const match = cd.match(/filename="([^"]+)"/);
    const ext = kind === "csv" ? "csv" : format;
    const filename = match ? match[1] : `amdavad-2030-${kind}.${ext}`;
    return { blob, sha256, filename };
  },
  listAdminUsers: () => apiFetch<{ users: AdminUserRow[] }>("/v1/auth/users"),
  createAdminUser: (payload: {
    email: string;
    name: string;
    password: string;
    designation: string;
    role: string;
    assignedFaNos: number[];
  }) =>
    apiFetch<AdminUserRow>("/v1/auth/users", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  toggleUserActive: (userId: string, isActive: boolean) =>
    apiFetch<{ id: string; isActive: boolean }>(`/v1/auth/users/${encodeURIComponent(userId)}/active`, {
      method: "PATCH",
      body: JSON.stringify({ isActive }),
    }),
  resetUserPassword: (userId: string, newPassword: string) =>
    apiFetch<{ ok: boolean }>(`/v1/auth/users/${encodeURIComponent(userId)}/reset-password`, {
      method: "POST",
      body: JSON.stringify({ newPassword }),
    }),
  createFactor: (factor: Omit<EmissionFactorRow, "version" | "updatedBy">) =>
    apiFetch<EmissionFactorRow>("/v1/tool2/factors", {
      method: "POST",
      body: JSON.stringify(factor),
    }),
  deleteFactor: (factorId: string) =>
    apiFetch<{ ok: boolean }>(`/v1/tool2/factors/${encodeURIComponent(factorId)}`, {
      method: "DELETE",
    }),
  getFaRegisterSummary: (faNo: number) =>
    apiFetch<{
      faNo: number;
      faName: string;
      totalRows: number;
      bookedCount: number;
      sharedCount: number;
      highCount: number;
      mediumCount: number;
      lowCount: number;
    }>(`/v1/register/fa/${faNo}/summary`),
  generateFaPlanFromRegister: (faNo: number, includeShared = false, onlyHighMedium = false) =>
    apiFetch<{
      faNo: number;
      createdCount: number;
      skippedCount: number;
      createdIds: string[];
    }>(`/v1/register/fa/${faNo}/generate-plan`, {
      method: "POST",
      body: JSON.stringify({ includeShared, onlyHighMedium }),
    }),
  markFaNonEmitting: (faNo: number, justification: string) =>
    apiFetch<{ faNo: number; updatedCount: number; justification: string }>(
      `/v1/register/fa/${faNo}/mark-non-emitting`,
      { method: "POST", body: JSON.stringify({ justification }) }
    ),
  getActivityHierarchy: (activityId: string) =>
    apiFetch<{
      activityId: string;
      faNo: number;
      defaultApproverName: string;
      defaultApproverEmail: string;
      emissionSources: Tool1SourceRecord[];
    }>(`/v1/tool1/activities/${encodeURIComponent(activityId)}/hierarchy`),
  addEmissionSource: (
    activityId: string,
    payload: {
      name: string;
      equipmentType?: string;
      ownershipMode?: "purchased" | "rented";
      assetLifeDays?: number | null;
      eventUsedDays?: number | null;
      location?: string;
    }
  ) =>
    apiFetch<Tool1SourceRecord>(`/v1/tool1/activities/${encodeURIComponent(activityId)}/sources`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteEmissionSource: (sourceId: string) =>
    apiFetch<{ ok: boolean }>(`/v1/tool1/sources/${encodeURIComponent(sourceId)}`, { method: "DELETE" }),
  addSourceStream: (
    sourceId: string,
    payload: {
      name: string;
      streamType?: string;
      unit?: string;
      factorId?: string;
      isBiogenic?: boolean;
      isLargeHydro?: boolean;
      reCertType?: string;
      reCertRef?: string;
      ownershipMode?: "purchased" | "rented";
      allocationPct?: number;
    }
  ) =>
    apiFetch<Tool1StreamRecord>(`/v1/tool1/sources/${encodeURIComponent(sourceId)}/streams`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteSourceStream: (streamId: string) =>
    apiFetch<{ ok: boolean }>(`/v1/tool1/streams/${encodeURIComponent(streamId)}`, { method: "DELETE" }),
  addMeteringAndProvision: (
    streamId: string,
    payload: {
      method: string;
      frequency?: string;
      meterId?: string;
      dataTemplate?: string;
      dataEntryType: "internal_coordinator" | "external_supplier";
      dataEntryName: string;
      dataEntryEmail: string;
      approverName?: string;
      approverEmail?: string;
      autoProvisionLogin?: boolean;
    }
  ) =>
    apiFetch<{
      metering: Tool1MeteringRecord;
      provisionedLogin: {
        created: boolean;
        email: string;
        temporaryPassword: string | null;
        role: string;
      } | null;
    }>(`/v1/tool1/streams/${encodeURIComponent(streamId)}/metering`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  unlockActivity: (id: string, reason: string) =>
    apiFetch<ActivityRecord>(`/v1/activities/${encodeURIComponent(id)}/unlock`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  getStageComparison: () =>
    apiFetch<{
      countableTotal: number;
      stages: Record<
        string,
        {
          totalKg: number;
          biogenicKg: number;
          readyCount: number;
          missingCount: number;
          blockedSpendCount: number;
          dqCounts: Record<string, number>;
        }
      >;
    }>("/v1/tool2/stage-comparison"),
  getTool3LiveBaseline: () =>
    apiFetch<{
      venueReuseKg: number;
      fleetKg: number;
      electricityKg: number;
      spectatorTransitKg: number;
      cateringKg: number;
      overlayKg: number;
      totalRefKg: number;
    }>("/v1/tool3/live-baseline"),
  getVerifierQueue: () =>
    apiFetch<{
      role: string;
      queuePolicy: string;
      count: number;
      records: Array<{
        id: string;
        faNo: number;
        scope: string;
        status: string;
        isLocked: boolean;
        activityName: string;
        ownerName: string;
        dataEntryEmail: string;
        faApprovedBy: string;
        verifiedBy: string;
        reviewNote: string;
      }>;
    }>("/v1/tool5/verifier-queue"),
};
