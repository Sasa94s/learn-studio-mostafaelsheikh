"""Media bin and asset library records. Mirrors frontend/src/lib/media/bin.ts and licences.ts.

Metadata only: the files stay on the user's device, keyed by SHA-256.
"""
import re
from typing import Literal

from pydantic import BaseModel, Field, model_validator

SHA256 = re.compile(r"^[0-9a-f]{64}$")
TITLE_ID = re.compile(r"^title-[A-Za-z0-9_-]{1,60}$")
MAX_MEDIA_BYTES = 4 * 1024**3
REUSABLE_SOUND_LICENCES = ("cc0", "cc-by", "pixabay")
TITLE_TEMPLATE_IDS = ("intro-card", "outro-card", "lower-third", "chapter-card")
_KIND_PREFIX = {"video": "video/", "audio": "audio/"}
_IMAGE_MIMES = ("image/png", "image/jpeg", "image/webp", "image/gif")


class MediaLicence(BaseModel):
    kind: Literal["own", "cc0", "cc-by", "pixabay", "unknown"]
    author: str | None = Field(None, max_length=300)
    sourceUrl: str | None = Field(None, max_length=2000, pattern=r"^https://[^@\s]+$")
    attribution: str | None = Field(None, max_length=300)


class TitleContent(BaseModel):
    templateId: Literal["intro-card", "outro-card", "lower-third", "chapter-card"]
    heading: str = Field(min_length=1, max_length=200)
    subheading: str | None = Field(None, max_length=200)
    direction: Literal["rtl", "ltr"]


class MediaItemModel(BaseModel):
    id: str = Field(max_length=80)
    kind: Literal["video", "audio", "image", "title"]
    name: str = Field(min_length=1, max_length=160)
    origin: Literal["upload", "recording", "step-capture", "ai-image", "sound-library", "title-template"]
    sha256: str | None = None
    mime: str | None = Field(None, max_length=100)
    bytes: int | None = Field(None, gt=0, le=MAX_MEDIA_BYTES)
    durationMs: int | None = Field(None, ge=0)
    width: int | None = Field(None, ge=0)
    height: int | None = Field(None, ge=0)
    thumbDataUrl: str | None = Field(None, max_length=60_000, pattern=r"^data:image/(webp|png|jpeg);base64,")
    title: TitleContent | None = None
    projectId: str | None = Field(None, pattern=r"^[A-Za-z0-9_-]{1,80}$")
    inLibrary: bool
    favorite: bool
    folder: str = Field("", max_length=120)
    tags: list[str] = Field(default_factory=list, max_length=12)
    licence: MediaLicence
    aiGenerated: bool
    createdAt: str = Field(max_length=40)
    updatedAt: str = Field(max_length=40)

    @model_validator(mode="after")
    def _check(self) -> "MediaItemModel":
        if self.projectId is None and not self.inLibrary:
            raise ValueError("an item outside any project must be in the library")
        if self.origin == "ai-image" and not self.aiGenerated:
            raise ValueError("AI images are always labelled AI-generated")
        if self.kind == "title":
            if not TITLE_ID.match(self.id) or self.origin != "title-template" or self.title is None or self.sha256:
                raise ValueError("a title item has a title- id, its text and no file")
        else:
            if not self.sha256 or not SHA256.match(self.sha256) or self.id != self.sha256:
                raise ValueError("a file item is keyed by its SHA-256")
            if self.origin == "title-template" or self.bytes is None or not self.mime:
                raise ValueError("a file item needs its type and size")
            mime = self.mime.split(";")[0].strip().lower()
            ok = mime in _IMAGE_MIMES if self.kind == "image" else mime.startswith(_KIND_PREFIX[self.kind])
            if not ok:
                raise ValueError("the file type does not match the item kind")
        if self.origin == "sound-library" and (self.licence.kind not in REUSABLE_SOUND_LICENCES or not self.licence.sourceUrl):
            raise ValueError("music and sound effects need a CC0, CC BY or Pixabay licence and a source page")
        if self.licence.kind == "cc-by" and not (self.licence.author and self.licence.attribution):
            raise ValueError("CC BY needs the author and the credit line")
        return self
