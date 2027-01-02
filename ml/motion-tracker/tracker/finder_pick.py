"""Reads the face finder's answer. Plain numpy, so it runs without PyTorch."""

import numpy as np

from .realphotos import crop

SIZE = 192  # the picture the finder reads
GRID = 24


def pick(out: np.ndarray) -> np.ndarray:
    """For each picture: how sure (0 to 1), and the face's middle x, y and side, from 0 to 1."""
    n, grid = len(out), out.shape[-1]
    best = out[:, 0].reshape(n, -1).argmax(1)
    v = out.reshape(n, 4, -1)[np.arange(n), :, best]
    return np.stack([1 / (1 + np.exp(-v[:, 0])), (best % grid + v[:, 1]) / grid, (best // grid + v[:, 2]) / grid, np.exp(v[:, 3])], 1)


def pick_all(out: np.ndarray, sure: float = 0.5, apart: float = 0.4) -> list[np.ndarray]:
    """For each picture, every face it is at least that sure of, the surest first. Same columns as `pick`.
    Two answers closer than `apart` of their size are one face."""
    grid, found = out.shape[-1], []
    for one in out:
        p = 1 / (1 + np.exp(-one[0]))
        y, x = np.nonzero(p >= sure)
        rows = np.stack([p[y, x], (x + one[1, y, x]) / grid, (y + one[2, y, x]) / grid, np.exp(one[3, y, x])], 1)
        kept: list[np.ndarray] = []
        for r in rows[np.argsort(-rows[:, 0])]:  # two answers for one face: the surer one stays
            if all(np.linalg.norm(r[1:3] - k[1:3]) > apart * max(r[3], k[3]) for k in kept):
                kept.append(r)
        found.append(np.array(kept).reshape(-1, 4))
    return found


def nearest(out: np.ndarray, sure: float = 0.5) -> np.ndarray:
    """The one face to follow: the largest it is sure of, since that person sits in front of the camera."""
    found = pick_all(out[:1], sure)[0]
    return found[found[:, 3].argmax()] if len(found) else pick(out[:1])[0]


def find(finder, img: np.ndarray, sure: float = 0.7) -> np.ndarray:
    """Middle x and y and side in pixels, and how sure, of each hand in the whole picture, the surest first."""
    size = np.array(img.shape[1::-1], float)
    big = size.max()
    x = crop(img, size / 2, big, SIZE)
    found = pick_all(finder.run(None, {"image": x.transpose(2, 0, 1)[None].astype(np.float32) / 255})[0], sure, 0.7)[0]
    return np.column_stack([(found[:, 1:3] - 0.5) * big + size / 2, found[:, 3] * big, found[:, 0]])
