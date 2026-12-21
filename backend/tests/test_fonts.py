from fastapi.testclient import TestClient

from app.main import app
from app.routers import fonts as fonts_router

client = TestClient(app)
WOFF2 = "data:font/woff2;base64,d09GMgABAAA="


def hdr(role: str) -> dict:
    return {"X-Studio-Role": role, "X-Studio-Email": f"{role}@example.test"}


def font(**over) -> dict:
    data = {
        "id": "font_1",
        "family": "My Font",
        "source": "url-file",
        "script": "latin",
        "locked": False,
        "url": "https://cdn.example.test/fonts/my-font.woff2",
        "format": "woff2",
        "updatedAt": "2026-12-21T00:00:00Z",
    }
    data.update(over)
    return {k: v for k, v in data.items() if v is not None}


def setup_function():
    fonts_router._FONTS_DB.clear()


def test_owner_and_author_manage_fonts():
    for role in ("reviewer", "ai_pipeline", "learner"):
        assert client.post("/api/fonts", json=font(), headers=hdr(role)).status_code == 403
    assert client.post("/api/fonts", json=font(), headers=hdr("author")).status_code == 200
    res = client.post("/api/fonts", json=font(id="font_2", family="Another"), headers=hdr("owner"))
    assert [f["family"] for f in res.json()] == ["Another", "My Font"]
    assert client.get("/api/fonts", headers=hdr("reviewer")).status_code == 200
    assert client.get("/api/fonts", headers=hdr("learner")).status_code == 403
    assert client.delete("/api/fonts/font_1", headers=hdr("reviewer")).status_code == 403
    assert [f["id"] for f in client.delete("/api/fonts/font_1", headers=hdr("author")).json()] == ["font_2"]


def test_built_in_fonts_are_read_only():
    for bad in ({"id": "brand-ibm-plex-sans-arabic"}, {"id": "catalog-cairo"}, {"locked": True}):
        assert client.post("/api/fonts", json=font(**bad), headers=hdr("owner")).status_code == 422, bad


def test_links_and_uploads_are_checked():
    ok_css = font(source="url-css", url="https://fonts.googleapis.com/css2?family=Cairo", format=None)
    assert client.post("/api/fonts", json=ok_css, headers=hdr("owner")).status_code == 200
    ok_upload = font(id="font_3", source="upload", url=None, dataUrl=WOFF2, fileName="x.woff2")
    assert client.post("/api/fonts", json=ok_upload, headers=hdr("owner")).status_code == 200
    for bad in (
        {"url": "http://cdn.example.test/a.woff2"},
        {"url": "https://user:pw@cdn.example.test/a.woff2"},
        {"url": "https://cdn.example.test/a.js"},
        {"source": "url-css", "url": "https://evil.example.test/css?family=X"},
        {"source": "url-css"},
        {"source": "upload", "url": None, "dataUrl": "data:text/css;base64,Ym9keXt9"},
        {"family": 'X"; } body {'},
    ):
        assert client.post("/api/fonts", json=font(**bad), headers=hdr("owner")).status_code == 422, bad


def test_preset_typography_round_trips():
    preset = client.get("/api/presets", headers=hdr("owner")).json()[0]
    preset["typography"] = {"captions": {"fontFamily": "Cairo", "fontSizeScale": 1.2}}
    saved = client.post("/api/presets", json=preset, headers=hdr("owner")).json()
    match = next(p for p in saved if p["id"] == preset["id"])
    assert match["typography"] == preset["typography"]
