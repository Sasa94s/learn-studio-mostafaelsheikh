from fastapi.testclient import TestClient

from app.main import app
from app.routers import private_avatars as router
from tests.test_avatars import avatar, hdr

client = TestClient(app)


def private(**over) -> dict:
    data = avatar(id="private-1", kind="secondary-cartoon-3d", **over)
    data.pop("clonedFromId")
    return data


def setup_function():
    router._PRIVATE_DB.clear()


def test_only_the_owner_reaches_private_avatars():
    assert client.post("/api/private-avatars", json=[private()], headers=hdr("owner")).status_code == 200
    for role in ("reviewer", "author", "ai_pipeline", "learner"):
        assert client.get("/api/private-avatars", headers=hdr(role)).status_code == 403
        assert client.post("/api/private-avatars", json=[private()], headers=hdr(role)).status_code == 403
        assert client.delete("/api/private-avatars/private-1", headers=hdr(role)).status_code == 403
    assert "private-1" not in str(client.get("/api/avatars", headers=hdr("author")).json())
    assert [a["id"] for a in client.get("/api/private-avatars", headers=hdr("owner")).json()] == ["private-1"]


def test_private_and_shared_avatars_never_mix():
    assert client.post("/api/avatars", json=private(), headers=hdr("owner")).status_code == 422
    for bad in ({"id": "avatar_1"}, {"kind": "primary-human-3d"}, {"portrait": None}, {"archive": {"at": "x", "versionOf": "avatar_1"}}):
        assert client.post("/api/private-avatars", json=[{**private(), **bad}], headers=hdr("owner")).status_code == 422, bad


def test_a_preset_or_kit_with_a_private_avatar_is_refused():
    import json
    from pathlib import Path

    fixtures = Path(__file__).resolve().parents[2] / "shared" / "fixtures"
    preset = json.loads((fixtures / "bundle-input.json").read_text())["preset"]
    preset["avatars"] = {"primaryId": "kit-primary-presenter", "secondaryId": "private-1"}
    assert client.post("/api/presets", json=preset, headers=hdr("owner")).status_code == 422
    res = client.post("/api/bundles/compile", json={"preset": preset}, headers=hdr("owner"))
    assert res.status_code == 422, res.text
