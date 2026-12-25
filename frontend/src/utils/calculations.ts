import { ActivityRecord, ScopeType } from "../types";

export function isCountable(a: ActivityRecord): boolean {
  return (
    (a.boundaryDecision === "full" || a.boundaryDecision === "partial") &&
    !a.isSharedReference
  );
}

export function isUnresolvedOrMissingFactor(a: ActivityRecord): boolean {
  return a.boundaryDecision === "unresolved" || (isCountable(a) && a.demoFactorKgPerUnit <= 0);
}

export function calcReferenceKg(a: ActivityRecord): number {
  if (!isCountable(a) || a.demoFactorKgPerUnit <= 0) return 0;
  return Number((a.referenceQty * a.demoFactorKgPerUnit * (a.attributionSharePct / 100)).toFixed(4));
}

export function calcActualKg(a: ActivityRecord): number | null {
  if (!isCountable(a) || a.demoFactorKgPerUnit <= 0) return null;
  if (a.actualQty === null) return null;
  return Number((a.actualQty * a.demoFactorKgPerUnit * (a.attributionSharePct / 100)).toFixed(4));
}

export function summarizeByScope(activities: ActivityRecord[]) {
  const scopes: ScopeType[] = ["Scope 1", "Scope 2", "Scope 3"];
  return scopes.map((scope) => {
    const items = activities.filter((a) => a.scope === scope);
    const refKg = items.reduce((s, a) => s + calcReferenceKg(a), 0);
    const actValues = items.map(calcActualKg).filter((v): v is number => v !== null);
    const actKg = actValues.reduce((s, v) => s + v, 0);
    const hasActual = actValues.length > 0;
    return {
      scope,
      refKg: Number(refKg.toFixed(2)),
      actKg: hasActual ? Number(actKg.toFixed(2)) : 0,
      hasActual,
      count: items.filter(isCountable).length,
    };
  });
}

export function formatKg(kg: number): string {
  if (Math.abs(kg) >= 1000) {
    return `${(kg / 1000).toFixed(3)} t`;
  }
  return `${kg.toLocaleString("en-IN", { maximumFractionDigits: 1 })} kg`;
}
