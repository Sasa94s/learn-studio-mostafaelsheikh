from fastapi import APIRouter, Depends

from app.core.auth import Principal, require_permission
from app.models.avatar import AvatarProfileModel

router = APIRouter(prefix="/api/avatars", tags=["avatars"])

# Custom avatars only. The kit originals are built into the frontend and never stored.
_AVATARS_DB: dict[str, dict] = {}


def _listing() -> list[dict]:
    return sorted(_AVATARS_DB.values(), key=lambda a: a.get("updatedAt", ""), reverse=True)


@router.get("")
def list_avatars(_: Principal = Depends(require_permission("blueprint:read"))):
    return _listing()


@router.post("")
def upsert_avatar(
    avatar: AvatarProfileModel,
    _: Principal = Depends(require_permission("avatar:manage")),
):
    _AVATARS_DB[avatar.id] = avatar.model_dump(exclude_none=True)
    return _listing()


@router.delete("/{avatar_id}")
def delete_avatar(
    avatar_id: str,
    _: Principal = Depends(require_permission("avatar:manage")),
):
    _AVATARS_DB.pop(avatar_id, None)
    return _listing()
