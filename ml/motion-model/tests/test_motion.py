import json
import struct

import numpy as np
import pytest
import torch

from motion_model import audio, bvh, take
from motion_model.beat import samples
from motion_model.channels import CHANNELS, FPS
from motion_model.dataset import MOVES, SOUND, STYLE, blinks, hear, shift
from motion_model.evaluate import frechet, pieces, rules
from motion_model.model import MotionModel, load, save


def voice(seconds=6, hz=150):
    """A buzz that comes and goes, as syllables do."""
    t = np.arange(int(seconds * audio.RATE)) / audio.RATE
    buzz = sum(np.sin(2 * np.pi * hz * k * t) / k for k in range(1, 12))
    return (buzz * 0.1 * np.clip(np.sin(2 * np.pi * 3 * t), 0, 1)).astype(np.float32)


@pytest.fixture(scope="module")
def model():
    torch.manual_seed(0)
    m = MotionModel(width=32).eval()
    torch.nn.init.normal_(m.end[1].weight, std=0.05)
    return m


def test_the_pitch_of_a_voice_is_heard():
    f = audio.features(voice(hz=200))
    loud = f[:, audio.MELS] > np.percentile(f[:, audio.MELS], 70)
    assert np.median(2 ** f[loud, audio.MELS + 1]) == pytest.approx(200, rel=0.03)


def test_a_louder_recording_sounds_the_same_to_the_network():
    a, b = hear(audio.features(voice())), hear(audio.features(voice() * 0.3))
    assert np.abs(a - b)[:, audio.MELS :].max() < 0.15


def test_silence_is_heard_as_nothing():
    assert not hear(audio.features(np.zeros(audio.RATE * 2, np.float32))).any()


def test_head_angles_have_the_studio_signs():
    # Matrices turn as bvh.angles reads them: a head turned against a still chest is only a turn.
    still = bvh.matrices(np.zeros((1, 3)))
    turned = bvh.yaw_matrix(np.array([0.3]))
    assert np.allclose(still[0], np.eye(3))
    assert np.allclose(turned[0] @ turned[0].T, np.eye(3), atol=1e-6)


SKELETON = """HIERARCHY
ROOT Hips
CHANNELS 6 Xposition Yposition Zposition Xrotation Yrotation Zrotation
JOINT Head
{
CHANNELS 3 Xrotation Yrotation Zrotation
} }
MOTION
Frames: 100
Frame Time: 0.008333
"""


@pytest.mark.parametrize("there", [100, 99])
def test_a_skeleton_a_picture_short_is_read(there):
    text = SKELETON + "0 0 0 1 2 3 4 5 6\n" * there
    joints, turns, _ = bvh.read(text)
    assert joints == ["Hips", "Head"] and turns.shape == (there, 2, 3) and turns[-1, 1].tolist() == [4, 5, 6]


def test_a_skeleton_with_a_hole_is_refused():
    with pytest.raises(ValueError, match="only 90 of 100"):
        bvh.read(SKELETON + "0 0 0 1 2 3 4 5 6\n" * 90)


@pytest.mark.parametrize("form,kind,scale", [(1, "<i2", 32768), (3, "<f4", 1)])
def test_both_kinds_of_sound_file_are_read(form, kind, scale):
    x = np.array([0, 0.5, -0.25] * 40)
    data = (x * scale).astype(kind).tobytes()
    bits = np.dtype(kind).itemsize * 8
    wav = b"RIFF" + struct.pack("<I", 36 + len(data)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, form, 1, audio.RATE, 0, 0, bits) + b"data" + struct.pack("<I", len(data)) + data
    assert np.allclose(samples(wav), x)


def test_a_late_face_is_moved_back():
    x = np.arange(10.0)[:, None]
    assert shift(x, 3)[0, 0] == 3 and len(shift(x, 3)) == 10


def test_blinks_are_found_once_each():
    lid = np.zeros(200, np.float32)
    for at in (40, 120):
        lid[at - 1 : at + 3] = [0.5, 0.9, 0.6, 0.2]
    face = {"eyeBlinkLeft": lid, "eyeBlinkRight": lid, "eyeWideLeft": lid * 0, "eyeWideRight": lid * 0}
    assert np.flatnonzero(blinks(face)).tolist() == [40, 120]


