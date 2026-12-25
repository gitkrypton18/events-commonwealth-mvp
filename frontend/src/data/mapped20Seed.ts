import { ActivityRecord, ScopeType } from "../types";

// Pre-seeded remaining 15 of the 20 mapped Functional Areas (Prototype Architecture Proposal pp. 7-11)
// Together with FA 01 (Accomm), FA 08 (Catering), FA 11 (Waste), FA 22 (Logistics), FA 25 (Office Admin),
// this completes all 20 mapped FA workspaces (~40+ example data-collection points).
function mk(
  id: string,
  faNo: number,
  faName: string,
  activityName: string,
  iocCategoryId: string,
  ghgCategoryCode: string,
  scope: ScopeType,
  emissionSource: string,
  sourceStream: string,
  measurementMethod: ActivityRecord["measurementMethod"],
  unit: string,
  referenceQty: number,
  demoFactorKgPerUnit: number,
  boundaryDecision: ActivityRecord["boundaryDecision"] = "full",
  attributionSharePct = 100
): ActivityRecord {
  const today = "2026-12-25";
  const ownerName = `FA ${String(faNo).padStart(2, "0")} Lead`;
  return {
    id,
    faNo,
    faName,
    activityName,
    description: `${emissionSource} → ${sourceStream} (seeded from Prototype Proposal pp. 7–11).`,
    iocCategoryId,
    ghgCategoryCode,
    scope,
    responsibilitySphere: boundaryDecision === "partial" ? "Shared" : scope === "Scope 3" ? "Delivery Partner" : "OCOG",
    inclusionState: boundaryDecision === "partial" ? "partial" : scope === "Scope 3" ? "include_shared" : "include_ocog",
    boundaryDecision,
    attributionSharePct,
    allocationBasis: boundaryDecision === "partial" ? `${attributionSharePct}% illustrative Games share` : "100% Games-attributable",
    exclusionReason: "",
    emissionSource,
    sourceStream,
    measurementMethod,
    unit,
    referenceQty,
    actualQty: null,
    demoFactorKgPerUnit,
    factorLabel:
      demoFactorKgPerUnit > 0
        ? `SYNTHETIC DEMO · ${demoFactorKgPerUnit} kgCO₂e/${unit}`
        : "UNRESOLVED · Awaiting approved factor",
    dataQuality: demoFactorKgPerUnit > 0 ? "Medium" : "Low",
    ownerName,
    status: "draft",
    reviewNote: "Pre-configured lean workspace (Prototype Proposal pp. 7–11).",
    evidence: [],
    monitoringPlan: {
      responsibleOwner: ownerName,
      trainingStatus: "Not started",
      quantificationMethod: `${unit} × approved factor × share`,
      dataTemplate: `IOC Cat ${iocCategoryId} · GHG ${ghgCategoryCode} Template v1`,
      dataQualityStage: demoFactorKgPerUnit > 0 ? "Medium (Activity factor)" : "Low (Spend proxy)",
      calibrationSchedule: "Quarterly review prior to Games",
      qaQcChecks: "Confirm canonical source & avoid double-counting",
      lastUpdated: today,
      changeNote: "Seeded from Prototype Architecture Proposal pp. 7–11",
      changeHistory: [{ date: today, actor: "System Seed", note: "Initial lean FA workspace mapping" }],
    },
  };
}

