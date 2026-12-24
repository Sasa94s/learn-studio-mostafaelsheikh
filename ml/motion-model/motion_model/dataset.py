"""From the reduced clips to what the network learns: a few movements, and the blinks as moments.

    python -m motion_model.dataset data/beat data/train.npz

A clip gives 30 rows a second. The movements are measured from the person's own rest, in the
studio's units, then divided by one fixed scale. How much this person moves is handed to the network
as a number (`style`), so the same network can be asked for a calm or a lively presenter.
"""
import argparse
import re
import warnings
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

from .audio import MELS
from .channels import FPS

# Left and right move together in people (and in the capture), so they are one movement here.
MOVES = [
    "head.pitch", "head.yaw", "head.roll", "body.lean", "body.side", "body.twist",
    "brow.down", "brow.inner", "brow.outer", "squint", "gaze.x", "gaze.y",
]
GROUPS = {"head": slice(0, 3), "body": slice(3, 6), "brow": slice(6, 9), "eyes": slice(9, 12)}
SCALE = np.array([0.08, 0.12, 0.06, 0.08, 0.06, 0.08, 0.08, 0.12, 0.12, 0.08, 0.25, 0.2], np.float32)
STYLE = [*GROUPS, "blinks"]
EMOTIONS = ["neutral", "happiness", "anger", "sadness", "contempt", "surprise", "fear", "disgust"]
SOUND = MELS + 5
# Loudness (log) below which there is nobody speaking, however quiet the recording is.
SILENCE = np.log(3e-4)
# The face was filmed by a phone and arrives later than the sound. Measured on each clip within these limits.
MAX_LAG = 9
USUAL_LAG = 3
# Kept out of training: people the network never sees.
HELD_OUT = ("5", "13", "23", "28")


def hear(sound: np.ndarray) -> np.ndarray:
    """Audio features made independent of the speaker and the microphone."""
    s = sound.astype(np.float32)
    loud = s[:, MELS]
    top = np.percentile(loud, 95)
    speech = loud > max(top - 3.5, SILENCE)
    if speech.sum() < 10:
        return np.zeros((len(s), SOUND), np.float32)
    mel = np.clip((s[:, :MELS] - s[speech, :MELS].mean(0)) / (s[speech, :MELS].std(0) + 0.3), -4, 3)
    level = np.clip(1 + (loud - top) / 3.5, 0, 1.3)
    voiced = (s[:, MELS + 1] > 0) & speech
    middle = np.median(s[voiced, MELS + 1]) if voiced.any() else 0
    pitch = np.where(voiced, np.clip((s[:, MELS + 1] - middle) * 2, -2, 2), 0)
    slow = np.convolve(np.pad(level, 15, "edge"), np.ones(31) / 31, "valid")
    return np.column_stack([mel, level, level - slow, pitch, voiced, speech]).astype(np.float32)


def shift(x: np.ndarray, frames: int) -> np.ndarray:
    """Moves a track earlier by `frames`."""
    return np.concatenate([x[frames:], np.repeat(x[-1:], frames, 0)]) if frames else x


def face_lag(face: dict[str, np.ndarray], level: np.ndarray) -> tuple[int, float]:
    """How many pictures the lips come after the voice."""
    lips = face["jawOpen"] + face["mouthLowerDownLeft"] - face["mouthClose"]
    flat = lambda v: v - np.convolve(np.pad(v, 15, "edge"), np.ones(31) / 31, "valid")
    a, b = flat(lips), flat(level)
    scores = [np.corrcoef(a[k : len(a) - MAX_LAG + k], b[: len(b) - MAX_LAG])[0, 1] for k in range(MAX_LAG + 1)]
    best = int(np.nanargmax(scores)) if np.isfinite(scores).any() else USUAL_LAG
    return best, float(np.nan_to_num(scores[best]))


def blinks(face: dict[str, np.ndarray]) -> np.ndarray:
    """The pictures where a blink is at its most closed."""
    lid = (face["eyeBlinkLeft"] + face["eyeBlinkRight"] - face["eyeWideLeft"] - face["eyeWideRight"]) / 2
    pad = np.pad(lid, 10, "edge")
    rest = np.median(np.lib.stride_tricks.sliding_window_view(pad, 21), 1)
    up = lid - rest
    peak = (up > 0.25) & (up >= np.roll(up, 1)) & (up > np.roll(up, -1))
    out, last = np.zeros(len(lid), np.float32), -99
    for i in np.flatnonzero(peak):
        if i - last > 6:
            out[i], last = 1, i
    return out


