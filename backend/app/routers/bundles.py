from typing import Any

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from pydantic import BaseModel, field_validator

from app.core.auth import Principal, require_permission
from app.models.avatar import refuse_private_avatars
from app.services.bundle_builder import build_video_kit_zip

router = APIRouter(prefix="/api/bundles", tags=["bundles"])


class BundleCompileRequest(BaseModel):
    preset: dict[str, Any]
    lesson: dict[str, Any] | None = None
    treatments: bool = False

    @field_validator("preset")
    @classmethod
    def _no_private_avatars(cls, v: dict[str, Any]) -> dict[str, Any]:
        refuse_private_avatars(v.get("avatars"))
        return v


@router.post("/compile")
def compile_bundle(
    payload: BundleCompileRequest,
    _: Principal = Depends(require_permission("bundle:export")),
):
    raw_zip = build_video_kit_zip(payload.preset, payload.lesson, treatments=payload.treatments)
    slug = payload.preset.get("slug", "preset")
    version = payload.preset.get("version", "1.0.0")
    lesson_slug = payload.lesson.get("slug", "lesson") if payload.lesson else "kit"
    suffix = "_treatments" if payload.treatments else ""
    return Response(
        content=raw_zip,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{slug}_{lesson_slug}_v{version}{suffix}.zip"'},
    )
