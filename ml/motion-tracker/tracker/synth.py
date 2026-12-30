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
        extra = rng.uniform(0.03, 0.22)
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
    # Laughs and shouts: the widest mouths, which random mixing almost never reaches.
    if rng.random() < 0.18:
        laugh = rng.random() < 0.6
        x[INDEX["jawOpen"]] = rng.uniform(0.15 if laugh else 0.5, 1)
        for name, low, high in (("mouthSmile", 0.4, 1), ("cheekSquint", 0.2, 0.9), ("mouthUpperUp", 0.1, 0.8)) if laugh else (("mouthUpperUp", 0.1, 0.9), ("mouthLowerDown", 0.2, 1), ("mouthStretch", 0, 0.7)):
            x[INDEX[name + "Left"]] = x[INDEX[name + "Right"]] = rng.uniform(low, high)
        x[INDEX["mouthPucker"]] = x[INDEX["mouthClose"]] = x[INDEX["cheekPuff"]] = 0
    # Grins with the teeth together: open lips over a closed jaw.
    elif rng.random() < 0.12:
        x[INDEX["jawOpen"]] = rng.uniform(0, 0.2)
        for name, low, high in (("mouthUpperUp", 0.2, 1), ("mouthLowerDown", 0.2, 1), ("mouthSmile", 0, 1), ("mouthStretch", 0, 0.8)):
            x[INDEX[name + "Left"]] = x[INDEX[name + "Right"]] = rng.uniform(low, high)
        x[INDEX["mouthPucker"]] = x[INDEX["mouthFunnel"]] = x[INDEX["mouthClose"]] = x[INDEX["cheekPuff"]] = 0
    # In photos of people more than a third of mouths are fully closed; random mixing gives 3 in 100.
    elif rng.random() < 0.4:
        for name in ("jawOpen", "mouthFunnel", "mouthClose", "tongueOut", "mouthUpperUpLeft", "mouthUpperUpRight", "mouthLowerDownLeft", "mouthLowerDownRight"):
            x[INDEX[name]] = 0
        return _with_eyes(x, rng)
    # The lip positions Arabic needs most are rare by chance, so they get their own share.
    lips = rng.random()
    if lips < 0.12:
        x[INDEX["tongueOut"]] = rng.uniform(0.15, 1)
    elif lips < 0.24:  # closed over an open jaw, as in ب and م inside a word
        x[INDEX["jawOpen"]] = x[INDEX["mouthClose"]] = rng.uniform(0.05, 0.6)
        x[INDEX["tongueOut"]] = 0
    return _with_eyes(x, rng)


