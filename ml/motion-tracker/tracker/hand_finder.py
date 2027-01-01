"""Pictures for the hand finder: the same small network as the face finder, which learns where hands are in a whole
picture from HaGRID's photos and the boxes around their hands.

    python -m tracker.hand_finder <hagrid sample folder> data/hand-places --count 60000
    python -m tracker.finder data/hand-places data/hand-finder.pt --minutes 60

Each photo is cut in another place and size, so hands are near and far, in the middle and at the edge, and some
pictures have a person and no hand. People kept out of training (tracker.hand_look) stay out here too.
"""

from __future__ import annotations

import argparse
import multiprocessing as mp
from pathlib import Path

import cv2
import numpy as np

from .finder_pick import SIZE
from .hand_look import jobs
from .realphotos import crop

MOST = 4  # hands in one picture


def photos(folder: Path, out_of_training: bool = False) -> list[tuple[Path, np.ndarray]]:
    """Every photo, with the boxes of all its hands: left, top, width and height, from 0 to 1."""
    found: dict[Path, list] = {}
    for file, box, _, _ in jobs(folder, out_of_training):
        found.setdefault(file, []).append(box)
    return [(f, np.array(b, np.float64)) for f, b in found.items()]


def cut(rng: np.random.Generator, size: tuple[int, int], boxes: np.ndarray) -> tuple[np.ndarray, float, np.ndarray]:
    """Middle and side, in pixels, of a random square of the photo, and the hands in it (middle and side, 0 to 1).
    No hand is half in it: nobody could say whether that is one."""
    w, h = size
    big = max(w, h)
    b = boxes * (w, h, w, h)
    for _ in range(30):
        side = big * np.exp(rng.uniform(np.log(0.35), np.log(1.3)))
        middle = np.array([w, h]) * rng.uniform(0.15, 0.85, 2)
        if rng.random() < 0.6:  # about a hand, or half of the small squares would show none
            middle = (one := b[rng.integers(len(b))])[:2] + one[2:] / 2 + rng.uniform(-0.45, 0.45, 2) * side
        lo, hi = middle - side / 2, middle + side / 2
        inside = np.clip(np.minimum(b[:, :2] + b[:, 2:], hi) - np.maximum(b[:, :2], lo), 0, None).prod(1) / b[:, 2:].prod(1)
        if ((inside > 0.75) | (inside < 0.02)).all():
            break
    else:
        middle, side, inside = np.array([w / 2, h / 2]), float(big), np.ones(len(b))
    b = b[inside > 0.75]
    return middle, side, np.column_stack([(b[:, :2] + b[:, 2:] / 2 - middle) / side + 0.5, b[:, 2:].max(1) / side])


def _one(job):
    (file, boxes), seed = job
    rng = np.random.default_rng(seed)
    img = cv2.cvtColor(cv2.imread(str(file)), cv2.COLOR_BGR2RGB)
    middle, side, hands = cut(rng, img.shape[1::-1], boxes)
    x = crop(img, middle, side, SIZE).astype(np.float32) / 255
    x = np.clip(x * rng.uniform(0.75, 1.25, 3), 0, 1) ** rng.uniform(0.6, 1.6)
    if rng.random() < 0.3:
        x = cv2.GaussianBlur(x, (0, 0), rng.uniform(0.3, 1.5))
    if rng.random() < 0.1:
        x = np.repeat(x.mean(2, keepdims=True), 3, 2)
    x = x + rng.normal(0, rng.uniform(0, 0.04), x.shape)
    out = np.zeros((MOST, 3), np.float32)
    out[: len(hands)] = hands[:MOST]
    return (np.clip(x, 0, 1) * 255).astype(np.uint8), out


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("photos", type=Path)
    a.add_argument("out", type=Path)
    a.add_argument("--count", type=int, default=60000)
    o = a.parse_args()
    have, rng = photos(o.photos), np.random.default_rng(0)
    todo = [(have[i], int(s)) for i, s in zip(np.resize(rng.permutation(len(have)), o.count), rng.integers(0, 2**31, o.count))]
    o.out.mkdir(parents=True, exist_ok=True)
    images, boxes = np.lib.format.open_memmap(o.out / "images.npy", "w+", np.uint8, (o.count, SIZE, SIZE, 3)), np.zeros((o.count, MOST, 3), np.float32)
    with mp.get_context("spawn").Pool() as pool:
        for i, (x, b) in enumerate(pool.imap(_one, todo, chunksize=64)):
            images[i], boxes[i] = x, b
    np.save(o.out / "boxes.npy", boxes)
    print(f"{o.count} pictures, {(boxes[..., 2] > 0).sum()} hands, {(~(boxes[..., 2] > 0).any(1)).mean():.0%} with none")


if __name__ == "__main__":
    main()
