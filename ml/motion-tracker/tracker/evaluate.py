"""Scores saved answers against the true values, on the pictures where every tracker found a face.

Trackers scale their numbers differently (one may call a wide open jaw 0.6, another 0.9), which is
taste, not error. So the first half of the set fits one gain and offset for each shape and tracker,
and only the second half is scored. Two numbers are reported:
- r: correlation with the truth, 1 is perfect and 0 means the shape is not seen at all;
- error: mean absolute error after that fit, on the 0 to 1 scale.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from .labels import INDEX, LIP_SHAPES, SHAPES


def score(pred: np.ndarray, truth: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    half = len(truth) // 2
    r, err = [], []
    for j in range(truth.shape[1]):
        a, b = pred[:half, j].astype(float), truth[:half, j].astype(float)
        gain = np.cov(a, b)[0, 1] / a.var(ddof=1) if a.std() > 1e-4 else 0.0
        fit = b.mean() + gain * (pred[half:, j] - a.mean())
        t = truth[half:, j]
        r.append(np.corrcoef(pred[half:, j], t)[0, 1] if pred[half:, j].std() > 1e-4 else 0.0)
        err.append(np.abs(np.clip(fit, 0, 1) - t).mean())
    return np.array(r), np.array(err)


def compare(data: Path, runs: dict[str, Path]) -> dict:
    truth, pose = np.load(data / "shapes.npy"), np.load(data / "pose.npy")
    got = {k: np.load(p) for k, p in runs.items()}
    both = np.all([g["found"] for g in got.values()], axis=0)
    groups = {"all shapes": SHAPES, "lips, jaw, tongue": LIP_SHAPES, "eyes": [s for s in SHAPES if s.startswith("eye")],
              "brows, cheeks, nose": [s for s in SHAPES if s.startswith(("brow", "cheek", "nose"))]}
    out = {"pictures": int(len(truth)), "scored": int(both.sum() - both.sum() // 2), "trackers": {}}
    for k, g in got.items():
        r, err = score(g["shapes"][both], truth[both])
        d = np.degrees(np.abs(g["pose"][both] - pose[both]).mean(0))
        out["trackers"][k] = {
            "found": float(g["found"].mean()),
            "groups": {n: {"r": float(r[[INDEX[s] for s in ss]].mean()), "error": float(err[[INDEX[s] for s in ss]].mean())} for n, ss in groups.items()},
            "head_degrees": dict(zip(("pitch", "yaw", "roll"), map(float, d))),
            "shapes": {s: {"r": float(r[i]), "error": float(err[i])} for i, s in enumerate(SHAPES)},
        }
    return out


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("data", type=Path)
    a.add_argument("runs", nargs="+", help="name=answers.npz")
    a.add_argument("--json", type=Path)
    o = a.parse_args()
    res = compare(o.data, {k: Path(v) for k, v in (x.split("=", 1) for x in o.runs)})
    if o.json:
        o.json.write_text(json.dumps(res, indent=1))
    print(f"{res['pictures']} pictures, {res['scored']} scored")
    for k, t in res["trackers"].items():
        print(f"\n{k}: face found in {t['found']:.1%}, head off by " + ", ".join(f"{n} {v:.1f}°" for n, v in t["head_degrees"].items()))
        for n, g in t["groups"].items():
            print(f"  {n:22} r {g['r']:.2f}  error {g['error']:.3f}")
    names = list(res["trackers"])
    print("\n" + f"{'shape r':22}" + "".join(f"{n:>12}" for n in names))
    for s in SHAPES:
        print(f"{s:22}" + "".join(f"{res['trackers'][n]['shapes'][s]['r']:12.2f}" for n in names))
