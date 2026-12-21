from fastapi.testclient import TestClient

from app.main import app
from app.routers import media as media_router

client = TestClient(app)
SHA = "b" * 64


def hdr(role: str) -> dict:
    return {"X-Studio-Role": role, "X-Studio-Email": f"{role}@example.test"}


def item(**over) -> dict:
    data = {
        "id": SHA,
        "kind": "image",
        "name": "Step 1.png",
        "origin": "upload",
        "sha256": SHA,
        "mime": "image/png",
        "bytes": 2048,
        "projectId": "p1",
        "inLibrary": False,
        "favorite": False,
        "folder": "",
        "tags": [],
        "licence": {"kind": "own"},
        "aiGenerated": False,
        "createdAt": "2026-12-21T10:00:00Z",
        "updatedAt": "2026-12-21T10:00:00Z",
    }
    data.update(over)
    return {k: v for k, v in data.items() if v is not None}


def setup_function():
    media_router._MEDIA_DB.clear()


def test_roles():
    for role in ("reviewer", "learner"):
        assert client.post("/api/media", json=item(), headers=hdr(role)).status_code == 403
    assert client.post("/api/media", json=item(), headers=hdr("author")).status_code == 200
    assert client.get("/api/media", headers=hdr("reviewer")).status_code == 200
    assert client.get("/api/media", headers=hdr("learner")).status_code == 403
    assert client.delete(f"/api/media/{SHA}", headers=hdr("ai_pipeline")).status_code == 403
    assert client.delete(f"/api/media/{SHA}", headers=hdr("owner")).json() == []


def test_pipeline_items_are_ai_generated():
    res = client.post("/api/media", json=item(), headers=hdr("ai_pipeline"))
    assert res.json()[0]["aiGenerated"] is True
    assert client.post("/api/media", json=item(origin="ai-image"), headers=hdr("owner")).status_code == 422


def test_titles_and_files_are_checked():
    title = item(id="title-1", kind="title", origin="title-template", sha256=None, mime=None, bytes=None,
                 title={"templateId": "lower-third", "heading": "مصطفى", "direction": "rtl"})
    assert client.post("/api/media", json=title, headers=hdr("owner")).status_code == 200
    for bad in (
        {"id": "x"},
        {"mime": "audio/mpeg"},
        {"projectId": None},
        {"thumbDataUrl": "data:video/webm;base64,AAAA"},
        {"origin": "sound-library", "kind": "audio", "mime": "audio/mpeg"},
        {"licence": {"kind": "cc-by"}},
        {"licence": {"kind": "own", "sourceUrl": "http://x.test"}},
    ):
        assert client.post("/api/media", json=item(**bad), headers=hdr("owner")).status_code == 422, bad
    ok_sound = item(origin="sound-library", kind="audio", mime="audio/mpeg", licence={"kind": "pixabay", "sourceUrl": "https://pixabay.com/music/x"})
    assert client.post("/api/media", json=ok_sound, headers=hdr("owner")).status_code == 200
