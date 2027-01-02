"""Follows up to two hands from one picture of a video to the next.

A hand that was there a picture ago needs one look: where it is, how large and how turned come from its last points.
The finder only brings new hands, and says when one has gone.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .finder_pick import find
from .hand_photos import frame, look, read
from .realphotos import bounds

NEW = 0.7  # how sure the finder must be of a hand nobody was following
OLD = 0.3  # and of one that was there a picture ago
MISSES = 3  # pictures in a row that a hand may be missed before it is gone
MEMORY = 0.95  # how much of the side (left or right) is carried over
SURE = 1.0  # how far past the middle the side must go before it changes
KEEP = 0.8  # how much of the last frame's place, size and turn stays in the next one
LOOKS = ((0.0, 0.0),)


def _row(points: np.ndarray) -> np.ndarray:
    middle, side, angle = frame(points)
    return np.array([*middle, side, angle])


@dataclass
class Hand:
    points: np.ndarray
    score: float  # above 0 is a left hand
    left: bool = False
    at: np.ndarray = field(default_factory=lambda: np.zeros(4))  # the last frame that was read
    move: np.ndarray = field(default_factory=lambda: np.zeros(2))
    missed: int = 0
    looks: int = 1

    def __post_init__(self):
        self.score = float(np.clip(self.score, -5, 5))
        self.left, self.at = self.score > 0, _row(self.points)

    @property
    def middle(self) -> np.ndarray:
        return bounds(self.points)[0]

    @property
    def size(self) -> float:
        return float(np.ptp(self.points, axis=0).max())

    def next(self) -> np.ndarray:
        """Where to look now. The frame follows slowly, or its own shaking would shake the points."""
        new = _row(self.points)
        off = new - self.at
        off[3] = (off[3] + np.pi) % (2 * np.pi) - np.pi
        far = max(np.linalg.norm(off[:2]) / new[2], abs(off[2]) / new[2], abs(off[3]))
        out = self.at + off * (1 if far > 0.15 else 1 - KEEP)
        out[:2] += self.move
        return out

    def seen(self, points: np.ndarray, score: float, at: np.ndarray, missed: int) -> None:
        self.move = bounds(points)[0] - self.middle
        self.points, self.at, self.missed = points, at, missed
        self.looks += 1  # a plain mean at first, so that one wrong first look is soon outvoted
        self.score += (float(np.clip(score, -5, 5)) - self.score) * max(1 / self.looks, 1 - MEMORY)
        if abs(self.score) > SURE:
            self.left = self.score > 0


class Follower:
    def __init__(self, net, finder, most: int = 2):
        self.net, self.finder, self.most, self.hands = net, finder, most, []

    def __call__(self, img: np.ndarray) -> list[Hand]:
        places = find(self.finder, img, OLD)  # middle, side and how sure
        free, after = list(range(len(places))), []
        for h in self.hands:
            want = h.middle + h.move
            near = [i for i in free if np.linalg.norm(places[i][:2] - want) < 0.6 * max(places[i][2], h.size)]
            i = min(near, key=lambda i: np.linalg.norm(places[i][:2] - want), default=None)
            missed = h.missed + 1 if i is None else 0
            if missed > MISSES:
                continue
            if i is not None:
                free.remove(i)
            at = h.next()
            if i is not None and np.linalg.norm(places[i][:2] - at[:2]) > 0.25 * places[i][2]:
                h.seen(*look(self.net, img, places[i][:2], places[i][2] * 1.25), at, missed)  # too fast to follow
                h.at = _row(h.points)
            else:
                seen = [read(self.net, img, at[:2] + np.array(d) * at[2], at[2], at[3]) for d in LOOKS]
                h.seen(np.mean([p for p, _ in seen], 0), float(np.mean([s for _, s in seen])), at, missed)
            after.append(h)
        for q in places[free]:
            if q[3] > NEW and len(after) < self.most and all(np.linalg.norm(q[:2] - h.middle) > 0.6 * max(q[2], h.size) for h in after):
                after.append(Hand(*look(self.net, img, q[:2], q[2] * 1.25)))
        self.hands = after
        return [h for h in after if not h.missed]
