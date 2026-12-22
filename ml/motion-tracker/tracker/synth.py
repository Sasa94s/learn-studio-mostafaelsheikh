"""Makes training faces: a random person, light and camera, wearing an expression we chose.

Because the expression is chosen first and drawn second, every label is exact, for lips, tongue and
cheeks too, and no photo of anybody is used.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

from .head import Head, rotation
from .labels import INDEX, SHAPES
from .render import rasterize, shade, vertex_normals

SIZE = 128

#: Mouth shapes of speech, written as ARKit shapes, with the Arabic sounds they serve.
VISEMES: dict[str, dict[str, float]] = {
    "rest": {},
    "b m": {"jawOpen": 0.12, "mouthClose": 0.12, "mouthPressLeft": 0.5, "mouthPressRight": 0.5},
    "f": {"jawOpen": 0.08, "mouthRollLower": 0.6, "mouthUpperUpLeft": 0.25, "mouthUpperUpRight": 0.25},
    "th dh za (ث ذ ظ)": {"jawOpen": 0.18, "tongueOut": 0.45, "mouthLowerDownLeft": 0.2, "mouthLowerDownRight": 0.2},
    "w u (و ضمة)": {"jawOpen": 0.12, "mouthPucker": 0.8, "mouthFunnel": 0.3},
    "o": {"jawOpen": 0.28, "mouthFunnel": 0.6, "mouthPucker": 0.35},
    "sh j (ش ج)": {"jawOpen": 0.08, "mouthFunnel": 0.65, "mouthPucker": 0.2},
    "aa (ا)": {"jawOpen": 0.55, "mouthLowerDownLeft": 0.25, "mouthLowerDownRight": 0.25},
    "back aa (ع ح ق)": {"jawOpen": 0.65, "mouthStretchLeft": 0.15, "mouthStretchRight": 0.15},
    "ii (ي كسرة)": {"jawOpen": 0.12, "mouthSmileLeft": 0.35, "mouthSmileRight": 0.35, "mouthStretchLeft": 0.3, "mouthStretchRight": 0.3},
    "s z (س ز)": {"jawOpen": 0.05, "mouthStretchLeft": 0.35, "mouthStretchRight": 0.35, "mouthLowerDownLeft": 0.3, "mouthLowerDownRight": 0.3},
    "emphatic s d t (ص ض ط)": {"jawOpen": 0.15, "mouthFunnel": 0.35, "mouthShrugLower": 0.2},
    "t d n l r": {"jawOpen": 0.18, "mouthUpperUpLeft": 0.15, "mouthUpperUpRight": 0.15, "mouthLowerDownLeft": 0.2, "mouthLowerDownRight": 0.2},
}

#: Left and right shapes that usually move together. Looks and sideways moves are not among them.
_PAIRS = [(INDEX[s], INDEX[s[:-4] + "Right"]) for s in SHAPES if s.endswith("Left") and not s.startswith("eyeLook") and s not in ("jawLeft", "mouthLeft")]
_OPPOSED = [("jawLeft", "jawRight"), ("mouthLeft", "mouthRight"), ("eyeBlinkLeft", "eyeWideLeft"), ("eyeBlinkRight", "eyeWideRight"),
            ("cheekPuff", "jawOpen"), ("cheekPuff", "tongueOut"), ("mouthPucker", "mouthSmileLeft"), ("mouthPucker", "mouthSmileRight")]


def sample_expression(rng: np.random.Generator) -> np.ndarray:
    """A random expression in the 0 to 1 ARKit range, from still faces to speech to grimaces."""
    x = np.zeros(len(SHAPES), np.float32)
    kind = rng.random()
    if kind < 0.45:  # speech: between two mouth shapes
        names = list(VISEMES)
        a, b, p = VISEMES[names[rng.integers(len(names))]], VISEMES[names[rng.integers(len(names))]], rng.random()
        strength = rng.uniform(0.5, 1.4)
        for src, w in ((a, 1 - p), (b, p)):
            for k, v in src.items():
                x[INDEX[k]] += v * w * strength
        extra = 0.05
    elif kind < 0.92:
        extra = rng.uniform(0.05, 0.3)
    else:
        extra = 0.0
    on = rng.random(len(x)) < extra
    x[on] += rng.beta(1.2, 1.4, on.sum())
    look = [i for i, s in enumerate(SHAPES) if s.startswith("eyeLook")]
    x[look] = 0
    # Most faces move both sides together.
    for left, right in _PAIRS:
        if rng.random() < 0.7:
            x[left] = x[right] = max(x[left], x[right]) if rng.random() < 0.5 else (x[left] + x[right]) / 2
    for a, b in _OPPOSED:
        i, j = INDEX[a], INDEX[b]
        if x[i] > x[j]:
            x[j] *= 0.15
        else:
            x[i] *= 0.15
    # Blinks are frequent and must be read at every stage of closing.
    if rng.random() < 0.3:
        x[INDEX["eyeBlinkLeft"]] = x[INDEX["eyeBlinkRight"]] = rng.random()
    # Lips can only be closed over a jaw that is open.
    x[INDEX["mouthClose"]] = min(x[INDEX["mouthClose"]], x[INDEX["jawOpen"]])
    gaze = np.clip(rng.normal(0, 0.35, 2), -1, 1)
    for side, sign in (("Left", 1), ("Right", -1)):
        out = gaze[0] * sign
        x[INDEX[f"eyeLookOut{side}"]] = max(out, 0)
        x[INDEX[f"eyeLookIn{side}"]] = max(-out, 0)
        x[INDEX[f"eyeLookDown{side}"]] = max(gaze[1], 0)
        x[INDEX[f"eyeLookUp{side}"]] = max(-gaze[1], 0)
    return np.clip(x, 0, 1)


@dataclass
class Sample:
    image: np.ndarray  # size x size x 3, uint8, RGB
    shapes: np.ndarray  # len(SHAPES)
    pose: np.ndarray  # pitch, yaw, roll
    points: np.ndarray  # landmarks in the picture, 0 to 1


class FaceMaker:
    def __init__(self, head: Head | None = None, size: int = SIZE):
        """`size` is the picture's side. The same seed gives the same face and labels at any size."""
        self.head = head or Head()
        self.size = size
        g = self.head.groups
        self.landmarks = self._pick_landmarks()
        p = self.head.template
        skin = g["skin_exterior"] > 0.5
        self.scalp_y = np.where(skin, p[:, 1] - 0.55 * np.maximum(p[:, 2] - 0.03, 0), -1).astype(np.float32)
        self.beard = np.clip(g["chin_region"] + g["left_cheek_region"] * 0.8 + g["right_cheek_region"] * 0.8 + g["left_parotid_region"] * 0.6
                             + g["right_parotid_region"] * 0.6 + g["upper_lip_region"] + g["lower_lip_region"] * 0.7, 0, 1) * (1 - np.clip(g["upper_lip"] + g["lower_lip"], 0, 1))
        self.brow = np.clip(g["left_brow_region"] + g["right_brow_region"], 0, 1)
        self.brow_center = p[g["left_brow_region"] > 0.5].mean(0)[1]

    def _pick_landmarks(self) -> np.ndarray:
        """About 90 vertices spread over the eyes, brows, nose, lips and jaw, found by farthest point."""
        g, p, out = self.head.groups, self.head.template, []
        for name, count in (("upper_lip", 14), ("lower_lip", 14), ("left_orbital_region", 12), ("right_orbital_region", 12), ("left_brow_region", 5),
                            ("right_brow_region", 5), ("nose_region", 8), ("chin_region", 5), ("left_cheek_region", 4), ("right_cheek_region", 4),
                            ("left_parotid_region", 3), ("right_parotid_region", 3), ("forehead_region", 3)):
            ids = np.flatnonzero(g[name] > 0.5)
            pick = [ids[np.argmax(p[ids, 0])]]
            dist = np.full(len(ids), np.inf)
            for _ in range(count - 1):
                dist = np.minimum(dist, np.linalg.norm(p[ids] - p[pick[-1]], axis=1))
                pick.append(ids[np.argmax(dist)])
            out += pick
        return np.array(out)

    # -------------------------------------------------------------- looks

    def _albedo(self, rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray]:
        g, p = self.head.groups, self.head.template
        tone = rng.random()
        light, dark = np.array([0.88, 0.68, 0.56]), np.array([0.24, 0.14, 0.09])
        skin = light * (1 - tone) + dark * tone + rng.normal(0, 0.025, 3)
        color = np.tile(skin, (len(p), 1))
        gloss = np.full(len(p), rng.uniform(0.02, 0.18))
        # Blotches at a few sizes, so skin is never one flat colour.
        for freq, amp in ((40, 0.05), (110, 0.04), (260, 0.03)):
            w = rng.normal(0, freq, (6, 3))
            color *= 1 + amp * np.sin(p @ w.T + rng.uniform(0, 6.3, 6)).mean(1, keepdims=True) * rng.uniform(0.3, 1.8)

        def paint(mask, rgb, amount=1.0):
            m = (np.clip(mask, 0, 1) * amount)[:, None]
            color[:] = color * (1 - m) + np.asarray(rgb) * m

        lips = skin * np.array([1.0, 0.66, 0.68]) * rng.uniform(0.8, 1.1)
        if rng.random() < 0.15:
            lips = np.array([rng.uniform(0.4, 0.8), rng.uniform(0.05, 0.3), rng.uniform(0.1, 0.35)])
        lip_mask = g["upper_lip"] + g["lower_lip"]
        paint(lip_mask, lips, rng.uniform(0.5, 1))
        gloss = gloss + np.clip(lip_mask, 0, 1) * rng.uniform(0, 0.25)
        hair = np.array([0.05, 0.04, 0.035]) + rng.random() ** 3 * np.array([0.5, 0.35, 0.2])
        if rng.random() < 0.12:
            hair = np.full(3, rng.uniform(0.35, 0.75))
        line = np.abs(p[:, 1] - self.brow_center - rng.uniform(-0.002, 0.003)) / rng.uniform(0.004, 0.009)
        paint(self.brow * np.clip(1.6 - line, 0, 1), hair, rng.uniform(0.4, 0.95))
        if rng.random() < 0.4:
            grain = 0.75 + 0.25 * np.sin(p @ rng.normal(0, 900, 3))
            paint(self.beard * grain, hair, rng.uniform(0.15, 0.95))
        if rng.random() < 0.85:
            start = rng.uniform(0.300, 0.335)
            wave = 0.004 * np.sin(p[:, 0] * rng.uniform(40, 200) + rng.uniform(0, 6))
            paint((self.scalp_y - start + wave) / 0.006, hair)
        paint(g["eye_interiors"], np.array([0.86, 0.83, 0.80]) * rng.uniform(0.75, 1.05))
        iris = [(0.16, 0.08, 0.04), (0.30, 0.18, 0.08), (0.25, 0.32, 0.18), (0.25, 0.38, 0.5)][rng.choice(4, p=[0.5, 0.25, 0.1, 0.15])]
        paint(g["irises"], iris)
        paint(g["pupils"], (0.01, 0.01, 0.01))
        teeth = np.array([0.88, 0.84, 0.74]) * rng.uniform(0.7, 1.05)
        paint(g["gums"], (0.55, 0.22, 0.22))
        paint(g["teeth"], teeth)
        paint(g["tongue"], np.array([0.62, 0.27, 0.27]) * rng.uniform(0.7, 1.15))
        paint(g["mouth_sock"], (0.22, 0.06, 0.06))
        gloss = np.where(g["eye_interiors"] > 0.5, 0.35, gloss)
        gloss = np.where((g["teeth"] + g["tongue"]) > 0.5, 0.12, gloss)
        return np.clip(color, 0, 1).astype(np.float32), gloss.astype(np.float32)

    def _background(self, rng, n):
        small = rng.random((rng.integers(2, 9), rng.integers(2, 9), 3)).astype(np.float32)
        img = cv2.resize(small * rng.uniform(0.2, 1) + rng.random(3).astype(np.float32) * 0.4, (n, n), interpolation=rng.choice([cv2.INTER_LINEAR, cv2.INTER_NEAREST, cv2.INTER_CUBIC]))
        for _ in range(rng.integers(0, 5)):
            p, q = rng.integers(0, n, (2, 2))
            cv2.rectangle(img, p.tolist(), q.tolist(), rng.random(3).tolist(), -1)
        return np.clip(img, 0, 1) * rng.uniform(0.3, 1)

    def _glasses(self, img, xy, rng, n):
        left = xy[self.head.groups["left_eye"] > 0.5].mean(0)
        right = xy[self.head.groups["right_eye"] > 0.5].mean(0)
        gap = np.linalg.norm(left - right)
        if gap < n * 0.08:
            return
        angle = float(np.degrees(np.arctan2(left[1] - right[1], left[0] - right[0])))
        axes = (max(int(gap * rng.uniform(0.3, 0.42)), 1), max(int(gap * rng.uniform(0.22, 0.36)), 1))
        color, width = (rng.random(3) * 0.4).tolist(), max(1, int(n * rng.uniform(0.004, 0.018)))
        if rng.random() < 0.3:  # a reflection
            over = img.copy()
            for c in (left, right):
                cv2.ellipse(over, c.astype(int).tolist(), axes, angle, 0, 360, (1, 1, 1), -1)
            img[:] = img * 0.85 + over * 0.15
        for c in (left, right):
            cv2.ellipse(img, c.astype(int).tolist(), axes, angle, 0, 360, color, width, cv2.LINE_AA)
        d = (left - right) / gap
        cv2.line(img, (right + d * axes[0]).astype(int).tolist(), (left - d * axes[0]).astype(int).tolist(), color, width, cv2.LINE_AA)

    def _hand(self, img, albedo_rgb, center, rng, n):
        """Finger-like shapes in front of the face: hands near the mouth are part of teaching."""
        angle, width = rng.uniform(0, 2 * np.pi), n * rng.uniform(0.05, 0.09)
        along, across = np.array([np.cos(angle), np.sin(angle)]), np.array([-np.sin(angle), np.cos(angle)])
        tip = center + rng.normal(0, n * 0.16, 2)
        for i in range(rng.integers(1, 5)):
            a = tip + across * width * 1.05 * i + along * rng.uniform(0, width)
            shade_ = rng.uniform(0.75, 1.1)
            cv2.line(img, a.astype(int).tolist(), (a + along * n).astype(int).tolist(), (albedo_rgb * shade_ * 0.75).tolist(), int(width) + 2, cv2.LINE_AA)
            cv2.line(img, a.astype(int).tolist(), (a + along * n).astype(int).tolist(), (albedo_rgb * shade_).tolist(), max(int(width) - 1, 1), cv2.LINE_AA)

    # -------------------------------------------------------------- one picture

    def make(self, rng: np.random.Generator, arkit: np.ndarray | None = None, identity: np.ndarray | None = None,
             pose: np.ndarray | None = None, plain: bool = False) -> Sample:
        """One face. `plain` leaves out glasses, hands and camera faults."""
        x = sample_expression(rng) if arkit is None else np.asarray(arkit, np.float32)
        who = rng.normal(0, 0.9, self.head.identity_dim).astype(np.float32) if identity is None else identity
        if pose is None:
            pose = np.clip(rng.normal(0, 1, 3) * (0.22, 0.38, 0.14), -0.95, 0.95)
        pose = np.asarray(pose, np.float32)
        v = self.head.vertices(who, x)
        center = v[self.landmarks].mean(0) - (0, 0, 0.06)
        v = ((v - center) @ rotation(*pose).T).astype(np.float32)

        n = self.size * 2
        dist = rng.uniform(0.35, 1.6)
        depth = dist - v[:, 2]
        face = v[self.landmarks] / depth[self.landmarks, None]
        spread = np.ptp(face[:, :2], axis=0).max()
        focal = n * rng.uniform(0.66, 0.92) / spread
        mid = (face[:, :2].max(0) + face[:, :2].min(0)) / 2
        shift = rng.uniform(-0.05, 0.05, 2) * n
        xy = np.stack([n / 2 + shift[0] + focal * (v[:, 0] / depth - mid[0]), n / 2 + shift[1] - focal * (v[:, 1] / depth - mid[1])], 1).astype(np.float32)

        albedo, gloss = self._albedo(rng)
        normals = vertex_normals(v, self.head.triangles)
        lights = rng.integers(1, 4)
        dirs = rng.normal(0, 1, (lights, 3)) + (0, 0.5, 0.9)
        dirs = (dirs / np.linalg.norm(dirs, axis=1, keepdims=True)).astype(np.float32)
        rgb = rng.uniform(0.15, 0.8, (lights, 1)) * (1 + rng.normal(0, 0.12, (lights, 3)))
        base = rng.uniform(0.15, 0.65)
        color = shade(normals, albedo, gloss, dirs, rgb.astype(np.float32), base * rng.uniform(0.8, 1.2, 3), base * rng.uniform(0.3, 0.9, 3))
        # Light does not reach far into the mouth.
        g = self.head.groups
        inside = np.clip(g["mouth_sock"] + g["gums"] + g["teeth"] + g["tongue"], 0, 1)
        lip_z = self.head.template[g["upper_lip"] > 0.5][:, 2].max()
        behind = np.clip((lip_z - (self.head.template[:, 2] + x[INDEX["tongueOut"]] * 0.03 * g["tongue"])) / 0.045, 0, 1)
        color *= (1 - inside * behind * rng.uniform(0.6, 0.95))[:, None].astype(np.float32)

        img = self._background(rng, n).astype(np.float32)
        zbuf = np.full((n, n), np.inf, np.float32)
        rasterize(xy, depth.astype(np.float32), color.astype(np.float32), self.head.triangles, img, zbuf)
        if not plain:
            if rng.random() < 0.25:
                self._glasses(img, xy, rng, n)
            if rng.random() < 0.12:
                self._hand(img, albedo[self.landmarks].mean(0) * (base + 0.4), xy[self.landmarks[:28]].mean(0), rng, n)
        return Sample(self._camera(img, rng, plain), x, pose, (xy[self.landmarks] / n).astype(np.float32))

    def _camera(self, img, rng, plain):
        img = cv2.resize(np.clip(img, 0, 1.5), (self.size, self.size), interpolation=cv2.INTER_AREA)
        if not plain:
            img = img * rng.uniform(0.7, 1.3) * (1 + rng.normal(0, 0.05, 3).astype(np.float32))
            if rng.random() < 0.4:
                s = int(self.size * rng.uniform(0.35, 0.9))
                img = cv2.resize(cv2.resize(img, (s, s), interpolation=cv2.INTER_AREA), (self.size, self.size), interpolation=cv2.INTER_LINEAR)
            if rng.random() < 0.3:
                img = cv2.GaussianBlur(img, (0, 0), rng.uniform(0.3, 1.3) * self.size / SIZE)
            img = img + rng.normal(0, rng.uniform(0.002, 0.04), img.shape).astype(np.float32)
        out = (np.clip(img, 0, 1) ** (1 / rng.uniform(1.0, 1.9)) * 255).astype(np.uint8)
        if not plain and rng.random() < 0.5:
            out = cv2.imdecode(cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, int(rng.integers(35, 95))])[1], cv2.IMREAD_COLOR)
        return out
