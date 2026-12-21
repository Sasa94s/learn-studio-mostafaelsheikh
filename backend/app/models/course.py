from typing import Any, Literal
from pydantic import BaseModel, Field

LessonKind = Literal["standard", "project"]
ContentSource = Literal["human-supervised", "ai-generated"]


class CourseModel(BaseModel):
    id: str
    slug: str
    titleAr: str
    titleEn: str
    domain: str
    level: str
    description: str = ""
    defaultPresetId: str
    # Theme for the track (presenters, drone, badges, palette); missing means the Studio theme.
    themeId: str | None = Field(None, pattern=r"^[A-Za-z0-9_-]{1,80}$")
    updatedAt: str = ""
    lessons: list[dict[str, Any]] = Field(default_factory=list)


class ProjectSubmissionModel(BaseModel):
    id: str
    courseId: str
    lessonId: str
    learnerEmail: str
    mode: Literal["coding-workspace", "manual-upload"]
    codeSnapshot: str | None = None
    uploadedFileName: str | None = None
    uploadedFileSizeBytes: int | None = None
    repoUrl: str | None = None
    notes: str = ""
    submittedAt: str
    status: Literal["submitted", "reviewed"] = "submitted"


class CodeEvalRequest(BaseModel):
    language: str = Field(max_length=32)
    code: str = Field(max_length=100_000)
    criteria: list[dict[str, Any]] = Field(max_length=100)
