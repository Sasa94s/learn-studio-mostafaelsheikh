import base64

from fastapi.testclient import TestClient

from app.main import app
from app.models.avatar import is_blue_purple
from app.routers import avatars as avatars_router

client = TestClient(app)
PNG = "data:image/png;base64," + base64.b64encode(b"\x89PNG\r\n\x1a\nfake").decode()


def hdr(role: str) -> dict:
    return {"X-Studio-Role": role, "X-Studio-Email": f"{role}@example.test"}


def avatar(**over) -> dict:
    data = {
        "id": "avatar_1",
        "name": "My presenter",
        "kind": "primary-human-3d",
        "locked": False,
        "clonedFromId": "kit-primary-presenter",
        "portraitReferenceFile": "me.png",
        "portrait": {
            "fileName": "me.png", "mimeType": "image/png", "dataUrl": PNG, "width": 10, "height": 10,
            "sha256": "a" * 64, "uploadedAt": "2026-12-21T00:00:00Z",
        },
        "framing": {"zoom": 1.2, "offsetXPercent": 0, "offsetYPercent": -5},
        "lookDescription": "No glasses.",
        "garmentLabel": "Dark slate crew-neck",
        "garmentColorHex": "#2F3336",
        "noGlassesEnforced": True,
        "updatedAt": "2026-12-21T00:00:00Z",
    }
    data.update(over)
    return data


def setup_function():
    avatars_router._AVATARS_DB.clear()


def test_only_owner_manages_avatars():
    for role in ("reviewer", "author", "ai_pipeline", "learner"):
        assert client.post("/api/avatars", json=avatar(), headers=hdr(role)).status_code == 403
    res = client.post("/api/avatars", json=avatar(), headers=hdr("owner"))
    assert res.status_code == 200
    assert [a["id"] for a in res.json()] == ["avatar_1"]
    assert client.get("/api/avatars", headers=hdr("author")).status_code == 200
    assert client.get("/api/avatars", headers=hdr("learner")).status_code == 403
    assert client.delete("/api/avatars/avatar_1", headers=hdr("author")).status_code == 403
    assert client.delete("/api/avatars/avatar_1", headers=hdr("owner")).json() == []


def test_kit_originals_stay_read_only():
    res = client.post("/api/avatars", json=avatar(id="kit-primary-presenter"), headers=hdr("owner"))
    assert res.status_code == 422
    res = client.post("/api/avatars", json=avatar(locked=True), headers=hdr("owner"))
    assert res.status_code == 422


def test_guardrails_on_avatar_fields():
    for bad in (
        {"garmentColorHex": "#5b3df5"},
        {"imageUrl": "https://evil.example.test/x.webp"},
        {"palette": "rainbow"},
        {"garmentColorHex": "blue"},
        {"framing": {"zoom": 9, "offsetXPercent": 0, "offsetYPercent": 0}},
    ):
        assert client.post("/api/avatars", json=avatar(**bad), headers=hdr("owner")).status_code == 422, bad
    bad_portrait = avatar()
    bad_portrait["portrait"]["dataUrl"] = "data:text/html;base64,PHNjcmlwdD4="
    assert client.post("/api/avatars", json=bad_portrait, headers=hdr("owner")).status_code == 422


def test_blue_purple_rule_matches_frontend():
    assert is_blue_purple("#3b5bff")
    assert is_blue_purple("#8a2be2")
    assert not is_blue_purple("#2F3336")
    assert not is_blue_purple("#e4b15a")
    assert not is_blue_purple("#7a4e0d")


def test_preset_keeps_avatar_selection_and_stage_layout():
    import json
    from pathlib import Path

    fixtures = Path(__file__).resolve().parents[2] / "shared" / "fixtures"
    preset = json.loads((fixtures / "bundle-input.json").read_text())["preset"]
    preset["avatars"] = {"primaryId": "avatar_1", "secondaryId": "kit-ai-avatar"}
    preset["stageLayout"] = {"diagramTopPercent": 30, "captionBottomPercent": 8, "captionWidthPercent": 70}
    saved = client.post("/api/presets", json=preset, headers=hdr("owner")).json()
    stored = next(p for p in saved if p["id"] == preset["id"])
    assert stored["avatars"] == preset["avatars"]
    assert stored["stageLayout"] == preset["stageLayout"]
    del preset["avatars"], preset["stageLayout"]
    saved = client.post("/api/presets", json=preset, headers=hdr("owner")).json()
    stored = next(p for p in saved if p["id"] == preset["id"])
    assert "avatars" not in stored and "stageLayout" not in stored


def test_glasses_and_neon_palette_are_settings():
    res = client.post(
        "/api/avatars",
        json=avatar(noGlassesEnforced=False, palette="neon", garmentColorHex="#232A45",
                    imageUrl="/brand-kit/derived/presenters/concept-cartoon.webp"),
        headers=hdr("owner"),
    )
    assert res.status_code == 200
    saved = res.json()[0]
    assert saved["noGlassesEnforced"] is False and saved["palette"] == "neon"


def test_a_designed_avatar_keeps_its_recipe():
    design = {"version": 1, "base": "drawn", "values": {"face": "oval", "hairVolume": 20, "lowerLashes": True, "hairColor": "#2b1d18"}}
    res = client.post("/api/avatars", json=avatar(kind="secondary-cartoon-3d", portrait=None, design=design), headers=hdr("owner"))
    assert res.status_code == 200
    assert res.json()[0]["design"] == design
    for bad in ({**design, "base": "photo"}, {**design, "svg": "<svg/>"}, {**design, "values": {"face": "x" * 41}}, {**design, "values": {f"s{'a' * 41}": 1}}):
        assert client.post("/api/avatars", json=avatar(design=bad), headers=hdr("owner")).status_code == 422
