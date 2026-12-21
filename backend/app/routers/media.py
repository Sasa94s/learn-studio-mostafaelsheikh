from fastapi import APIRouter, Depends

from app.core.auth import Principal, require_permission
from app.models.media import MediaItemModel

router = APIRouter(prefix="/api/media", tags=["media"])

# Media bin and library records (metadata only; the files stay on the user's device).
_MEDIA_DB: dict[str, dict] = {}


def _listing() -> list[dict]:
    return sorted(_MEDIA_DB.values(), key=lambda m: m.get("createdAt", ""), reverse=True)


@router.get("")
def list_media(_: Principal = Depends(require_permission("blueprint:read"))):
    return _listing()


@router.post("")
def upsert_media(item: MediaItemModel, principal: Principal = Depends(require_permission("media:manage"))):
    data = item.model_dump(exclude_none=True)
    if principal.role == "ai_pipeline":
        # Whatever the AI pipeline saves is مولّد بالذكاء الاصطناعي.
        data["aiGenerated"] = True
    _MEDIA_DB[item.id] = data
    return _listing()


@router.delete("/{item_id}")
def delete_media(item_id: str, _: Principal = Depends(require_permission("preset:manage"))):
    _MEDIA_DB.pop(item_id, None)
    return _listing()
