from fastapi.testclient import TestClient

from app.main import app
from tests.test_fonts import hdr

client = TestClient(app)


def test_preset_effects_round_trip():
    preset = client.get("/api/presets", headers=hdr("owner")).json()[0]
    preset["effects"] = {
        "layers": {"diagram": [{"id": "device-frame-1", "kind": "device-frame", "enabled": True, "device": "laptop", "finish": "dark"}]},
        "background": {"motion": "bokeh", "speed": 1, "intensity": 0.5},
    }
    saved = client.post("/api/presets", json=preset, headers=hdr("owner")).json()
    match = next(p for p in saved if p["id"] == preset["id"])
    assert match["effects"] == preset["effects"]
