from fastapi import APIRouter, Depends

from app.core.auth import Principal, require_permission
from app.models.font import FontAssetModel

router = APIRouter(prefix="/api/fonts", tags=["fonts"])

# Fonts the team added. Brand and catalog fonts are built into the frontend and never stored.
_FONTS_DB: dict[str, dict] = {}


def _listing() -> list[dict]:
    return sorted(_FONTS_DB.values(), key=lambda f: f.get("family", "").lower())


@router.get("")
def list_fonts(_: Principal = Depends(require_permission("blueprint:read"))):
    return _listing()


@router.post("")
def upsert_font(font: FontAssetModel, _: Principal = Depends(require_permission("preset:manage"))):
    _FONTS_DB[font.id] = font.model_dump(exclude_none=True)
    return _listing()


@router.delete("/{font_id}")
def delete_font(font_id: str, _: Principal = Depends(require_permission("preset:manage"))):
    _FONTS_DB.pop(font_id, None)
    return _listing()
