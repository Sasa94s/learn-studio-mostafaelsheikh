import re
from typing import Annotated, ClassVar, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, field_validator, model_validator

from app.models.persona import AvatarPersonaModel

AvatarKind = Literal["primary-human-3d", "secondary-cartoon-3d"]

# Mirrors frontend/src/lib/avatars/library.ts.
MAX_PORTRAIT_DATA_URL_CHARS = 700_000
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_DATA_URL = re.compile(r"^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$")


def is_blue_purple(hex_color: str) -> bool:
    """Same rule as frontend/src/lib/blueprint/contrast.ts isBluePurple."""
    r, g, b = (int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5))
    mx, mn = max(r, g, b), min(r, g, b)
    d = mx - mn
    if d == 0:
        return False
    if mx == r:
        hue = ((g - b) / d) % 6
    elif mx == g:
        hue = (b - r) / d + 2
    else:
        hue = (r - g) / d + 4
    hue *= 60
    light = (mx + mn) / 2
    sat = 0 if d == 0 else d / (1 - abs(2 * light - 1))
    return 190 <= hue <= 300 and sat >= 0.35


class AvatarPortraitModel(BaseModel):
    fileName: str = Field(max_length=120)
    mimeType: Literal["image/png", "image/jpeg", "image/webp"]
    dataUrl: str = Field(max_length=MAX_PORTRAIT_DATA_URL_CHARS)
    width: int = Field(ge=1, le=4096)
    height: int = Field(ge=1, le=4096)
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    uploadedAt: str = Field(max_length=40)

    @field_validator("dataUrl")
    @classmethod
    def _image_data_url(cls, v: str) -> str:
        if not _DATA_URL.match(v):
            raise ValueError("portrait must be a base64 PNG, JPEG or WebP data URL")
        return v


class AvatarFramingModel(BaseModel):
    zoom: float = Field(1, ge=1, le=2.5)
    offsetXPercent: float = Field(0, ge=-50, le=50)
    offsetYPercent: float = Field(0, ge=-50, le=50)


class AvatarDesignModel(BaseModel):
    """A recipe of the avatar designer (docs/Avatar-Designer.md). The app knows the settings; this bounds them."""

    model_config = ConfigDict(extra="forbid")

    version: Literal[1]
    base: Literal["drawn"]
    values: dict[
        Annotated[str, Field(pattern=r"^[A-Za-z]{1,40}$")],
        StrictBool | StrictInt | Annotated[str, Field(max_length=40)],
    ] = Field(max_length=200)


PRIVATE_PREFIX = "private-"


def refuse_private_avatars(selection: dict[str, str] | None) -> dict[str, str] | None:
    """A preset that is shared, or a kit made from one, can never name one of the owner's private avatars."""
    if any(str(v).startswith(PRIVATE_PREFIX) for v in (selection or {}).values()):
        raise ValueError("this preset uses a private avatar, which cannot be shared or exported")
    return selection


class AvatarProfileModel(BaseModel):
    _is_private: ClassVar[bool] = False

    id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,80}$")
    name: str = Field(min_length=1, max_length=120)
    kind: AvatarKind
    locked: bool = False
    clonedFromId: str | None = Field(None, max_length=80)
    portraitReferenceFile: str = Field(min_length=1, max_length=120)
    portrait: AvatarPortraitModel | None = None
    framing: AvatarFramingModel = Field(default_factory=AvatarFramingModel)
    lookDescription: str = Field("", max_length=2000)
    garmentLabel: str = Field("", max_length=120)
    garmentColorHex: str
    # True means no glasses (the default); the owner can switch it per avatar.
    noGlassesEnforced: bool = True
    palette: Literal["brand", "neon"] = "brand"
    imageUrl: str | None = Field(None, pattern=r"^/brand-kit/derived/presenters/[a-z0-9-]+\.webp$")
    design: AvatarDesignModel | None = None
    themeId: str | None = Field(None, max_length=80)
    persona: AvatarPersonaModel | None = None
    updatedAt: str = Field("", max_length=40)

    @field_validator("id")
    @classmethod
    def _not_kit(cls, v: str) -> str:
        if v.startswith("kit-"):
            raise ValueError("kit originals are read-only; clone one instead")
        if v.startswith(PRIVATE_PREFIX) is not cls._is_private:
            raise ValueError("private avatars and shared avatars are kept apart")
        return v

    @field_validator("locked")
    @classmethod
    def _unlocked(cls, v: bool) -> bool:
        if v:
            raise ValueError("only kit originals are locked")
        return v

    @field_validator("garmentColorHex")
    @classmethod
    def _hex_color(cls, v: str) -> str:
        if not _HEX.match(v):
            raise ValueError("garmentColorHex must be #RRGGBB")
        return v

    @model_validator(mode="after")
    def _palette(self) -> "AvatarProfileModel":
        if self.palette == "brand" and is_blue_purple(self.garmentColorHex):
            raise ValueError("blue or purple wardrobe needs the neon palette")
        return self


class PrivateAvatarArchiveModel(BaseModel):
    at: str = Field(max_length=40)
    versionOf: str | None = Field(None, pattern=r"^private-[A-Za-z0-9_-]{0,72}$")


class PrivateAvatarModel(AvatarProfileModel):
    """The owner's private cartoon, or an archived version of one (docs/Private-Avatars.md)."""

    _is_private: ClassVar[bool] = True

    kind: Literal["secondary-cartoon-3d"]
    portrait: AvatarPortraitModel
    imageUrl: None = None
    archive: PrivateAvatarArchiveModel | None = None
