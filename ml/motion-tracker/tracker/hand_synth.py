"""Draws hands with exact labels, over busy places, faces and other hands.

    python -m tracker.hand_synth data/hands/train --count 120000 --seed 1
"""

from __future__ import annotations

import argparse
import multiprocessing as mp
import os
from pathlib import Path

import cv2
import numpy as np

from .hand import Hand, turn
from .render import rasterize, shade, vertex_normals
from .synth import FaceMaker

SIZE = 160  # wider than the 128 the network reads, so training can turn a hand and still see around it
NET = 128
#: Fingers that are open (1) or closed (0) in signs people make often, thumb first.
SIGNS = {"open": (1, 1, 1, 1, 1), "fist": (0, 0, 0, 0, 0), "point": (0, 1, 0, 0, 0), "two": (0, 1, 1, 0, 0), "three": (0, 1, 1, 1, 0),
         "four": (0, 1, 1, 1, 1), "thumb": (1, 0, 0, 0, 0), "gun": (1, 1, 0, 0, 0), "little": (0, 0, 0, 0, 1), "call": (1, 0, 0, 0, 1), "horns": (0, 1, 0, 0, 1)}


def sample_pose(rng: np.random.Generator, holds: bool = False) -> dict:
    """How far each joint bends. Signs, relaxed hands, pinches, grips and anything between."""
    kind, bend = 0.8 if holds else rng.random(), np.zeros((5, 3))
    apart = 0.03 if rng.random() < 0.7 else 0.12  # neighbours mostly bend alike
    if kind < 0.42:
        opened = np.array(list(SIGNS.values())[rng.integers(len(SIGNS))], float)
        close = 1 - opened if rng.random() < 0.6 else np.clip((1 - opened) * rng.uniform(0.5, 1) + rng.uniform(0, 0.3, 5), 0, 1)
    elif kind < 0.7:  # relaxed: each finger a little more closed than the one before it
        close = np.clip(rng.uniform(0, 0.6 if rng.random() < 0.6 else 0.1) + np.arange(5) * rng.uniform(-0.03, 0.12) + rng.normal(0, apart, 5), 0, 1)
    elif kind < 0.9:  # around a thing: bent alike, not shut
        close = np.clip(rng.uniform(0.2, 0.9) + rng.normal(0, apart, 5), 0, 1)
    else:
        close = rng.random(5)
    hook = rng.normal(0, 0.2)
    for f in range(1, 5):
        c = close[f]
        # The root and the middle joint do not always bend together: flat hands and hooks.
        root, middle = np.clip(c + rng.normal(0, apart, 2) + np.array([1, -1]) * hook * (0.1 < c < 0.9), -0.12, 1)
        bend[f] = root * 1.5, max(middle, 0) * 1.8, max(middle, 0) * rng.uniform(0.5, 1.1)
    t = close[0]
    bend[0] = rng.uniform(-0.1, 0.5) * t, np.clip(t + rng.normal(0, 0.15), -0.1, 1) * 0.7, np.clip(t + rng.normal(0, 0.25), -0.25, 1) * 0.9
    twist = np.clip(0.75 * t + rng.normal(0, 0.25), -0.4, 1.1)
    fan = rng.uniform(-0.06, 0.05) if rng.random() < 0.75 else rng.uniform(0.05, 0.22)  # fingers touch more often than not
    spread = np.array([rng.normal(0.1 * t, 0.2), -fan, -fan * 0.25, fan * 0.35, fan]) * np.append(1, 1 - 0.8 * close[1:]) + rng.normal(0, 0.015, 5)
    if rng.random() < 0.5:  # the thumb rests along the hand, as in half of real photos, not away from it
        spread[0], twist = rng.uniform(0.25, 0.65), rng.normal(0.05, 0.25)
        bend[0] = rng.uniform(-0.1, 0.3), rng.uniform(0, 0.5), rng.uniform(-0.1, 0.6)
    if rng.random() < 0.15:  # thumb and a finger meet
        f = 1 if rng.random() < 0.75 else rng.integers(2, 5)
        k = rng.uniform(0.75, 1.1)
        bend[f] = 0.85 * k, 0.85 * k, 0.5 * k
        bend[0], twist, spread[0] = np.array([0.15, 0.35, 0.45]) * k, 0.8, 0.15
    wrist = np.clip(rng.normal(0, 1, 2) * (0.45, 0.2), (-1.1, -0.45), (1.1, 0.45))
    return {"bend": bend, "spread": spread, "wrist": wrist, "twist": twist}


