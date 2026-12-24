"""A voice in, an animation script out: what the trained network does for one recording.

    python -m motion_model.take data/base.pt voice.wav motion.json --seed 1

The script is ordinary anim-v1 (docs/Motion-Capture.md): head, torso, brows, eyelids, gaze and
cheeks. There are no lips in it; the shared mouth shapes own them.
"""
import argparse
import datetime
import json
import subprocess
from pathlib import Path

import numpy as np
import torch

from . import audio
from .channels import FPS
from .dataset import EMOTIONS, GROUPS, MOVES, SCALE, STYLE, hear
from .model import MotionModel, load

# How shut the lids are around a blink: two pictures to close, four to open.
BLINK = np.array([0.45, 1.0, 0.75, 0.4, 0.15], np.float32)
BLINK_PEAK = 1
MIN_GAP = 0.5
# Degrees a face made from one photo holds before its unseen side breaks (measured on Primary presenter).
HEAD_RANGE = {"yaw": 15, "pitch": 12, "roll": 8}

# How lively the studio's presenter is against the average person. At 1 Mostafa asked for calmer; at 0.7 and 0.6
# they saw no difference from the simple movement, so it is between the two.
USUAL = {"head": 0.85, "body": 0.8}


def read_voice(path: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(audio.RATE), "-f", "f32le", "-"], check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32)


def tidy(move: np.ndarray) -> np.ndarray:
    """Smooths away the finest shake of a take (pictures, moves)."""
    k = np.array([1, 4, 6, 4, 1]) / 16
    return np.stack([np.convolve(np.pad(c, 2, "edge"), k, "valid") for c in move.T], 1).astype(np.float32)


def style_of(model: MotionModel, amounts: dict[str, float] | None = None, blinks: float = 15) -> np.ndarray:
    """The person to be: the average of the people it learned from, more or less lively in each group."""
    s = model.style_mean.numpy().copy()
    for i, name in enumerate(GROUPS):
        s[i] = np.log(max(0.02, (np.exp(s[i]) - 0.05) * (amounts or {}).get(name, 1)) + 0.05)
    s[STYLE.index("blinks")] = np.log(blinks + 1)
    return s


def blink_moments(logit: np.ndarray, per_minute: float, rng: np.random.Generator) -> np.ndarray:
    """Pictures where the eyes are shut. The network says when a blink is likely; a blink comes once enough likelihood has passed since the last one."""
    p = 1 / (1 + np.exp(-logit))
    often = per_minute / 60 / (1 - per_minute / 60 * MIN_GAP)  # makes up for the rest after each blink
    p = p * often / FPS / max(p.mean(), 1e-6)
    out, passed, need, since = [], 0.0, rng.gamma(2.5, 1 / 2.5) * rng.random(), 99
    for i, q in enumerate(p):
        since += 1
        if since < MIN_GAP * FPS:
            continue
        passed += q
        if passed >= need:
            out.append(i)
            passed, need, since = 0.0, rng.gamma(2.5, 1 / 2.5), 0
    return np.array(out, int)


@torch.no_grad()
def perform(model: MotionModel, sound: np.ndarray, style: np.ndarray, emotion: int = 0, seed: int = 0, steps: int = 8):
    """The movements in the units of the studio (pictures, MOVES) and the pictures of the blinks."""
    s = torch.from_numpy(sound.astype(np.float32).T)[None]
    c = torch.from_numpy(style)[None]
    e = torch.nn.functional.one_hot(torch.tensor([emotion]), len(EMOTIONS)).float()
    move = tidy(model.perform(s, c, e, steps, seed)[0].numpy().T) * SCALE
    rate = float(np.exp(style[STYLE.index("blinks")]) - 1)
    return move, blink_moments(model.blinking(s, c, e)[0].numpy(), rate, np.random.default_rng(seed))


def channels(move: np.ndarray, blinks: np.ndarray) -> dict[str, np.ndarray]:
    m = dict(zip(MOVES, move.T))
    lid = np.zeros(len(move) + len(BLINK) + 2, np.float32)
    for b in blinks:
        a = max(0, b - BLINK_PEAK)
        shape = BLINK[a - (b - BLINK_PEAK) :]
        lid[a : a + len(shape)] = np.maximum(lid[a : a + len(shape)], shape)
    out = {k: m[k] for k in MOVES[:6]}
    up = lambda v: np.clip(v, 0, 1)
    both = {
        "browDown": up(m["brow.down"]), "browOuterUp": up(m["brow.outer"]),
        "eyeSquint": up(m["squint"]), "cheekSquint": up(m["squint"] * 0.6), "eyeBlink": lid[: len(move)],
        "eyeLookUp": up(m["gaze.y"]), "eyeLookDown": up(-m["gaze.y"]),
    }
    for name, v in both.items():
        out[f"face.{name}Left"] = out[f"face.{name}Right"] = v
    out["face.browInnerUp"] = up(m["brow.inner"])
    out["face.eyeLookOutLeft"] = out["face.eyeLookInRight"] = up(m["gaze.x"])
    out["face.eyeLookInLeft"] = out["face.eyeLookOutRight"] = up(-m["gaze.x"])
    return out


def within(move: np.ndarray, degrees: dict[str, float] = HEAD_RANGE) -> np.ndarray:
    """Eases the head off as it nears what the avatar's face can hold, so it never stops dead at a wall."""
    out = move.copy()
    for name, most in degrees.items():
        i, limit = MOVES.index(f"head.{name}"), np.radians(most)
        free = 0.6 * limit
        over = np.maximum(0, np.abs(move[:, i]) - free)
        out[:, i] = np.sign(move[:, i]) * (np.minimum(np.abs(move[:, i]), free) + (limit - free) * np.tanh(over / (limit - free)))
    return out


def script(tracks: dict[str, np.ndarray], name: str) -> dict:
    n = len(next(iter(tracks.values())))
    times = [round(i * 1000 / FPS) for i in range(n)]
    return {
        "version": 1, "schema": "anim-v1", "id": f"motion-{name}", "name": name,
        "createdAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "durationMs": times[-1], "sampleFps": FPS, "source": {"kind": "generated", "name": name},
        "coverage": {"face": 1, "hands": 0, "body": 1},
        "channels": {k: {"t": times, "v": [round(float(x), 4) for x in v]} for k, v in tracks.items()},
    }


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("model", type=Path)
    p.add_argument("voice", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("--seed", type=int, default=0, help="another number is another take")
    p.add_argument("--blinks", type=float, default=15, help="a minute")
    for g in GROUPS:
        p.add_argument(f"--{g}", type=float, default=USUAL.get(g, 1), help="how much it moves; 1 is the average person")
    a = p.parse_args()
    model, _ = load(a.model)
    style = style_of(model, {g: getattr(a, g) for g in GROUPS}, a.blinks)
    move, blinks = perform(model, hear(audio.features(read_voice(a.voice))), style, seed=a.seed)
    a.out.write_text(json.dumps(script(channels(within(move), blinks), a.voice.stem)))
    print(f"{len(move) / FPS:.1f} s, {len(blinks)} blinks")


if __name__ == "__main__":
    main()
