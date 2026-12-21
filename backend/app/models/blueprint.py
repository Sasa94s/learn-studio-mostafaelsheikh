from typing import Any, Literal
from pydantic import BaseModel, Field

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
    # Outside the 5 domains: which library avatars are on stage, and dragged box positions.
    avatars: dict[str, str] | None = None
    stageLayout: dict[str, Any] | None = None
