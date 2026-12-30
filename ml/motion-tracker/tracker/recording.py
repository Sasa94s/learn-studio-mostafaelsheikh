"""Measures both trackers on a real recording that nobody marked, on the computer that holds it.

There are no true points here, so it asks questions whose answer is known without them: when the
picture is moved, turned, enlarged or flipped, the points must move the same way; and when the face
is still, they must be still. Only numbers are printed. Needs numpy, OpenCV and onnxruntime alone.

    python -m tracker.recording <video> <face.onnx> <finder.onnx> <face_landmarker.task> --json out.json
"""

from __future__ import annotations

import argparse
import json
import tempfile
import zipfile
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

from .realphotos import MEDIAPIPE, crop, errors, named, ours, ruler

FLIP = [1, 0, 2, 3, 6, 7, 4, 5]  # the eight points after a mirror


class MediaPipe:
    """MediaPipe's landmark network, run by OpenCV, looking where its own last points were."""

    def __init__(self, task: Path):
        with tempfile.TemporaryDirectory() as d:
            model = zipfile.ZipFile(task).extract("face_landmarks_detector.tflite", d)
            self.net = cv2.dnn.readNetFromTFLite(model)

    def look(self, img, center, side, angle):
        k = 256 / side
        m = cv2.getRotationMatrix2D((float(center[0]), float(center[1])), float(np.degrees(angle)), k)
        m[:, 2] += 128 - np.asarray(center)
        x = cv2.warpAffine(img, m, (256, 256), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        self.net.setInput(cv2.dnn.blobFromImage(x, 1 / 255))
        out = next(o for o in self.net.forward(self.net.getUnconnectedOutLayersNames()) if o.size == 478 * 3)
        p = out.reshape(478, 3)[:, :2].astype(np.float64)
        return (p - m[:, 2]) @ np.linalg.inv(m[:, :2]).T

    def __call__(self, img, center, side, looks=3):
        side, angle = side * 1.2, 0.0
        for _ in range(looks):
            p = self.look(img, center, side, angle)
            lo, hi = p.min(0), p.max(0)
            center, side = (lo + hi) / 2, float((hi - lo).max()) * 1.5
            angle = np.arctan2(*(p[263] - p[33])[::-1])
        return p[list(MEDIAPIPE)]


def find(net, img) -> tuple[float, np.ndarray, float]:
    """How sure, and the middle and crop side of the face in a whole picture."""
    from .finder_pick import nearest

    h, w = img.shape[:2]
    big = max(h, w)
    x = crop(img, np.array([w / 2, h / 2]), big, net.get_inputs()[0].shape[2]).transpose(2, 0, 1)[None].astype(np.float32) / 255
    sure, cx, cy, side = nearest(net.run(None, {"image": x})[0])
    return float(sure), np.array([w / 2 + (cx - 0.5) * big, h / 2 + (cy - 0.5) * big]), float(side) * big / 0.78


def changes(img, center, side):
    """The same picture seen five other ways, each with the 2 x 3 matrix that moved it."""
    for dx, dy, turn, zoom, flip in ((0.05, 0, 0, 1, 0), (0, -0.05, 0, 1.1, 0), (0, 0, 10, 1, 0), (0, 0, -10, 0.9, 0), (0, 0, 0, 1, 1)):
        m = cv2.getRotationMatrix2D((float(center[0]), float(center[1])), turn, zoom)
        m[:, 2] += (dx * side, dy * side)
        if flip:
            m = np.array([[-1, 0, 2 * center[0]], [0, 1, 0]], np.float64)
        yield cv2.warpAffine(img, m, (img.shape[1], img.shape[0]), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), m, flip


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("video", type=Path)
    a.add_argument("face")
    a.add_argument("finder")
    a.add_argument("task", type=Path)
    a.add_argument("--frames", type=int, default=60)
    a.add_argument("--still", type=float, nargs=2, default=(1, 5), help="seconds from and to where the face is still")
    a.add_argument("--json", type=Path)
    o = a.parse_args()
    face, finder, mp = ort.InferenceSession(o.face), ort.InferenceSession(o.finder), MediaPipe(o.task)
    video = cv2.VideoCapture(str(o.video))
    seconds = video.get(cv2.CAP_PROP_FRAME_COUNT) / video.get(cv2.CAP_PROP_FPS)

    def frame(t):
        video.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
        ok, img = video.read()
        return cv2.cvtColor(img, cv2.COLOR_BGR2RGB) if ok else None

    rng = np.random.default_rng(7)
    read = {"ours": lambda i, c, s: named(ours(face, i, c, s)[0][:68]), "mediapipe": lambda i, c, s: mp(i, c, s)}
    sure, follow, apart = [], {k: [] for k in read}, []
    for i in range(o.frames):
        img = frame((i + rng.random()) * seconds / o.frames)
        if img is None:
            continue
        s, center, side = find(finder, img)
        sure.append(s)
        first = {k: f(img, center, side) for k, f in read.items()}
        apart.append(errors(first["mediapipe"], first["ours"]))
        for moved, m, flip in changes(img, center, side):
            for k, f in read.items():
                want = first[k] @ m[:, :2].T + m[:, 2]
                c = m[:, :2] @ center + m[:, 2]
                got = f(moved, c, side)
                follow[k].append(errors(want[FLIP] if flip else want, got))
    # The still part, every picture of it, each tracker following its own last answer as in the app.
    shake = {}
    pictures = []
    video.set(cv2.CAP_PROP_POS_MSEC, o.still[0] * 1000)
    while video.get(cv2.CAP_PROP_POS_MSEC) < o.still[1] * 1000:
        ok, img = video.read()
        if not ok:
            break
        pictures.append(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    if pictures:
        _, center, side = find(finder, pictures[0])
        for k, f in read.items():
            p = np.array([f(x, center, side) for x in pictures])
            shake[k] = float(np.median(np.linalg.norm(np.diff(p, axis=0), axis=2).mean(1)) / ruler(p[0]) * 100)
    mean = lambda rows: {k: float(np.mean([r[k] for r in rows])) for k in rows[0]}  # noqa: E731
    out = {"frames": len(sure), "face_found": float(np.mean(np.array(sure) > 0.5)), "off_after_a_known_change": {k: mean(v) for k, v in follow.items()}, "ours_from_mediapipe": mean(apart), "shake_while_still": shake}
    print(json.dumps(out, indent=1))
    if o.json:
        o.json.write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