def test_the_same_take_is_the_same_and_another_take_is_not(model):
    sound, style = hear(audio.features(voice())), take.style_of(model)
    a, b, c = (take.perform(model, sound, style, seed=s)[0] for s in (1, 1, 2))
    assert np.array_equal(a, b)
    assert np.abs(a - c).max() > 1e-3
    assert a.shape == (len(sound), len(MOVES))


def test_a_moment_does_not_depend_on_how_long_the_line_is(model):
    x, t, sound, style, emotion = torch.randn(1, len(MOVES), 900), torch.tensor([0.5]), torch.randn(1, SOUND, 900), torch.randn(1, len(STYLE)), torch.zeros(1, 8)
    long, short = model(x, t, sound, style, emotion), model(x[..., :450], t, sound[..., :450], style, emotion)
    assert torch.allclose(long[..., :200], short[..., :200], atol=1e-5)


def test_blinks_keep_the_rate_asked_for_and_a_gap():
    rng = np.random.default_rng(0)
    at = take.blink_moments(np.full(FPS * 60 * 20, -4.0), 15, rng)
    assert 12 < len(at) / 20 < 17
    assert np.diff(at).min() >= take.MIN_GAP * FPS


def test_a_blink_at_the_first_or_last_picture_fits():
    c = take.channels(np.zeros((30, len(MOVES)), np.float32), np.array([0, 29]))
    assert c["face.eyeBlinkLeft"][0] == 1 and c["face.eyeBlinkLeft"][29] == 1 and len(c["face.eyeBlinkLeft"]) == 30


def test_the_script_is_plain_anim_v1(model):
    move, shut = take.perform(model, hear(audio.features(voice())), take.style_of(model))
    s = json.loads(json.dumps(take.script(take.channels(move, shut), "a")))
    assert s["schema"] == "anim-v1" and s["sampleFps"] == 30
    assert set(s["channels"]) <= set(CHANNELS)
    assert not [k for k in s["channels"] if "mouth" in k or "jaw" in k]
    for k, c in s["channels"].items():
        assert len(c["t"]) == len(c["v"]) == len(move)
        assert not k.startswith("face.") or 0 <= min(c["v"]) <= max(c["v"]) <= 1


def test_the_head_stays_within_what_the_face_holds():
    move = np.zeros((101, len(MOVES)), np.float32)
    move[:, :3] = np.linspace(-1, 1, 101)[:, None]
    held = take.within(move)
    for i, name in enumerate(("pitch", "yaw", "roll")):
        assert np.degrees(np.abs(held[:, i]).max()) <= take.HEAD_RANGE[name]
        assert (np.diff(held[:, i]) >= 0).all()
    assert np.allclose(held[49:52], move[49:52])


def test_livelier_asks_the_network_for_more(model):
    calm, lively = take.style_of(model, {"head": 0.5}), take.style_of(model, {"head": 1.5})
    assert calm[0] < lively[0] and np.array_equal(calm[1:], lively[1:])


def test_a_saved_network_is_the_same_network(model, tmp_path):
    save(model, tmp_path / "m.pt", steps=3)
    again, about = load(tmp_path / "m.pt")
    x = (torch.randn(1, len(MOVES), 60), torch.tensor([0.5]), torch.randn(1, SOUND, 60), torch.randn(1, len(STYLE)), torch.zeros(1, 8))
    assert about == {"steps": 3} and torch.equal(model(*x), again(*x))


def test_the_score_is_zero_for_the_same_people_and_grows_for_still_ones():
    walk = np.cumsum(np.random.default_rng(0).normal(size=(3000, len(MOVES))), 0) * 0.05
    p = pieces([walk])
    scale = p.std(0) + 1e-3
    assert frechet(p, p, scale) == pytest.approx(0, abs=1e-6)
    assert frechet(p, pieces([walk * 0.1]), scale) > 1


def test_the_studio_rules_can_be_played(tmp_path):
    np.savez(tmp_path / "a.npz", sound=audio.features(voice()).astype(np.float16))
    got = rules(tmp_path, ["a"])["a"]
    assert got.shape == (180, len(MOVES)) and got[:, :3].std() > 0


def test_the_exported_network_gives_the_same_movements(model, tmp_path):
    from motion_model.export import Blinks, example, write

    assert write(model, example, ["x", "time", "sound", "style", "emotion"], tmp_path / "m.onnx") < 1e-4
    assert write(Blinks(model).eval(), lambda n: example(n)[2:], ["sound", "style", "emotion"], tmp_path / "m-blinks.onnx") < 1e-4
