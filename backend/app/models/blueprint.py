from typing import Any, Literal
from pydantic import BaseModel, Field, field_validator

from app.models.avatar import refuse_private_avatars

RoleLensId = Literal["all", "technical-lead", "solution-architect"]
ThemeMode = Literal["light", "dark", "dual-export"]


class BlueprintPresetModel(BaseModel):
    id: str
    name: str
    slug: str
    version: str = "1.0.0"
    description: str = ""
    tags: list[str] = Field(default_factory=list)
    updatedAt: str = ""
    createdBy: str = "Mostafa ElSheikh"
    primaryChar: dict[str, Any]
    secondaryChar: dict[str, Any]
    background: dict[str, Any]
    dialogueTheme: dict[str, Any]
    droneDesign: dict[str, Any]
    # Outside the 5 domains: which library avatars are on stage, dragged box positions, and
    # per-text-layer typography, and visual effects (cleaned by frontend/src/lib/effects).
    avatars: dict[str, str] | None = None
    stageLayout: dict[str, Any] | None = None
    typography: dict[str, Any] | None = None
    effects: dict[str, Any] | None = None
    # The upright story frame (cleaned by frontend/src/lib/storyFrame).
    storyFrame: dict[str, Any] | None = None

    @field_validator("avatars")
    @classmethod
    def _no_private_avatars(cls, v: dict[str, str] | None) -> dict[str, str] | None:
        return refuse_private_avatars(v)
