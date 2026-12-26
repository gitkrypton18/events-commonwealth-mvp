import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Database,
  Download,
  Edit3,
  FilePlus2,
  GitBranch,
  Layers,
  Lock,
  Plus,
  Printer,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import excelCategoriesRaw from "../data/excel_categories.json";
import excelFasRaw from "../data/excel_fas.json";
import excelRegisterRaw from "../data/excel_register.json";
import { IOC_CATEGORIES } from "../data/iocCategories";
import {
  ActivityRecord,
  AppState,
  BoundaryDecision,
  CategoryChecklistItem,
  DemoUser,
  EvidenceItem,
  ExcelCategory,
  ExcelFA,
  ExcelRegisterRow,
  InclusionState,
  MonitoringPlan,
  ScopeType,
  Tool1Tab,
  WizardAnswers,
} from "../types";
import { api, getStoredToken } from "../api/client";
import { calcReferenceKg, formatKg, isCountable } from "../utils/calculations";
import { canWriteAny, canWriteFa, isAdmin } from "../utils/permissions";
import { BoundaryBadge, RatingBadge, ScopeBadge, StatusBadge } from "./Badge";
import { ExcelHeatmapView, ExcelMatrixView, ExcelReadmeView } from "./ExcelWorkbookViews";
import { Category29Checklist, InfraTable30Classifier, MaterialityMatrix } from "./Tool1Extras";
import Tool1NestedPanel from "./Tool1NestedPanel";

const EXCEL_FAS = excelFasRaw as ExcelFA[];
const EXCEL_CATS = excelCategoriesRaw as ExcelCategory[];
const EXCEL_REGISTER = excelRegisterRaw as ExcelRegisterRow[];

interface Tool1HubProps {
  state: AppState;
  currentUser: DemoUser;
  onUpsertActivity: (rec: ActivityRecord, isNew: boolean) => void;
  onDeleteActivity: (id: string) => void;
  onAddEvidence: (activityId: string, item: EvidenceItem, rawFile?: File) => void;
  onRemoveEvidence: (activityId: string, evidenceId: string) => void;
  onUpdateMonitoringPlan: (activityId: string, plan: MonitoringPlan, note: string) => void;
  onUpdateCategoryChecklist: (iocCategoryId: string, item: CategoryChecklistItem) => void;
  onSetRegisterDecision: (
    rowId: string,
    decision: BoundaryDecision,
    ownerName: string,
    note: string,
    evidenceRef: string
  ) => void;
  onUpdateEventMeta: (meta: AppState["eventMeta"]) => void;
  onRefreshState?: () => void;
  advancedMode?: boolean;
  onToggleAdvanced?: () => void;
}

const REG_PAGE_SIZE = 50;

