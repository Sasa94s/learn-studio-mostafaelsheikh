import re
from fastapi import APIRouter, Depends
from app.core.auth import Principal, require_permission
from app.models.course import CodeEvalRequest

router = APIRouter(prefix="/api/evaluator", tags=["evaluator"])


@router.post("/evaluate")
def evaluate_code(
    req: CodeEvalRequest,
    principal: Principal = Depends(require_permission("concept:submit")),
):
    """
    Safe static criteria evaluator for the prototype.
    Expand in Phase 3 by dispatching execution criteria to isolated containers / Judge0.
    """
    results = []
    # Learners never see hidden tests' labels, patterns or messages (mirrors redactForLearner).
    redact = principal.role == "learner"
    hidden_n = 0
    for crit in req.criteria:
        kind = crit.get("kind", "regex-required")
        expr = crit.get("expression", "")
        weight = int(crit.get("weight", 10))
        if kind in ("regex-required", "regex-forbidden"):
            try:
                found = bool(re.search(expr, req.code, flags=re.MULTILINE))
            except re.error as err:
                passed, msg = False, f"Invalid pattern in this test: {err}"
            else:
                if kind == "regex-required":
                    passed = found
                    msg = "Matched required pattern." if passed else f"Missing pattern: {expr}"
                else:
                    passed = not found
                    msg = "Clean of forbidden pattern." if passed else f"Forbidden pattern found: {expr}"
        else:
            passed = False
            msg = "Runtime execution assertions require isolated sandbox runner (Phase 3)."
        label = crit.get("label", "")
        if redact and crit.get("hidden"):
            hidden_n += 1
            label = f"Hidden test {hidden_n}"
            msg = "Passed." if passed else "Failed."
        results.append(
            {
                "criterionId": crit.get("id", ""),
                "label": label,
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
