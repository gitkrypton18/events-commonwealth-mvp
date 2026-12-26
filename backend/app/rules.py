import math
from fastapi import HTTPException, status

VALID_SCOPES = ("Scope 1", "Scope 2", "Scope 3")
VALID_BOUNDARIES = ("full", "partial", "excluded", "unresolved")
VALID_STATUSES = ("draft", "submitted", "tech_reviewed", "fa_approved", "approved", "verified", "returned")
SPEND_UNITS = {"inr", "inr-l", "inr-cr", "usd", "gbp", "eur", "spend"}


def is_spend_based(unit: str | None, factor_id: str | None) -> bool:
    u = str(unit or "").strip().lower()
    fid = str(factor_id or "").strip().upper()
    return u in SPEND_UNITS or "SPEND" in fid or fid.startswith("EF-EEIO-")


def _check_finite_nonneg(val, field: str) -> None:
    if val is None:
        return
    try:
        f = float(val)
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid numeric value for {field}.",
        )
    if not math.isfinite(f) or f < 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{field} must be a finite non-negative number.",
        )


def validate_activity_rules(payload: dict, evidence_count: int) -> None:
    """Strict server-side enforcement of Tool 1 & GHG governance rules."""
    owner = str(payload.get("ownerName") or "").strip()
    if not owner:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Rule Enforced: 'No Owner, No Save' — ownerName is required.",
        )

    fa_no = payload.get("faNo")
    try:
        fa_int = int(fa_no)
    except (TypeError, ValueError):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="faNo must be an integer 1..40.")
    if fa_int < 1 or fa_int > 40:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="faNo must be between 1 and 40.")

    scope = str(payload.get("scope") or "Scope 3")
    if scope not in VALID_SCOPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid scope '{scope}'. Allowed: {', '.join(VALID_SCOPES)}.",
        )

    bd = str(payload.get("boundaryDecision") or "unresolved")
    if bd not in VALID_BOUNDARIES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid boundaryDecision: {bd}",
        )

    for qf in ("initialQty", "referenceQty", "revisedQty", "actualQty"):
        _check_finite_nonneg(payload.get(qf), qf)

    try:
        share = float(payload.get("attributionSharePct", 100))
    except (TypeError, ValueError):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="attributionSharePct must be numeric.")
    if not math.isfinite(share) or share < 0 or share > 100:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="attributionSharePct must be between 0 and 100.",
        )

    if bd == "excluded":
        reason = str(payload.get("exclusionReason") or "").strip()
        if not reason:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="ISO 14064-1 Rule: exclusionReason is required for Excluded activities.",
            )
        mat = payload.get("materiality") or {}
        if int(mat.get("carbonImpact") or 0) >= 4 and len(reason) < 30:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="ISO 14064-1 Significance Gate: excluding a high-impact source requires detailed rationale (>=30 chars).",
            )

    # Item 2: Gate 1 Pre-Screening check (non-emitting requires one-line justification)
    screening = payload.get("screening") or {}
    if screening:
        in_scope = screening.get("inGamesScope")
        gen_em = screening.get("generatesEmissions")
        if in_scope is False or gen_em is False:
            just = str(screening.get("nonEmittingJustification") or payload.get("exclusionReason") or "").strip()
            if not just:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Gate 1 Rule: A one-line justification is required when marking an activity Non-Emitting / Out of Scope.",
                )

    # Item 4: Strict separation of duties between Data Entry and Approver
    de_email = str(payload.get("dataEntryEmail") or "").strip().lower()
    ap_email = str(payload.get("approverEmail") or "").strip().lower()
    if de_email and ap_email and de_email == ap_email:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Governance Rule: The Data Entry Responsible user cannot be the Approver (strict separation of duties).",
        )

    # Item 7 (Ch. 9 Sec 9.1): Block large-scale existing hydropower from being claimed as green power
    if payload.get("isLargeHydro") and str(payload.get("scope2Claim") or "").lower() == "market":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="IOC Chapter 9.1 Rule: Large-scale existing hydropower cannot be claimed as market-based green power.",
        )

    # Item 7 (Ch. 9 Sec 9.4): VIK actual-cost check on spend-based rows
    ch9 = payload.get("ch9") or {}
    if ch9.get("isVik") and (ch9.get("vikActualCostInr") is None or float(ch9.get("vikActualCostInr") or 0) <= 0):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="IOC Chapter 9.4 Rule: Value-in-Kind (VIK) entries require a positive actual-cost estimate (vikActualCostInr).",
        )

    if bd in ("excluded", "partial") and not payload.get("isSharedReference"):
        inline_ev = payload.get("evidence") or []
        is_non_emitting = bool(screening.get("isNonEmitting")) or (screening.get("inGamesScope") is False) or (screening.get("generatesEmissions") is False)
        if not is_non_emitting and evidence_count + len(inline_ev) == 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Evidence Locker Gate: attach at least 1 proof item before saving as Excluded or Partial.",
            )
