import re
from fastapi import APIRouter, Depends
from app.core.auth import Principal, require_permission
from app.models.course import CodeEvalRequest

router = APIRouter(prefix="/api/evaluator", tags=["evaluator"])


@router.post("/evaluate")
def evaluate_code(
    req: CodeEvalRequest,
    _: Principal = Depends(require_permission("concept:submit")),
):
    """
    Safe static criteria evaluator for the prototype.
    Expand in Phase 3 by dispatching execution criteria to isolated containers / Judge0.
    """
    results = []
    for crit in req.criteria:
        kind = crit.get("kind", "regex-required")
        expr = crit.get("expression", "")
        weight = int(crit.get("weight", 10))
        if kind == "regex-required":
            passed = bool(re.search(expr, req.code, flags=re.MULTILINE))
            msg = "Matched required pattern." if passed else f"Missing pattern: {expr}"
        elif kind == "regex-forbidden":
            passed = not bool(re.search(expr, req.code, flags=re.MULTILINE))
            msg = "Clean of forbidden pattern." if passed else f"Forbidden pattern found: {expr}"
        else:
            passed = False
            msg = "Runtime execution assertions require isolated sandbox runner (Phase 3)."
        results.append(
            {
                "criterionId": crit.get("id", ""),
                "label": crit.get("label", ""),
                "passed": passed,
                "weight": weight,
                "message": msg,
            }
        )

    total = sum(r["weight"] for r in results) or 1
    earned = sum(r["weight"] for r in results if r["passed"])
    return {
        "passedAll": all(r["passed"] for r in results),
        "scorePercent": round((earned / total) * 100),
        "results": results,
    }
