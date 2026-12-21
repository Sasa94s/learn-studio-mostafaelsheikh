from fastapi import APIRouter, Depends

from app.core.auth import Principal, require_permission
from app.models.persona import VoiceModelVersionModel

router = APIRouter(prefix="/api/voice-models", tags=["voice-models"])

# Versions of the owner's own voice: metadata and consent only. Owner only, reads included.
_VOICES_DB: dict[str, dict] = {}


def _listing() -> list[dict]:
    return sorted(_VOICES_DB.values(), key=lambda v: v.get("createdAt", ""), reverse=True)


@router.get("")
def list_voice_models(_: Principal = Depends(require_permission("voice:manage"))):
    return _listing()


@router.post("")
def upsert_voice_model(
    voice: VoiceModelVersionModel,
    _: Principal = Depends(require_permission("voice:manage")),
):
    _VOICES_DB[voice.id] = voice.model_dump(exclude_none=True)
    return _listing()


@router.delete("/{voice_id}")
def delete_voice_model(
    voice_id: str,
    _: Principal = Depends(require_permission("voice:manage")),
):
    _VOICES_DB.pop(voice_id, None)
    return _listing()
