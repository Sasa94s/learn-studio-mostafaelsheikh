"""Compares the hand trackers on moving pictures.

With a folder of HaGRID photos, each photo of a person kept out of training is moved, turned and enlarged as a hand
in a video would be, with the blur of a camera. How it was moved is known, so points that are moved back should not
change. With a video, nobody knows where the hands are: it counts what each tracker does and how far apart they are.
Only numbers are printed, so a private recording can be measured on the computer that holds it.

    python -m tracker.hand_video <video or hagrid sample folder> <hand.onnx> <hand-finder.onnx> <hand_landmarker.task>
"""

from __future__ import annotations

import argparse
import json
import multiprocessing as mp
import time
from pathlib import Path

import cv2
import numpy as np

from .hand_follow import Follower

SPEEDS = {"calm": 0.3, "normal": 1.5, "fast": 5.0}  # hand sizes a second
RATE = 30


def _start(onnx: str, finder: str, task: str):
    global _nets, _task
    import onnxruntime as ort

    cv2.setNumThreads(1)
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 1
    _nets, _task = (ort.InferenceSession(onnx, opt), ort.InferenceSession(finder, opt)), task


def mediapipe_video():
    """MediaPipe as an app uses it on a video: it follows its own last answer. Gives points and whether left."""
    import mediapipe
    from mediapipe.tasks.python import BaseOptions, vision

    lm = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(base_options=BaseOptions(model_asset_path=_task), num_hands=2, running_mode=vision.RunningMode.VIDEO))

    def see(img, ms):
        found = lm.detect_for_video(mediapipe.Image(image_format=mediapipe.ImageFormat.SRGB, data=np.ascontiguousarray(img)), ms)
        return [(np.array([(q.x, q.y) for q in p]) * img.shape[1::-1], c[0].category_name.lower() == "left") for p, c in zip(found.hand_landmarks, found.handedness)]

    return see


def ours_video():
    follow = Follower(*_nets)
    return lambda img, ms: [(h.points, h.left > 0) for h in follow(img)]


def path(rng, n: int, speed: float, size: float, at: np.ndarray) -> np.ndarray:
    """n matrices that move a picture smoothly, its hand at `speed` hand sizes a second on average."""
    t = np.arange(n) / RATE
    wave = lambda top: sum(a * np.sin(2 * np.pi * f * t + b) for a, f, b in zip(rng.uniform(0.4, 1, 3), rng.uniform(0.3, 1.5, 3), rng.uniform(0, 6.3, 3))) * top  # noqa: E731
    go = np.stack([wave(1), wave(1)], 1)
    go *= speed * size / RATE / np.linalg.norm(np.diff(go, axis=0), axis=1).mean()
    turn, zoom = wave(3 * min(speed, 3)), 1 + wave(0.02 * min(speed, 3))
    out = []
    for g, a, z in zip(go - go[0], turn - turn[0], zoom / zoom[0]):
        m = cv2.getRotationMatrix2D((float(at[0]), float(at[1])), float(a), float(z))
        m[:, 2] += g
        out.append(m)
    return np.array(out)


