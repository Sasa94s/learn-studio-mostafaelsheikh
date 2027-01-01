"""Scores the hand finder beside MediaPipe on whole photos of people kept out of training: how many of the marked
hands each finds, and how often it sees a hand where none is marked.

    python -m tracker.hand_finder_test <hagrid sample folder> <hand-finder.onnx> <hand_landmarker.task> --count 3000
"""

from __future__ import annotations

import argparse
import multiprocessing as mp
from pathlib import Path

import cv2
import numpy as np

from .hand_finder import photos
from .hand_gestures import find


def match(found: np.ndarray, hands: np.ndarray) -> tuple[int, int]:
    """Marked hands found, and answers that are on no marked hand. Both are middle and side in pixels."""
    if not len(found) or not len(hands):
        return 0, len(found)
    on = np.linalg.norm(found[:, None, :2] - hands[None, :, :2], axis=2) < hands[None, :, 2] * 0.6
    return int(on.any(0).sum()), int((~on.any(1)).sum())


def _start(finder: str, task: str):
    global _mp, _finder
    import mediapipe
    import onnxruntime as ort
    from mediapipe.tasks.python import BaseOptions, vision

    cv2.setNumThreads(1)
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 1
    _finder = ort.InferenceSession(finder, opt)
    lm = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(base_options=BaseOptions(model_asset_path=task), num_hands=2))
    _mp = lambda img: lm.detect(mediapipe.Image(image_format=mediapipe.ImageFormat.SRGB, data=np.ascontiguousarray(img))).hand_landmarks  # noqa: E731


def _one(job):
    file, boxes = job
    img = cv2.cvtColor(cv2.imread(str(file)), cv2.COLOR_BGR2RGB)
    size = np.array(img.shape[1::-1], float)
    b = boxes * np.tile(size, 2)
    hands = np.column_stack([b[:, :2] + b[:, 2:] / 2, b[:, 2:].max(1)])
    points = [np.array([(q.x, q.y) for q in h]) * size for h in _mp(img)]
    theirs = np.array([[*(p.min(0) + p.max(0)) / 2, np.ptp(p, 0).max()] for p in points]).reshape(-1, 3)
    return len(hands), *match(find(_finder, img)[:2], hands), *match(theirs, hands)


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("photos", type=Path)
    a.add_argument("finder")
    a.add_argument("task")
    a.add_argument("--count", type=int, default=3000)
    o = a.parse_args()
    have = photos(o.photos, out_of_training=True)
    todo = [have[i] for i in np.random.default_rng(1).permutation(len(have))[: o.count]]
    with mp.get_context("spawn").Pool(initializer=_start, initargs=(o.finder, o.task)) as pool:
        r = np.array(pool.map(_one, todo, chunksize=16))
    print(f"{len(r)} photos, {r[:, 0].sum()} marked hands, at most two answers a photo")
    for name, i in (("ours", 1), ("mediapipe", 3)):
        print(f"{name:10s} found {r[:, i].sum() / r[:, 0].sum():.1%} of them, and a hand where none is marked in {(r[:, i + 1] > 0).mean():.1%} of photos")


if __name__ == "__main__":
    main()