def thing(rng: np.random.Generator, joints: np.ndarray, side: np.ndarray, palm: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """A ball, a stick or a box where the bent fingers would hold it, in front of the palm. Its fingers side
    is hidden by the fingers, as in life."""
    inside = joints[[6, 10, 14, 18, 7, 11, 15, 19]].mean(0) * 0.5 + joints[[5, 9, 13, 17]].mean(0) * 0.5
    r = rng.uniform(0.008, 0.036)
    long = r if rng.random() < 0.3 else rng.uniform(0.05, 0.25)
    axis = side + rng.normal(0, 0.25, 3)
    axis /= np.linalg.norm(axis)
    x = np.cross(axis, palm)
    x /= np.linalg.norm(x)
    y = np.cross(axis, x)
    corners, rings = (4 if rng.random() < 0.3 else 20), 9
    a = np.arange(corners) * 2 * np.pi / corners + rng.uniform(0, 6.3)
    u = np.linspace(-1, 1, rings)
    wide = np.sqrt(np.clip(1 - u**2, 0, 1)) if long == r else np.where(np.abs(u) == 1, 0, 1.0)
    u = u if long == r else np.clip(u * 4 / 3, -1, 1)
    v = (u[:, None, None] * long * axis + (wide[:, None, None] * r) * (np.cos(a)[None, :, None] * x + np.sin(a)[None, :, None] * y)).reshape(-1, 3)
    i = np.arange((rings - 1) * corners)
    j = i - i % corners + (i + 1) % corners
    tri = np.concatenate([np.column_stack([i, j, i + corners]), np.column_stack([j, j + corners, i + corners])])
    return v + inside + palm * r * rng.uniform(0.5, 1.1) + axis * rng.uniform(-0.6, 0.6) * (long - r), tri


def random_rotation(rng: np.random.Generator) -> np.ndarray:
    q = rng.normal(0, 1, 4)
    w, x, y, z = q / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


class HandMaker:
    def __init__(self, size: int = SIZE):
        self.hand, self.faces, self.size = Hand(), FaceMaker(size=size), size
        t = self.hand.template
        tips = self.hand.joints[[4, 8, 12, 16, 20]]
        # Nails: the back of each finger's end.
        self.nail = np.zeros(len(t))
        for f, tip in enumerate(tips):
            i = 4 + f * 4
            _, side, along = self.hand.axes[i - 1].T
            back = -self.hand.axes[i - 1][:, 0]
            d = t - tip
            on = (np.abs(d @ side) < 0.0055) & (d @ along > -0.013) & (d @ along < 0.0) & (d @ back > 0.002)
            self.nail[on & (np.linalg.norm(d, axis=1) < 0.02)] = 1
        n = vertex_normals(t.astype(np.float32), self.hand.triangles)
        self.inner = np.clip(n @ self.hand.palm.astype(np.float32) * 2, 0, 1) * self.hand.is_hand
        self.up_arm = t @ self.hand.fore
        # Lines and knuckles: rings of vertices near the finger joints.
        near = np.min([np.abs((t - self.hand.joints[i]) @ self.hand.axes[i][:, 2]) + 9 * (np.linalg.norm(t - self.hand.joints[i], axis=1) > 0.016) for i in range(1, 21) if i % 4], axis=0)
        self.fold = np.clip(1 - near / 0.002, 0, 1)
        # The three long lines of the palm: what tells it from the back when no nail shows.
        joint = self.hand.joints
        self.lines = np.zeros(len(t))
        for a, b, c in ((joint[5] * 0.75 + joint[2] * 0.25, joint[9] * 0.5 + joint[1] * 0.2, joint[0] * 0.8 + joint[1] * 0.2),
                        (joint[5] * 0.85 + joint[2] * 0.15, joint[13] * 0.65, joint[17] * 0.45), (joint[9] * 0.93, joint[13] * 0.8, joint[17] * 0.75)):
            u = np.linspace(0, 1, 40)[:, None]
            curve = (1 - u) ** 2 * a + 2 * u * (1 - u) * (2 * b - (a + c) / 2) + u**2 * c
            flat = lambda q: np.column_stack([q @ self.hand.along, q @ self.hand.side])  # noqa: E731
            far = np.linalg.norm(flat(t)[:, None] - flat(curve)[None], axis=2).min(1)
            self.lines = np.maximum(self.lines, np.clip(1.4 - far / 0.004, 0, 1) * (self.inner > 0.3))

        # The back of the hand: cords from the wrist to each knuckle with hollows between, and redder knuckles.
        outer = np.clip(-(n @ self.hand.palm.astype(np.float32)) * 2, 0, 1) * self.hand.is_hand
        flat = lambda q: np.column_stack([q @ self.hand.along, q @ self.hand.side])  # noqa: E731
        at, root, knuckles = flat(t), flat(joint[[0]])[0], flat(joint[[5, 9, 13, 17]])
        far = []
        for k in knuckles:
            d = k - root
            s = np.clip((at - root) @ d / (d @ d), 0.1, 1.0)
            far.append(np.linalg.norm(at - root - s[:, None] * d, axis=1))
        before = (at - root) @ (knuckles[1] - root) / ((knuckles[1] - root) @ (knuckles[1] - root)) < 1.05
        self.cords = np.clip(1.4 - np.min(far, 0) / 0.0045, 0, 1) * outer * before
        self.hollows = np.clip(1 - self.cords * 1.5, 0, 1) * outer * before
        top = [i for i in range(5, 20) if i % 4 in (1, 2)]
        self.knuckles = np.clip(1.5 - np.min([np.linalg.norm(t - joint[i], axis=1) for i in top], 0) / 0.012, 0, 1) * outer

    def _skin(self, rng, tone, skin):
        t = self.hand.template
        color = np.tile(skin, (len(t), 1))
        for freq, amp in ((60, 0.06), (200, 0.05), (500, 0.04)):
            w = rng.normal(0, freq, (6, 3))
            color *= 1 + amp * np.sin(t @ w.T + rng.uniform(0, 6.3, 6)).mean(1, keepdims=True) * rng.uniform(0.3, 2)

        def paint(mask, rgb, amount=1.0):
            m = (np.clip(mask, 0, 1) * amount)[:, None]
            color[:] = color * (1 - m) + np.asarray(rgb) * m

        pale = np.array([0.86, 0.62, 0.52]) * rng.uniform(0.75, 1.05)
        paint(self.inner, pale, 0.2 + 0.6 * tone * rng.uniform(0.4, 1))  # palms are paler, the more so on dark skin
        paint(self.fold, skin * np.array([0.62, 0.48, 0.45]), rng.uniform(0, 0.7))
        paint(self.lines, skin * np.array([0.68, 0.5, 0.46]), rng.uniform(0, 0.7))
        paint(self.hollows, skin * np.array([0.78, 0.72, 0.72]), rng.uniform(0, 0.7))
        paint(self.cords, np.minimum(skin * 1.12, 1), rng.uniform(0, 0.6))
        paint(self.knuckles, skin * np.array([1.0, 0.76, 0.72]) * rng.uniform(0.75, 1.05), rng.uniform(0, 0.7))
        polish = rng.random() < 0.15
        paint(self.nail, rng.random(3) if polish else skin * 0.5 + np.array([0.45, 0.32, 0.3]), rng.uniform(0.2, 0.9) if not polish else 1)
        if rng.random() < 0.15:  # a ring
            i = int(rng.choice([5, 9, 13, 17]))
            d = t - self.hand.joints[i]
            paint((np.abs(d @ self.hand.axes[i][:, 2] - 0.012) < 0.0022) & (np.linalg.norm(d, axis=1) < 0.02), rng.choice([0.4, 0.9]) * np.array([1, 0.85, 0.5]))
        sleeve = np.full(len(t), False)
        if rng.random() < 0.55:
            sleeve = self.up_arm > rng.uniform(-0.01, 0.12)
            cloth = rng.random(3) * rng.uniform(0.1, 1)
            paint(sleeve, cloth * (1 + 0.15 * np.sin(self.up_arm * rng.uniform(100, 900)))[:, None])
        elif rng.random() < 0.25:  # a watch or a band
            paint(np.abs(self.up_arm - rng.uniform(0.02, 0.05)) < rng.uniform(0.003, 0.014), rng.random(3) * 0.6)
        if rng.random() < 0.08:  # a glove
            weave = 1 + rng.uniform(0, 0.4) * np.sin(t @ rng.normal(0, 700, 3))
            paint(self.hand.is_hand, rng.random(3) * rng.uniform(0.2, 1) * weave[:, None])
        return np.clip(color, 0, 1).astype(np.float32), sleeve

    def _one(self, rng, img, look, spot, share, bones, flesh, left, holds=False, arm=None):
        """Draws one hand into the picture and gives its 21 points: x, y from 0 to 1, and depth in the same unit."""
        n = len(img)
        pose = sample_pose(rng, holds)
        v, p = self.hand.pose(**pose, bones=bones, flesh=flesh)
        color, sleeve = look
        if sleeve.any():  # cloth stands off the arm
            normal = vertex_normals(v.astype(np.float32), self.hand.triangles)
            v = v + normal * (sleeve * rng.uniform(0.002, 0.012))[:, None]
        held = None
        if holds:
            w = turn(self.hand.side, pose["wrist"][0]) @ turn(self.hand.palm, -pose["wrist"][1])
            held = thing(rng, p, w @ self.hand.side, w @ self.hand.palm)
        # People show the back of the hand about three times as often as the palm.
        faces = -1 if rng.random() < 0.82 else 1
        shown = lambda q: (q @ self.hand.palm)[2] * faces  # noqa: E731
        for _ in range(50):
            rot = random_rotation(rng)
            if shown(rot) > 0:
                break
        if arm is not None:  # the forearm comes from this side of the picture, and the palm or the back faces us
            for _ in range(200):
                to = (rot @ self.hand.fore) * (-1 if left else 1, 1, 1)
                if to[:2] @ arm > 0.75 and shown(rot) > 0.5:
                    break
                rot = random_rotation(rng)
        elif rng.random() < 0.3:  # arms come from below, and as often from the side
            for _ in range(20):
                if (rot @ -self.hand.fore)[1] > -0.2 and shown(rot) > 0:
                    break
                rot = random_rotation(rng)
        flip = np.array([-1, 1, 1]) if left else np.ones(3)
        v, p = (v @ rot.T) * flip, (p @ rot.T) * flip
        tri = self.hand.triangles[:, ::-1].copy() if left else self.hand.triangles
        middle = p.mean(0)
        v, p = (v - middle).astype(np.float32), p - middle
        if held is not None:
            held = (((held[0] @ rot.T) * flip - middle).astype(np.float32), held[1])
        dist = rng.uniform(0.35, 1.8)
        flat = p[:, :2] / (dist - p[:, 2:])
        lo, hi = flat.min(0), flat.max(0)
        focal = n * share / (hi - lo).max()
        place = lambda q: (np.asarray(spot) * n + focal * (q - (lo + hi) / 2) * (1, -1)).astype(np.float32)  # noqa: E731
        depth = (dist - v[:, 2]).astype(np.float32)
        xy = place(v[:, :2] / np.maximum(depth, 0.05)[:, None])
        normals = vertex_normals(v, tri)
        bump = sum(amp * rng.uniform(0, 1) * np.sin(self.hand.template @ rng.normal(0, freq, (4, 3)).T + rng.uniform(0, 6.3, 4)).mean(1) for freq, amp in ((500, 0.0008), (1500, 0.0004)))
        normals = vertex_normals((v + normals * bump[:, None]).astype(np.float32), tri)
        lights = int(rng.integers(1, 4))
        dirs = rng.normal(0, 1, (lights, 3)) + (0, 0.5, 0.9)
        dirs = (dirs / np.linalg.norm(dirs, axis=1, keepdims=True)).astype(np.float32)
        rgb = (rng.uniform(0.15, 0.8, (lights, 1)) * (1 + rng.normal(0, 0.1, (lights, 3)))).astype(np.float32)
        base, gloss = rng.uniform(0.05, 0.6), np.full(len(v), rng.uniform(0, 0.15)) + self.nail * 0.2
        lit = shade(normals, color, gloss, dirs, rgb, base * np.ones(3), base * rng.uniform(0.4, 1) * np.ones(3))
        if rng.random() < 0.7:
            dark = shade(normals, color, gloss, dirs[1:], rgb[1:], base * np.ones(3), base * 0.6 * np.ones(3))
            s = self._shadow(v, tri, dirs[0], rng)[:, None]
            lit = lit * s + dark * (1 - s)
        lit = lit * np.float32(rng.uniform(0.12, 0.5) / max(lit[self.hand.is_hand].mean(), 0.02))
        zbuf = np.full((n, n), np.inf, np.float32)
        rasterize(xy, depth, lit.astype(np.float32), tri, img, zbuf)
        if held is not None:
            v, tri = held
            if left:
                tri = tri[:, ::-1]
            tri = np.concatenate([tri, tri[:, ::-1]]).astype(self.hand.triangles.dtype)
            normal = v - v.mean(0)
            normal = (normal / np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-6)).astype(np.float32)
            depth = (dist - v[:, 2]).astype(np.float32)
            stripes = 1 + rng.uniform(0, 0.4) * np.sin(v @ rng.normal(0, 150, 3))
            color = (rng.random(3) * rng.uniform(0.1, 1) * stripes[:, None]).astype(np.float32)
            lit = shade(normal, color, np.full(len(v), rng.uniform(0, 0.3)), dirs, rgb, base * np.ones(3), base * np.ones(3))
            rasterize(place(v[:, :2] / np.maximum(depth, 0.05)[:, None]), depth, lit.astype(np.float32), tri, img, zbuf)
        z = (dist - p[:, 2])
        z = (z - z[0]) * focal / dist / n
        return np.column_stack([place(flat) / n, z]).astype(np.float32)

    def _shadow(self, v, tri, light, rng):
        keep = self.faces.head.triangles
        self.faces.head.triangles = tri
        try:
            return self.faces._shadow(v, light, rng)
        finally:
            self.faces.head.triangles = keep

    def make(self, rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray, bool]:
        """A picture around one hand, its 21 points, and whether it is a left hand."""
        n, k = self.size * 2, NET / SIZE
        room = rng.random()
        if room < 0.35:  # clothes, a wall
            img = np.ones((n, n, 3), np.float32) * (rng.random(3) * rng.uniform(0.02, 0.7)).astype(np.float32)
            img *= cv2.resize(rng.uniform(0.6, 1.3, (4, 4)).astype(np.float32), (n, n), interpolation=cv2.INTER_CUBIC)[..., None]
        else:
            img = self.faces._room(rng, n) if room < 0.9 else self.faces._background(rng, n).astype(np.float32)
        tone = rng.random()
        skin = np.array([0.88, 0.68, 0.56]) * (1 - tone) + np.array([0.24, 0.14, 0.09]) * tone + rng.normal(0, 0.025, 3)
        behind = rng.random()
        if behind < 0.35:  # the person's own face or body is behind the hand
            big = rng.uniform(0.7, 2.5)
            self.faces.make(rng, share=(big, big), onto=img, spot=rng.uniform(-0.2, 1.2, 2))
        elif behind < 0.6:
            self.faces._behind(img, rng.uniform(0, n, 2) + rng.normal(0, n * rng.uniform(0.2, 0.6), (70, 2)), rng.random(3) * 0.3, rng, n)
        if rng.random() < 0.15:  # skin of the same person: an arm, a leg
            c = rng.uniform(0, n, 2)
            cv2.line(img, c.astype(int).tolist(), (c + rng.normal(0, n, 2)).astype(int).tolist(), (skin * rng.uniform(0.5, 1)).tolist(), int(n * rng.uniform(0.1, 0.4)), cv2.LINE_AA)
        left = bool(rng.random() < 0.5)
        bones = rng.normal(0, 0.05, 20) + rng.normal(0, 0.04)
        flesh = rng.normal(0, 1.2, len(self.hand.flesh))
        look = self._skin(rng, tone, skin)
        share, spot = rng.uniform(0.6, 0.9) * k, rng.uniform(0.45, 0.55, 2)
        other = rng.random()
        clasp = rng.random() < 0.12
        if clasp:  # one hand on the other, the arms from both sides
            a = rng.normal(0, 0.5) + (np.pi if left else 0)
            arm = np.array([np.cos(a), np.sin(a)])
            across = rng.normal(np.pi, 0.4)
            c, s = np.cos(across), np.sin(across)
            under = (rng, img, look, spot + rng.normal(0, 0.06, 2), share * rng.uniform(0.9, 1.1), bones, flesh, not left)
            self._one(*under, arm=np.array([[c, -s], [s, c]]) @ arm)
            return self._finish(img, rng, self._one(rng, img, look, spot, share, bones, flesh, left, arm=arm), left)
        if other < 0.2:  # the other hand, behind or in front, often clasped
            self._one(rng, img, look, spot + rng.normal(0, 0.2, 2) * k, share * rng.uniform(0.8, 1.2), bones, flesh, not left)
        points = self._one(rng, img, look, spot, share, bones, flesh, left, holds=rng.random() < 0.22)
        if other > 0.88:
            away = rng.normal(0, 1, 2)
            self._one(rng, img, look, spot + away / np.linalg.norm(away) * rng.uniform(0.3, 0.6) * k, share * rng.uniform(0.8, 1.2), bones, flesh, not left)
        if rng.random() < 0.15:  # a thing it holds, or that is in the way
            c = points[rng.integers(21), :2] * n + rng.normal(0, n * 0.05, 2)
            mask, r = np.zeros((n, n), np.float32), n * rng.uniform(0.02, 0.09)
            a = rng.uniform(0, 6.3)
            d = np.array([np.cos(a), np.sin(a)])
            cv2.line(mask, (c - d * n * rng.uniform(0.05, 1)).astype(int).tolist(), (c + d * n * rng.uniform(0.05, 1)).astype(int).tolist(), 1, max(1, int(r)), cv2.LINE_AA)
            self.faces._cover(img, mask, self.faces._background(rng, n), n * 0.002)
        return self._finish(img, rng, points, left)

    def _finish(self, img, rng, points, left):
        img = self._film(cv2.resize(img, (self.size, self.size), interpolation=cv2.INTER_AREA), rng)
        return self.faces._camera(img, rng, False), points, left

    def _film(self, img, rng):
        """Hands are small in a picture and move fast: mostly soft, often smeared."""
        n = self.size
        if rng.random() < 0.75:  # the hand took this few pixels before it was enlarged
            s = int(n * rng.uniform(0.25, 0.8))
            img = cv2.resize(cv2.resize(img, (s, s), interpolation=cv2.INTER_AREA), (n, n), interpolation=cv2.INTER_CUBIC if rng.random() < 0.5 else cv2.INTER_LINEAR)
        if rng.random() < 0.5:
            img = cv2.GaussianBlur(img, (0, 0), rng.uniform(0.5, 1.8))
        if rng.random() < 0.3:
            k, a = np.zeros((21, 21), np.float32), rng.uniform(0, np.pi)
            d = np.array([np.cos(a), np.sin(a)]) * rng.uniform(1, 7)
            cv2.line(k, (10 - d).round().astype(int).tolist(), (10 + d).round().astype(int).tolist(), 1)
            img = cv2.filter2D(img, -1, k / k.sum())
        if rng.random() < 0.05:  # old video: every other line is a moment later
            img = img.copy()
            img[::2] = np.roll(img[::2], int(rng.integers(1, 7)), 1)
        return np.maximum(img, 0)


