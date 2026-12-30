"""Reads the face finder's answer. Plain numpy, so it runs without PyTorch."""

import numpy as np

GRID = 16


def pick(out: np.ndarray) -> np.ndarray:
    """For each picture: how sure (0 to 1), and the face's middle x, y and side, from 0 to 1."""
    n = len(out)
    best = out[:, 0].reshape(n, -1).argmax(1)
    v = out.reshape(n, 4, -1)[np.arange(n), :, best]
    return np.stack([1 / (1 + np.exp(-v[:, 0])), (best % GRID + v[:, 1]) / GRID, (best // GRID + v[:, 2]) / GRID, np.exp(v[:, 3])], 1)
