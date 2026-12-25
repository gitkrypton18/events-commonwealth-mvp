import { IOCCategory } from "../types";

// Verbatim taxonomy adapted from Annex B pp. 38-40 (IOC Carbon Footprint Methodology Table 7)
export const IOC_CATEGORIES: IOCCategory[] = [
  // Sphere 1: Preparations & Operations (19 categories)
  { id: "1.1", sphere: "Preparations & Operations", label: "HQ offices", defaultFa: "Office Administration", typicalInputs: "Office utility use, supplies, business activity; not duplicated venue energy." },
  { id: "1.2", sphere: "Preparations & Operations", label: "Organizer logistics", defaultFa: "Logistics", typicalInputs: "Freight mass/distance, storage, shipment evidence." },
  { id: "1.3", sphere: "Preparations & Operations", label: "Temporary structures", defaultFa: "Venue Development & Operations", typicalInputs: "Overlay BOQ, material mass, hire duration and reuse allocation." },
  { id: "1.4", sphere: "Preparations & Operations", label: "Games look / branding", defaultFa: "Brand, Image & Look", typicalInputs: "Signage, banners, branding material quantities and reuse." },
  { id: "1.5", sphere: "Preparations & Operations", label: "Energy", defaultFa: "Venue Development & Operations", typicalInputs: "Electricity kWh, fuel units, meter and tariff evidence." },
  { id: "1.6", sphere: "Preparations & Operations", label: "Sports equipment", defaultFa: "Sport", typicalInputs: "Equipment type, quantity, source, hire vs purchase." },
  { id: "1.7", sphere: "Preparations & Operations", label: "IT and electronics", defaultFa: "Technology", typicalInputs: "Devices, procurement/service data, applicable allocation." },
  { id: "1.8", sphere: "Preparations & Operations", label: "Organizer uniforms", defaultFa: "Workforce & Volunteers", typicalInputs: "Garment count/material, supplier evidence." },
  { id: "1.9", sphere: "Preparations & Operations", label: "Merchandise", defaultFa: "Merchandising & Licensing", typicalInputs: "Product quantities/materials/packaging where eligible." },
  { id: "1.10", sphere: "Preparations & Operations", label: "Food services", defaultFa: "Catering", typicalInputs: "Meals or ingredients by type, weights; avoid duplicate spend/physical estimates." },
  { id: "1.11", sphere: "Preparations & Operations", label: "Ceremonies", defaultFa: "Ceremonies", typicalInputs: "Production materials, power/services; route related records once." },
  { id: "1.12", sphere: "Preparations & Operations", label: "Baton relay operations", defaultFa: "King’s Baton Relay", typicalInputs: "Organizer-funded relay activity; separately tag associated travel." },
  { id: "1.13", sphere: "Preparations & Operations", label: "Waste", defaultFa: "Cleaning & Waste Management", typicalInputs: "Mass by waste stream, treatment and destination; evidence." },
  { id: "1.14", sphere: "Preparations & Operations", label: "Organizer security", defaultFa: "Security", typicalInputs: "Aggregate relevant resource and purchased services only." },
  { id: "1.15", sphere: "Preparations & Operations", label: "Organizer ground transport", defaultFa: "Transportation", typicalInputs: "Fleet fuel, vehicle distance, occupancy or service evidence." },
  { id: "1.16", sphere: "Preparations & Operations", label: "Workforce venue travel", defaultFa: "Workforce / Transport", typicalInputs: "Commuting mode, trip distance, workforce coverage." },
  { id: "1.17", sphere: "Preparations & Operations", label: "Organizer accommodation", defaultFa: "Accommodation", typicalInputs: "Guest-nights, hotel type and source; separate spectator stays." },
  { id: "1.18", sphere: "Preparations & Operations", label: "Live sites", defaultFa: "City Operations & Live Sites", typicalInputs: "Live-site power, logistics, materials and service use." },
  { id: "1.19", sphere: "Preparations & Operations", label: "Other operations", defaultFa: "Assigned FA owner", typicalInputs: "Document category rationale; no unexplained Others bucket." },

  // Sphere 2: Permanent Infrastructure (3 categories)
  { id: "2.1", sphere: "Permanent Infrastructure", label: "Competition venue construction", defaultFa: "Venue Development & Operations", typicalInputs: "Project BOQ, LCA and Games-attributable share." },
  { id: "2.2", sphere: "Permanent Infrastructure", label: "Non-competition venue works", defaultFa: "Games Village / Venue Dev", typicalInputs: "Accommodation and support facility works, attribution." },
  { id: "2.3", sphere: "Permanent Infrastructure", label: "Related urban / transport works", defaultFa: "Government / Transport", typicalInputs: "Project baseline, funding and attributable increment." },

  // Sphere 3: Associated Activities (7 categories)
  { id: "3.1", sphere: "Associated Activities", label: "Other parties’ uniforms", defaultFa: "CGA Relations / Workforce", typicalInputs: "Associated clothing where included; source and ownership." },
  { id: "3.2", sphere: "Associated Activities", label: "Travel to host and venues", defaultFa: "Ticketing / Spectator Services", typicalInputs: "Spectator/teams origin, mode, distance, survey sample." },
  { id: "3.3", sphere: "Associated Activities", label: "Spectator relay travel", defaultFa: "King’s Baton Relay", typicalInputs: "Associated audience trip estimates; no organizer duplication." },
  { id: "3.4", sphere: "Associated Activities", label: "Other parties’ stays", defaultFa: "Accommodation / Spectator Services", typicalInputs: "Guest-night estimates, attendee type and method." },
  { id: "3.5", sphere: "Associated Activities", label: "Partner hospitality spaces", defaultFa: "CGA / Sponsorship", typicalInputs: "Associated venue, equipment and energy as approved." },
  { id: "3.6", sphere: "Associated Activities", label: "City operations", defaultFa: "City Operations / AMC liaison", typicalInputs: "Incremental attributable services; exclude unrelated activity." },
  { id: "3.7", sphere: "Associated Activities", label: "Other associated activity", defaultFa: "Assigned FA", typicalInputs: "Document materiality, assumptions and approval. No speculative totals." },
];
