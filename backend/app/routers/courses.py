import json

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.auth import ROLE_PERMISSIONS, Principal, require_permission
from app.models.course import CourseModel, ProjectSubmissionModel

router = APIRouter(prefix="/api/courses", tags=["courses"])

# In-memory stores for the prototype; a PostgreSQL repository replaces these in Option B.
_COURSES_DB: dict[str, dict] = {}
_SUBMISSIONS_DB: list[dict] = []

STAFF_ROLES = {"owner", "reviewer", "author"}


def _content(lesson: dict) -> str:
    """The lesson without its review fields: what a reviewer approves."""
    body = {k: v for k, v in lesson.items() if k not in ("contentSource", "reviewerSignoff")}
    return json.dumps(body, sort_keys=True, ensure_ascii=False)


def check_lesson_governance(principal: Principal, lesson: dict, stored: dict | None) -> None:
    """
    بإشراف مصطفى (human-supervised) needs an owner or reviewer sign-off on this exact content.
    - The AI pipeline's lessons are always ai-generated.
    - A non-approver may resave a reviewed lesson only if its content and sign-off are unchanged.
    - A new or changed sign-off must be in the approver's own name.
    """
    source = lesson.get("contentSource")
    signoff = lesson.get("reviewerSignoff")
    if source not in ("human-supervised", "ai-generated"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Lesson {lesson.get('id')}: invalid contentSource.")
    if source == "ai-generated":
        if signoff:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail="AI-generated lessons carry no reviewer sign-off.")
        return
    if principal.role == "ai_pipeline":
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="AI pipeline lessons must be labelled ai-generated.")
    if not isinstance(signoff, dict) or not signoff.get("approvedBy") or not signoff.get("approvedAt"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Human-supervised lessons need a reviewer sign-off.")

    unchanged = (
        stored is not None
        and stored.get("contentSource") == "human-supervised"
        and stored.get("reviewerSignoff") == signoff
        and _content(stored) == _content(lesson)
    )
    if unchanged:
        return
    if "governance:approve_human" not in ROLE_PERMISSIONS[principal.role]:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            detail="Only Owner or Reviewer may assign 'human-supervised' governance.",
        )
    if str(signoff["approvedBy"]).lower() != principal.email.lower():
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="A new sign-off must be in your own name.")


@router.get("")
def list_courses(_: Principal = Depends(require_permission("course:read"))):
    return list(_COURSES_DB.values())


@router.post("")
def upsert_course(
    course: CourseModel,
    principal: Principal = Depends(require_permission("course:write")),
):
    previous = {l.get("id"): l for l in _COURSES_DB.get(course.id, {}).get("lessons", [])}
    for lesson in course.lessons:
        check_lesson_governance(principal, lesson, previous.get(lesson.get("id")))
    _COURSES_DB[course.id] = course.model_dump(exclude={"themeId"} if course.themeId is None else None)
    return list(_COURSES_DB.values())


@router.get("/submissions")
def list_submissions(principal: Principal = Depends(require_permission("course:read"))):
    if principal.role in STAFF_ROLES:
        return _SUBMISSIONS_DB
    return [s for s in _SUBMISSIONS_DB if s.get("learnerEmail", "").lower() == principal.email.lower()]


@router.post("/submissions")
def submit_project(
    record: ProjectSubmissionModel,
    principal: Principal = Depends(require_permission("concept:submit")),
):
    data = record.model_dump()
    data["learnerEmail"] = principal.email  # always the signed-in learner, never the client's claim
    data["status"] = "submitted"
    _SUBMISSIONS_DB.insert(0, data)
    return list_submissions(principal)