def _start(size):
    global _maker
    cv2.setNumThreads(1)
    _maker = HandMaker(size)


def _draw(seed: int):
    return _maker.make(np.random.default_rng(seed))


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("out", type=Path)
    a.add_argument("--count", type=int, default=20000)
    a.add_argument("--seed", type=int, default=1, help="use a different one for training and test sets")
    a.add_argument("--size", type=int, default=SIZE)
    a.add_argument("--workers", type=int, default=os.cpu_count())
    o = a.parse_args()
    o.out.mkdir(parents=True, exist_ok=True)
    for k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "NUMBA_NUM_THREADS"):
        os.environ[k] = "1"
    images = np.lib.format.open_memmap(o.out / "images.npy", "w+", np.uint8, (o.count, o.size, o.size, 3))
    points, left = np.zeros((o.count, 21, 3), np.float32), np.zeros(o.count, bool)
    HandMaker(o.size)  # fetches the 3D models once, before the workers all try to
    with mp.get_context("spawn").Pool(o.workers, _start, (o.size,)) as pool:
        for i, (img, p, side) in enumerate(pool.imap(_draw, [o.seed * 1_000_000_000 + i for i in range(o.count)], chunksize=32)):
            images[i], points[i], left[i] = img, p, side
            if (i + 1) % 5000 == 0:
                print(f"{i + 1} / {o.count}", flush=True)
    images.flush()
    np.save(o.out / "points.npy", points)
    np.save(o.out / "left.npy", left)


if __name__ == "__main__":
    main()
