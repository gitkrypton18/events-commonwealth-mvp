import { DemoUser, ToolKey } from "../types";

export function isAdmin(user: DemoUser): boolean {
  return user.role === "admin";
}

export function canReview(user: DemoUser): boolean {
  return user.role === "admin" || user.role === "reviewer";
}

export function canFreeze(user: DemoUser): boolean {
  return user.role === "admin" || user.role === "reviewer";
}

export function isReadOnlyRole(user: DemoUser): boolean {
  return user.role === "leadership";
}

export function canWriteAny(user: DemoUser): boolean {
  return user.role !== "leadership" && user.role !== "reviewer";
}

export function canWriteFa(user: DemoUser, faNo?: number): boolean {
  if (user.role === "admin") return true;
  if (user.role === "leadership" || user.role === "reviewer") return false;
  if (faNo === undefined) return user.assignedFaNos.length > 0;
  return user.assignedFaNos.includes(faNo);
}

export function canFaApprove(user: DemoUser, faNo?: number): boolean {
  if (user.role === "admin") return true;
  if (user.role === "fa_owner" || user.role === "fa_office" || user.role === "fa_catering" || user.role === "fa_accommodation") {
    if (faNo === undefined) return true;
    return user.assignedFaNos.includes(faNo);
  }
  return false;
}

export function canTechReview(user: DemoUser): boolean {
  return user.role === "admin" || user.role === "tech_reviewer" || user.role === "reviewer";
}

export function allowedNavKeys(user: DemoUser): ToolKey[] {
  if (user.role === "admin") {
    return ["overview", "tool1", "tool2", "tool3", "tool4", "tool5"];
  }
  if (user.role === "data_entry") {
    return ["tool2"];
  }
  if (user.role === "reviewer" || user.role === "tech_reviewer") {
    return ["overview", "tool1", "tool2", "tool5"];
  }
  if (user.role === "leadership") {
    return ["overview", "tool1", "tool2", "tool3", "tool5"];
  }
  // FA Owners & Multi-Service Delivery Partner: focused operational workspace
  return ["tool1", "tool2", "tool4"];
}
