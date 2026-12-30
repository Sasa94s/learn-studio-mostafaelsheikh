"""Scores the trackers on real photos whose 68 face points were placed by people.

The set is the 300-W test set: 600 indoor and outdoor photos, each a .png with a .pts file next to
it (https://ibug.doc.ic.ac.uk/resources/300-W/). It is for research, not for a product, so it is
only measured on. Its pictures never reach training and are not part of this repository.

    python -m tracker.realphotos <300W folder> <face.onnx> <face_landmarker.task> --json result.json
"""

from __future__ import annotations

import argparse
import json
import multiprocessing as mp
import os
from pathlib import Path

import cv2
import numpy as np

SIZE = 128
FILL = 0.78  # the landmarks' share of the crop's side, as in realtest/app.mjs
SIDE = 768  # both trackers read the same picture: the face with a wide margin, this many pixels
POINTS = ("mouthR", "mouthL", "lipTop", "lipBottom", "eyeRTop", "eyeRBottom", "eyeLTop", "eyeLBottom")
MEDIAPIPE = (61, 291, 13, 14, 159, 145, 386, 374)


def named(p: np.ndarray) -> np.ndarray:
    """The eight points of the test page, from the usual 68."""
    return np.array([p[48], p[54], p[62], p[66], p[37:39].mean(0), p[40:42].mean(0), p[43:45].mean(0), p[46:48].mean(0)])


def ruler(m: np.ndarray) -> float:
    """Distance between the eyes, which every error is divided by."""
    return float(np.linalg.norm(m[4:6].mean(0) - m[6:8].mean(0)))


def errors(truth: np.ndarray, got: np.ndarray) -> dict[str, float]:
    """In percent of the distance between the eyes, the same measures as realtest/score.mjs."""
    d = lambda m, a, b: np.linalg.norm(m[a] - m[b])  # noqa: E731
    r = ruler(truth) / 100
    eyes = lambda m: (d(m, 4, 5) + d(m, 6, 7)) / 2  # noqa: E731
    return {
        "lipOpening": abs(d(got, 2, 3) - d(truth, 2, 3)) / r,
        "mouthWidth": abs(d(got, 0, 1) - d(truth, 0, 1)) / r,
        "eyeOpening": abs(eyes(got) - eyes(truth)) / r,
        "lipPoints": float(np.linalg.norm(got[:4] - truth[:4], axis=1).mean()) / r,
    }


def bounds(p: np.ndarray) -> tuple[np.ndarray, float]:
    lo, hi = p.min(0), p.max(0)
    return (lo + hi) / 2, float((hi - lo).max()) / FILL


def crop(img: np.ndarray, center: np.ndarray, side: float, size: int) -> np.ndarray:
    """A square part of the picture. Black outside it, as a canvas gives."""
    k = size / side
    if k < 0.5:  # average first, or a large photo turns into noise
        s = 2 * k
        img, center, side = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA), center * s, side * s
        k = size / side
    m = np.array([[k, 0, size / 2 - center[0] * k], [0, k, size / 2 - center[1] * k]], np.float64)
    return cv2.warpAffine(img, m, (size, size), flags=cv2.INTER_LINEAR)


def ours(net, img: np.ndarray, center: np.ndarray, side: float, looks: int = 3):
    """Our network, looking again where it saw the face, as it does from one video frame to the next."""
    for _ in range(looks):
        x = crop(img, center, side, SIZE).transpose(2, 0, 1)[None].astype(np.float32) / 255
        shapes, pose, p = net.run(None, {"image": x})
        p = center + (p[0] - 0.5) * side
        center, side = bounds(p)
    return p, shapes[0], pose[0]


_net = _mp = None


def _start(onnx: str, task: str):
    global _net, _mp
    import mediapipe as mediapipe
    import onnxruntime as ort
    from mediapipe.tasks.python import BaseOptions, vision

    cv2.setNumThreads(1)
    o = ort.SessionOptions()
    o.intra_op_num_threads = 1
    _net = ort.InferenceSession(onnx, o)
    _mp = (mediapipe, vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=task), num_faces=4)))


def _one(path: Path):
    truth = np.array([line.split() for line in path.with_suffix(".pts").read_text().split("{")[1].split("}")[0].strip().splitlines()], np.float64) - 1
    img = cv2.cvtColor(cv2.imread(str(path)), cv2.COLOR_BGR2RGB)
    center, side = bounds(truth)
    wide = side * 2
    img = crop(img, center, wide, SIDE)
    truth = (truth - center) * SIDE / wide + SIDE / 2
    # The first look is off on purpose: nobody gives the app an exact box.
    rng = np.random.default_rng(int(path.stem.split("_")[1]))
    center, side = bounds(truth)
    p, _, _ = ours(_net, img, center + rng.uniform(-0.1, 0.1, 2) * side, side * rng.uniform(0.9, 1.2))
    row = {"name": path.stem, "ours68": float(np.linalg.norm(p[:68] - truth, axis=1).mean() / np.linalg.norm(truth[36] - truth[45]) * 100)}
    t = named(truth)
    row["ours"] = errors(t, named(p[:68]))
    mediapipe, lm = _mp
    faces = lm.detect(mediapipe.Image(image_format=mediapipe.ImageFormat.SRGB, data=np.ascontiguousarray(img))).face_landmarks
    found = [np.array([[f[i].x, f[i].y] for i in MEDIAPIPE]) * SIDE for f in faces]
    near = min(found, key=lambda m: np.linalg.norm(m - t), default=None)
    row["mediapipe"] = None if near is None or np.linalg.norm(near.mean(0) - t.mean(0)) > ruler(t) else errors(t, near)
    return row


def paired(a: np.ndarray, b: np.ndarray, seed: int = 1) -> dict:
    """Average errors, and the 95% range of (b - a). A side wins only when all of it is on its side of 0."""
    d = b - a
    rng = np.random.default_rng(seed)
    low, high = np.percentile([d[rng.integers(0, len(d), len(d))].mean() for _ in range(2000)], (2.5, 97.5))
    return {"ours": float(a.mean()), "mediapipe": float(b.mean()), "low": float(low), "high": float(high), "winner": "ours" if low > 0 else "mediapipe" if high < 0 else "tie"}


def summary(rows: list[dict]) -> dict:
    both = [r for r in rows if r["mediapipe"]]
    return {
        "photos": len(rows), "found_by_mediapipe": len(both),
        "ours_68_points": float(np.mean([r["ours68"] for r in rows])),
        "measures": {k: paired(np.array([r["ours"][k] for r in both]), np.array([r["mediapipe"][k] for r in both])) for k in both[0]["ours"]},
    }


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("photos", type=Path)
    a.add_argument("onnx")
    a.add_argument("task")
    a.add_argument("--json", type=Path)
    a.add_argument("--limit", type=int)
    o = a.parse_args()
    files = sorted(o.photos.rglob("*.png"))[: o.limit]
    with mp.get_context("spawn").Pool(os.cpu_count(), _start, (o.onnx, o.task)) as pool:
        rows = pool.map(_one, files, chunksize=4)
    s = summary(rows)
    print(f"{s['photos']} photos. MediaPipe found the face in {s['found_by_mediapipe']}. Ours, all 68 points: {s['ours_68_points']:.1f}% of the eye corners' distance off.\n")
    print(f"{'off by, % of eye distance':28}{'ours':>8}{'mediapipe':>11}  better")
    for k, m in s["measures"].items():
        print(f"{k:28}{m['ours']:8.1f}{m['mediapipe']:11.1f}  {m['winner']}")
    if o.json:
        o.json.write_text(json.dumps({**s, "rows": rows}, indent=1))
