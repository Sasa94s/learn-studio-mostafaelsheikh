from fastapi import APIRouter, Depends, HTTPException, status
from app.core.auth import Principal, ROLE_PERMISSIONS, require_permission
from app.models.course import CourseModel, ProjectSubmissionModel

router = APIRouter(prefix="/api/courses", tags=["courses"])

_COURSES_DB: dict[str, dict] = {}
_SUBMISSIONS_DB: list[dict] = []


@router.get("")
def list_courses(_: Principal = Depends(require_permission("course:read"))):
    return list(_COURSES_DB.values())


@router.post("")
def upsert_course(
    course: CourseModel,
    principal: Principal = Depends(require_permission("course:write")),
):
    can_approve_human = "governance:approve_human" in ROLE_PERMISSIONS[principal.role]
    for lesson in course.lessons:
        if lesson.get("contentSource") == "human-supervised" and not can_approve_human:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only Owner or Reviewer may assign 'human-supervised' governance.",
            )
    _COURSES_DB[course.id] = course.model_dump()
    return list(_COURSES_DB.values())


@router.get("/submissions")
def list_submissions(_: Principal = Depends(require_permission("course:read"))):
    return _SUBMISSIONS_DB


@router.post("/submissions")
def submit_project(
    record: ProjectSubmissionModel,
    _: Principal = Depends(require_permission("concept:submit")),
):
    _SUBMISSIONS_DB.insert(0, record.model_dump())
    return _SUBMISSIONS_DB
