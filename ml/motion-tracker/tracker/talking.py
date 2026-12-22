"""Draws a short video of one face talking, with the true landmarks of every frame.

It checks the real-test page from end to end: marks placed at the true points must give sensible
errors. It needs no recording of anybody.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import cv2
import numpy as np

from .labels import INDEX, SHAPES
from .synth import VISEMES, FaceMaker


def frames(seconds: float, fps: int, seed: int = 3, size: int = 360, still: float = 0.0):
    rng = np.random.default_rng(seed)
    maker = FaceMaker(size=size)
    who = rng.normal(0, 0.8, maker.head.identity_dim).astype(np.float32)
    names = list(VISEMES)
    keys = [np.zeros(len(SHAPES), np.float32)]
    for _ in range(int(seconds * 7) + 2):
        x = np.zeros(len(SHAPES), np.float32)
        for k, v in VISEMES[names[rng.integers(len(names))]].items():
            x[INDEX[k]] = v
        keys.append(x)
    for i in range(int(seconds * fps)):
        t = i / fps
        x = np.zeros(len(SHAPES), np.float32)
        if t > still:
            a, p = divmod((t - still) * 7, 1)
            x = keys[int(a)] * (1 - p) + keys[int(a) + 1] * p
        x[INDEX["eyeBlinkLeft"]] = x[INDEX["eyeBlinkRight"]] = max(0, 1 - abs((t % 3) - 1.5) / 0.15)
        pose = np.array([0.08 * np.sin(t), 0.25 * np.sin(t * 0.7), 0.05 * np.sin(t * 1.3)]) * (t > still)
        # The same seed each time keeps the person, light and camera the same.
        yield maker.make(np.random.default_rng(seed + 1), x, who, pose, plain=True)


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("out", type=Path, help="a .webm or .mp4 file; the points go next to it as .json")
    a.add_argument("--seconds", type=float, default=12)
    a.add_argument("--seed", type=int, default=3)
    a.add_argument("--still", type=float, default=0, help="seconds without moving at the start")
    o = a.parse_args()
    w, h, size, fps = 640, 480, 360, 15
    x0, y0 = 150, 70
    writer = cv2.VideoWriter(str(o.out), cv2.VideoWriter_fourcc(*("VP80" if o.out.suffix == ".webm" else "mp4v")), fps, (w, h))
    truth = []
    for s in frames(o.seconds, fps, o.seed, size, o.still):
        picture = np.full((h, w, 3), 90, np.uint8)
        picture[y0 : y0 + size, x0 : x0 + size] = s.image
        writer.write(picture[:, :, ::-1])
        truth.append({"points": (s.points * size + (x0, y0)).round(2).tolist(), "tongue": float(s.shapes[INDEX["tongueOut"]]), "roll": float(s.shapes[INDEX["mouthRollLower"]])})
    writer.release()
    o.out.with_suffix(".json").write_text(json.dumps(truth))
