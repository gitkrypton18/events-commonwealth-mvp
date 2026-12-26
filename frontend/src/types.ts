export type InclusionState =
  | "include_ocog"
  | "include_shared"
  | "include_associated"
  | "partial"
  | "excluded"
  | "unresolved";

export type BoundaryDecision = "full" | "partial" | "excluded" | "unresolved";

export type ScopeType = "Scope 1" | "Scope 2" | "Scope 3";

export type ApprovalStatus =
  | "draft"
  | "submitted"
  | "tech_reviewed"
  | "fa_approved"
  | "approved"
  | "verified"
  | "returned";

export type ToolKey =
  | "overview"
  | "tool1"
  | "tool2"
  | "tool3"
  | "tool4"
  | "tool5";

export type Tool1Tab =
  | "register"
  | "wizard"
  | "activities"
  | "diagram"
  | "monitoring"
  | "checklist"
  | "taxonomy";

export type UserRole =
  | "admin"
  | "fa_owner"
  | "fa_office"
  | "fa_catering"
  | "fa_accommodation"
  | "partner_multi"
  | "data_entry"
  | "tech_reviewer"
  | "reviewer"
  | "leadership";

export interface DemoUser {
  id: string;
  name: string;
  title: string;
  role: UserRole;
  roleLabel: string;
  assignedFaNos: number[]; // empty = all FAs (admin/reviewer/leadership)
  assignedStreamIds?: string[];
  email: string;
  initials: string;
}

export interface ExcelFA {
  faNo: number;
  name: string;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  sharedCount: number;
  totalRows: number;
  scope1Count: number;
  scope2Count: number;
  scope3Count: number;
}

export interface ExcelCategory {
  code: string;
  scope: string;
  category: string;
  description: string;
  dataToCollect: string;
  unit: string;
  factorSource: string;
}

export interface ExcelRegisterRow {
  id: string;
  faNo: number;
  faName: string;
  scope: string;
  categoryCode: string;
  category: string;
  emissionSource: string;
  rating: string;
  bookedUnderFaNo: number | null;
  bookedUnder: string;
  activityData: string;
  unit: string;
}

export interface IOCCategory {
  id: string;
  sphere: "Preparations & Operations" | "Permanent Infrastructure" | "Associated Activities";
  label: string;
  defaultFa: string;
  typicalInputs: string;
}

export interface MonitoringChangeEntry {
  date: string;
  actor: string;
  note: string;
}

export interface MonitoringPlan {
  responsibleOwner: string;
  trainingStatus: "Not started" | "Scheduled" | "Completed";
  quantificationMethod: string;
  dataTemplate: string;
  dataQualityStage: "Low (Spend proxy)" | "Medium (Activity factor)" | "High (Primary meter/EPD)";
  calibrationSchedule: string;
  qaQcChecks: string;
  lastUpdated: string;
  changeNote: string;
  changeHistory?: MonitoringChangeEntry[];
}

export interface MaterialityScore {
  carbonImpact: number;       // 1-5
  ocogInfluence: number;      // 1-5
  stakeholderInterest: number; // 1-5
}

export interface StageConfig {
  qty?: number | null;
  unit?: string;
  factorId?: string;
  dataQuality?: "High" | "Medium" | "Low";
  spendOverride?: boolean;
  spendOverrideReason?: string;
  fxRateToInr?: number;
  cpiBaseIndex?: number;
  cpiCurrentIndex?: number;
  currency?: string;
}

export interface ScreeningGates {
  inGamesScope: boolean | null;
  generatesEmissions: boolean | null;
  isNonEmitting?: boolean;
  nonEmittingJustification?: string;
}

export interface Chapter9Meta {
  isLargeHydro?: boolean;
  reCertType?: "" | "I-REC" | "REC" | "PPA";
  reCertRef?: string;
  ownershipMode?: "purchased" | "rented";
  assetLifeDays?: number | null;
  eventUsedDays?: number | null;
  eventUses?: number | null;
  totalUses?: number | null;
  isBiogenic?: boolean;
  isVik?: boolean;
  vikActualCostInr?: number | null;
  currency?: string;
  fxRateToInr?: number;
  cpiBaseIndex?: number;
  cpiCurrentIndex?: number;
}

export interface Tool1MeteringRecord {
  id: string;
  sourceStreamId: string;
  activityId: string;
  method: string;
  frequency: string;
  meterId: string;
  dataTemplate: string;
  dataEntryType: "internal_coordinator" | "external_supplier";
  dataEntryName: string;
  dataEntryEmail: string;
  dataEntryUserId: string;
  approverName: string;
  approverEmail: string;
}

export interface Tool1StreamRecord {
  id: string;
  emissionSourceId: string;
  activityId: string;
  name: string;
  streamType: string;
  unit: string;
  factorId: string;
  isBiogenic: boolean;
  isLargeHydro: boolean;
  reCertType: string;
  reCertRef: string;
  ownershipMode: string;
  allocationPct: number;
  stageConfigs: Record<string, StageConfig>;
  meteringMethods: Tool1MeteringRecord[];
}

