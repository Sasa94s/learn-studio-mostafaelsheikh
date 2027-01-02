"""Gives real hand photos the points our own network sees in them, and keeps only the ones to trust.

    python -m tracker.hand_look <hagrid-sample-30k-384p folder> data/hand.onnx data/photos
    python -m tracker.hand_train data/hands/train data/hand-2.pt --photos data/photos --start data/hand.pt

The photos are HaGRID's (https://github.com/ai-forever/hagrid), from the smaller copy at
https://huggingface.co/datasets/cj-mills/hagrid-sample-30k-384p. Read from it: the box around each hand,
which hand it is, and the gesture's name. HaGRID also has hand points, but MediaPipe made them, so they are
never read. Our network looks at each hand turned, moved and in a mirror. An answer is kept when those looks
agree, the side is the one given, and the fingers that the gesture holds up are up and the others are not.
"""

from __future__ import annotations

import argparse
import multiprocessing as mp
import zlib
from pathlib import Path

import cv2
import numpy as np

from .hand_photos import CLOSER
from .hand_synth import NET, SIZE
from .realphotos import bounds

#: Index, middle, ring and little finger of each gesture: up (1), folded (0) or not checked (x).
FINGERS = {
    "call": "0001", "dislike": "0000", "fist": "0000", "four": "1111", "like": "0000", "mute": "1000", "ok": "x111", "one": "1000", "palm": "1111",
    "peace": "1100", "peace_inverted": "1100", "rock": "1001", "stop": "1111", "stop_inverted": "1111", "three": "1110", "three2": "1100",
    "two_up": "1100", "two_up_inverted": "1100",
}  # fmt: skip
#: Move (in parts of the side), size, turn and mirror of each look that has to agree.
VIEWS = [((0, 0), 1, 0, 0), ((0, 0), 1, 0, 1), ((0.05, 0.03), 1.1, 0.35, 0), ((-0.05, 0.03), 1.1, -0.35, 1), ((0.04, -0.04), 1.2, -0.3, 0), ((-0.04, -0.04), 0.95, 0.3, 1)]
SMALLEST = 48  # pixels across


def _turn(a: float) -> np.ndarray:
    return np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])


def see(net, img: np.ndarray, views: list) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The points in the picture, how surely it is a left hand, and the depth, from each
    (center, side, turn, mirrored)."""
    x, back = [], []
    for center, side, a, mirrored in views:
        k, t = NET / side, _turn(a)
        if mirrored:
            t = np.diag([-1, 1]) @ t
        back.append(t)
        x.append(cv2.warpAffine(img, np.column_stack([t * k, NET / 2 - t @ center * k]), (NET, NET), flags=cv2.INTER_AREA if k < 1 else cv2.INTER_LINEAR))
    p, left = net.run(None, {"image": np.stack(x).transpose(0, 3, 1, 2).astype(np.float32) / 255})
    points = np.array([(q[:, :2] - 0.5) * v[1] @ t + v[0] for q, v, t in zip(p, views, back)])
    return points, np.array([-s if v[3] else s for s, v in zip(left, views)]), p[..., 2] * np.array([v[1] for v in views])[:, None]


def label(net, img: np.ndarray, center: np.ndarray, side: float) -> tuple[np.ndarray, np.ndarray, float, float]:
    """Points, depth, how far the looks are apart (in parts of the hand), and how surely it is a left hand."""
    a = 0.0
    for _ in range(2):
        p = see(net, img, [(center, side, a, 0), (center, side, a, 1)])[0].mean(0)
        d = p[9] - p[0]
        a = -np.pi / 2 - np.arctan2(d[1], d[0])
        middle, near = bounds(p @ _turn(a).T)
        center, side = middle @ _turn(a), max(near, side * CLOSER)
    p, left, depth = see(net, img, [(center + np.array(m) * side, side * s, a + r, f) for m, s, r, f in VIEWS])
    points = np.median(p, 0)
    apart = np.linalg.norm(p - points, axis=2).mean() / np.ptp(points, 0).max()
    return points, np.median(depth, 0), float(apart), float(left.mean())


def fits(points: np.ndarray, gesture: str) -> bool:
    """Whether the fingers are as the gesture's name says."""
    far = np.linalg.norm(points[:, :2] - points[0, :2], axis=1)
    return all(want == "x" or (up >= 1.1 if want == "1" else up <= 1.12) for up, want in zip(far[8::4] / far[6::4], FINGERS.get(gesture, "xxxx")))


