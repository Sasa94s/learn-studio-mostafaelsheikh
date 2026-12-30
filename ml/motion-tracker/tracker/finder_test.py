"""Scores the face finder: on drawn pictures it never saw, and on whole real photos (300-W).

    python -m tracker.finder_test <finder.onnx> --scenes data/scenes-test --photos <300W folder>
"""

from __future__ import annotations

import argparse
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

from .finder_pick import pick
from .realphotos import crop


def hit(got: np.ndarray, truth: np.ndarray) -> np.ndarray:
    """Close enough for the face network to correct: within a quarter of the face, and of its size to a third."""
    side = truth[:, 2]
    return (np.linalg.norm(got[:, :2] - truth[:, :2], axis=1) < side * 0.25) & (np.abs(np.log(got[:, 2] / np.maximum(side, 1e-6))) < np.log(1.34))


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("finder")
    a.add_argument("--scenes", type=Path)
    a.add_argument("--photos", type=Path)
    o = a.parse_args()
    net = ort.InferenceSession(o.finder)
    ask = lambda x: pick(np.concatenate([net.run(None, {"image": x[i : i + 64].transpose(0, 3, 1, 2).astype(np.float32) / 255})[0] for i in range(0, len(x), 64)]))  # noqa: E731
    if o.scenes:
        truth, got = np.load(o.scenes / "boxes.npy"), ask(np.load(o.scenes / "images.npy"))
        there = truth[:, 2] > 0
        ok = hit(got[:, 1:], truth) & (got[:, 0] > 0.5)
        print(f"drawn: found {ok[there].mean():.1%} of {there.sum()} faces, saw one in {(got[~there, 0] > 0.5).mean():.1%} of {(~there).sum()} empty pictures")
    if o.photos:
        x, truth = [], []
        for f in sorted(o.photos.rglob("*.png")):
            p = np.array([line.split() for line in f.with_suffix(".pts").read_text().split("{")[1].split("}")[0].strip().splitlines()], np.float64) - 1
            img = cv2.cvtColor(cv2.imread(str(f), cv2.IMREAD_REDUCED_COLOR_2), cv2.COLOR_BGR2RGB)
            h, w = img.shape[:2]
            big, p = max(h, w), p / 2
            x.append(crop(img, np.array([w / 2, h / 2]), big, 128))
            lo, hi = p.min(0), p.max(0)
            truth.append([*(((lo + hi) / 2 - (w / 2, h / 2)) / big + 0.5), (hi - lo).max() / big])
        truth, got = np.array(truth), ask(np.stack(x))
        ok = hit(got[:, 1:], truth) & (got[:, 0] > 0.5)
        # A photo with several people has only one marked, so a miss may be somebody else's face.
        print(f"real photos: found the marked face in {ok.mean():.1%} of {len(ok)}")


if __name__ == "__main__":
    main()