export interface Tool1SourceRecord {
  id: string;
  activityId: string;
  name: string;
  equipmentType: string;
  ownershipMode: "purchased" | "rented";
  assetLifeDays?: number | null;
  eventUsedDays?: number | null;
  eventUses?: number | null;
  totalUses?: number | null;
  location: string;
  sourceStreams: Tool1StreamRecord[];
}

export interface CategoryChecklistItem {
  iocCategoryId: string;
  status: "Not Started" | "In Scoping" | "Mapped" | "Approved" | "Excluded";
  responsibilitySphere: "OC" | "OCOG" | "Shared" | "Delivery Partner" | "Not Owned";
  assignedFaOwner: string;
  allocationRule: string;
  updatedAt: string;
}

export interface EvidenceItem {
  id: string;
  label: string;
  type: "Permit" | "MoU" | "Meter log" | "Invoice" | "Weighbridge slip" | "Survey" | "Significance note" | "PO";
  referenceNo: string;
  uploadedBy: string;
  uploadedAt: string;
  fileName?: string;
  fileSizeKb?: number;
  fileMime?: string;
  sha256?: string;
  hasBlob?: boolean;
}

export interface WizardAnswers {
  isOcogFunded: boolean;
  isDirectConsequence: boolean;
  hasOcogInfluence: boolean;
  isMaterialEmission: boolean;
  hasHighStakeholderInterest: boolean;
  canEstimateReasonably: boolean;
  isPreElectionPlanned: boolean;
  hasPreElectionApprovalAndFunding: boolean;
}

export interface ActivityRecord {
  id: string;
  faNo: number;
  faName: string;
  activityName: string;
  description: string;
  iocCategoryId: string;
  ghgCategoryCode: string;
  scope: ScopeType;
  responsibilitySphere: "OC" | "OCOG" | "Shared" | "Delivery Partner" | "Not Owned";
  inclusionState: InclusionState;
  boundaryDecision: BoundaryDecision;
  attributionSharePct: number; // 0-100
  allocationBasis: string;
  exclusionReason: string;
  emissionSource: string;
  sourceStream: string;
  measurementMethod: "Meter" | "Invoice" | "Survey" | "Log" | "Weighbridge" | "CSV" | "Manual" | "PO";
  unit: string;
  initialQty?: number | null;
  referenceQty: number;
  revisedQty?: number | null;
  actualQty: number | null;
  factorId?: string;
  demoFactorKgPerUnit: number;
  factorLabel: string;
  dataQuality: "High" | "Medium" | "Low";
  ownerName: string;
  status: ApprovalStatus;
  reviewNote: string;
  evidence: EvidenceItem[];
  monitoringPlan: MonitoringPlan;
  materiality?: MaterialityScore;
  version?: number;
  testEvent2029?: boolean;
  isSharedReference?: boolean;
  bookedUnderFaNo?: number | null;
  bookedUnderFaName?: string;
  sourceExcelId?: string;
  autoMap?: boolean;
  isDraftSuggestion?: boolean;
  suggestionStatus?: string;
  screening?: ScreeningGates;
  wizardAnswers?: WizardAnswers;
  stageConfigs?: Record<string, StageConfig>;
  ch9?: Chapter9Meta;
  isLocked?: boolean;
  dataEntryEmail?: string;
  approverEmail?: string;
  faApprovedBy?: string;
  verifiedBy?: string;
  techReviewedBy?: string;
}

export interface ReductionScenario {
  id: string;
  title: string;
  faNo: number;
  faName: string;
  activityId: string;
  isoType: "Changes in consumption" | "Emission reduction technology" | "Low-carbon substitution";
  baselineKg: number;
  reductionPct: number;
  owner: string;
  dueDate: string;
  status: "Proposed" | "Approved" | "In Progress" | "Completed";
  benchmarkNote: string;
}

export interface EventMeta {
  name: string;
  hostCity: string;
  reportingEntity: string;
  controlApproach: "Operational Control" | "Financial Control" | "Equity Share";
  assessmentPeriod: string;
  gamesDates: string;
  rfpReference: string;
  activeStage: "Initial" | "Reference" | "Revised" | "Actual";
  referenceFrozen: boolean;
  referenceFrozenAt: string | null;
  frozenRunId?: string | null;
  uncertaintyBufferPct: number;
  stakeholderSignoff?: {
    amcConsulted: boolean;
    iimaConsulted: boolean;
    commonwealthSportNotified: boolean;
    seaScreeningComplete: boolean;
    notes?: string;
  };
}

export interface AppState {
  eventMeta: EventMeta;
  activities: ActivityRecord[];
  scenarios: ReductionScenario[];
  categoryChecklist?: Record<string, CategoryChecklistItem>;
  // Per-Excel-register-row override status in Tool 1 Register Explorer
  registerDecisions: Record<
    string,
    {
      boundaryDecision: BoundaryDecision;
      ownerName: string;
      note: string;
      evidenceRef: string;
      updatedAt: string;
    }
  >;
  auditLog: Array<{
    id: string;
    timestamp: string;
    actor: string;
    action: string;
    target: string;
    detail: string;
  }>;
}