def _start(onnx: str, limit: float) -> None:
    global _net, _limit
    import onnxruntime as ort

    cv2.setNumThreads(1)
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 1
    _net, _limit = ort.InferenceSession(onnx, opt), limit


def _one(job):
    file, box, given, gesture = job
    img = cv2.cvtColor(cv2.imread(str(file)), cv2.COLOR_BGR2RGB)
    x, y, w, h = np.array(box) * ((img.shape[1], img.shape[0]) * 2)
    center, big = np.array([x + w / 2, y + h / 2]), max(w, h)
    if big < SMALLEST:
        return None
    points, depth, apart, left = label(_net, img, center, big * 1.25)
    side = given == "left" if given else left > 0
    if apart > _limit or side != (left > 0) or (not given and abs(left) < 1.5) or not fits(points, gesture):
        return None
    k = SIZE / (big * 1.7)
    at = np.array([[k, 0, SIZE / 2 - center[0] * k], [0, k, SIZE / 2 - center[1] * k]])
    pic = cv2.warpAffine(img, at, (SIZE, SIZE), flags=cv2.INTER_AREA if k < 1 else cv2.INTER_LINEAR)
    return pic, np.column_stack([points * k + at[:, 2], (depth - depth[0]) * k]).astype(np.float32) / SIZE, float(side)


def kept_out(user: str) -> bool:
    """One person in ten never reaches training, to score on (tracker.hand_gestures)."""
    return zlib.crc32(user.encode()) % 10 == 0


def jobs(folder: Path, out_of_training: bool = False) -> list:
    """Photo, box, side (empty when not given) and gesture of every hand, of the people to train on or the others."""
    import pyarrow.parquet

    out, pictures = [], next(folder.glob("hagrid_*"))
    for r in pyarrow.parquet.read_table(folder / "annotations_df.parquet").to_pylist():
        name = next((g for g in r["labels"] if g != "no_gesture"), None)
        if name is None or kept_out(r["user_id"]) != out_of_training:
            continue
        for box, g in zip(r["bboxes"], r["labels"]):
            given = r["leading_hand"] if g != "no_gesture" and r["leading_conf"] > 0.9 else ""
            out.append((pictures / f"train_val_{name}" / f"{r['__index_level_0__']}.jpg", box, given, g))
    return out


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("photos", type=Path)
    a.add_argument("onnx")
    a.add_argument("out", type=Path)
    a.add_argument("--apart", type=float, default=0.07, help="how far the looks may be apart, in parts of the hand")
    a.add_argument("--count", type=int, default=0, help="this many hands only, for a first round")
    o = a.parse_args()
    todo = jobs(o.photos)
    if o.count:
        todo = [todo[i] for i in np.random.default_rng(0).permutation(len(todo))[: o.count]]
    with mp.get_context("spawn").Pool(initializer=_start, initargs=(o.onnx, o.apart)) as pool:
        # One picture at a time to the disk: a large set does not fit in memory. The file has room for all
        # of them, and the room that is left at the end takes no space; points.npy says how many there are.
        o.out.mkdir(parents=True, exist_ok=True)
        images, rest = np.lib.format.open_memmap(o.out / "images.npy", "w+", np.uint8, (len(todo), SIZE, SIZE, 3)), []
        for r in pool.imap(_one, todo, chunksize=32):
            if r:
                images[len(rest)] = r[0]
                rest.append(r[1:])
    np.save(o.out / "points.npy", np.stack([r[0] for r in rest]))
    np.save(o.out / "left.npy", np.array([r[1] for r in rest], np.float32))
    print(f"kept {len(rest)} of {len(todo)} hands")


if __name__ == "__main__":
    main()
