from fastapi import APIRouter, Depends
from app.core.auth import Principal, require_permission
from app.models.blueprint import BlueprintPresetModel

router = APIRouter(prefix="/api/presets", tags=["presets"])

_PRESETS_DB: dict[str, dict] = {}


@router.get("")
def list_presets(_: Principal = Depends(require_permission("blueprint:read"))):
    return list(_PRESETS_DB.values())


@router.post("")
def upsert_preset(
    preset: BlueprintPresetModel,
    _: Principal = Depends(require_permission("preset:manage")),
):
    _PRESETS_DB[preset.id] = preset.model_dump(exclude_none=True)
    return list(_PRESETS_DB.values())


@router.delete("/{preset_id}")
def delete_preset(
    preset_id: str,
    _: Principal = Depends(require_permission("preset:manage")),
):
    _PRESETS_DB.pop(preset_id, None)
    return list(_PRESETS_DB.values())


@router.post("/reset")
def reset_presets(_: Principal = Depends(require_permission("admin:manage_roles"))):
    _PRESETS_DB.clear()
    return {"status": "cleared"}