export default function Tool1Hub({
  state,
  currentUser,
  onUpsertActivity,
  onDeleteActivity,
  onAddEvidence,
  onRemoveEvidence,
  onUpdateMonitoringPlan,
  onUpdateCategoryChecklist,
  onSetRegisterDecision,
  onUpdateEventMeta,
  onRefreshState,
  advancedMode = false,
  onToggleAdvanced,
}: Tool1HubProps) {
  const [tab, setTab] = useState<Tool1Tab>("activities");
  React.useEffect(() => {
    if (!advancedMode && tab !== "activities") setTab("activities");
  }, [advancedMode, tab]);
  const [excelSubView, setExcelSubView] = useState<"register" | "matrix" | "heatmap" | "readme">("matrix");
  const [only2029DryRun, setOnly2029DryRun] = useState(false);
  const [showEventConfig, setShowEventConfig] = useState(false);
  const [metaDraft, setMetaDraft] = useState(state.eventMeta);

  // Single-Login Partner Tabbed Service Cards (e.g., Catering / Waste / Freight)
  const [partnerServiceFa, setPartnerServiceFa] = useState<number | "all">("all");
  React.useEffect(() => {
    setPartnerServiceFa("all");
    if (currentUser.assignedFaNos.length === 1) {
      setFaFilter(String(currentUser.assignedFaNos[0]));
      setDiagramFaFilter(String(currentUser.assignedFaNos[0]));
      setNewActivity((p) => ({ ...p, faNo: currentUser.assignedFaNos[0], ownerName: currentUser.name }));
    } else {
      setFaFilter("all");
      setDiagramFaFilter("all");
      setNewActivity((p) => ({ ...p, faNo: currentUser.assignedFaNos[0] || 8, ownerName: currentUser.name }));
    }
  }, [currentUser.id]);

  // Register Explorer filters & pagination
  const [faFilter, setFaFilter] = useState<string>(
    currentUser.assignedFaNos.length === 1 ? String(currentUser.assignedFaNos[0]) : "all"
  );
  const [scopeFilter, setScopeFilter] = useState<string>("all");
  const [ratingFilter, setRatingFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [regPage, setRegPage] = useState(1);
  const [editingRegRow, setEditingRegRow] = useState<ExcelRegisterRow | null>(null);
  const [regDecision, setRegDecision] = useState<BoundaryDecision>("full");
  const [regOwner, setRegOwner] = useState("");
  const [regNote, setRegNote] = useState("");
  const [regEvidence, setRegEvidence] = useState("");
  const [regError, setRegError] = useState("");
  const [promotedBanner, setPromotedBanner] = useState("");

  // Activities tab state
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingActivity, setEditingActivity] = useState<ActivityRecord | null>(null);
  const [editError, setEditError] = useState("");
  const [formError, setFormError] = useState("");

  // Evidence quick-add inside detail panel
  const [evLabel, setEvLabel] = useState("");
  const [evType, setEvType] = useState<EvidenceItem["type"]>("Invoice");
  const [evRef, setEvRef] = useState("");
  const [evFileMeta, setEvFileMeta] = useState<{ name: string; sizeKb: number; mime: string } | null>(null);
  const [evRawFile, setEvRawFile] = useState<File | null>(null);

  // Monitoring Plan inline editing
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planDraft, setPlanDraft] = useState<MonitoringPlan | null>(null);
  const [planChangeNote, setPlanChangeNote] = useState("");

  const [newActivity, setNewActivity] = useState<{
    faNo: number;
    activityName: string;
    description: string;
    iocCategoryId: string;
    ghgCategoryCode: string;
    scope: ScopeType;
    boundaryDecision: BoundaryDecision;
    attributionSharePct: number;
    allocationBasis: string;
    exclusionReason: string;
    emissionSource: string;
    sourceStream: string;
    measurementMethod: ActivityRecord["measurementMethod"];
    unit: string;
    referenceQty: number;
    demoFactorKgPerUnit: number;
    ownerName: string;
    evidenceLabel: string;
  }>({
    faNo: currentUser.assignedFaNos[0] || 8,
    activityName: "",
    description: "",
    iocCategoryId: "1.10",
    ghgCategoryCode: "3.1",
    scope: "Scope 3",
    boundaryDecision: "full",
    attributionSharePct: 100,
    allocationBasis: "100% attributable to Amdavad 2030",
    exclusionReason: "",
    emissionSource: "",
    sourceStream: "",
    measurementMethod: "Invoice",
    unit: "kg",
    referenceQty: 100,
    demoFactorKgPerUnit: 1.5,
    ownerName: currentUser.name,
    evidenceLabel: "",
  });

  // 8-Question IOC Boundary Wizard state
  const [wizName, setWizName] = useState("New Venue Overlay / Infrastructure Item");
  const [wizFaNo, setWizFaNo] = useState<number>(currentUser.assignedFaNos[0] || 39);
  const [wizProofRef, setWizProofRef] = useState("");
  const [wizAnswers, setWizAnswers] = useState<WizardAnswers>({
    isOcogFunded: false,
    isDirectConsequence: true,
    hasOcogInfluence: true,
    isMaterialEmission: true,
    hasHighStakeholderInterest: false,
    canEstimateReasonably: true,
    isPreElectionPlanned: false,
    hasPreElectionApprovalAndFunding: false,
  });
  const [wizSavedMsg, setWizSavedMsg] = useState("");

  // Diagram filters
  const [diagramFilter, setDiagramFilter] = useState<"all" | BoundaryDecision>("all");
  const [diagramFaFilter, setDiagramFaFilter] = useState<string>("all");
  const [selectedDiagramNode, setSelectedDiagramNode] = useState<ActivityRecord | null>(null);

  // RBAC-scoped activities
  const rbacActivities = useMemo(() => {
    if (currentUser.assignedFaNos.length === 0) return state.activities;
    return state.activities.filter((a) => currentUser.assignedFaNos.includes(a.faNo));
  }, [state.activities, currentUser]);

  // Partner service tab filtering (when multi-FA partner logs in)
  const visibleActivities = useMemo(() => {
    let base = rbacActivities;
    if (currentUser.assignedFaNos.length > 1 && partnerServiceFa !== "all") {
      base = base.filter((a) => a.faNo === partnerServiceFa);
    }
    if (only2029DryRun) {
      base = base.filter((a) => Boolean(a.testEvent2029));
    }
    return base;
  }, [rbacActivities, currentUser, partnerServiceFa, only2029DryRun]);

  const diagramActivities = useMemo(() => {
    if (diagramFaFilter === "all") return rbacActivities;
    return rbacActivities.filter((a) => a.faNo === Number(diagramFaFilter));
  }, [rbacActivities, diagramFaFilter]);

  const visibleRegisterRows = useMemo(() => {
    return EXCEL_REGISTER.filter((r) => {
      if (currentUser.assignedFaNos.length > 0 && !currentUser.assignedFaNos.includes(r.faNo)) {
        return false;
      }
      if (faFilter !== "all" && r.faNo !== Number(faFilter)) return false;
      if (scopeFilter !== "all" && r.scope !== scopeFilter) return false;
      if (ratingFilter !== "all" && r.rating !== ratingFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          r.emissionSource.toLowerCase().includes(q) ||
          r.faName.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q) ||
          r.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [currentUser, faFilter, scopeFilter, ratingFilter, searchQuery]);

  const totalRegPages = Math.max(1, Math.ceil(visibleRegisterRows.length / REG_PAGE_SIZE));
  const safeRegPage = Math.min(regPage, totalRegPages);
  const pagedRegisterRows = visibleRegisterRows.slice(
    (safeRegPage - 1) * REG_PAGE_SIZE,
    safeRegPage * REG_PAGE_SIZE
  );

  // Completeness stats
  const stats = useMemo(() => {
    const full = rbacActivities.filter((a) => a.boundaryDecision === "full" && !a.isSharedReference).length;
    const partial = rbacActivities.filter((a) => a.boundaryDecision === "partial").length;
    const excluded = rbacActivities.filter((a) => a.boundaryDecision === "excluded").length;
    const unresolved = rbacActivities.filter((a) => a.boundaryDecision === "unresolved").length;
    const withOwner = rbacActivities.filter((a) => a.ownerName.trim().length > 0).length;
    const withProof = rbacActivities.filter((a) => a.evidence.length > 0).length;
    const decided = rbacActivities.filter((a) => a.boundaryDecision !== "unresolved").length;
    const total = rbacActivities.length;
    const readinessPct = total > 0 ? Math.round(((withOwner + withProof + decided) / (total * 3)) * 100) : 0;
    return { full, partial, excluded, unresolved, withOwner, withProof, decided, readinessPct, total };
  }, [rbacActivities]);

  // 8-Question IOC Decision Tree Logic
  const wizardOutcome = useMemo((): {
    classification: string;
    inclusionState: InclusionState;
    boundaryDecision: BoundaryDecision;
    rationale: string;
    color: string;
    branch: string;
  } => {
    const a = wizAnswers;
    if (a.isPreElectionPlanned && a.hasPreElectionApprovalAndFunding) {
      return {
        classification: "EXCLUDE — Pre-Planned City Infrastructure",
        inclusionState: "excluded",
        boundaryDecision: "excluded",
        branch: "Q7=Yes → Q8=Yes → IOC Table 30 Pre-Election Exclusion",
        rationale:
          "Pre-planned urban/transport projects with approved permits, secured funding, and legacy plans prior to host election are excluded so the host city is not penalized for normal urban growth.",
        color: "border-slate-300 bg-slate-50 text-slate-800",
      };
    }
    if (a.isOcogFunded) {
      return {
        classification: "INCLUDE — OC-Owned Activity",
        inclusionState: "include_ocog",
        boundaryDecision: "full",
        branch: "Q1=Yes → Direct OC (Organising Committee) Control (100%)",
        rationale:
          "Directly funded/controlled by the Amdavad 2030 Organising Committee. Enter full lifecycle emissions into the Games inventory.",
        color: "border-[#22A652]/40 bg-[#D9F0DC]/60 text-[#0F3D2E]",
      };
    }
    if (a.isDirectConsequence && a.hasOcogInfluence && (a.isMaterialEmission || a.hasHighStakeholderInterest) && a.canEstimateReasonably) {
      return {
        classification: "INCLUDE — Shared (OC (Organising Committee) + Delivery Partner)",
        inclusionState: "include_shared",
        boundaryDecision: "partial",
        branch: "Q1=No → Q2=Yes → Q3=Yes → Q4/Q5=Yes → Q6=Yes",
        rationale:
          "Direct consequence of the Games with meaningful OC (Organising Committee) influence, materiality/stakeholder interest, and estimable data. Document attribution share (%) and MoU proof.",
        color: "border-amber-300 bg-amber-50 text-amber-900",
      };
    }
    if (a.isDirectConsequence && !a.hasOcogInfluence && (a.isMaterialEmission || a.hasHighStakeholderInterest) && a.canEstimateReasonably) {
      return {
        classification: "INCLUDE — Associated (Not Owned)",
        inclusionState: "include_associated",
        boundaryDecision: "full",
        branch: "Q1=No → Q2=Yes → Q3=No → Q4/Q5=Yes → Q6=Yes",
        rationale:
          "Outside direct OC (Organising Committee) funding/control but a direct, material consequence of the Games (e.g., spectator travel or hotel stays). Track in Sphere 3 Associated Activities.",
        color: "border-sky-300 bg-sky-50 text-sky-900",
      };
    }
    if (a.isDirectConsequence && !a.canEstimateReasonably) {
      return {
        classification: "UNRESOLVED — Data Gap Flagged",
        inclusionState: "unresolved",
        boundaryDecision: "unresolved",
        branch: "Q2=Yes → Q6=No → Unresolved Gap",
        rationale:
          "Direct consequence of the Games but reasonable estimation data is not yet available. Kept visible as an unresolved data gap (never recorded as zero).",
        color: "border-rose-300 bg-rose-50 text-rose-900",
      };
    }
    return {
      classification: "EXCLUDE — Out of Games Boundary",
      inclusionState: "excluded",
      boundaryDecision: "excluded",
      branch: "Q1=No → Materiality / Consequence Not Met",
      rationale:
        "Not funded by the OC (Organising Committee) and fails materiality/direct-consequence criteria. Retain exclusion record and supporting proof in Tool 1 Evidence Locker.",
      color: "border-slate-300 bg-slate-50 text-slate-800",
    };
  }, [wizAnswers]);

  const handleSaveNewActivity = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (!newActivity.ownerName.trim()) {
      setFormError("Rule Enforced: 'No Owner, No Save' — assign a named functional-area owner.");
      return;
    }
    if (!newActivity.activityName.trim() || !newActivity.emissionSource.trim() || !newActivity.sourceStream.trim()) {
      setFormError("Please enter Activity Name, Emission Source, and Source Stream.");
      return;
    }
    // Hard proof gate for Excluded / Partial
    if (
      (newActivity.boundaryDecision === "excluded" || newActivity.boundaryDecision === "partial") &&
      !newActivity.evidenceLabel.trim()
    ) {
      setFormError(
        "Evidence Locker Gate: Attach supporting proof (Permit / MoU / Significance Note) before saving as Excluded or Partial."
      );
      return;
    }
    if (newActivity.boundaryDecision === "excluded" && !newActivity.exclusionReason.trim()) {
      setFormError("ISO 14064-1 Rule: You cannot mark an activity Excluded without a written rationale.");
      return;
    }
    const faObj = EXCEL_FAS.find((f) => f.faNo === newActivity.faNo);
    const id = `ACT-FA${String(newActivity.faNo).padStart(2, "0")}-${Math.floor(100 + Math.random() * 899)}`;
    const today = new Date().toISOString().slice(0, 10);
    const rec: ActivityRecord = {
      id,
      faNo: newActivity.faNo,
      faName: faObj?.name || `FA ${newActivity.faNo}`,
      activityName: newActivity.activityName.trim(),
      description: newActivity.description.trim() || `${newActivity.emissionSource} — ${newActivity.sourceStream}`,
      iocCategoryId: "", // Item 1: Auto-mapped by backend engine to 29 IOC categories
      ghgCategoryCode: "",
      autoMap: true,
      scope: newActivity.scope,
      responsibilitySphere:
        newActivity.boundaryDecision === "excluded"
          ? "Not Owned"
          : newActivity.boundaryDecision === "partial"
          ? "Shared"
          : "OC",
      inclusionState:
        newActivity.boundaryDecision === "excluded"
          ? "excluded"
          : newActivity.boundaryDecision === "unresolved"
          ? "unresolved"
          : newActivity.boundaryDecision === "partial"
          ? "partial"
          : "include_ocog",
      boundaryDecision: newActivity.boundaryDecision,
      attributionSharePct:
        newActivity.boundaryDecision === "excluded" ? 0 : newActivity.attributionSharePct,
      allocationBasis: newActivity.allocationBasis,
      exclusionReason: newActivity.exclusionReason,
      emissionSource: newActivity.emissionSource.trim(),
      sourceStream: newActivity.sourceStream.trim(),
      measurementMethod: newActivity.measurementMethod,
      unit: newActivity.unit,
      referenceQty: Number(newActivity.referenceQty) || 0,
      actualQty: null,
      demoFactorKgPerUnit: Number(newActivity.demoFactorKgPerUnit) || 0,
      factorLabel:
        newActivity.demoFactorKgPerUnit > 0
          ? `SYNTHETIC DEMO · ${newActivity.demoFactorKgPerUnit} kgCO₂e/${newActivity.unit}`
          : "UNRESOLVED · No factor pinned",
      dataQuality: "Medium",
      ownerName: newActivity.ownerName.trim(),
      status: "draft",
      reviewNote: "",
      evidence: newActivity.evidenceLabel.trim()
        ? [
            {
              id: `EV-${Date.now()}`,
              label: newActivity.evidenceLabel.trim(),
              type: newActivity.boundaryDecision === "excluded" ? "Permit" : "MoU",
              referenceNo: `DEMO-REF-${Math.floor(100 + Math.random() * 900)}`,
              uploadedBy: currentUser.name,
              uploadedAt: today,
            },
          ]
        : [],
      monitoringPlan: {
        responsibleOwner: newActivity.ownerName.trim(),
        trainingStatus: "Not started",
        quantificationMethod: `${newActivity.unit} × approved factor × share`,
        dataTemplate: `IOC Cat ${newActivity.iocCategoryId} Template v1`,
        dataQualityStage: "Medium (Activity factor)",
        calibrationSchedule: "Quarterly review",
        qaQcChecks: "Verify source identity & prevent double-counting",
        lastUpdated: today,
        changeNote: "Created via Tool 1 Activities & Sources form",
        changeHistory: [{ date: today, actor: currentUser.name, note: "Initial monitoring plan created" }],
      },
    };
    onUpsertActivity(rec, true);
    setShowAddForm(false);
    setSelectedActivityId(rec.id);
    setNewActivity((p) => ({
      ...p,
      activityName: "",
      description: "",
      emissionSource: "",
      sourceStream: "",
      evidenceLabel: "",
      exclusionReason: "",
    }));
  };

  const handleSaveEditActivity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingActivity) return;
    setEditError("");
    if (!editingActivity.ownerName.trim()) {
      setEditError("No Owner, No Save: assign a named owner.");
      return;
    }
    if (
      (editingActivity.boundaryDecision === "excluded" || editingActivity.boundaryDecision === "partial") &&
      editingActivity.evidence.length === 0
    ) {
      setEditError("Evidence Locker Gate: Attach at least 1 proof item before saving as Excluded or Partial.");
      return;
    }
    if (editingActivity.boundaryDecision === "excluded" && !editingActivity.exclusionReason.trim()) {
      setEditError("Exclusion rationale is required.");
      return;
    }
    // ISO 14064-1 Significance Filter check
    if (
      editingActivity.boundaryDecision === "excluded" &&
      (editingActivity.materiality?.carbonImpact ?? 0) >= 4
    ) {
      if (!editingActivity.exclusionReason.toLowerCase().includes("iso") && editingActivity.exclusionReason.length < 30) {
        setEditError(
          "ISO 14064-1 Significance Gate: Excluding a high-impact source requires detailed written justification (≥ 30 chars)."
        );
        return;
      }
    }
    onUpsertActivity(editingActivity, false);
    setEditingActivity(null);
  };

  const handlePromoteExcelRow = (row: ExcelRegisterRow) => {
    const today = new Date().toISOString().slice(0, 10);
    const id = `ACT-${row.id}`;
    const alreadyExists = state.activities.some((a) => a.id === id);
    if (alreadyExists) {
      setPromotedBanner(`${id} is already in Tool 1 Activities — switched to view it.`);
      setSelectedActivityId(id);
      setTab("activities");
      setTimeout(() => setPromotedBanner(""), 4000);
      return;
    }
    const isShared = row.rating === "Shared";
    const rec: ActivityRecord = {
      id,
      faNo: row.faNo,
      faName: row.faName,
      activityName: `${row.category} (${row.id})`,
      description: row.emissionSource,
      iocCategoryId: row.scope === "Scope 2" ? "1.5" : "1.19",
      ghgCategoryCode: row.categoryCode,
      scope: row.scope as ScopeType,
      responsibilitySphere: isShared ? "Shared" : row.scope === "Scope 3" ? "Delivery Partner" : "OC",
      inclusionState: isShared ? "include_shared" : "unresolved",
      boundaryDecision: isShared ? "excluded" : "unresolved",
      attributionSharePct: isShared ? 0 : 100,
      allocationBasis: isShared
        ? `Shared pointer → Booked under FA ${row.bookedUnderFaNo} (${row.bookedUnder})`
        : "Promoted from Excel Register — confirm allocation & factor",
      exclusionReason: isShared
        ? `Canonical emissions booked under FA ${row.bookedUnderFaNo} (${row.bookedUnder})`
        : "",
      emissionSource: row.emissionSource,
      sourceStream: row.activityData || "Confirm physical stream",
      measurementMethod: "Manual",
      unit: row.unit.split(",")[0]?.trim() || "units",
      referenceQty: 0,
      actualQty: null,
      demoFactorKgPerUnit: 0,
      factorLabel: isShared
        ? `DEDUPED → Booked under FA ${row.bookedUnderFaNo}`
        : "UNRESOLVED · Assign factor in Tool 2",
      dataQuality: "Low",
      ownerName: currentUser.name,
      status: "draft",
      reviewNote: `Promoted from Excel Register row ${row.id} (Rating: ${row.rating})`,
      isSharedReference: isShared,
      bookedUnderFaNo: row.bookedUnderFaNo,
      bookedUnderFaName: row.bookedUnder,
      sourceExcelId: row.id,
      evidence: [],
      materiality: {
        carbonImpact: row.rating === "High" ? 5 : row.rating === "Medium" ? 3 : 2,
        ocogInfluence: row.scope === "Scope 1" ? 5 : row.scope === "Scope 2" ? 4 : 3,
        stakeholderInterest: row.rating === "High" ? 4 : 3,
      },
      monitoringPlan: {
        responsibleOwner: currentUser.name,
        trainingStatus: "Not started",
        quantificationMethod: row.activityData || "TBD",
        dataTemplate: `GHG ${row.categoryCode} Template`,
        dataQualityStage: "Low (Spend proxy)",
        calibrationSchedule: "TBD",
        qaQcChecks: isShared ? `Verify FA ${row.bookedUnderFaNo} owns canonical entry` : "Attach primary evidence before approval",
        lastUpdated: today,
        changeNote: `Promoted from Excel Register ${row.id}`,
        changeHistory: [{ date: today, actor: currentUser.name, note: `Promoted row ${row.id} from Excel Register` }],
      },
    };
    onUpsertActivity(rec, true);
    setSelectedActivityId(rec.id);
    setTab("activities");
    setPromotedBanner(`Promoted ${row.id} into Tool 1 Activities & Boundary Diagram!`);
    setTimeout(() => setPromotedBanner(""), 5000);
  };

  const handleSaveWizardToLedger = () => {
    if (
      (wizardOutcome.boundaryDecision === "excluded" || wizardOutcome.boundaryDecision === "partial") &&
      !wizProofRef.trim()
    ) {
      setWizSavedMsg("Evidence Gate: Enter a Proof / Permit / MoU Reference ID before saving an Excluded or Shared record.");
      return;
    }
    const faObj = EXCEL_FAS.find((f) => f.faNo === wizFaNo);
    const today = new Date().toISOString().slice(0, 10);
    const rec: ActivityRecord = {
      id: `ACT-WIZ-${Math.floor(100 + Math.random() * 899)}`,
      faNo: wizFaNo,
      faName: faObj?.name || `FA ${wizFaNo}`,
      activityName: wizName.trim() || "Wizard Screened Activity",
      description: wizardOutcome.rationale,
      iocCategoryId: wizAnswers.isPreElectionPlanned ? "2.3" : "1.3",
      ghgCategoryCode: wizAnswers.isPreElectionPlanned ? "3.2" : "3.1",
      scope: wizAnswers.isOcogFunded ? "Scope 1" : "Scope 3",
      responsibilitySphere: wizAnswers.isOcogFunded
        ? "OC"
        : wizardOutcome.boundaryDecision === "excluded"
        ? "Not Owned"
        : "Shared",
      inclusionState: wizardOutcome.inclusionState,
      boundaryDecision: wizardOutcome.boundaryDecision,
      attributionSharePct:
        wizardOutcome.boundaryDecision === "excluded"
          ? 0
          : wizardOutcome.boundaryDecision === "partial"
          ? 50
          : 100,
      allocationBasis: `Screened via 8-Q Decision Tree (${wizardOutcome.branch})`,
      exclusionReason: wizardOutcome.boundaryDecision === "excluded" ? wizardOutcome.rationale : "",
      emissionSource: wizName.trim() || "Screened asset/activity",
      sourceStream: "TBD — confirm stream in Monitoring Plan",
      measurementMethod: "Manual",
      unit: "units",
      referenceQty: 0,
      actualQty: null,
      demoFactorKgPerUnit: 0,
      factorLabel: "UNRESOLVED · Assign factor in Tool 2",
      dataQuality: "Low",
      ownerName: currentUser.name,
      status: "draft",
      reviewNote: "Screened via IOC 8-Question Wizard.",
      evidence: wizProofRef.trim()
        ? [
            {
              id: `EV-WIZ-${Date.now()}`,
              label: `Boundary Proof (${wizardOutcome.boundaryDecision})`,
              type: wizardOutcome.boundaryDecision === "excluded" ? "Permit" : "MoU",
              referenceNo: wizProofRef.trim(),
              uploadedBy: currentUser.name,
              uploadedAt: today,
            },
          ]
        : [],
      monitoringPlan: {
        responsibleOwner: currentUser.name,
        trainingStatus: "Not started",
        quantificationMethod: "Pending factor & method selection",
        dataTemplate: "IOC Boundary Screening Record v1",
        dataQualityStage: "Low (Spend proxy)",
        calibrationSchedule: "Pending",
        qaQcChecks: "Verify attached permit/MoU in Evidence Locker",
        lastUpdated: today,
        changeNote: `Wizard result: ${wizardOutcome.classification}`,
        changeHistory: [{ date: today, actor: currentUser.name, note: wizardOutcome.branch }],
      },
    };
    onUpsertActivity(rec, true);
    setWizProofRef("");
    setWizSavedMsg(`Saved "${rec.activityName}" (${rec.id}) into Tool 1 Activities & Boundary Diagram!`);
    setTimeout(() => setWizSavedMsg(""), 5000);
  };

  const handleSaveRegDecision = () => {
    if (!editingRegRow) return;
    if (!regOwner.trim()) {
      setRegError("No Owner, No Save: assign a responsible owner name.");
      return;
    }
    if ((regDecision === "excluded" || regDecision === "partial") && (!regNote.trim() || !regEvidence.trim())) {
      setRegError("Evidence Gate: Both written rationale AND evidence reference ID are required for Excluded/Partial.");
      return;
    }
    onSetRegisterDecision(editingRegRow.id, regDecision, regOwner.trim(), regNote.trim(), regEvidence.trim());
    setEditingRegRow(null);
    setRegError("");
  };

  const tabs: Array<{ key: Tool1Tab; label: string; icon: React.ReactNode; badge?: string }> = [
    { key: "activities", label: "Activities & Sources", icon: <ClipboardCheck className="w-4 h-4" />, badge: String(visibleActivities.length) },
    { key: "wizard", label: "8-Q Wizard & Table 30", icon: <Sparkles className="w-4 h-4" /> },
    { key: "diagram", label: "Boundary Diagram", icon: <GitBranch className="w-4 h-4" /> },
    { key: "register", label: "Excel Workbook (5 Sheets)", icon: <Database className="w-4 h-4" />, badge: "920" },
    { key: "monitoring", label: "Monitoring Plans", icon: <ShieldAlert className="w-4 h-4" /> },
    { key: "checklist", label: "29-Cat & Materiality", icon: <Layers className="w-4 h-4" /> },
    { key: "taxonomy", label: "23 GHG Ref", icon: <BookOpen className="w-4 h-4" /> },
  ];

  const selectedActivity = visibleActivities.find((a) => a.id === selectedActivityId) || visibleActivities[0] || null;

  return (
    <div className="space-y-5">
      {/* Header Banner — calm, plain-English in Simple Mode */}
      <div className="ew-card p-5 bg-gradient-to-r from-[#0F3D2E] to-[#175742] text-white border-0">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <p className="text-kicker text-[#D9F0DC]/90 mb-1">
              {advancedMode ? "Step 1 · Full Boundary & Reference Hub" : "Step 1 of 5 · Plan Activities"}
            </p>
            <h1 className="font-heading text-2xl font-bold tracking-tight">
              {advancedMode ? "Boundary, Ownership & Monitoring Plan Hub" : "List Your Activities & Assign Owners"}
            </h1>
            <p className="text-sm text-[#D9F0DC]/85 mt-1 max-w-2xl">
              {advancedMode
                ? "Full consultant view: inline Gates 1 & 2, nested hierarchy, 8-Q Wizard, IOC Table 30, 553-row Excel Register, 29-Category Checklist, and 23 GHG Reference."
                : "Add plain-English activities below, click a row to answer 2 quick Yes/No checks, add equipment/fuel, and assign who enters the bill."}
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
            <div className="bg-white/10 rounded-xl px-3 py-2 border border-white/15">
              <div className="text-[11px] text-[#D9F0DC]">Full Include</div>
              <div className="font-heading text-xl font-bold">{stats.full}</div>
            </div>
            <div className="bg-white/10 rounded-xl px-3 py-2 border border-white/15">
              <div className="text-[11px] text-[#D9F0DC]">Partial Share</div>
              <div className="font-heading text-xl font-bold">{stats.partial}</div>
            </div>
            <div className="bg-white/10 rounded-xl px-3 py-2 border border-white/15">
              <div className="text-[11px] text-[#D9F0DC]">Excluded</div>
              <div className="font-heading text-xl font-bold">{stats.excluded}</div>
            </div>
            <div className="bg-amber-400/20 rounded-xl px-3 py-2 border border-amber-300/30">
              <div className="text-[11px] text-amber-100">Data Gaps</div>
              <div className="font-heading text-xl font-bold text-amber-200">{stats.unresolved}</div>
            </div>
          </div>
        </div>
        {currentUser.assignedFaNos.length > 0 && (
          <div className="mt-3 inline-flex items-center gap-2 text-xs bg-white/15 px-3 py-1.5 rounded-lg border border-white/20">
            <Lock className="w-3.5 h-3.5 text-[#D9F0DC]" />
            Workspace scoped to <strong>FA {currentUser.assignedFaNos.join(", ")}</strong> ({currentUser.roleLabel}) — other FAs&apos; records are isolated.
          </div>
        )}
        {/* Live Tool 1 ISO Readiness Meter */}
        <div className="mt-4 pt-3 border-t border-white/15 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs items-center">
          <div className="sm:col-span-2 space-y-1">
            <div className="flex justify-between text-[#D9F0DC]">
              <span className="font-semibold">Tool 1 Governance Readiness</span>
              <span className="font-bold text-white">{stats.readinessPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-white/15 overflow-hidden">
              <div className="h-full bg-[#22A652] rounded-full transition-all" style={{ width: `${stats.readinessPct}%` }} />
            </div>
          </div>
          <div className="text-[11px] text-[#D9F0DC]/90">
            Owners: <strong className="text-white">{stats.withOwner}/{stats.total}</strong> · Boundary Decided: <strong className="text-white">{stats.decided}/{stats.total}</strong>
          </div>
          <div className="text-[11px] text-[#D9F0DC]/90">
            Evidence Attached: <strong className="text-white">{stats.withProof}/{stats.total}</strong>
          </div>
        </div>
      </div>

      {promotedBanner && (
        <div className="p-3 rounded-xl bg-[#D9F0DC] border border-[#22A652]/40 text-xs font-semibold text-[#0F3D2E] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#22A652]" />
          {promotedBanner}
        </div>
      )}

      {/* Sub-navigation Tabs — tucked neatly in Simple Mode */}
      <div className="flex flex-wrap items-center justify-between gap-2 no-print">
        <div className="flex flex-wrap gap-2">
          {(advancedMode ? tabs : tabs.filter((t) => t.key === "activities")).map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                  active
                    ? "bg-[#0F3D2E] text-white border-[#0F3D2E] shadow-sm"
                    : "bg-white text-[#102A2A] border-[#DCE9E0] hover:border-[#22A652] hover:bg-[#F8FBF6]"
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {t.badge && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      active ? "bg-white/20 text-white" : "bg-[#D9F0DC] text-[#0F3D2E]"
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {onToggleAdvanced && (
          <button
            type="button"
            onClick={onToggleAdvanced}
            className="text-xs font-semibold text-[#526B63] hover:text-[#0F3D2E] underline decoration-[#22A652]/50 underline-offset-4"
          >
            {advancedMode
              ? "Hide Reference & Excel Sheets (Simple Mode)"
              : "Show Excel Workbook, Wizard & Reference Sheets (Advanced)"}
          </button>
        )}
      </div>

      {/* ================== TAB 1: ACTIVITIES & SOURCES ================== */}
      {tab === "activities" && (
        <div className="space-y-4">
          {/* Single-Login Partner Tabbed Service Cards */}
          {currentUser.assignedFaNos.length > 1 && (
            <div className="ew-card p-3 flex flex-wrap items-center gap-2 bg-[#F8FBF6]">
              <span className="text-[11px] font-bold uppercase text-[#526B63] mr-1">
                Partner Service Tabs (Single Login):
              </span>
              <button
                onClick={() => setPartnerServiceFa("all")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  partnerServiceFa === "all"
                    ? "bg-[#0F3D2E] text-white border-[#0F3D2E]"
                    : "bg-white text-[#102A2A] border-[#DCE9E0]"
                }`}
              >
                All My Services ({rbacActivities.length})
              </button>
              {currentUser.assignedFaNos.map((faNo) => {
                const faObj = EXCEL_FAS.find((f) => f.faNo === faNo);
                const cnt = rbacActivities.filter((a) => a.faNo === faNo).length;
                return (
                  <button
                    key={faNo}
                    onClick={() => setPartnerServiceFa(faNo)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                      partnerServiceFa === faNo
                        ? "bg-[#22A652] text-white border-[#22A652]"
                        : "bg-white text-[#102A2A] border-[#DCE9E0] hover:border-[#22A652]"
                    }`}
                  >
                    FA {String(faNo).padStart(2, "0")} · {faObj?.name} ({cnt})
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-lg font-bold text-[#0F3D2E]">
                Activity Boundary Records ({visibleActivities.length})
              </h2>
              <p className="text-xs text-[#526B63]">
                Full CRUD with <strong>&ldquo;No Owner, No Save&rdquo;</strong>, <strong>proof-required exclusions</strong>, and live Evidence Locker management.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setOnly2029DryRun((v) => !v)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                  only2029DryRun
                    ? "bg-[#0F3D2E] text-white border-[#0F3D2E]"
                    : "bg-white text-[#0F3D2E] border-[#DCE9E0] hover:border-[#22A652]"
                }`}
              >
                {only2029DryRun ? "2029 Dry-Run Only ✓" : "Filter: 2029 Dry-Run"}
              </button>
              {isAdmin(currentUser) && (
                <button
                  onClick={() => {
                    setMetaDraft(state.eventMeta);
                    setShowEventConfig((v) => !v);
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-semibold border border-[#DCE9E0] bg-white text-[#0F3D2E] hover:border-[#22A652]"
                >
                  Boundary &amp; SEA Config
                </button>
              )}
              {canWriteAny(currentUser) && getStoredToken() && (
                <button
                  type="button"
                  onClick={async () => {
                    const targetFa = currentUser.assignedFaNos[0] || (faFilter !== "all" ? Number(faFilter) : 0);
                    if (!targetFa) {
                      setPromotedBanner("Select a specific Functional Area filter first to flag it Non-Emitting / Administrative.");
                      return;
                    }
                    const reason = window.prompt(
                      `Flag ALL draft activities in FA ${String(targetFa).padStart(2, "0")} as Non-Emitting / Administrative. Enter one-line justification:`,
                      "Purely administrative Functional Area with no material direct or indirect Games emissions."
                    );
                    if (!reason || reason.trim().length < 10) return;
                    try {
                      const res = await api.markFaNonEmitting(targetFa, reason.trim());
                      setPromotedBanner(`FA ${String(targetFa).padStart(2, "0")} flagged Non-Emitting (${res.updatedCount} activities updated).`);
                      onRefreshState?.();
                    } catch (err) {
                      setPromotedBanner(err instanceof Error ? err.message : "Failed to flag FA Non-Emitting");
                    }
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                >
                  Flag FA Non-Emitting
                </button>
              )}
              {canWriteAny(currentUser) && (
                <button
                  onClick={() => setShowAddForm((v) => !v)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#22A652] hover:bg-[#1E9448] text-white text-xs font-semibold shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  Add Activity &amp; Source
                </button>
              )}
            </div>
          </div>

          {showEventConfig && isAdmin(currentUser) && (
            <div className="ew-card p-5 border-[#0F3D2E]/30 bg-[#F8FBF6] space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-heading text-sm font-bold text-[#0F3D2E]">
                    Event Boundary, Assessment Window &amp; ISO 20121 SEA Sign-Off
                  </h3>
                  <p className="text-[11px] text-[#526B63]">
                    Changes are versioned and logged to the SQLite append-only <code>audit_log</code>.
                  </p>
                </div>
                <button onClick={() => setShowEventConfig(false)} className="text-[#526B63]">Close</button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-semibold">Reporting Entity</span>
                  <input value={metaDraft.reportingEntity} onChange={(e) => setMetaDraft({ ...metaDraft, reportingEntity: e.target.value })} className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2 bg-white" />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Control Approach</span>
                  <select value={metaDraft.controlApproach} onChange={(e) => setMetaDraft({ ...metaDraft, controlApproach: e.target.value as AppState["eventMeta"]["controlApproach"] })} className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2 bg-white">
                    <option value="Operational Control">Operational Control</option>
                    <option value="Financial Control">Financial Control</option>
                    <option value="Equity Share">Equity Share</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Assessment Window (Office → Dissolution)</span>
                  <input value={metaDraft.assessmentPeriod} onChange={(e) => setMetaDraft({ ...metaDraft, assessmentPeriod: e.target.value })} className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2 bg-white" />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                {(
                  [
                    { k: "amcConsulted", lbl: "AMC / Net Zero Cell Consulted" },
                    { k: "iimaConsulted", lbl: "IIM Ahmedabad Study Aligned" },
                    { k: "commonwealthSportNotified", lbl: "Commonwealth Sport Notified" },
                    { k: "seaScreeningComplete", lbl: "SEA Screening Completed" },
                  ] as const
                ).map((item) => {
                  const cur = metaDraft.stakeholderSignoff || {
                    amcConsulted: true,
                    iimaConsulted: false,
                    commonwealthSportNotified: false,
                    seaScreeningComplete: false,
                  };
                  return (
                    <label key={item.k} className="flex items-center gap-2 p-2.5 rounded-lg bg-white border border-[#DCE9E0] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cur[item.k]}
                        onChange={(e) =>
                          setMetaDraft({
                            ...metaDraft,
                            stakeholderSignoff: { ...cur, [item.k]: e.target.checked },
                          })
                        }
                        className="accent-[#22A652]"
                      />
                      <span className="font-medium text-[#102A2A]">{item.lbl}</span>
                    </label>
                  );
                })}
              </div>
              <div className="flex justify-end">
                <button
                  onClick={() => {
                    onUpdateEventMeta(metaDraft);
                    setShowEventConfig(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#0F3D2E] text-white font-semibold hover:bg-[#175742]"
                >
                  Save Event Boundary Config
                </button>
              </div>
            </div>
          )}

          {showAddForm && (
            <form onSubmit={handleSaveNewActivity} className="ew-card p-5 border-[#22A652]/40 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-sm font-bold text-[#0F3D2E] flex items-center gap-2">
                  <FilePlus2 className="w-4 h-4 text-[#22A652]" />
                  New Activity, Source &amp; Boundary Definition
                </h3>
                <button type="button" onClick={() => setShowAddForm(false)} className="text-xs text-[#526B63]">
                  Cancel
                </button>
              </div>
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {formError}
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold">Functional Area *</span>
                  <select
                    value={newActivity.faNo}
                    onChange={(e) => setNewActivity({ ...newActivity, faNo: Number(e.target.value) })}
                    disabled={currentUser.assignedFaNos.length === 1}
                    className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2 bg-white"
                  >
                    {EXCEL_FAS.filter(
                      (f) => currentUser.assignedFaNos.length === 0 || currentUser.assignedFaNos.includes(f.faNo)
                    ).map((f) => (
                      <option key={f.faNo} value={f.faNo}>
                        FA {String(f.faNo).padStart(2, "0")} · {f.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Named Owner (&ldquo;No Owner, No Save&rdquo;) *</span>
                  <input
                    value={newActivity.ownerName}
                    onChange={(e) => setNewActivity({ ...newActivity, ownerName: e.target.value })}
                    className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Boundary Decision *</span>
                  <select
                    value={newActivity.boundaryDecision}
                    onChange={(e) => {
                      const bd = e.target.value as BoundaryDecision;
                      setNewActivity({
                        ...newActivity,
                        boundaryDecision: bd,
                        attributionSharePct: bd === "excluded" ? 0 : bd === "partial" ? 50 : 100,
                      });
                    }}
                    className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2 bg-white"
                  >
                    <option value="full">Fully Included (100%)</option>
                    <option value="partial">Partially Included (proof required)</option>
                    <option value="excluded">Excluded (proof + rationale required)</option>
                    <option value="unresolved">Unresolved (flag data gap)</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Activity Name *</span>
                  <input
                    value={newActivity.activityName}
                    onChange={(e) => setNewActivity({ ...newActivity, activityName: e.target.value })}
                    className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Emission Source *</span>
                  <input
                    value={newActivity.emissionSource}
                    onChange={(e) => setNewActivity({ ...newActivity, emissionSource: e.target.value })}
                    className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Source Stream *</span>
                  <input
                    value={newActivity.sourceStream}
                    onChange={(e) => setNewActivity({ ...newActivity, sourceStream: e.target.value })}
                    className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
                  />
                </label>
                {/* Item 1: Removed complex IOC (29) & GHG (23) codes from Functional Area input screen — backend auto-maps! */}
                <div className="md:col-span-2 rounded-lg bg-[#D9F0DC]/40 border border-[#22A652]/30 px-3 py-2 text-[11px] text-[#0F3D2E] flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-[#22A652] shrink-0" />
                  <span>
                    <strong>Automatic Classification:</strong> Just enter your plain-English operational activity above. The backend automatically maps it to the 29 IOC categories and Scope 1/2/3 in the background.
                  </span>
                </div>
                <label className="space-y-1">
                  <span className="font-semibold">Attribution Share (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={newActivity.attributionSharePct}
                    onChange={(e) => setNewActivity({ ...newActivity, attributionSharePct: Number(e.target.value) })}
                    className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Measurement Method</span>
                  <select
                    value={newActivity.measurementMethod}
                    onChange={(e) =>
                      setNewActivity({
                        ...newActivity,
                        measurementMethod: e.target.value as ActivityRecord["measurementMethod"],
                      })
                    }
                    className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2 bg-white"
                  >
                    <option value="Meter">Meter</option>
                    <option value="Invoice">Invoice</option>
                    <option value="Log">Log</option>
                    <option value="Survey">Survey</option>
                    <option value="Weighbridge">Weighbridge</option>
                    <option value="PO">PO</option>
                    <option value="CSV">CSV</option>
                    <option value="Manual">Manual</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Unit &amp; Initial Ref Qty</span>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="any"
                      value={newActivity.referenceQty}
                      onChange={(e) => setNewActivity({ ...newActivity, referenceQty: Number(e.target.value) })}
                      className="w-2/3 rounded-lg border border-[#DCE9E0] px-3 py-2"
                      placeholder="Qty"
                    />
                    <input
                      value={newActivity.unit}
                      onChange={(e) => setNewActivity({ ...newActivity, unit: e.target.value })}
                      className="w-1/3 rounded-lg border border-[#DCE9E0] px-2 py-2"
                      placeholder="Unit"
                    />
                  </div>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Demo Factor (kgCO₂e/unit)</span>
                  <input
                    type="number"
                    step="any"
                    value={newActivity.demoFactorKgPerUnit}
                    onChange={(e) => setNewActivity({ ...newActivity, demoFactorKgPerUnit: Number(e.target.value) })}
                    className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
                    placeholder="0 = Unresolved"
                  />
                </label>
                <label className="space-y-1 md:col-span-2">
                  <span className="font-semibold">
                    {newActivity.boundaryDecision === "excluded" ? "Exclusion Rationale *" : "Allocation Basis"}
                  </span>
                  <input
                    value={newActivity.boundaryDecision === "excluded" ? newActivity.exclusionReason : newActivity.allocationBasis}
                    onChange={(e) =>
                      newActivity.boundaryDecision === "excluded"
                        ? setNewActivity({ ...newActivity, exclusionReason: e.target.value })
                        : setNewActivity({ ...newActivity, allocationBasis: e.target.value })
                    }
                    className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">
                    Evidence Proof {newActivity.boundaryDecision === "excluded" || newActivity.boundaryDecision === "partial" ? "(REQUIRED) *" : "(Optional)"}
                  </span>
                  <input
                    value={newActivity.evidenceLabel}
                    onChange={(e) => setNewActivity({ ...newActivity, evidenceLabel: e.target.value })}
                    placeholder="e.g., Permit / MoU / Invoice"
                    className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
                  />
                </label>
              </div>
              <div className="flex justify-end">
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#0F3D2E] text-white text-xs font-semibold hover:bg-[#175742]">
                  Save to Tool 1 Ledger
                </button>
              </div>
            </form>
          )}

          {/* Split View: Table + Editable Evidence Locker Inspector */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <div className="xl:col-span-2 ew-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#F8FBF6] border-b border-[#DCE9E0] text-left text-[#526B63]">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Activity / Source</th>
                      <th className="py-2.5 px-3 font-semibold">FA &amp; Tags</th>
                      <th className="py-2.5 px-3 font-semibold">Boundary</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Ref Est.</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE9E0]/60">
                    {visibleActivities.map((a) => {
                      const isSel = selectedActivity?.id === a.id;
                      return (
                        <tr
                          key={a.id}
                          onClick={() => setSelectedActivityId(a.id)}
                          className={`cursor-pointer transition-colors ${isSel ? "bg-[#D9F0DC]/40" : "hover:bg-[#F8FBF6]"}`}
                        >
                          <td className="py-3 px-3">
                            <div className="font-semibold text-[#102A2A] flex flex-wrap items-center gap-1.5">
                              <span>{a.activityName}</span>
                              {a.version && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-bold">
                                  v{a.version}
                                </span>
                              )}
                              {a.testEvent2029 && (
                                <span className="px-1.5 py-0.5 rounded bg-[#D9F0DC] text-[#0F3D2E] text-[9px] font-bold">
                                  2029 Dry-Run
                                </span>
                              )}
                              {a.isDraftSuggestion && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[9px] font-bold">
                                  {a.suggestionStatus || "Draft Suggestion"}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#526B63]">
                              {a.id} · {a.emissionSource} → {a.sourceStream}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-[#0F3D2E]">
                              FA {String(a.faNo).padStart(2, "0")} · {a.faName}
                            </div>
                            <div className="flex flex-wrap gap-1 mt-1">
                              <ScopeBadge scope={a.scope} />
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                IOC {a.iocCategoryId}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <BoundaryBadge decision={a.boundaryDecision} />
                            <div className="text-[10px] text-[#526B63] mt-1">
                              {a.isSharedReference ? `→ FA ${a.bookedUnderFaNo}` : `${a.attributionSharePct}% share`}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-heading font-bold text-[#0F3D2E]">
                            {a.boundaryDecision === "unresolved" ? (
                              <span className="text-rose-600 text-[11px]">Gap</span>
                            ) : a.boundaryDecision === "excluded" || a.isSharedReference ? (
                              <span className="text-slate-400">—</span>
                            ) : (
                              formatKg(calcReferenceKg(a))
                            )}
                          </td>
                          <td className="py-3 px-3"><StatusBadge status={a.status} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Detail & Live Evidence Locker */}
            <div className="ew-card p-4 space-y-4">
              {selectedActivity ? (
                <>
                  <div className="border-b border-[#DCE9E0] pb-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-kicker text-[#22A652]">{selectedActivity.id}</span>
                      <div className="flex items-center gap-1.5">
                        {["fa_approved", "verified"].includes(selectedActivity.status) ? (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-[#0F3D2E] text-white font-semibold inline-flex items-center gap-1">
                            <Lock className="w-3 h-3" /> Locked
                          </span>
                        ) : canWriteFa(currentUser, selectedActivity.faNo) ? (
                          <>
                            <button
                              onClick={() => {
                                setEditingActivity({ ...selectedActivity });
                                setEditError("");
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#DCE9E0] text-[10px] font-semibold text-[#0F3D2E] hover:border-[#22A652]"
                            >
                              <Edit3 className="w-3 h-3" /> Edit
                            </button>
                            {selectedActivity.status === "draft" && (
                              <button
                                onClick={() => {
                                  if (window.confirm(`Delete draft ${selectedActivity.id}?`)) {
                                    onDeleteActivity(selectedActivity.id);
                                    setSelectedActivityId(null);
                                  }
                                }}
                                className="p-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                                title="Delete Draft"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </>
                        ) : (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                            Read-only
                          </span>
                        )}
                      </div>
                    </div>
                    <h3 className="font-heading text-base font-bold text-[#0F3D2E]">
                      {selectedActivity.activityName}
                    </h3>
                    <p className="text-xs text-[#526B63]">{selectedActivity.description}</p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-[#F8FBF6] rounded-lg p-2.5 border border-[#DCE9E0]">
                      <div className="text-[10px] text-[#526B63]">Owner</div>
                      <div className="font-semibold text-[#102A2A]">{selectedActivity.ownerName}</div>
                    </div>
                    <div className="bg-[#F8FBF6] rounded-lg p-2.5 border border-[#DCE9E0]">
                      <div className="text-[10px] text-[#526B63]">Sphere / Share</div>
                      <div className="font-semibold text-[#102A2A]">
                        {selectedActivity.responsibilitySphere} · {selectedActivity.attributionSharePct}%
                      </div>
                    </div>
                  </div>

                  {/* Interactive Evidence Locker */}
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-[#0F3D2E]">
                      Evidence Locker ({selectedActivity.evidence.length})
                    </div>
                    {canWriteFa(currentUser, selectedActivity.faNo) && !["fa_approved", "verified"].includes(selectedActivity.status) && (
                    <div className="flex flex-col gap-1.5 bg-[#F8FBF6] p-2.5 rounded-lg border border-[#DCE9E0]">
                      <input
                        value={evLabel}
                        onChange={(e) => setEvLabel(e.target.value)}
                        placeholder="Add proof label (e.g., Meter Log)"
                        className="rounded border border-[#DCE9E0] px-2 py-1.5 text-[11px] bg-white"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,.csv,.xlsx,.doc,.docx"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) {
                              setEvRawFile(f);
                              setEvFileMeta({
                                name: f.name,
                                sizeKb: Math.max(1, Math.round(f.size / 1024)),
                                mime: f.type || "application/octet-stream",
                              });
                              if (!evLabel.trim()) setEvLabel(f.name.replace(/\.[^.]+$/, ""));
                            }
                          }}
                          className="text-[10px] text-[#526B63] file:mr-2 file:py-1 file:px-2 file:rounded file:border file:border-[#DCE9E0] file:bg-white file:text-[10px] file:font-semibold file:text-[#0F3D2E]"
                        />
                      </div>
                      <div className="flex gap-1.5">
                        <select
                          value={evType}
                          onChange={(e) => setEvType(e.target.value as EvidenceItem["type"])}
                          className="rounded border border-[#DCE9E0] px-2 py-1 text-[11px] bg-white flex-1"
                        >
                          <option value="Invoice">Invoice</option>
                          <option value="Meter log">Meter log</option>
                          <option value="MoU">MoU</option>
                          <option value="Permit">Permit</option>
                          <option value="Weighbridge slip">Weighbridge slip</option>
                          <option value="Survey">Survey</option>
                          <option value="Significance note">Significance note</option>
                          <option value="PO">PO</option>
                        </select>
                        <input
                          value={evRef}
                          onChange={(e) => setEvRef(e.target.value)}
                          placeholder="Ref #"
                          className="rounded border border-[#DCE9E0] px-2 py-1 text-[11px] bg-white w-24"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!evLabel.trim()) return;
                            onAddEvidence(
                              selectedActivity.id,
                              {
                                id: `EV-${Date.now()}`,
                                label: evLabel.trim(),
                                type: evType,
                                referenceNo: evRef.trim() || `REF-${Math.floor(100 + Math.random() * 900)}`,
                                uploadedBy: currentUser.name,
                                uploadedAt: new Date().toISOString().slice(0, 10),
                                fileName: evFileMeta?.name,
                                fileSizeKb: evFileMeta?.sizeKb,
                                fileMime: evFileMeta?.mime,
                              },
                              evRawFile || undefined
                            );
                            setEvLabel("");
                            setEvRef("");
                            setEvFileMeta(null);
                            setEvRawFile(null);
                          }}
                          className="px-2.5 py-1 rounded bg-[#22A652] text-white text-[11px] font-semibold"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                    )}
                    {selectedActivity.evidence.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between gap-2 text-xs p-2 rounded-lg bg-white border border-[#DCE9E0]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#102A2A] truncate">{ev.label}</div>
                          <div className="text-[10px] text-[#526B63]">
                            {ev.type} · {ev.referenceNo} · {ev.uploadedAt}
                            {ev.fileName ? ` · ${ev.fileName} (${ev.fileSizeKb} KB)` : ""}
                            {ev.sha256 ? ` · SHA256:${ev.sha256.slice(0, 8)}` : ""}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {ev.hasBlob && (
                            <button
                              type="button"
                              onClick={async () => {
                                const tok = getStoredToken();
                                const res = await fetch(`/v1/evidence/${encodeURIComponent(ev.id)}/download`, {
                                  headers: tok ? { Authorization: `Bearer ${tok}` } : {},
                                  credentials: "include",
                                });
                                if (!res.ok) return;
                                const blob = await res.blob();
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement("a");
                                a.href = url;
                                a.download = ev.fileName || ev.id;
                                a.click();
                                URL.revokeObjectURL(url);
                              }}
                              className="text-[#0F3D2E] hover:text-[#22A652] p-1"
                              title="Download verified evidence file"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canWriteFa(currentUser, selectedActivity.faNo) && !["fa_approved", "verified"].includes(selectedActivity.status) && (
                            <button
                              onClick={() => onRemoveEvidence(selectedActivity.id, ev.id)}
                              className="text-slate-400 hover:text-rose-600 p-1"
                              title="Remove evidence"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Items 2, 3, 4 & 5: Inline Gates 1 & 2, Nested Sources->Streams->Metering, Auto-Login Provisioning & Multi-Step Lock */}
                  <Tool1NestedPanel
                    activity={selectedActivity}
                    currentUser={currentUser}
                    onRefresh={() => onRefreshState?.()}
                    onUpdateActivity={(rec) => onUpsertActivity(rec, false)}
                  />
                </>
              ) : (
                <div className="text-xs text-[#526B63]">Select an activity row to inspect and edit.</div>
              )}
            </div>
          </div>

          {/* Inline Edit Modal */}
          {editingActivity && (
            <div className="fixed inset-0 bg-[#0F3D2E]/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <form
                onSubmit={handleSaveEditActivity}
                className="bg-white rounded-2xl border border-[#DCE9E0] shadow-ew-lg max-w-xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto"
              >
                <h3 className="font-heading text-base font-bold text-[#0F3D2E]">
                  Edit {editingActivity.id} — {editingActivity.activityName}
                </h3>
                {editError && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                    {editError}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-semibold">Activity Name</span>
                    <input
                      value={editingActivity.activityName}
                      onChange={(e) => setEditingActivity({ ...editingActivity, activityName: e.target.value })}
                      className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">Named Owner *</span>
                    <input
                      value={editingActivity.ownerName}
                      onChange={(e) => setEditingActivity({ ...editingActivity, ownerName: e.target.value })}
                      className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">Boundary Decision</span>
                    <select
                      value={editingActivity.boundaryDecision}
                      onChange={(e) =>
                        setEditingActivity({
                          ...editingActivity,
                          boundaryDecision: e.target.value as BoundaryDecision,
                        })
                      }
                      className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2 bg-white"
                    >
                      <option value="full">Full Include</option>
                      <option value="partial">Partial Share</option>
                      <option value="excluded">Excluded (proof gate)</option>
                      <option value="unresolved">Unresolved Gap</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">Attribution Share (%)</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={editingActivity.attributionSharePct}
                      onChange={(e) =>
                        setEditingActivity({ ...editingActivity, attributionSharePct: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">Measurement Method</span>
                    <select
                      value={editingActivity.measurementMethod}
                      onChange={(e) =>
                        setEditingActivity({
                          ...editingActivity,
                          measurementMethod: e.target.value as ActivityRecord["measurementMethod"],
                        })
                      }
                      className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2 bg-white"
                    >
                      <option value="Meter">Meter</option>
                      <option value="Invoice">Invoice</option>
                      <option value="Log">Log</option>
                      <option value="Survey">Survey</option>
                      <option value="Weighbridge">Weighbridge</option>
                      <option value="PO">PO</option>
                      <option value="CSV">CSV</option>
                      <option value="Manual">Manual</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">Unit</span>
                    <input
                      value={editingActivity.unit}
                      onChange={(e) => setEditingActivity({ ...editingActivity, unit: e.target.value })}
                      className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">Responsibility Sphere</span>
                    <select
                      value={editingActivity.responsibilitySphere}
                      onChange={(e) =>
                        setEditingActivity({
                          ...editingActivity,
                          responsibilitySphere: e.target.value as ActivityRecord["responsibilitySphere"],
                        })
                      }
                      className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2 bg-white"
                    >
                      <option value="OC">OC (Organising Committee)</option>
                      <option value="Shared">Shared</option>
                      <option value="Delivery Partner">Delivery Partner</option>
                      <option value="Not Owned">Not Owned</option>
                    </select>
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-semibold">Exclusion Rationale / Allocation Basis</span>
                    <textarea
                      rows={2}
                      value={editingActivity.exclusionReason || editingActivity.allocationBasis}
                      onChange={(e) =>
                        editingActivity.boundaryDecision === "excluded"
                          ? setEditingActivity({ ...editingActivity, exclusionReason: e.target.value })
                          : setEditingActivity({ ...editingActivity, allocationBasis: e.target.value })
                      }
                      className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
                    />
                  </label>
                  <label className="sm:col-span-2 flex items-center gap-2 p-2.5 rounded-lg bg-[#D9F0DC]/35 border border-[#22A652]/30 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingActivity.testEvent2029)}
                      onChange={(e) =>
                        setEditingActivity({ ...editingActivity, testEvent2029: e.target.checked })
                      }
                      className="accent-[#22A652]"
                    />
                    <span className="font-semibold text-[#0F3D2E]">
                      Include in 2029 Dry-Run / Test Event Pilot (Phase 3 · World Police &amp; Fire Games readiness)
                    </span>
                  </label>
                  <div className="sm:col-span-2 bg-[#F8FBF6] p-3 rounded-xl border border-[#DCE9E0] space-y-2">
                    <div className="text-[11px] font-bold text-[#0F3D2E]">
                      ISO 14064-1 Materiality Scores (1–5)
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {([
                        { k: "carbonImpact", lbl: "Carbon Impact" },
                        { k: "ocogInfluence", lbl: "OC (Organising Committee) Influence" },
                        { k: "stakeholderInterest", lbl: "Stakeholder Int." },
                      ] as const).map((m) => {
                        const cur = editingActivity.materiality || { carbonImpact: 3, ocogInfluence: 3, stakeholderInterest: 3 };
                        return (
                          <label key={m.k} className="space-y-0.5 text-[10px]">
                            <span className="font-semibold">{m.lbl}: {cur[m.k]}</span>
                            <input
                              type="range"
                              min={1}
                              max={5}
                              value={cur[m.k]}
                              onChange={(e) =>
                                setEditingActivity({
                                  ...editingActivity,
                                  materiality: { ...cur, [m.k]: Number(e.target.value) },
                                })
                              }
                              className="w-full accent-[#22A652]"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingActivity(null)}
                    className="px-3.5 py-2 rounded-xl border border-[#DCE9E0] text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#22A652] text-white text-xs font-semibold hover:bg-[#1E9448]"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ================== TAB 2: 8-Q WIZARD & TABLE 30 CLASSIFIER ================== */}
      {tab === "wizard" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 ew-card p-5 space-y-4">
              <div>
                <h2 className="font-heading text-lg font-bold text-[#0F3D2E]">
                  Interactive 8-Question IOC Boundary Decision Tree
                </h2>
                <p className="text-xs text-[#526B63]">
                  Active branch: <code className="text-[#0F3D2E] font-semibold">{wizardOutcome.branch}</code>
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold">Proposed Activity / Asset Name</span>
                  <input value={wizName} onChange={(e) => setWizName(e.target.value)} className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2" />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Assign to Functional Area</span>
                  <select value={wizFaNo} onChange={(e) => setWizFaNo(Number(e.target.value))} className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2 bg-white">
                    {EXCEL_FAS.map((f) => (
                      <option key={f.faNo} value={f.faNo}>FA {String(f.faNo).padStart(2, "0")} · {f.name}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="space-y-2">
                {[
                  { key: "isOcogFunded", q: "Q1. Is this activity funded directly by the Amdavad 2030 OC (Organising Committee)?" },
                  { key: "isDirectConsequence", q: "Q2. Is it a direct consequence of staging the Commonwealth Games 2030?" },
                  { key: "hasOcogInfluence", q: "Q3. Does the OC (Organising Committee) have meaningful operational control or contractual influence?" },
                  { key: "isMaterialEmission", q: "Q4. Are its expected GHG emissions material to the Games footprint?" },
                  { key: "hasHighStakeholderInterest", q: "Q5. Does it carry high stakeholder/public interest (Birmingham 2022 rule)?" },
                  { key: "canEstimateReasonably", q: "Q6. Can emissions be reasonably measured or estimated with documented assumptions?" },
                  { key: "isPreElectionPlanned", q: "Q7. Was this city/transport project already planned before host election?" },
                  { key: "hasPreElectionApprovalAndFunding", q: "Q8. Did approved permits, secured funding & legacy plan exist pre-election?" },
                ].map((item) => {
                  const k = item.key as keyof WizardAnswers;
                  const val = wizAnswers[k];
                  return (
                    <div key={k} className="flex items-center justify-between gap-4 p-2.5 rounded-xl border border-[#DCE9E0] bg-[#F8FBF6]/70">
                      <span className="text-xs font-medium text-[#102A2A]">{item.q}</span>
                      <div className="flex gap-1.5 shrink-0">
                        <button type="button" onClick={() => setWizAnswers((p) => ({ ...p, [k]: true }))} className={`px-3 py-1 rounded-lg text-xs font-semibold border ${val ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white text-[#526B63] border-[#DCE9E0]"}`}>Yes</button>
                        <button type="button" onClick={() => setWizAnswers((p) => ({ ...p, [k]: false }))} className={`px-3 py-1 rounded-lg text-xs font-semibold border ${!val ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white text-[#526B63] border-[#DCE9E0]"}`}>No</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4">
              <div className={`rounded-2xl border-2 p-5 space-y-3 ${wizardOutcome.color}`}>
                <p className="text-kicker opacity-80">Boundary Decision Output</p>
                <h3 className="font-heading text-lg font-bold leading-snug">{wizardOutcome.classification}</h3>
                <p className="text-xs leading-relaxed opacity-90">{wizardOutcome.rationale}</p>
                <label className="block space-y-1 text-xs pt-1">
                  <span className="font-semibold">
                    Proof / Permit / MoU Ref {wizardOutcome.boundaryDecision === "excluded" || wizardOutcome.boundaryDecision === "partial" ? "(Required) *" : "(Optional)"}
                  </span>
                  <input
                    value={wizProofRef}
                    onChange={(e) => setWizProofRef(e.target.value)}
                    placeholder="e.g., DEMO-PERMIT-2025"
                    className="w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-[#102A2A]"
                  />
                </label>
                <button
                  onClick={handleSaveWizardToLedger}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F3D2E] text-white text-xs font-semibold hover:bg-[#175742]"
                >
                  Save Screened Activity <ArrowRight className="w-4 h-4" />
                </button>
                {wizSavedMsg && (
                  <div className="text-xs font-semibold text-[#0F3D2E] bg-white/90 p-2 rounded-lg border border-[#22A652]/30">
                    {wizSavedMsg}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Interactive IOC Table 30 Classifier */}
          <InfraTable30Classifier
            onApplyToWizard={(p) => {
              setWizName(p.name);
              setWizAnswers((prev) => ({
                ...prev,
                isOcogFunded: p.decision === "full",
                isPreElectionPlanned: p.decision === "excluded",
                hasPreElectionApprovalAndFunding: p.decision === "excluded",
              }));
              setWizSavedMsg(`Loaded "${p.name}" from Table 30 Classifier into the 8-Question Wizard above.`);
            }}
          />
        </div>
      )}

      {/* ================== TAB 3: DYNAMIC BOUNDARY DIAGRAM ================== */}
      {tab === "diagram" && (
        <div className="ew-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-lg font-bold text-[#0F3D2E]">
                Dynamic Event Boundary Diagram (Live Flow)
              </h2>
              <p className="text-xs text-[#526B63]">
                Hierarchy: <strong>Event → FA → Activity / Source → Stream &amp; Share → Scope</strong>. Draft / live-derived from Tool 1 state.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 no-print">
              <select
                value={diagramFaFilter}
                onChange={(e) => setDiagramFaFilter(e.target.value)}
                className="rounded-lg border border-[#DCE9E0] px-2.5 py-1.5 text-xs bg-white"
              >
                <option value="all">All Visible FAs</option>
                {Array.from(new Set(rbacActivities.map((a) => a.faNo))).map((no) => (
                  <option key={no} value={String(no)}>
                    FA {String(no).padStart(2, "0")} · {EXCEL_FAS.find((f) => f.faNo === no)?.name}
                  </option>
                ))}
              </select>
              {(["all", "full", "partial", "unresolved", "excluded"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setDiagramFilter(f)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border capitalize ${
                    diagramFilter === f ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white text-[#526B63] border-[#DCE9E0]"
                  }`}
                >
                  {f}
                </button>
              ))}
              <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#DCE9E0] bg-white">
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
            </div>
          </div>

          {/* Visual SVG Flow Pipeline Banner */}
          <div className="rounded-xl bg-[#F8FBF6] border border-[#DCE9E0] p-3 overflow-x-auto">
            <div className="flex items-center justify-between gap-2 min-w-[680px] text-xs">
              {[
                { step: "1. FA Owners", sub: `${new Set(diagramActivities.map((a) => a.faNo)).size} active FAs`, cls: "bg-[#0F3D2E] text-white" },
                { step: "2. Activities & Sources", sub: `${diagramActivities.length} records`, cls: "bg-white border border-[#DCE9E0] text-[#0F3D2E]" },
                { step: "3. Boundary Gate", sub: `${diagramActivities.filter((a) => a.boundaryDecision === "full" || a.boundaryDecision === "partial").length} included · ${diagramActivities.filter((a) => a.boundaryDecision === "excluded").length} excl`, cls: "bg-[#D9F0DC] border border-[#22A652]/40 text-[#0F3D2E]" },
                { step: "4. Streams & Share", sub: `${diagramActivities.filter((a) => a.evidence.length > 0).length} w/ proof`, cls: "bg-white border border-[#DCE9E0] text-[#0F3D2E]" },
                { step: "5. Scope 1 / 2 / 3", sub: formatKg(diagramActivities.reduce((s, a) => s + calcReferenceKg(a), 0)), cls: "bg-[#22A652] text-white" },
              ].map((box, idx, arr) => (
                <React.Fragment key={box.step}>
                  <div className={`px-3 py-2 rounded-xl flex-1 text-center ${box.cls}`}>
                    <div className="font-heading font-bold text-[11px]">{box.step}</div>
                    <div className="text-[10px] opacity-85">{box.sub}</div>
                  </div>
                  {idx < arr.length - 1 && (
                    <svg width="24" height="16" viewBox="0 0 24 16" className="shrink-0 text-[#22A652]">
                      <path d="M0 8 H20 M14 2 L20 8 L14 14" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
            <div className="lg:col-span-3 rounded-2xl border-2 border-dashed border-[#22A652]/50 bg-[#F8FBF6] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-kicker text-[#0F3D2E]">
                  Inside Boundary · {state.eventMeta.controlApproach}
                </span>
                <span className="text-xs text-[#526B63]">
                  Countable Ref:{" "}
                  <strong className="text-[#0F3D2E]">
                    {formatKg(diagramActivities.reduce((s, a) => s + calcReferenceKg(a), 0))}
                  </strong>
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(["Scope 1", "Scope 2", "Scope 3"] as ScopeType[]).map((scope) => {
                  const nodes = diagramActivities.filter(
                    (a) =>
                      a.scope === scope &&
                      (a.boundaryDecision === "full" || a.boundaryDecision === "partial") &&
                      !a.isSharedReference &&
                      (diagramFilter === "all" || diagramFilter === a.boundaryDecision)
                  );
                  return (
                    <div key={scope} className="bg-white rounded-xl border border-[#DCE9E0] p-3 space-y-2">
                      <div className="flex items-center justify-between pb-1.5 border-b border-[#DCE9E0]">
                        <ScopeBadge scope={scope} />
                        <span className="text-[11px] font-heading font-bold text-[#0F3D2E]">
                          {formatKg(nodes.reduce((s, n) => s + calcReferenceKg(n), 0))}
                        </span>
                      </div>
                      {nodes.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => setSelectedDiagramNode(n)}
                          className={`w-full text-left p-2.5 rounded-lg border text-xs transition-all ${
                            selectedDiagramNode?.id === n.id
                              ? "border-[#22A652] bg-[#D9F0DC]/40 shadow-sm"
                              : "border-[#DCE9E0] hover:border-[#22A652]/60"
                          }`}
                        >
                          <div className="text-[9px] font-bold uppercase text-[#526B63]">
                            FA {String(n.faNo).padStart(2, "0")} → {n.id}
                          </div>
                          <div className="font-semibold text-[#102A2A] leading-tight mt-0.5">{n.activityName}</div>
                          <div className="text-[10px] text-[#526B63] truncate">
                            {n.sourceStream} · {n.attributionSharePct}%
                          </div>
                          <div className="flex items-center justify-between mt-1.5">
                            <BoundaryBadge decision={n.boundaryDecision} />
                            <span className="font-heading font-bold text-[#0F3D2E]">{formatKg(calcReferenceKg(n))}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 space-y-2">
                <div className="text-kicker text-rose-800">Unresolved Data Gaps</div>
                {diagramActivities
                  .filter((a) => a.boundaryDecision === "unresolved" && (diagramFilter === "all" || diagramFilter === "unresolved"))
                  .map((n) => (
                    <button key={n.id} onClick={() => setSelectedDiagramNode(n)} className="w-full text-left p-2 rounded-lg bg-white border border-rose-200 text-xs">
                      <div className="font-semibold text-rose-900">{n.activityName}</div>
                      <div className="text-[10px] text-rose-700">FA {String(n.faNo).padStart(2, "0")} · Never treated as zero</div>
                    </button>
                  ))}
              </div>
              <div className="rounded-xl border border-slate-300 bg-slate-50 p-3 space-y-2">
                <div className="text-kicker text-slate-600">Excluded / Deduped</div>
                {diagramActivities
                  .filter((a) => (a.boundaryDecision === "excluded" || a.isSharedReference) && (diagramFilter === "all" || diagramFilter === "excluded"))
                  .map((n) => (
                    <button key={n.id} onClick={() => setSelectedDiagramNode(n)} className="w-full text-left p-2 rounded-lg bg-white border border-slate-200 text-xs">
                      <div className="font-semibold text-slate-700">{n.activityName}</div>
                      <div className="text-[10px] text-slate-500">
                        {n.isSharedReference ? `Deduped → FA ${n.bookedUnderFaNo}` : "Documented exclusion"}
                      </div>
                    </button>
                  ))}
              </div>
            </div>
          </div>

          {selectedDiagramNode && (
            <div className="rounded-xl border border-[#22A652]/40 bg-[#D9F0DC]/30 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-heading font-bold text-[#0F3D2E]">
                  {selectedDiagramNode.id} · {selectedDiagramNode.activityName}
                </div>
                <div className="text-[#526B63]">
                  {selectedDiagramNode.emissionSource} → {selectedDiagramNode.sourceStream} · Owner: <strong>{selectedDiagramNode.ownerName}</strong> · Proof: <strong>{selectedDiagramNode.evidence.length}</strong>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <ScopeBadge scope={selectedDiagramNode.scope} />
                <BoundaryBadge decision={selectedDiagramNode.boundaryDecision} />
                {isCountable(selectedDiagramNode) && (
                  <span className="font-heading font-bold text-sm text-[#0F3D2E]">{formatKg(calcReferenceKg(selectedDiagramNode))}</span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================== TAB 4: COMPLETE EXCEL WORKBOOK (ALL 5 SHEETS) ================== */}
      {tab === "register" && (
        <div className="ew-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE9E0] pb-3">
            <div>
              <h2 className="font-heading text-lg font-bold text-[#0F3D2E]">
                Amdavad 2030 Scope 1–2–3 Excel Workbook (All 5 Sheets Live)
              </h2>
              <p className="text-xs text-[#526B63]">
                100% verbatim export of <code>Amdavad 2030 - Scope 1-2-3 by Functional Area.xlsx</code>.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {[
                { k: "matrix" as const, label: "Matrix (40×23)" },
                { k: "register" as const, label: `Register (${visibleRegisterRows.length})` },
                { k: "heatmap" as const, label: "Heatmap (40 FAs)" },
                { k: "readme" as const, label: "Read me (20)" },
              ].map((v) => (
                <button
                  key={v.k}
                  onClick={() => setExcelSubView(v.k)}
                  className={`px-3 py-1.5 rounded-lg font-semibold border ${
                    excelSubView === v.k
                      ? "bg-[#0F3D2E] text-white border-[#0F3D2E]"
                      : "bg-white text-[#526B63] border-[#DCE9E0] hover:border-[#22A652]"
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          {excelSubView === "matrix" && (
            <ExcelMatrixView
              assignedFaNos={currentUser.assignedFaNos}
              onPromoteCell={(faNo, faName, header, scopeBand, text, rating) => {
                const catCode = header.split(":")[0].trim().replace("Cat ", "3.");
                const scope = (scopeBand.includes("1") ? "Scope 1" : scopeBand.includes("2") ? "Scope 2" : "Scope 3") as ScopeType;
                const match = EXCEL_REGISTER.find((r) => r.faNo === faNo && r.categoryCode === catCode);
                if (match) {
                  handlePromoteExcelRow(match);
                } else {
                  const id = `ACT-MX-${faNo}-${Date.now().toString().slice(-3)}`;
                  onUpsertActivity(
                    {
                      id,
                      faNo,
                      faName,
                      activityName: header,
                      description: text,
                      iocCategoryId: scope === "Scope 2" ? "1.5" : "1.19",
                      ghgCategoryCode: catCode,
                      scope,
                      responsibilitySphere: rating === "Shared" ? "Shared" : "OC",
                      inclusionState: rating === "Shared" ? "include_shared" : "unresolved",
                      boundaryDecision: rating === "Shared" ? "excluded" : "unresolved",
                      attributionSharePct: rating === "Shared" ? 0 : 100,
                      allocationBasis: "Promoted from Excel Matrix cell",
                      exclusionReason: rating === "Shared" ? text : "",
                      emissionSource: text,
                      sourceStream: "Confirm stream",
                      measurementMethod: "Manual",
                      unit: "units",
                      referenceQty: 0,
                      actualQty: null,
                      demoFactorKgPerUnit: 0,
                      factorLabel: "UNRESOLVED · Assign factor in Tool 2",
                      dataQuality: "Low",
                      ownerName: currentUser.name,
                      status: "draft",
                      reviewNote: `Promoted from Matrix (${faName} × ${header})`,
                      evidence: [],
                      monitoringPlan: {
                        responsibleOwner: currentUser.name,
                        trainingStatus: "Not started",
                        quantificationMethod: "TBD",
                        dataTemplate: header,
                        dataQualityStage: "Low (Spend proxy)",
                        calibrationSchedule: "TBD",
                        qaQcChecks: "Verify source identity",
                        lastUpdated: new Date().toISOString().slice(0, 10),
                        changeNote: "Promoted from Excel Matrix grid",
                      },
                    },
                    true
                  );
                  setSelectedActivityId(id);
                  setTab("activities");
                }
              }}
            />
          )}

          {excelSubView === "heatmap" && <ExcelHeatmapView assignedFaNos={currentUser.assignedFaNos} />}

          {excelSubView === "readme" && <ExcelReadmeView />}

          {excelSubView === "register" && (
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
                <p className="text-xs text-[#526B63]">
                  Click <strong>Promote</strong> to turn any row into a tracked Tool 1 activity.
                </p>
                <div className="flex flex-wrap gap-2 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#526B63] absolute left-2.5 top-2.5" />
                <input
                  value={searchQuery}
                  onChange={(e) => { setSearchQuery(e.target.value); setRegPage(1); }}
                  placeholder="Search source, FA, ID..."
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-[#DCE9E0] w-44"
                />
              </div>
              <select value={faFilter} onChange={(e) => { setFaFilter(e.target.value); setRegPage(1); }} disabled={currentUser.assignedFaNos.length === 1} className="rounded-lg border border-[#DCE9E0] px-2.5 py-1.5 bg-white">
                <option value="all">All 40 FAs</option>
                {EXCEL_FAS.map((f) => <option key={f.faNo} value={String(f.faNo)}>FA {String(f.faNo).padStart(2, "0")} · {f.name}</option>)}
              </select>
              <select value={scopeFilter} onChange={(e) => { setScopeFilter(e.target.value); setRegPage(1); }} className="rounded-lg border border-[#DCE9E0] px-2.5 py-1.5 bg-white">
                <option value="all">All Scopes</option>
                <option value="Scope 1">Scope 1</option>
                <option value="Scope 2">Scope 2</option>
                <option value="Scope 3">Scope 3</option>
              </select>
              <select value={ratingFilter} onChange={(e) => { setRatingFilter(e.target.value); setRegPage(1); }} className="rounded-lg border border-[#DCE9E0] px-2.5 py-1.5 bg-white">
                <option value="all">All Ratings</option>
                <option value="High">High (47)</option>
                <option value="Medium">Medium (129)</option>
                <option value="Low">Low (148)</option>
                <option value="Shared">Shared (229)</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[480px] border border-[#DCE9E0] rounded-xl">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FBF6] border-b border-[#DCE9E0] text-left text-[#526B63] sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">ID</th>
                  <th className="py-2.5 px-3 font-semibold">Functional Area</th>
                  <th className="py-2.5 px-3 font-semibold">Scope / Cat</th>
                  <th className="py-2.5 px-3 font-semibold">Emission Source</th>
                  <th className="py-2.5 px-3 font-semibold">Rating / Dedupe</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE9E0]/60">
                {pagedRegisterRows.map((row) => {
                  const dec = state.registerDecisions[row.id];
                  return (
                    <tr key={row.id} className="hover:bg-[#F8FBF6]">
                      <td className="py-2.5 px-3 font-semibold text-[#0F3D2E] whitespace-nowrap">
                        {row.id}
                        {dec && <div className="mt-1"><BoundaryBadge decision={dec.boundaryDecision} /></div>}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">FA {String(row.faNo).padStart(2, "0")} · {row.faName}</td>
                      <td className="py-2.5 px-3">
                        <ScopeBadge scope={row.scope} />
                        <div className="text-[10px] text-[#526B63] mt-0.5">{row.categoryCode} · {row.category}</div>
                      </td>
                      <td className="py-2.5 px-3 max-w-md">{row.emissionSource}</td>
                      <td className="py-2.5 px-3">
                        <RatingBadge rating={row.rating} />
                        {row.rating === "Shared" && row.bookedUnderFaNo && (
                          <div className="text-[10px] text-indigo-700 mt-0.5 font-medium">→ FA {row.bookedUnderFaNo}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
                        <button
                          onClick={() => {
                            setEditingRegRow(row);
                            setRegDecision(dec?.boundaryDecision || (row.rating === "Shared" ? "excluded" : "full"));
                            setRegOwner(dec?.ownerName || currentUser.name);
                            setRegNote(dec?.note || (row.rating === "Shared" ? `Booked under FA ${row.bookedUnderFaNo}` : ""));
                            setRegEvidence(dec?.evidenceRef || "");
                            setRegError("");
                          }}
                          className="px-2 py-1 rounded-lg border border-[#DCE9E0] bg-white hover:border-[#22A652] text-[11px] font-semibold text-[#0F3D2E]"
                        >
                          Screen
                        </button>
                        <button
                          onClick={() => handlePromoteExcelRow(row)}
                          className="px-2 py-1 rounded-lg bg-[#0F3D2E] text-white text-[11px] font-semibold hover:bg-[#175742]"
                        >
                          Promote
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between text-xs text-[#526B63]">
            <span>
              Page <strong className="text-[#0F3D2E]">{safeRegPage}</strong> of {totalRegPages} ({visibleRegisterRows.length} rows)
            </span>
            <div className="flex gap-1.5">
              <button
                disabled={safeRegPage <= 1}
                onClick={() => setRegPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE9E0] disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <button
                disabled={safeRegPage >= totalRegPages}
                onClick={() => setRegPage((p) => Math.min(totalRegPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE9E0] disabled:opacity-40"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {editingRegRow && (
            <div className="fixed inset-0 bg-[#0F3D2E]/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl border border-[#DCE9E0] shadow-ew-lg max-w-lg w-full p-5 space-y-4">
                <div>
                  <span className="text-kicker text-[#22A652]">{editingRegRow.id} · Boundary Decision</span>
                  <h3 className="font-heading text-base font-bold text-[#0F3D2E] mt-1">{editingRegRow.faName}</h3>
                  <p className="text-xs text-[#526B63]">{editingRegRow.emissionSource}</p>
                </div>
                {regError && <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">{regError}</div>}
                <div className="space-y-2.5 text-xs">
                  <select value={regDecision} onChange={(e) => setRegDecision(e.target.value as BoundaryDecision)} className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2">
                    <option value="full">Fully Included</option>
                    <option value="partial">Partially Included (proof required)</option>
                    <option value="excluded">Excluded (proof + note required)</option>
                    <option value="unresolved">Unresolved Data Gap</option>
                  </select>
                  <input value={regOwner} onChange={(e) => setRegOwner(e.target.value)} placeholder="Owner *" className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2" />
                  <textarea rows={2} value={regNote} onChange={(e) => setRegNote(e.target.value)} placeholder="Rationale *" className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2" />
                  <input value={regEvidence} onChange={(e) => setRegEvidence(e.target.value)} placeholder="Evidence / Permit / MoU Ref *" className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2" />
                </div>
                <div className="flex justify-end gap-2">
                  <button onClick={() => setEditingRegRow(null)} className="px-3.5 py-2 rounded-xl border border-[#DCE9E0] text-xs font-semibold">Cancel</button>
                  <button onClick={handleSaveRegDecision} className="px-4 py-2 rounded-xl bg-[#22A652] text-white text-xs font-semibold">Save Decision</button>
                </div>
              </div>
            </div>
          )}
            </div>
          )}
        </div>
      )}

      {/* ================== TAB 5: EDITABLE MONITORING PLAN CARDS (ISO 14064-3) ================== */}
      {tab === "monitoring" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleActivities.map((a) => {
            const isEditing = editingPlanId === a.id && planDraft;
            const hist = a.monitoringPlan.changeHistory || [
              { date: a.monitoringPlan.lastUpdated, actor: "Initial Seed", note: a.monitoringPlan.changeNote },
            ];
            return (
              <div key={a.id} className="ew-card p-4 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2 border-b border-[#DCE9E0] pb-2.5">
                  <div>
                    <span className="text-kicker text-[#22A652]">{a.id} · FA {String(a.faNo).padStart(2, "0")}</span>
                    <h3 className="font-heading text-sm font-bold text-[#0F3D2E] mt-0.5">{a.activityName}</h3>
                  </div>
                  {canWriteFa(currentUser, a.faNo) && (
                    <button
                      onClick={() => {
                        if (isEditing) {
                          setEditingPlanId(null);
                          setPlanDraft(null);
                        } else {
                          setEditingPlanId(a.id);
                          setPlanDraft({ ...a.monitoringPlan });
                          setPlanChangeNote("");
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg border border-[#DCE9E0] text-[11px] font-semibold text-[#0F3D2E] hover:border-[#22A652]"
                    >
                      {isEditing ? "Cancel" : "Edit Plan"}
                    </button>
                  )}
                </div>

                {isEditing && planDraft ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input value={planDraft.responsibleOwner} onChange={(e) => setPlanDraft({ ...planDraft, responsibleOwner: e.target.value })} placeholder="Owner" className="rounded border border-[#DCE9E0] px-2 py-1.5" />
                      <select value={planDraft.trainingStatus} onChange={(e) => setPlanDraft({ ...planDraft, trainingStatus: e.target.value as MonitoringPlan["trainingStatus"] })} className="rounded border border-[#DCE9E0] px-2 py-1.5 bg-white">
                        <option value="Not started">Not started</option>
                        <option value="Scheduled">Scheduled</option>
                        <option value="Completed">Completed</option>
                      </select>
                    </div>
                    <select value={planDraft.dataQualityStage} onChange={(e) => setPlanDraft({ ...planDraft, dataQualityStage: e.target.value as MonitoringPlan["dataQualityStage"] })} className="w-full rounded border border-[#DCE9E0] px-2 py-1.5 bg-white">
                      <option value="Low (Spend proxy)">Low (Spend proxy)</option>
                      <option value="Medium (Activity factor)">Medium (Activity factor)</option>
                      <option value="High (Primary meter/EPD)">High (Primary meter/EPD)</option>
                    </select>
                    <input value={planDraft.calibrationSchedule} onChange={(e) => setPlanDraft({ ...planDraft, calibrationSchedule: e.target.value })} placeholder="Calibration schedule" className="w-full rounded border border-[#DCE9E0] px-2 py-1.5" />
                    <input value={planDraft.qaQcChecks} onChange={(e) => setPlanDraft({ ...planDraft, qaQcChecks: e.target.value })} placeholder="QA/QC checks" className="w-full rounded border border-[#DCE9E0] px-2 py-1.5" />
                    <input value={planChangeNote} onChange={(e) => setPlanChangeNote(e.target.value)} placeholder="Change log note (required) *" className="w-full rounded border border-[#22A652] px-2 py-1.5" />
                    <button
                      onClick={() => {
                        if (!planChangeNote.trim()) return;
                        onUpdateMonitoringPlan(a.id, planDraft, planChangeNote.trim());
                        setEditingPlanId(null);
                        setPlanDraft(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22A652] text-white font-semibold"
                    >
                      <Save className="w-3.5 h-3.5" /> Save &amp; Log Revision
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div><strong className="text-[#526B63]">1. Owner &amp; Training:</strong> {a.monitoringPlan.responsibleOwner} · <span className="font-semibold text-[#0F3D2E]">{a.monitoringPlan.trainingStatus}</span></div>
                    <div><strong className="text-[#526B63]">2. Method / Template:</strong> {a.monitoringPlan.quantificationMethod} ({a.monitoringPlan.dataTemplate})</div>
                    <div><strong className="text-[#526B63]">3. DQ Stage:</strong> <span className="font-semibold text-[#0F3D2E]">{a.monitoringPlan.dataQualityStage}</span></div>
                    <div><strong className="text-[#526B63]">4. Calibration / QA:</strong> {a.monitoringPlan.calibrationSchedule} · {a.monitoringPlan.qaQcChecks}</div>
                    <div className="bg-[#F8FBF6] rounded-lg p-2 border border-[#DCE9E0] space-y-1">
                      <div className="text-[10px] font-bold uppercase text-[#526B63]">5. Timestamped Change History ({hist.length})</div>
                      {hist.slice(0, 3).map((h, i) => (
                        <div key={i} className="text-[11px] text-[#102A2A]">
                          <span className="font-semibold">{h.date}</span> ({h.actor}): {h.note}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ================== TAB 6: 29-CATEGORY CHECKLIST & MATERIALITY MATRIX ================== */}
      {tab === "checklist" && (
        <div className="space-y-5">
          <MaterialityMatrix activities={state.activities} />
          {!isAdmin(currentUser) && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Master 29-Category Checklist edits require <strong>Sustainability Admin</strong> authority (enforced server-side).
            </div>
          )}
          <Category29Checklist
            checklist={state.categoryChecklist || {}}
            currentUser={currentUser}
            onSave={onUpdateCategoryChecklist}
          />
        </div>
      )}

      {/* ================== TAB 7: 23 GHG PROTOCOL CATEGORIES REF ================== */}
      {tab === "taxonomy" && (
        <div className="ew-card p-5 space-y-3">
          <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
            23 GHG Protocol Categories (Verbatim from Excel `Categories` Sheet)
          </h2>
          <div className="divide-y divide-[#DCE9E0]/60 text-xs">
            {EXCEL_CATS.map((c) => (
              <div key={c.code} className="py-2.5 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#102A2A]">{c.code} · {c.category}</span>
                  <ScopeBadge scope={c.scope} />
                </div>
                <div className="text-[11px] text-[#526B63]">{c.description}</div>
                <div className="text-[10px] text-[#0F3D2E]">
                  <strong>Data:</strong> {c.dataToCollect} · <strong>Unit:</strong> {c.unit} · <strong>Factor:</strong> {c.factorSource}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