export const MAPPED_REMAINING_15_FAS: ActivityRecord[] = [
  // FA 04: Arrivals & Departures
  mk("ACT-FA04-01", 4, "Arrivals and Departures", "Airport & Rail Transfers", "1.15", "3.4", "Scope 3", "Shuttle / transfer operator", "Vehicle-km / fuel", "Log", "km", 12000, 0.18, "partial", 100),
  mk("ACT-FA04-02", 4, "Arrivals and Departures", "Inbound Games Family Journeys", "3.2", "3.6", "Scope 3", "Travel carriers", "Passenger-km", "Survey", "pkm", 85000, 0.15, "partial", 100),
  // FA 06: Brand, Image and Look
  mk("ACT-FA06-01", 6, "Brand, Image and Look of the Games", "Signage Production (Recycled)", "1.4", "3.1", "Scope 3", "Printing & material vendor", "Material mass (kg)", "Invoice", "kg", 2400, 2.2),
  mk("ACT-FA06-02", 6, "Brand, Image and Look of the Games", "Temporary Branding Hire", "1.4", "3.1", "Scope 3", "Hired display supplier", "Hired unit-days / kg", "Invoice", "kg", 1500, 1.1, "partial", 60),
  // FA 07: Broadcasting and Media Rights
  mk("ACT-FA07-01", 7, "Broadcasting and Media Rights", "Broadcast Compound Electricity", "1.5", "2.1", "Scope 2", "Venue / dedicated submeter", "Grid electricity", "Meter", "kWh", 18000, 0.7, "partial", 80),
  mk("ACT-FA07-02", 7, "Broadcasting and Media Rights", "Broadcast AV Equipment Hire", "1.7", "3.1", "Scope 3", "Rented AV vendor", "Equipment units", "PO", "unit", 120, 45),
  // FA 09: Ceremonies
  mk("ACT-FA09-01", 9, "Ceremonies", "Temporary Stage & Overlay Assets", "1.11", "3.1", "Scope 3", "Stage supplier", "Material mass (kg)", "Invoice", "kg", 4500, 1.8, "partial", 75),
  mk("ACT-FA09-02", 9, "Ceremonies", "Show Electricity & Lighting", "1.11", "2.1", "Scope 2", "Dedicated show submeter", "Grid electricity", "Meter", "kWh", 14000, 0.7, "partial", 100),
  // FA 10: City Operations and Live Sites
  mk("ACT-FA10-01", 10, "City Operations and Live Sites", "Live-Site Fan Zone Power", "1.18", "2.1", "Scope 2", "Site meter / generator", "Grid electricity", "Meter", "kWh", 9500, 0.7, "partial", 100),
  mk("ACT-FA10-02", 10, "City Operations and Live Sites", "Incremental Municipal Services", "3.6", "3.1", "Scope 3", "AMC city-funded uplift", "Games-attributable increment", "Manual", "unit", 10, 0, "unresolved", 50),
  // FA 18: Games Village Development and Operations
  mk("ACT-FA18-01", 18, "Games Village Development and Operations", "Village Operations Electricity", "1.5", "2.1", "Scope 2", "Utility meter", "Grid electricity", "Meter", "kWh", 32000, 0.7, "partial", 100),
  mk("ACT-FA18-02", 18, "Games Village Development and Operations", "Village Facility Upgrade BOQ", "2.2", "3.2", "Scope 3", "Construction contractor", "Embodied materials (t)", "Invoice", "t", 120, 420, "partial", 40),
  // FA 19: King's Baton Relay
  mk("ACT-FA19-01", 19, "King’s Baton Relay", "Relay Transport Fleet", "1.12", "1.2", "Scope 1", "Controlled relay fleet", "Vehicle-km / fuel", "Log", "km", 4500, 0.21),
  mk("ACT-FA19-02", 19, "King’s Baton Relay", "Local Baton Audience Travel", "3.3", "3.9", "Scope 3", "Community attendees", "Passenger-km", "Survey", "pkm", 28000, 0.05, "partial", 100),
  // FA 24: Merchandising and Licensing
  mk("ACT-FA24-01", 24, "Merchandising and Licensing", "Licensed Merchandise Products", "1.9", "3.1", "Scope 3", "Apparel/goods supplier", "Product mass (kg)", "Invoice", "kg", 3200, 4.5),
  mk("ACT-FA24-02", 24, "Merchandising and Licensing", "Merchandise Packaging", "1.9", "3.1", "Scope 3", "Packaging supplier", "Packaging mass (kg)", "Invoice", "kg", 650, 1.9),
  // FA 27: Procurement
  mk("ACT-FA27-01", 27, "Procurement", "Hire-vs-Buy Equipment Packages", "1.3", "3.1", "Scope 3", "Contracted rental suppliers", "Hired unit-equivalents", "PO", "unit", 450, 22, "partial", 100),
  mk("ACT-FA27-02", 27, "Procurement", "Purchased Indirect Services", "1.19", "3.1", "Scope 3", "Non-mapped service vendors", "Spend proxy (₹ lakh)", "Invoice", "INR-L", 25, 180),
  // FA 31: Spectator Services
  mk("ACT-FA31-01", 31, "Spectator Services", "Spectator Travel to Venues", "3.2", "3.9", "Scope 3", "Ticketing origin model", "Passenger-km", "Survey", "pkm", 180000, 0.08, "partial", 100),
  mk("ACT-FA31-02", 31, "Spectator Services", "Spectator Hotel Stays", "3.4", "3.9", "Scope 3", "Host-city hotels", "Guest-nights", "Survey", "guest-night", 4500, 15, "partial", 100),
  // FA 33: Sport
  mk("ACT-FA33-01", 33, "Sport", "Sports Equipment Provision", "1.6", "3.1", "Scope 3", "Federation gear supplier", "Equipment units", "PO", "unit", 380, 18),
  mk("ACT-FA33-02", 33, "Sport", "Competition Field Lighting (Share)", "1.5", "2.1", "Scope 2", "Venue sports meter", "Grid electricity", "Meter", "kWh", 15000, 0.7, "partial", 60),
  // FA 35: Technology
  mk("ACT-FA35-01", 35, "Technology", "IT Hardware & Devices", "1.7", "3.2", "Scope 3", "Hardware leasing vendor", "Devices / laptops", "PO", "unit", 210, 140),
  mk("ACT-FA35-02", 35, "Technology", "Cloud & Broadcast Compute", "1.7", "3.1", "Scope 3", "Cloud / data centre provider", "Allocated kWh", "Invoice", "kWh", 8500, 0.7, "partial", 100),
  // FA 38: Transportation
  mk("ACT-FA38-01", 38, "Transportation", "Official Games Fleet (EV + CNG/ICE)", "1.15", "1.2", "Scope 1", "OC-contracted pool & bus fleet", "Vehicle-km", "Log", "km", 42000, 0.16),
  mk("ACT-FA38-02", 38, "Transportation", "Workforce Shuttle Buses", "1.16", "3.7", "Scope 3", "Shuttle operator", "Passenger-km", "Log", "pkm", 65000, 0.04),
  // FA 39: Venue Development and Operations
  mk("ACT-FA39-01", 39, "Venue Development and Operations", "Competition Venue Grid Power", "1.5", "2.1", "Scope 2", "Venue utility meters", "Grid electricity", "Meter", "kWh", 62000, 0.7, "full", 100),
  mk("ACT-FA39-02", 39, "Venue Development and Operations", "Venue Upgrade Works (Table 30)", "2.1", "3.2", "Scope 3", "Infrastructure contractor", "Upgrade materials (t)", "Invoice", "t", 85, 450, "partial", 100),
  // FA 40: Workforce and Volunteers
  mk("ACT-FA40-01", 40, "Workforce and Volunteers", "Volunteer & Staff Commuting", "1.16", "3.7", "Scope 3", "Shared commute template", "Passenger-km", "Survey", "pkm", 54000, 0.05),
  mk("ACT-FA40-02", 40, "Workforce and Volunteers", "Uniforms & Volunteer Kits", "1.8", "3.1", "Scope 3", "Garment supplier", "Uniform kits", "PO", "unit", 3500, 6.2),
];