def clip(path: Path) -> dict | None:
    d = np.load(path)
    n = len(d["sound"])
    if n < 20 * FPS:
        return None
    sound = hear(d["sound"])
    raw = dict(zip(d["face_names"], d["face"].astype(np.float32).T))
    lag, sure = face_lag(raw, sound[:, MELS])
    if sure < 0.12:
        lag = USUAL_LAG
    f = {k: shift(v, lag) for k, v in raw.items()}
    mean = lambda *names: sum(f[x] for x in names) / len(names)
    eyes = np.stack([
        mean("eyeLookOutLeft", "eyeLookInRight") - mean("eyeLookInLeft", "eyeLookOutRight"),
        mean("eyeLookUpLeft", "eyeLookUpRight") - mean("eyeLookDownLeft", "eyeLookDownRight"),
    ], 1)
    blink = blinks(f)
    # A closing lid drags the look down; hold what was there before it.
    near = np.convolve(blink, np.ones(7), "same") > 0
    if near.any() and not near.all():
        t = np.arange(n)
        eyes = np.stack([np.interp(t, t[~near], c[~near]) for c in eyes.T], 1)
    move = np.column_stack([
        d["body"],
        mean("browDownLeft", "browDownRight"), f["browInnerUp"], mean("browOuterUpLeft", "browOuterUpRight"),
        mean("eyeSquintLeft", "eyeSquintRight"), eyes,
    ]).astype(np.float32)
    move = (move - np.median(move, 0)) / SCALE
    # A dead face capture, or a skeleton that jumped, is not a performance.
    if not np.isfinite(move).all() or move[:, 6:9].std() < 0.05 or np.abs(np.diff(move[:, :6], axis=0)).max() > 6:
        return None
    spread = [np.log(np.sqrt((move[:, g] ** 2).mean()) + 0.05) for g in GROUPS.values()]
    rate = blink.sum() / (n / FPS / 60)
    m = re.match(r"\d+_(\w+)", str(d["emotion"]))
    emotion = (m.group(1) if m else "neutral").lower()
    match = [i for i, e in enumerate(EMOTIONS) if e[:3] == emotion[:3]]
    return {
        "sound": sound.astype(np.float16), "move": np.clip(move, -8, 8).astype(np.float16), "blink": blink.astype(np.uint8),
        "style": np.array([*spread, np.log(rate + 1)], np.float32), "emotion": match[0] if match else 0,
        "speaker": path.name.split("_")[0], "name": path.stem, "lag": lag, "sure": sure, "rate": rate,
    }


def safe(path: Path) -> dict | None:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return clip(path)


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("clips", type=Path)
    p.add_argument("out", type=Path)
    a = p.parse_args()
    paths = sorted(x for x in a.clips.glob("*.npz") if not x.name.startswith("."))
    with ProcessPoolExecutor() as pool:
        got = [c for c in pool.map(safe, paths, chunksize=8) if c]
    style = np.stack([c["style"] for c in got])
    training = np.array([c["speaker"] not in HELD_OUT for c in got])
    np.savez(
        a.out,
        sound=np.concatenate([c["sound"] for c in got]), move=np.concatenate([c["move"] for c in got]),
        blink=np.concatenate([c["blink"] for c in got]), length=[len(c["blink"]) for c in got],
        style=style, style_mean=style[training].mean(0), style_std=style[training].std(0),
        emotion=[c["emotion"] for c in got], speaker=[c["speaker"] for c in got], name=[c["name"] for c in got],
        training=training, lag=[c["lag"] for c in got], sure=[c["sure"] for c in got], rate=[c["rate"] for c in got],
    )
    hours = sum(len(c["blink"]) for c in got) / FPS / 3600
    print(f"{len(got)} of {len(paths)} clips kept, {hours:.1f} hours, {len(set(c['speaker'] for c in got))} people")


if __name__ == "__main__":
    main()