def _clip(job):
    (file, box, given, _), speed, seed, n = job
    img = cv2.cvtColor(cv2.imread(str(file)), cv2.COLOR_BGR2RGB)
    hw, rng = np.array(img.shape[1::-1], float), np.random.default_rng(seed)
    at, size = (np.array(box[:2]) + np.array(box[2:]) / 2) * hw, float(max(box[2] * hw[0], box[3] * hw[1]))
    ways = path(rng, n, SPEEDS[speed], size, at)
    see = {"ours": ours_video(), "mediapipe": mediapipe_video()}
    back, sides = {k: [] for k in see}, {k: [] for k in see}
    for i, m in enumerate(ways):
        # The shutter is open for half of the time between two pictures.
        before = ways[max(i - 1, 0)]
        x = np.mean([cv2.warpAffine(img, m + (before - m) * s, img.shape[1::-1], borderMode=cv2.BORDER_REPLICATE).astype(np.float32) for s in np.linspace(0, 0.5, 5)], 0)
        x = np.clip(x + rng.normal(0, 3, x.shape), 0, 255).astype(np.uint8)
        # The blur sits around the middle of the open time, so that is where the hand is.
        mid = m + (before - m) * 0.25
        for k, f in see.items():
            hands = [((p - mid[:, 2]) @ np.linalg.inv(mid[:, :2]).T, left) for p, left in f(x, i * 1000 // RATE)]
            hands = [q for q in hands if np.linalg.norm(q[0].mean(0) - at) < size / 2]
            q = min(hands, key=lambda q: np.linalg.norm(q[0].mean(0) - at), default=None)
            back[k].append(np.full((21, 2), np.nan) if q is None else q[0] / size * 100)
            sides[k].append(np.nan if q is None else q[1] == (given == "left"))
    row = {}
    for k in see:
        p, s = np.array(back[k]), np.array(sides[k], float)
        seen = ~np.isnan(s)
        row[k] = [seen.mean(), _mean(np.linalg.norm(np.diff(p, axis=0), axis=2)), _mean(np.linalg.norm(p - np.nanmedian(p, 0), axis=2)) if seen.any() else np.nan, _mean(s)]
    return speed, row


def _mean(x) -> float:
    return float(np.nanmean(x)) if np.isfinite(x).any() else float("nan")


def photos(o) -> None:
    from .hand_look import FINGERS, jobs  # needs what training needs; a video does not

    todo = [j for j in jobs(o.source, out_of_training=True) if j[2] and j[3] in FINGERS]
    todo = [todo[i] for i in np.random.default_rng(1).permutation(len(todo))[: o.count]]
    work = [(j, s, i, 30) for i, j in enumerate(todo) for s in SPEEDS]
    with mp.get_context("spawn").Pool(initializer=_start, initargs=(o.onnx, o.finder, o.task)) as pool:
        rows = pool.map(_clip, work, chunksize=3)
    print(f"{len(todo)} photos, 30 pictures each. Sizes are % of the hand's size, over clips where both saw the hand.")
    for s in SPEEDS:
        r = {k: np.array([row[k] for name, row in rows if name == s]) for k in ("ours", "mediapipe")}
        both = np.isfinite(r["ours"][:, 1]) & np.isfinite(r["mediapipe"][:, 1])
        for k, v in r.items():
            print(f"{s:7s}{k:10s} seen {v[:, 0].mean():6.1%}  jumps {np.median(v[both, 1]):5.2f}  drifts {np.median(v[both, 2]):5.2f}  side right {np.nanmean(v[both, 3]):6.1%}")


def _nearest(hands, p):
    size = np.ptp(p, axis=0).max()
    near = [q for q in hands if np.linalg.norm(q[0].mean(0) - p.mean(0)) < 0.6 * size]
    return min(near, key=lambda q: np.linalg.norm(q[0].mean(0) - p.mean(0)), default=None)


def follow_stats(rows: list) -> dict:
    """What a tracker did in pictures that follow each other: hands lost for a moment, sides changed, and shaking."""
    lost = held = flips = 0
    shake = []
    for a, b, c in zip(rows, rows[1:], rows[2:]):
        for p, left in a:
            end = _nearest(c, p)
            if end is None:
                continue
            held += 1
            mid = _nearest(b, (p + end[0]) / 2)
            if mid is None:
                lost += 1
                continue
            flips += mid[1] != left
            # A hand cannot turn back within a thirtieth of a second: what is off the straight way is shaking.
            shake.append(np.linalg.norm(mid[0] - (p + end[0]) / 2, axis=1).mean() / np.ptp(p, axis=0).max() * 100)
    return {"hands": held, "lost_for_a_moment": lost / max(held, 1), "side_changed": flips / max(held, 1), "shake": float(np.median(shake)) if shake else None}


def video(o) -> None:
    _start(o.onnx, o.finder, o.task)
    v = cv2.VideoCapture(str(o.source))
    fps, total = v.get(cv2.CAP_PROP_FPS), v.get(cv2.CAP_PROP_FRAME_COUNT)
    step = max(1, round(fps / RATE))
    parts, took, apart = {"ours": [], "mediapipe": []}, {"ours": 0.0, "mediapipe": 0.0}, []
    for start in np.linspace(o.between[0], max(min(total / fps - 1, o.between[1]) - o.seconds, 0), o.parts):
        v.set(cv2.CAP_PROP_POS_MSEC, start * 1000)
        see = {"ours": ours_video(), "mediapipe": mediapipe_video()}
        rows = {k: [] for k in see}
        for i in range(int(o.seconds * fps)):
            ok, img = v.read()
            if not ok:
                break
            if i % step:
                continue
            f = 960 / max(img.shape[:2])
            img = cv2.cvtColor(cv2.resize(img, None, fx=f, fy=f, interpolation=cv2.INTER_AREA) if f < 1 else img, cv2.COLOR_BGR2RGB)
            for k, s in see.items():
                t = time.perf_counter()
                rows[k].append(s(img, int(i * 1000 / fps)))
                took[k] += time.perf_counter() - t
            for p, left in rows["mediapipe"][-1]:
                q = _nearest(rows["ours"][-1], p)
                apart.append((np.nan, np.nan) if q is None else (np.linalg.norm(q[0] - p, axis=1).mean() / np.ptp(p, axis=0).max() * 100, q[1] == left))
        for k in parts:
            parts[k].append(rows[k])
    n = sum(len(r) for r in parts["ours"])
    out = {"pictures": n, "a_second": fps / step}
    for k, rs in parts.items():
        flat = [f for r in rs for f in r]
        each = [follow_stats(r) for r in rs]
        held = sum(e["hands"] for e in each)
        weigh = lambda what: sum(e[what] * e["hands"] for e in each if e[what] is not None) / max(held, 1)  # noqa: E731
        out[k] = {"pictures_with_a_hand": float(np.mean([len(f) > 0 for f in flat])), "with_two": float(np.mean([len(f) > 1 for f in flat])), "hands_followed": held, **{w: weigh(w) for w in ("lost_for_a_moment", "side_changed", "shake")}, "ms_a_picture": took[k] / n * 1000}
    a = np.array(apart, float).reshape(-1, 2)
    out["of_mediapipes_hands"] = {"ours_saw": float(np.isfinite(a[:, 0]).mean()) if len(a) else None, "apart_median": float(np.nanmedian(a[:, 0])) if np.isfinite(a).any() else None, "same_side": _mean(a[:, 1]) if len(a) else None}
    print(json.dumps(out, indent=1))


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("source", type=Path)
    a.add_argument("onnx")
    a.add_argument("finder")
    a.add_argument("task")
    a.add_argument("--count", type=int, default=120, help="photos to move")
    a.add_argument("--parts", type=int, default=10, help="parts of the video, spread over it")
    a.add_argument("--seconds", type=float, default=6, help="length of each part")
    a.add_argument("--between", type=float, nargs=2, default=(0, 1e9), help="seconds of the video from and to where hands are")
    o = a.parse_args()
    photos(o) if o.source.is_dir() else video(o)


if __name__ == "__main__":
    main()
