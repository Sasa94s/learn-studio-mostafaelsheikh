"""Draws a set of faces with all CPU cores into arrays on disk."""

from __future__ import annotations

import argparse
import multiprocessing as mp
import os
from pathlib import Path

import numpy as np

_maker = None
THREADS = ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "VECLIB_MAXIMUM_THREADS", "NUMBA_NUM_THREADS")


def _start(size):
    global _maker
    import cv2

    from .synth import FaceMaker

    cv2.setNumThreads(1)
    _maker = FaceMaker(size=size)


def _one(seed: int):
    s = _maker.make(np.random.default_rng(seed))
    return s.image, s.shapes, s.pose, s.points


def _scene(seed: int):
    return _maker.scene(np.random.default_rng(seed))


def draw_scenes(out: Path, count: int, seed: int, workers: int | None = None, size: int = 128) -> None:
    """Whole camera pictures for the face finder: images.npy, and boxes.npy (see `FaceMaker.scene`)."""
    out.mkdir(parents=True, exist_ok=True)
    for k in THREADS:
        os.environ[k] = "1"
    with mp.get_context("spawn").Pool(workers or os.cpu_count(), _start, (size,)) as pool:
        rows = list(pool.imap(_scene, [seed * 1_000_000_000 + i for i in range(count)], chunksize=32))
    np.save(out / "images.npy", np.stack([r[0] for r in rows]))
    np.save(out / "boxes.npy", np.stack([r[1] for r in rows]))


def draw(out: Path, count: int, seed: int, workers: int | None = None, size: int = 128) -> None:
    """Writes images.npy, shapes.npy, pose.npy and points.npy. The same seed draws the same set."""
    out.mkdir(parents=True, exist_ok=True)
    shapes, poses, points, images = [], [], [], None
    # One maths thread per worker: the workers already use every core.
    for k in THREADS:
        os.environ[k] = "1"
    seeds = [seed * 1_000_000_000 + i for i in range(count)]
    with mp.get_context("spawn").Pool(workers or os.cpu_count(), _start, (size,)) as pool:
        for i, (img, x, p, m) in enumerate(pool.imap(_one, seeds, chunksize=32)):
            if images is None:
                images = np.lib.format.open_memmap(out / "images.npy", "w+", np.uint8, (count, *img.shape))
            images[i] = img
            shapes.append(x)
            poses.append(p)
            points.append(m)
            if (i + 1) % 5000 == 0:
                print(f"{i + 1} / {count}", flush=True)
    images.flush()
    np.save(out / "shapes.npy", np.array(shapes))
    np.save(out / "pose.npy", np.array(poses))
    np.save(out / "points.npy", np.array(points))


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("out", type=Path)
    a.add_argument("--count", type=int, default=20000)
    a.add_argument("--seed", type=int, default=1, help="use a different one for training, calibration and test sets")
    a.add_argument("--workers", type=int)
    a.add_argument("--size", type=int, default=128, help="larger pictures of the same faces, to give MediaPipe the detail it gets from a real camera")
    a.add_argument("--scenes", action="store_true", help="whole pictures with the face anywhere or nobody, for the face finder")
    o = a.parse_args()
    (draw_scenes if o.scenes else draw)(o.out, o.count, o.seed, o.workers, o.size)
