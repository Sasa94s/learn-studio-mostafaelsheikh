from fastapi.testclient import TestClient

from app.main import app
from app.routers import avatars as avatars_router
from app.routers import voice_models as voices_router
from tests.test_avatars import avatar, hdr

client = TestClient(app)


def voice(**over) -> dict:
    data = {
        "id": "voice_1",
        "name": "Mostafa",
        "versionLabel": "v2",
        "engine": "rvc-applio",
        "modelFileName": "mostafa_v2.pth",
        "modelSha256": "b" * 64,
        "indexFileName": "mostafa_v2.index",
        "indexSha256": "c" * 64,
        "consent": {"ownVoice": True, "confirmedAt": "2026-12-21T12:00:00Z"},
        "notes": "",
        "createdAt": "2026-12-21T12:00:00Z",
    }
    data.update(over)
    return data


def setup_function():
    voices_router._VOICES_DB.clear()
    avatars_router._AVATARS_DB.clear()


def test_only_owner_reads_and_writes_voices():
    for role in ("reviewer", "author", "ai_pipeline", "learner"):
        assert client.get("/api/voice-models", headers=hdr(role)).status_code == 403
        assert client.post("/api/voice-models", json=voice(), headers=hdr(role)).status_code == 403
    res = client.post("/api/voice-models", json=voice(), headers=hdr("owner"))
    assert res.status_code == 200
    assert [v["id"] for v in res.json()] == ["voice_1"]
    assert client.delete("/api/voice-models/voice_1", headers=hdr("owner")).json() == []


def test_voice_needs_own_voice_consent_and_hashes():
    bad = voice()
    bad["consent"] = {"ownVoice": False, "confirmedAt": "x"}
    assert client.post("/api/voice-models", json=bad, headers=hdr("owner")).status_code == 422
    assert client.post("/api/voice-models", json=voice(modelSha256="nothex"), headers=hdr("owner")).status_code == 422
    assert client.post("/api/voice-models", json=voice(modelFileName="voice.wav"), headers=hdr("owner")).status_code == 422
    assert client.post("/api/voice-models", json=voice(engine="elevenlabs"), headers=hdr("owner")).status_code == 422
    assert client.post("/api/voice-models", json=voice(kind="other"), headers=hdr("owner")).status_code == 422
    assert client.post("/api/voice-models", json=voice(kind="singing"), headers=hdr("owner")).json()[0]["kind"] == "singing"


def test_avatar_keeps_its_persona():
    persona = {
        "speaking": {"pacingWpm": 145, "humor": "light", "signaturePhrases": ["خلّينا نشوف"]},
        "teaching": {"dialogueRole": "curious-asker"},
        "delivery": {"voiceModelId": "voice_1", "pitchShiftSemitones": 3},
        "examples": [{"source": "Lesson 1", "text": "النهارده هنتكلم عن الـ idempotency."}],
    }
    res = client.post("/api/avatars", json=avatar(persona=persona), headers=hdr("owner"))
    assert res.status_code == 200
    saved = res.json()[0]["persona"]
    assert saved["delivery"]["pitchShiftSemitones"] == 3
    assert saved["teaching"]["dialogueRole"] == "curious-asker"
    too_fast = {"speaking": {"pacingWpm": 300}}
    assert client.post("/api/avatars", json=avatar(persona=too_fast), headers=hdr("owner")).status_code == 422


def test_voice_keeps_a_short_wav_preview_clip():
    sample = {"dataUrl": "data:audio/wav;base64,UklGRg==", "durationSec": 4.2, "text": "أهلاً بيكم", "sha256": "d" * 64}
    res = client.post("/api/voice-models", json=voice(previewSample=sample), headers=hdr("owner"))
    assert res.status_code == 200
    assert res.json()[0]["previewSample"]["durationSec"] == 4.2
    for bad in ({"dataUrl": "data:audio/mpeg;base64,AAAA"}, {"durationSec": 30}):
        assert client.post("/api/voice-models", json=voice(previewSample={**sample, **bad}), headers=hdr("owner")).status_code == 422


def test_avatar_keeps_its_motion_style():
    motion = {"preset": "custom", "blinkPerMinute": 20, "gestureSize": 0.8, "dominantHand": "left", "prompt": "يشاور كتير"}
    persona = {"delivery": {"motion": motion}}
    res = client.post("/api/avatars", json=avatar(persona=persona), headers=hdr("owner"))
    assert res.status_code == 200
    saved = res.json()[0]["persona"]["delivery"]["motion"]
    assert saved["blinkPerMinute"] == 20 and saved["dominantHand"] == "left" and saved["prompt"] == "يشاور كتير"
    for bad in ({"blinkPerMinute": 60}, {"eyeContact": 1.5}, {"preset": "wild"}, {"prompt": "x" * 201}):
        broken = {"delivery": {"motion": {**motion, **bad}}}
        assert client.post("/api/avatars", json=avatar(persona=broken), headers=hdr("owner")).status_code == 422


def test_avatar_keeps_the_parts_it_shows():
    res = client.post("/api/avatars", json=avatar(persona={"delivery": {"visibleParts": "face-hands"}}), headers=hdr("owner"))
    assert res.status_code == 200
    assert res.json()[0]["persona"]["delivery"]["visibleParts"] == "face-hands"
    bad = {"delivery": {"visibleParts": "tail"}}
    assert client.post("/api/avatars", json=avatar(persona=bad), headers=hdr("owner")).status_code == 422
