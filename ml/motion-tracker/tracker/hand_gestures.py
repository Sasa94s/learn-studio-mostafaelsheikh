"""Scores the hand trackers on people in front of a camera, by what the photo is known to show.

Nobody placed points on these photos. People gave the gesture's name and which hand makes it, so this counts how
often each tracker has every finger up or folded as the gesture needs, and the right side. One person in ten of
HaGRID is kept out of training for it. A hand that is not found counts as wrong.

    python -m tracker.hand_gestures <hagrid sample folder> <hand.onnx> <hand_landmarker.task> --count 4000
    ... --finder <hand-finder.onnx>   # both trackers get the whole photo and find the hand themselves
"""

from __future__ import annotations

import argparse
import multiprocessing as mp
import zlib
from pathlib import Path

import cv2
import numpy as np

from .finder_pick import SIZE as SMALL
from .finder_pick import pick_all
from .hand_look import FINGERS, fits, jobs
from .hand_photos import SIDE, look
from .realphotos import crop


def _start(onnx: str, task: str, finder: str | None):
    global _net, _mp, _finder
    import mediapipe
    import onnxruntime as ort
    from mediapipe.tasks.python import BaseOptions, vision

    cv2.setNumThreads(1)
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 1
    _net = ort.InferenceSession(onnx, opt)
    _finder = ort.InferenceSession(finder, opt) if finder else None
    lm = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(base_options=BaseOptions(model_asset_path=task), num_hands=2))
    _mp = lambda img: lm.detect(mediapipe.Image(image_format=mediapipe.ImageFormat.SRGB, data=np.ascontiguousarray(img)))  # noqa: E731


def _nearest(found, size, middle: np.ndarray, near: float):
    """The points and side of the hand that is in the box, if any."""
    hands = [(np.array([(q.x, q.y) for q in pts]) * size, c[0].category_name) for pts, c in zip(found.hand_landmarks, found.handedness)]
    hands = [q for q in hands if np.linalg.norm(q[0].mean(0) - middle) < near / 2]
    return min(hands, key=lambda q: np.linalg.norm(q[0].mean(0) - middle), default=None)


def find(finder, img: np.ndarray, sure: float = 0.7) -> np.ndarray:
    """Middle and side, in pixels, of each hand in the whole picture, the surest first."""
    size = np.array(img.shape[1::-1], float)
    big = size.max()
    x = crop(img, size / 2, big, SMALL)
    found = pick_all(finder.run(None, {"image": x.transpose(2, 0, 1)[None].astype(np.float32) / 255})[0], sure, 0.7)[0]
    return np.column_stack([(found[:, 1:3] - 0.5) * big + size / 2, found[:, 3] * big])


def _whole(img, at, big, given, gesture):
    """Each tracker finds the hand itself in the whole photo. The one in the box counts, if there is one."""
    theirs = _nearest(_mp(img), img.shape[1::-1], at, big)
    ok = (False, False) if theirs is None else (fits(theirs[0], gesture), theirs[1].lower() == given)
    places = [q for q in find(_finder, img)[:2] if np.linalg.norm(q[:2] - at) < big / 2]  # two hands at most, as MediaPipe
    if not places:
        return gesture, False, False, *ok, theirs is not None, False
    q = min(places, key=lambda q: np.linalg.norm(q[:2] - at))
    p, left = look(_net, img, q[:2], q[2] * 1.25)
    return gesture, fits(p, gesture), (left > 0) == (given == "left"), *ok, theirs is not None, True


def _one(job):
    file, box, given, gesture = job
    img = cv2.cvtColor(cv2.imread(str(file)), cv2.COLOR_BGR2RGB)
    x, y, w, h = np.array(box) * ((img.shape[1], img.shape[0]) * 2)
    big = max(w, h) * 1.25
    whole, at = img, np.array([x + w / 2, y + h / 2])
    if _finder:
        return _whole(img, at, big, given, gesture)
    img = crop(img, np.array([x + w / 2, y + h / 2]), big * 2, SIDE)
    # The box is off on purpose, as in hand_photos.
    rng = np.random.default_rng(zlib.crc32(file.name.encode()))
    middle, side = np.full(2, SIDE / 2), SIDE / 2
    p, left = look(_net, img, middle + rng.uniform(-0.1, 0.1, 2) * side, side * rng.uniform(0.9, 1.2))
    theirs = _nearest(_mp(img), (SIDE, SIDE), middle, side) or _nearest(_mp(whole), whole.shape[1::-1], at, big)  # two chances
    ok = (False, False) if theirs is None else (fits(theirs[0], gesture), theirs[1].lower() == given)
    return gesture, fits(p, gesture), (left > 0) == (given == "left"), *ok, theirs is not None, True


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("photos", type=Path)
    a.add_argument("onnx")
    a.add_argument("task")
    a.add_argument("--finder")
    a.add_argument("--count", type=int, default=4000)
    o = a.parse_args()
    todo = [j for j in jobs(o.photos, out_of_training=True) if j[2] and j[3] in FINGERS]
    todo = [todo[i] for i in np.random.default_rng(0).permutation(len(todo))[: o.count]]
    with mp.get_context("spawn").Pool(initializer=_start, initargs=(o.onnx, o.task, o.finder)) as pool:
        rows = pool.map(_one, todo, chunksize=16)
    name, r = np.array([r[0] for r in rows]), np.array([r[1:] for r in rows], float)
    print(f"{len(r)} hands of people kept out of training. MediaPipe found {r[:, 4].mean():.1%}" + (f", ours {r[:, 5].mean():.1%}." if o.finder else "."))
    for what, i in (("fingers as the gesture needs", 0), ("left told from right", 1)):
        d = r[:, i] - r[:, i + 2]
        tie = abs(d.mean()) < 1.96 * d.std() / np.sqrt(len(d))
        print(f"{what:29s} ours {r[:, i].mean():.1%}  mediapipe {r[:, i + 2].mean():.1%}  better: {'tie' if tie else 'ours' if d.mean() > 0 else 'mediapipe'}")
    for g in FINGERS:
        print(f"  {g:16s} fingers: ours {r[name == g, 0].mean():.0%}  mediapipe {r[name == g, 2].mean():.0%}")


if __name__ == "__main__":
    main()
