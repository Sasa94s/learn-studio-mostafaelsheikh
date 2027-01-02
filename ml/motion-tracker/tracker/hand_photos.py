"""Scores the hand trackers on real photos whose 21 hand points were placed by people.

The set is the test half of CMU's hand labels (Simon et al., 2017), 846 hands from films and sign
language lessons, as published at https://huggingface.co/datasets/Voxel51/hand-keypoints. Part of it is
for non-commercial use, so it is only measured on. It never reaches training or this repository.

Where the joints are marked was measured on one half of the photos, so the other half is reported apart. It
is not wholly unseen: poses, sharpness and failures were looked at in all of them.

    python -m tracker.hand_photos <folder with samples.json and the .jpg files> <hand.onnx> <hand_landmarker.task>
"""

from __future__ import annotations

import argparse
import json
import multiprocessing as mp
import zlib
from pathlib import Path

import cv2
import numpy as np

from .realphotos import bounds, crop, paired

SIDE = 512  # both trackers read the same picture: the hand with a wide margin
CLOSER = 0.85  # one look may not take less than this of the last one
FINGERTIPS = [4, 8, 12, 16, 20]


def load(folder: Path) -> list[tuple[str, str, np.ndarray]]:
    """Picture name, side, and the 21 points from 0 to 1."""
    out = []
    for s in json.loads((folder / "samples.json").read_text())["samples"]:
        for side in ("left", "right"):
            for k in (s.get(f"{side}_hand") or {}).get("keypoints", []):
                out.append((Path(s["filepath"]).name, side, np.array(k["points"], np.float64)))
    return out


def kept_apart(name: str) -> bool:
    """The half of the photos the joint marks were not measured on."""
    return zlib.crc32(name.encode()) % 2 == 1


def read(net, img: np.ndarray, center: np.ndarray, side: float, angle: float = 0.0) -> tuple[np.ndarray, float]:
    """One look at the turned square: the 21 points in the picture, and above 0 for a left hand."""
    turn, k = np.array([[np.cos(angle), -np.sin(angle)], [np.sin(angle), np.cos(angle)]]), 128 / side
    if k < 0.5:  # average first, or a large hand turns into noise
        src, f = cv2.resize(img, None, fx=2 * k, fy=2 * k, interpolation=cv2.INTER_AREA), 2 * k
    else:
        src, f = img, 1.0
    x = cv2.warpAffine(src, np.column_stack([turn * k / f, 64 - turn @ center * k]), (128, 128), flags=cv2.INTER_LINEAR)
    p, left = net.run(None, {"image": x.transpose(2, 0, 1)[None].astype(np.float32) / 255})
    return (p[0, :, :2] - 0.5) * side @ turn + center, float(left[0])


def frame(points: np.ndarray) -> tuple[np.ndarray, float, float]:
    """Middle, side and turn of the next look, so that the fingers point up and the hand fills it."""
    d = points[9] - points[0]
    a = -np.pi / 2 - np.arctan2(d[1], d[0])
    turn = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
    middle, side = bounds(points @ turn.T)
    return middle @ turn, side, a


def look(net, img: np.ndarray, center: np.ndarray, side: float, looks: int = 3) -> tuple[np.ndarray, float]:
    """The 21 points in the picture. Each look is placed by the last one, and turned so the fingers point up."""
    angle = 0.0
    for _ in range(looks):
        p, left = read(net, img, center, side, angle)
        center, near, angle = frame(p)
        side = max(near, side * CLOSER)  # unsure points gather in the middle: following them would lose the hand
    return p, left


def _start(onnx: str, task: str):
    global _net, _mp
    import mediapipe
    import onnxruntime as ort
    from mediapipe.tasks.python import BaseOptions, vision

    cv2.setNumThreads(1)
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 1
    _net = ort.InferenceSession(onnx, opt)
    lm = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(base_options=BaseOptions(model_asset_path=task), num_hands=2))
    _mp = lambda img: lm.detect(mediapipe.Image(image_format=mediapipe.ImageFormat.SRGB, data=np.ascontiguousarray(img))).hand_landmarks  # noqa: E731


def _one(job):
    file, side, points = job
    img = cv2.cvtColor(cv2.imread(str(file)), cv2.COLOR_BGR2RGB)
    truth = points * (img.shape[1], img.shape[0])
    center, big = bounds(truth)
    img = crop(img, center, big * 2, SIDE)
    truth = (truth - center) * SIDE / (big * 2) + SIDE / 2
    unit = np.ptp(truth, axis=0).max() / 100
    err = lambda p: np.linalg.norm(p - truth, axis=1) / unit  # noqa: E731
    # The first look is off on purpose: nobody gives the app an exact box.
    rng = np.random.default_rng(zlib.crc32(f"{file.name}{side}".encode()))
    center, big = bounds(truth)
    p, left = look(_net, img, center + rng.uniform(-0.1, 0.1, 2) * big, big * rng.uniform(0.9, 1.2))
    theirs = [np.array([(q.x, q.y) for q in h]) * SIDE for h in _mp(img)]
    # When it sees two hands, the one nearest to the marked hand counts, which favours MediaPipe.
    theirs = min((err(q) for q in theirs), key=np.mean, default=None)
    if theirs is not None and theirs.mean() > 100:  # another hand altogether
        theirs = None
    return {"name": file.name, "side": (left > 0) == (side == "left"), "ours": err(p).tolist(), "mediapipe": None if theirs is None else theirs.tolist()}


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("photos", type=Path)
    a.add_argument("onnx")
    a.add_argument("task")
    a.add_argument("--json", type=Path)
    o = a.parse_args()
    with mp.get_context("spawn").Pool(initializer=_start, initargs=(o.onnx, o.task)) as pool:
        rows = pool.map(_one, [(o.photos / n, s, p) for n, s, p in load(o.photos)], chunksize=16)
    if o.json:
        o.json.write_text(json.dumps(rows))
    ours = np.array([r["ours"] for r in rows])
    seen = np.array([r["mediapipe"] is not None for r in rows])
    theirs = np.array([r["mediapipe"] for r in rows if r["mediapipe"]])
    film = np.array([".flv" not in r["name"] for r in rows])
    unseen = np.array([kept_apart(r["name"]) for r in rows])
    print(f"{len(rows)} hands. MediaPipe found {seen.mean():.0%}. Ours told left from right in {np.mean([r['side'] for r in rows]):.0%}.")
    print("off by, % of the hand's size, on the hands MediaPipe found:")
    for name, pick in (("all points", slice(None)), ("fingertips", FINGERTIPS)):
        for part, m in (("all", seen), ("films", seen & film), ("sign language", seen & ~film), ("kept apart", seen & unseen)):
            r = paired(ours[m][:, pick].mean(1), theirs[m[seen]][:, pick].mean(1))
            print(f"  {name:11s} {part:14s} ours {r['ours']:5.1f}  mediapipe {r['mediapipe']:5.1f}  better: {r['winner']}")
    print(f"ours on the hands MediaPipe missed: {ours[~seen].mean():.1f}")
    print(f"points within a tenth of the hand, a miss counts as wrong: ours {(ours < 10).mean():.0%}, mediapipe {(theirs < 10).mean() * seen.mean():.0%}")


if __name__ == "__main__":
    main()