def _with_eyes(x: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Adds blinks and a look, and takes away what cannot be true together."""
    # Blinks are frequent and must be read at every stage of closing.
    if rng.random() < 0.3:
        x[INDEX["eyeBlinkLeft"]] = x[INDEX["eyeBlinkRight"]] = rng.random()
    # A tongue behind closed teeth cannot be seen, so it is not asked for.
    tongue = x[INDEX["tongueOut"]]
    if tongue > 0.05:
        x[INDEX["jawOpen"]] = max(x[INDEX["jawOpen"]], 0.12 + 0.25 * tongue)
        x[INDEX["mouthClose"]] = 0
        for k in ("mouthPressLeft", "mouthPressRight", "mouthRollLower", "mouthRollUpper"):
            x[INDEX[k]] *= 0.2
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


#: The most faces drawn in one whole picture.
FACES = 8


def _meet(marks: np.ndarray) -> np.ndarray:
    """The inner lip points of a closed mouth. The lips of the head pass through each other there, and
    people mark both at the line where they meet."""
    for up, low in ((61, 67), (62, 66), (63, 65)):
        if marks[up, 1] - marks[low, 1] < 0.0004:
            marks[up] = marks[low] = (marks[up] + marks[low]) / 2
    return marks


class FaceMaker:
    def __init__(self, head: Head | None = None, size: int = SIZE):
        """`size` is the picture's side. The same seed gives the same face and labels at any size."""
        self.head = head or Head()
        self.size = size
        g = self.head.groups
        p = self.head.template
        skin = g["skin_exterior"] > 0.5
        self.scalp_y = np.where(skin, p[:, 1] - 0.55 * np.maximum(p[:, 2] - 0.03, 0), -1).astype(np.float32)
        self.beard = np.clip(g["chin_region"] + g["left_cheek_region"] * 0.8 + g["right_cheek_region"] * 0.8 + g["left_parotid_region"] * 0.6
                             + g["right_parotid_region"] * 0.6 + g["upper_lip_region"] + g["lower_lip_region"] * 0.7, 0, 1) * (1 - np.clip(g["upper_lip"] + g["lower_lip"], 0, 1))
        self.skin = skin.astype(np.float32)
        self.brow = np.clip(g["left_brow_region"] + g["right_brow_region"], 0, 1)
        self.brow_center = p[g["left_brow_region"] > 0.5].mean(0)[1]

    # -------------------------------------------------------------- looks

    def _albedo(self, rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        """Colour and gloss of every vertex, the hair colour, and how much of each vertex is under hair."""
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
        if rng.random() < 0.2:  # lipstick, from bright to nearly black
            lips = np.array([rng.uniform(0.4, 0.8), rng.uniform(0.05, 0.3), rng.uniform(0.1, 0.35)]) * rng.uniform(0.25, 1)
        lip_mask = g["upper_lip"] + g["lower_lip"]
        paint(lip_mask, lips, rng.uniform(0.1, 1))  # many lips are close to the skin around them
        gloss = gloss + np.clip(lip_mask, 0, 1) * rng.uniform(0, 0.25)
        hair = np.array([0.05, 0.04, 0.035]) + rng.random() ** 3 * np.array([0.5, 0.35, 0.2])
        if rng.random() < 0.12:
            hair = np.full(3, rng.uniform(0.35, 0.75))
        line = np.abs(p[:, 1] - self.brow_center - rng.uniform(-0.002, 0.003)) / rng.uniform(0.004, 0.009)
        paint(self.brow * np.clip(1.6 - line, 0, 1), hair, rng.uniform(0.4, 0.95))
        if rng.random() < 0.4:
            grain = 0.75 + 0.25 * np.sin(p @ rng.normal(0, 900, 3))
            paint(self.beard * grain, hair, rng.uniform(0.15, 0.95))
        scalp = np.zeros(len(p))
        if rng.random() < 0.85:
            start = rng.uniform(0.300, 0.335)
            wave = 0.004 * np.sin(p[:, 0] * rng.uniform(40, 200) + rng.uniform(0, 6))
            scalp = np.clip((self.scalp_y - start + wave) / 0.006, 0, 1)
            paint(scalp, hair)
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
        return np.clip(color, 0, 1).astype(np.float32), gloss.astype(np.float32), hair, scalp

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

    # -------------------------------------------------------------- hair, clothes and things in the way

    @staticmethod
    def _strands(rng, color, n):
        """A picture of hair: one colour in thin, slightly slanted streaks."""
        streaks = cv2.resize(rng.uniform(0.35, 1.5, (int(rng.integers(3, 9)), n // int(rng.integers(1, 4)))).astype(np.float32), (n, n), interpolation=cv2.INTER_CUBIC)
        slant = np.array([[1, rng.uniform(-0.5, 0.5), 0], [0, 1, 0]], np.float32)
        streaks = cv2.warpAffine(streaks, slant, (n, n), borderMode=cv2.BORDER_REFLECT)
        return streaks[..., None] * np.asarray(color, np.float32) * rng.uniform(0.5, 1.6)

    @staticmethod
    def _cover(img, mask, over, soft):
        if soft > 0:
            mask = cv2.GaussianBlur(mask, (0, 0), soft)
        img[:] = img * (1 - mask[..., None]) + over * mask[..., None]

    def _behind(self, img, marks, hair, rng, n):
        """Neck and shoulders, long hair, and other people's skin at the edges."""
        chin, middle, wide = marks[8], marks[27:36].mean(0), np.linalg.norm(marks[0] - marks[16]) + 1
        if rng.random() < 0.15:
            cv2.ellipse(img, rng.integers(0, n, 2).tolist(), (rng.uniform(0.08, 0.35, 2) * n).astype(int).tolist(), float(rng.uniform(0, 180)), 0, 360, (np.array([0.7, 0.5, 0.4]) * rng.uniform(0.2, 1.2)).tolist(), -1)
        if rng.random() < 0.7:
            y = chin[1] + wide * rng.uniform(0.15, 0.6)
            half = wide * rng.uniform(0.5, 0.8)
            body = np.array([[middle[0] - half, y], [middle[0] + half, y], [middle[0] + half * 2.6, n * 1.6], [middle[0] - half * 2.6, n * 1.6]])
            cv2.fillConvexPoly(img, body.astype(np.int32), rng.random(3).tolist(), cv2.LINE_AA)
        if rng.random() < 0.45:
            mask = np.zeros((n, n), np.float32)
            half, top, length = wide * rng.uniform(0.6, 1.0), middle[1] - wide * rng.uniform(0.7, 1.1), wide * rng.uniform(0.2, 2)
            cv2.ellipse(mask, middle.astype(int).tolist(), (int(half), int(middle[1] - top)), 0, 180, 360, 1, -1)
            cv2.fillConvexPoly(mask, np.array([[middle[0] - half, middle[1]], [middle[0] + half, middle[1]], [middle[0] + half * rng.uniform(0.8, 1.3), middle[1] + length], [middle[0] - half * rng.uniform(0.8, 1.3), middle[1] + length]]).astype(np.int32), 1)
            self._cover(img, mask, self._strands(rng, hair, n), n * 0.01)

    def _in_front(self, img, xy, marks, hair, rng, n):
        """Lashes, the line between the lips, beard hairs, locks, a fringe or hat, and objects."""
        wide = np.linalg.norm(marks[0] - marks[16]) + 1
        line = lambda p, color, w: cv2.polylines(img, [np.round(p * 8).astype(np.int32)], False, color, w, cv2.LINE_AA, 3)  # noqa: E731
        if rng.random() < 0.5:
            over = img.copy()
            for lid in (marks[36:40], marks[42:46]):
                cv2.polylines(over, [np.round(lid * 8).astype(np.int32)], False, (0.03, 0.02, 0.02), max(1, int(wide * rng.uniform(0.004, 0.03))), cv2.LINE_AA, 3)
            a = rng.uniform(0.3, 0.95)
            img[:] = img * (1 - a) + over * a
        inner = (marks[[60, 61, 62, 63, 64]] + marks[[60, 67, 66, 65, 64]]) / 2
        if np.linalg.norm(marks[62] - marks[66]) < wide * 0.02 and rng.random() < 0.7:
            line(inner, (np.array([0.2, 0.08, 0.07]) * rng.uniform(0.3, 1.5)).tolist(), max(1, int(wide * rng.uniform(0.003, 0.014))))
        if rng.random() < 0.3:
            at = xy[rng.choice(len(xy), int(rng.integers(80, 900)), p=self.beard / self.beard.sum())]
            at = at + rng.normal(0, wide * 0.008, at.shape)
            tip = at + rng.normal((0, wide * 0.02), wide * 0.014, at.shape)
            cv2.polylines(img, list(np.round(np.stack([at, tip], 1) * 8).astype(np.int32)), False, (np.asarray(hair) * rng.uniform(0.6, 1.8)).tolist(), 1, cv2.LINE_AA, 3)
        brow, up = marks[17:27], marks[27] - marks[8]
        for side in (marks[0:8], marks[16:8:-1]):
            if rng.random() < 0.16:
                out = side[0] - marks[27]
                path = np.vstack([marks[27] + up * rng.uniform(0.6, 0.9), side[0] + up * 0.3 + out * rng.uniform(-0.4, 0.2), side[: rng.integers(2, 8)] + out * rng.uniform(-0.35, 0.15)])
                mask = np.zeros((n, n), np.float32)
                cv2.polylines(mask, [path.astype(np.int32)], False, 1, max(2, int(wide * rng.uniform(0.04, 0.28))), cv2.LINE_AA)
                self._cover(img, mask, self._strands(rng, hair, n), n * 0.006)
        if rng.random() < 0.18:
            edge = brow + up * rng.uniform(-0.12, 0.3) + rng.normal(0, wide * 0.02, brow.shape)
            edge = np.vstack([edge[0] + (edge[0] - edge[-1]) * 0.25, edge, edge[-1] + (edge[-1] - edge[0]) * 0.25])
            mask = np.zeros((n, n), np.float32)
            cv2.fillPoly(mask, [np.vstack([edge, edge[::-1] + up * 1.2]).astype(np.int32)], 1)
            hat = rng.random() < 0.35
            self._cover(img, mask, np.asarray(rng.random(3), np.float32) if hat else self._strands(rng, hair, n), n * 0.004)
        if rng.random() < 0.15:
            center, angle = marks[rng.integers(0, 68)] + rng.normal(0, wide * 0.15, 2), rng.uniform(0, 6.3)
            mask, r = np.zeros((n, n), np.float32), wide * rng.uniform(0.05, 0.3)
            if rng.random() < 0.6:
                cv2.ellipse(mask, center.astype(int).tolist(), (int(r) + 1, int(r * rng.uniform(0.5, 1)) + 1), float(np.degrees(angle)), 0, 360, 1, -1)
            if rng.random() < 0.7:
                cv2.line(mask, center.astype(int).tolist(), (center + 2 * n * np.array([np.cos(angle), np.sin(angle)])).astype(int).tolist(), 1, max(1, int(r * rng.uniform(0.2, 1.6))), cv2.LINE_AA)
            self._cover(img, mask, self._background(rng, n), n * 0.002)

    def _shadow(self, v, light, rng):
        """How much of a light reaches each vertex: 0 where the nose, brow or chin is in its way."""
        side = np.cross(light, (0, 1, 0.01))
        side /= np.linalg.norm(side)
        up = np.cross(side, light)
        q = np.stack([v @ side, v @ up, v @ light], 1)
        m = 160
        at = (((q[:, :2] - q[:, :2].min(0)) / np.ptp(q[:, :2], 0).max()) * (m - 4) + 2).astype(np.float32)
        zbuf = np.full((m, m), np.inf, np.float32)
        depth = (-q[:, 2]).astype(np.float32)
        tri, blank = self.head.triangles, np.zeros((m, m, 3), np.float32)
        color = np.zeros((len(v), 3), np.float32)
        rasterize(at, depth, color, tri, blank, zbuf)
        rasterize(at, depth, color, tri[:, ::-1].copy(), blank, zbuf)
        i = at.astype(int)
        return np.clip(1 - (depth - zbuf[i[:, 1], i[:, 0]] - 0.004) / rng.uniform(0.002, 0.012), 0, 1).astype(np.float32)

    # -------------------------------------------------------------- one picture

    def make(self, rng: np.random.Generator, arkit: np.ndarray | None = None, identity: np.ndarray | None = None,
             pose: np.ndarray | None = None, plain: bool = False, share: tuple[float, float] = (0.62, 0.94), off: float = 0.07,
             onto: np.ndarray | None = None, spot: np.ndarray | None = None) -> Sample:
        """One face. `plain` leaves out hair, glasses, hands and camera faults. The landmarks take a
        `share` of the picture's side, up to `off` of it away from the middle. With `onto` the face is
        painted into that picture, at `spot` (0 to 1), and the camera is left to the caller."""
        x = sample_expression(rng) if arkit is None else np.asarray(arkit, np.float32)
        who = rng.normal(0, 1.1, self.head.identity_dim).astype(np.float32) if identity is None else identity
        if pose is None:
            pose = np.clip(rng.normal(0, 1, 3) * (0.25, 0.42, 0.2), -1.05, 1.05)
        pose = np.asarray(pose, np.float32)
        v = self.head.vertices(who, x)
        marks = _meet(self.head.landmarks(v))
        center = marks.mean(0) - (0, 0, 0.06)
        turn = rotation(*pose).T
        v = ((v - center) @ turn).astype(np.float32)
        marks = ((marks - center) @ turn).astype(np.float32)

        n = self.size * 2
        dist = rng.uniform(0.35, 1.6)
        depth = dist - v[:, 2]
        face = marks / (dist - marks[:, 2:])
        spread = np.ptp(face[:, :2], axis=0).max()
        focal = n * rng.uniform(*share) / spread
        mid = (face[:, :2].max(0) + face[:, :2].min(0)) / 2
        shift = rng.uniform(-off, off, 2) * n if spot is None else (np.asarray(spot) - 0.5) * n

        def place(p):
            return (n / 2 + shift + focal * (p - mid) * (1, -1)).astype(np.float32)

        xy, marks_xy = place(v[:, :2] / depth[:, None]), place(face[:, :2])

        albedo, gloss, hair, scalp = self._albedo(rng)
        normals = vertex_normals(v, self.head.triangles)
        if not plain:
            # Hair has volume, and skin has folds that only the light shows.
            puff = scalp * rng.uniform(0, 0.03) * (1 + 0.5 * np.sin(v @ rng.normal(0, 120, 3)))
            v = (v + normals * puff[:, None]).astype(np.float32)
            depth = dist - v[:, 2]
            xy = place(v[:, :2] / depth[:, None])
            bump = np.zeros(len(v))
            for freq, amp in ((250, 0.0012), (700, 0.0005)):
                bump += amp * rng.uniform(0, 1) * np.sin(v @ rng.normal(0, freq, (4, 3)).T + rng.uniform(0, 6.3, 4)).mean(1)
            normals = vertex_normals((v + normals * (bump * self.skin)[:, None]).astype(np.float32), self.head.triangles)
        lights = rng.integers(1, 4)
        dirs = rng.normal(0, 1, (lights, 3)) + (0, 0.5, 0.9)
        dirs = (dirs / np.linalg.norm(dirs, axis=1, keepdims=True)).astype(np.float32)
        rgb = rng.uniform(0.15, 0.8, (lights, 1)) * (1 + rng.normal(0, 0.12, (lights, 3)))
        base = rng.uniform(0.03, 0.65)
        color = shade(normals, albedo, gloss, dirs, rgb.astype(np.float32), base * rng.uniform(0.8, 1.2, 3), base * rng.uniform(0.3, 0.9, 3))
        if not plain and rng.random() < 0.6:
            shaded = shade(normals, albedo, gloss, dirs[1:], rgb[1:].astype(np.float32), base * np.ones(3), base * 0.6 * np.ones(3))
            lit = self._shadow(v, dirs[0], rng)[:, None]
            color = color * lit + shaded * (1 - lit)
        # Light does not reach far into the mouth.
        g = self.head.groups
        inside = np.clip(g["mouth_sock"] + g["gums"] + g["teeth"] + g["tongue"], 0, 1)
        lip_z = self.head.template[g["upper_lip"] > 0.5][:, 2].max()
        behind = np.clip((lip_z - (self.head.template[:, 2] + x[INDEX["tongueOut"]] * 0.03 * g["tongue"])) / 0.045, 0, 1)
        color *= (1 - inside * behind * rng.uniform(0.6, 0.95))[:, None].astype(np.float32)

        if not plain and rng.random() < 0.9:  # a camera sets its exposure for the face
            front = (self.head.groups["hockey_mask"] > 0.5) & (normals[:, 2] > 0.2)
            color *= np.float32(rng.uniform(0.12, 0.6) / max(color[front].mean(), 0.02))
        img = self._background(rng, n).astype(np.float32) if onto is None else onto
        if not plain:
            self._behind(img, marks_xy, hair, rng, n)
        zbuf = np.full((n, n), np.inf, np.float32)
        rasterize(xy, depth.astype(np.float32), color.astype(np.float32), self.head.triangles, img, zbuf)
        if not plain:
            self._in_front(img, xy, marks_xy, hair, rng, n)
            if rng.random() < 0.25:
                self._glasses(img, xy, rng, n)
            if rng.random() < 0.12:
                self._hand(img, albedo[self.head.mark_ids[27:31, 0]].mean(0) * (base + 0.4), marks_xy[48:68].mean(0), rng, n)
        return Sample(self._camera(img, rng, plain) if onto is None else img, x, pose, (marks_xy / n).astype(np.float32))

    def scene(self, rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray]:
        """A whole camera picture, and where the faces are in it: FACES rows of middle x, y and side of
        their landmarks, from 0 to 1. The side is 0 in rows without a face."""
        n = self.size * 2
        img = self._room(rng, n) if rng.random() < 0.8 else self._background(rng, n).astype(np.float32)
        boxes = np.zeros((FACES, 3), np.float32)
        # A photo is rarely square: black bars fill the rest, as the crop of a whole picture has.
        tall = rng.uniform(0.5, 1) if rng.random() < 0.85 else 1.0
        sides = rng.random() < 0.25
        lo, hi = np.array([0.0, (1 - tall) / 2]), np.array([1.0, (1 + tall) / 2])
        if sides:
            lo, hi = lo[::-1], hi[::-1]
        kind = rng.random()
        count = 0 if kind < 0.2 else 1 if kind < 0.55 else int(rng.integers(2, FACES + 1))
        if count == 0 or rng.random() < 0.2:  # clothes, hair and skin with no face among them
            for _ in range(rng.integers(1, 4)):
                self._behind(img, rng.uniform(0, n, 2) + rng.normal(0, n * rng.uniform(0.03, 0.2), (70, 2)), rng.random(3) * 0.3, rng, n)
        top = np.log(0.8 * tall / max(count, 1) ** 0.5)
        crowd = rng.uniform(np.log(0.05), top)
        sizes = np.sort(np.exp(np.clip(crowd + rng.normal(0, 0.3, count), np.log(0.045), top)) if count > 1 else np.exp([rng.uniform(np.log(0.05), top)] * count))
        k, seen = 0, []
        for big in sizes:  # far faces first, so near ones stand in front
            for _ in range(10):
                spot = rng.uniform(lo + big * 0.42, np.maximum(hi - big * 0.42, lo + big * 0.42 + 1e-3))
                if all(np.linalg.norm(spot - b[:2]) > 0.55 * (big + b[2]) for b in boxes[:k]):
                    break
            else:
                continue
            marks = self.make(rng, share=(big, big), onto=img, spot=spot).points
            a, b = marks.min(0), marks.max(0)
            boxes[k] = [*(a + b) / 2, (b - a).max()]
            k += 1
            x0, y0 = np.clip((a * n).astype(int), 0, n - 1)
            x1, y1 = np.clip((b * n).astype(int) + 1, 1, n)
            seen.append((slice(y0, y1), slice(x0, x1), img[y0:y1, x0:x1].copy()))
        # A face that a nearer person hides is not asked for.
        shown = [(np.abs(img[ys, xs] - was).max(2) < 1e-6).mean() > 0.55 for ys, xs, was in seen]
        boxes[:k] *= np.array(shown, np.float32)[:, None]
        out = self._camera(img, rng, False)
        a, b = (lo * self.size).round().astype(int), (hi * self.size).round().astype(int)
        framed = np.zeros_like(out)
        framed[a[1] : b[1], a[0] : b[0]] = out[a[1] : b[1], a[0] : b[0]]
        return framed, boxes

    def _room(self, rng, n):
        """A busy place: things of every size over each other, in a few colours, with light and grain.
        Real pictures share these edges and sizes, which plain patterns lack."""
        colors = np.clip(rng.uniform(0.05, 0.8, (rng.integers(3, 8), 1)) + rng.normal(0, 0.12, (1, 3)) * rng.uniform(0, 1.5) + rng.normal(0, 0.07, (1, 3)), 0, 1)
        colors = np.clip(colors + rng.normal(0, rng.choice([0.02, 0.08, 0.2]), colors.shape), 0, 1)
        img = np.ones((n, n, 3), np.float32) * colors[0].astype(np.float32)
        count = int(np.exp(rng.uniform(np.log(15), np.log(300))))
        sizes = np.sort(n * 0.035 / np.maximum(rng.random(count), 0.03) ** 0.9)[::-1]
        upright = rng.random() < 0.6
        for size in sizes:
            c, color = rng.uniform(0, n, 2), np.clip(colors[rng.integers(len(colors))] + rng.normal(0, 0.05, 3), 0, 1).tolist()
            angle = rng.normal(0, 4) if upright else rng.uniform(0, 180)
            box = (c.tolist(), (size * rng.uniform(0.3, 1.5), size * rng.uniform(0.3, 1.5)), angle)
            shape = rng.random()
            if shape < 0.5:
                cv2.fillConvexPoly(img, cv2.boxPoints(box).astype(np.int32), color, cv2.LINE_AA)
            elif shape < 0.8:
                cv2.ellipse(img, box, color, -1, cv2.LINE_AA)
            else:
                cv2.line(img, c.astype(int).tolist(), (c + rng.normal(0, size * 2, 2)).astype(int).tolist(), color, max(1, int(size * 0.08)), cv2.LINE_AA)
        light = cv2.resize(rng.uniform(0.4, 1.3, (3, 3)).astype(np.float32), (n, n), interpolation=cv2.INTER_CUBIC)
        for step, amp in ((4, 0.12), (12, 0.08), (40, 0.06)):
            light = light + cv2.resize(rng.normal(0, amp * rng.uniform(0, 1), (n // step + 1,) * 2).astype(np.float32), (n, n), interpolation=cv2.INTER_LINEAR)
        img = img * light[..., None]
        if rng.random() < 0.5:  # out of focus, as behind a person
            img = cv2.GaussianBlur(img, (0, 0), np.exp(rng.uniform(np.log(0.5), np.log(n * 0.03))))
        return np.clip(img, 0, 1).astype(np.float32)

    def _camera(self, img, rng, plain):
        img = cv2.resize(np.clip(img, 0, 1.5), (self.size, self.size), interpolation=cv2.INTER_AREA)
        if not plain:
            if rng.random() < 0.5:  # colour from none to strong, and contrast
                gray = img.mean(2, keepdims=True)
                img = gray + (img - gray) * (0 if rng.random() < 0.35 else rng.uniform(0.3, 1.6))
                img = np.maximum((img - 0.4) * rng.uniform(0.6, 1.6) + 0.4, 0)
            if rng.random() < 0.12:  # the picture ends: black, as the crop has past a photo's edge
                side, k = rng.integers(0, 4), int(self.size * rng.uniform(0.03, 0.3))
                np.rot90(img, side)[:k] = 0
            img = img * rng.uniform(0.6, 1.4) * (1 + rng.normal(0, 0.05, 3).astype(np.float32))
            if rng.random() < 0.4:
                s = max(8, int(self.size * rng.uniform(0.25, 0.9)))
                img = cv2.resize(cv2.resize(img, (s, s), interpolation=cv2.INTER_AREA), (self.size, self.size), interpolation=cv2.INTER_LINEAR)
            if rng.random() < 0.3:
                img = cv2.GaussianBlur(img, (0, 0), rng.uniform(0.3, 1.3) * self.size / SIZE)
            if rng.random() < 0.12:  # something moved
                k = np.zeros((9, 9), np.float32)
                a = rng.uniform(0, np.pi)
                d = np.array([np.cos(a), np.sin(a)]) * rng.uniform(1, 4)
                cv2.line(k, (4 - d).round().astype(int).tolist(), (4 + d).round().astype(int).tolist(), 1)
                img = cv2.filter2D(img, -1, k / k.sum())
            img = img + rng.normal(0, rng.uniform(0.002, 0.04), img.shape).astype(np.float32)
        out = (np.clip(img, 0, 1) ** (1 / rng.uniform(1.0, 1.9)) * 255).astype(np.uint8)
        if not plain and rng.random() < 0.5:
            out = cv2.imdecode(cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, int(rng.integers(35, 95))])[1], cv2.IMREAD_COLOR)
        return out
