from fastapi import APIRouter, Depends

from app.core.auth import Principal, require_permission
from app.models.avatar import PrivateAvatarModel

router = APIRouter(prefix="/api/private-avatars", tags=["private-avatars"])

# Cartoons whose rights belong to others, for the owner's previews. Owner only, reads included,
# and kept apart from the shared avatars so no staff listing can return one.
_PRIVATE_DB: dict[str, dict] = {}


@router.get("")
def list_private_avatars(_: Principal = Depends(require_permission("avatar:manage"))):
    return list(_PRIVATE_DB.values())


@router.post("")
def upsert_private_avatars(
    avatars: list[PrivateAvatarModel],
    _: Principal = Depends(require_permission("avatar:manage")),
):
    _PRIVATE_DB.update({a.id: a.model_dump(exclude_none=True) for a in avatars})
    return list(_PRIVATE_DB.values())


@router.delete("/{avatar_id}")
def delete_private_avatar(
    avatar_id: str,
    _: Principal = Depends(require_permission("avatar:manage")),
):
    _PRIVATE_DB.pop(avatar_id, None)
    return list(_PRIVATE_DB.values())
