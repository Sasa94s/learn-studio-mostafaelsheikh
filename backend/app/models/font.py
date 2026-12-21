import re
from typing import Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, model_validator

# Mirrors frontend/src/lib/typography/fonts.ts.
FONT_CSS_HOSTS = ("fonts.googleapis.com", "fonts.bunny.net", "api.fontshare.com")
FONT_FILE_EXTENSIONS = ("woff2", "woff", "ttf", "otf")
MAX_FONT_DATA_URL_CHARS = 700_000
_FAMILY = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 _-]{0,63}$")
_DATA_URL = re.compile(r"^data:font/(woff2|woff|ttf|otf);base64,[A-Za-z0-9+/=]+$")


def classify_font_url(url: str) -> Literal["file", "css"]:
    """Same rule as classifyFontUrl: https only, a font file, or a stylesheet from an allowed host."""
    parts = urlsplit(url.strip())
    if parts.scheme != "https":
        raise ValueError("font links must start with https://")
    if parts.username or parts.password:
        raise ValueError("font links cannot carry a user name or password")
    ext = parts.path.rsplit(".", 1)[-1].lower() if "." in parts.path else ""
    if ext in FONT_FILE_EXTENSIONS:
        return "file"
    if parts.hostname in FONT_CSS_HOSTS:
        return "css"
    raise ValueError("use a direct font file link or a stylesheet from an allowed font host")


class FontAssetModel(BaseModel):
    id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,80}$")
    family: str = Field(pattern=_FAMILY.pattern)
    source: Literal["upload", "url-file", "url-css"]
    script: Literal["arabic", "latin", "mono"]
    locked: Literal[False] = False
    url: str | None = Field(None, max_length=2000)
    dataUrl: str | None = Field(None, max_length=MAX_FONT_DATA_URL_CHARS)
    format: Literal["woff2", "woff", "truetype", "opentype"] | None = None
    fileName: str | None = Field(None, max_length=200)
    updatedAt: str = Field("", max_length=40)

    @model_validator(mode="after")
    def _check(self) -> "FontAssetModel":
        if self.id.startswith(("brand-", "catalog-")):
            raise ValueError("brand and catalog fonts are read-only")
        if self.source == "upload":
            if not self.dataUrl or not _DATA_URL.match(self.dataUrl) or self.url:
                raise ValueError("an uploaded font must be a base64 font data URL")
        else:
            if not self.url or self.dataUrl:
                raise ValueError("a linked font needs a url")
            kind = classify_font_url(self.url)
            if (kind == "css") != (self.source == "url-css"):
                raise ValueError("the link type does not match the source")
        return self
