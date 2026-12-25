from fastapi import HTTPException, status


def validate_activity_rules(payload: dict, evidence_count: int) -> None:
    """Server-side enforcement of Tool 1 governance rules (mirrors UI gates)."""
    owner = str(payload.get("ownerName") or "").strip()
    if not owner:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Rule Enforced: 'No Owner, No Save' — ownerName is required.",
        )

    bd = str(payload.get("boundaryDecision") or "unresolved")
    if bd not in ("full", "partial", "excluded", "unresolved"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid boundaryDecision: {bd}",
        )

    share = float(payload.get("attributionSharePct", 100))
    if share < 0 or share > 100:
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

    if bd in ("excluded", "partial") and not payload.get("isSharedReference"):
        # Require either persisted evidence rows or inline evidence list
        inline_ev = payload.get("evidence") or []
        if evidence_count + len(inline_ev) == 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Evidence Locker Gate: attach at least 1 proof item before saving as Excluded or Partial.",
            )
