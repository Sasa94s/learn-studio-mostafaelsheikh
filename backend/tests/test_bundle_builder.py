import hashlib
import io
import json
import zipfile
from pathlib import Path

from app.services import bundle_builder as bb

FIXTURES = Path(__file__).resolve().parents[2] / "shared" / "fixtures"


def _input():
    data = json.loads((FIXTURES / "bundle-input.json").read_text("utf-8"))
    return data["preset"], data["lesson"], data["options"]["treatments"]


def test_python_builder_matches_typescript_golden():
    preset, lesson, treatments = _input()
    files = bb.compile_bundle_files(preset, lesson, bb.load_assets(preset), treatments)
    manifest = bb.build_manifest(files, preset, lesson)
    golden = json.loads((FIXTURES / "bundle-golden.json").read_text("utf-8"))
    assert manifest == golden


def test_zip_is_deterministic_and_checksums_verify():
    preset, lesson, _ = _input()
    a = bb.build_video_kit_zip(preset, lesson, treatments=True)
    b = bb.build_video_kit_zip(preset, lesson, treatments=True)
    assert a == b
    with zipfile.ZipFile(io.BytesIO(a)) as zf:
        manifest = json.loads(zf.read("manifest.json"))
        names = [n for n in zf.namelist() if n != "manifest.json"]
        assert sorted(manifest["checksums"]) == sorted(names)
        for name in names:
            assert manifest["checksums"][name] == hashlib.sha256(zf.read(name)).hexdigest()


def test_guardrails_are_enforced_before_building():
    preset, lesson, _ = _input()
    preset["primaryChar"]["noGlassesEnforced"] = False
    preset["secondaryChar"]["exaggerationCap"] = 0.6
    preset["dialogueTheme"]["forbidUnauthorizedVoiceClone"] = False
    fixed, violations = bb.apply_guardrails(preset)
    assert fixed["primaryChar"]["noGlassesEnforced"] is True
    assert fixed["secondaryChar"]["exaggerationCap"] == 0.25
    assert fixed["dialogueTheme"]["forbidUnauthorizedVoiceClone"] is True
    assert {v["key"] for v in violations} >= {"noGlassesEnforced", "exaggerationCap", "forbidUnauthorizedVoiceClone"}
    with zipfile.ZipFile(io.BytesIO(bb.build_video_kit_zip(preset, lesson))) as zf:
        manifest = json.loads(zf.read("manifest.json"))
        assert manifest["governance"]["forbidUnauthorizedVoiceClone"] is True


def test_unsigned_lesson_is_labelled_ai_generated():
    _, lesson, _ = _input()
    lesson = {**lesson, "reviewerSignoff": None, "contentSource": "human-supervised"}
    gov = bb.lesson_governance(lesson)
    assert gov["effectiveContentSource"] == "ai-generated"
    assert gov["badgeAr"] == bb.AI_BADGE_AR


def test_caption_time_rounding():
    assert bb.format_vtt_time(2.9996) == "00:00:03.000"
    assert bb.format_srt_time(3725.5) == "01:02:05,500"
