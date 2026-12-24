"""The Cartoon avatar's head, measured on its own kit picture: face, skull, hair, ears, eyes and mouth.

Everything here is in the picture's pixels: x to the viewer's right (the person's left), y down,
z away from the viewer. `to_model` turns that into metres.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

HERE = Path(__file__).parent
PICTURES = HERE.parent.parent / "frontend/public/brand-kit/derived/presenters"
SCALE = 0.00096
CX, TOP, CZ = 503.0, 3.0, 80.0
HEIGHT = 1.793
SKULL = np.array([503.0, 168.0, 92.0])

UPPER_LID_R = [33, 246, 161, 160, 159, 158, 157, 173, 133]
LOWER_LID_R = [33, 7, 163, 144, 145, 153, 154, 155, 133]
UPPER_LID_L = [362, 398, 384, 385, 386, 387, 388, 466, 263]
LOWER_LID_L = [362, 382, 381, 380, 374, 373, 390, 249, 263]
LIP_UP_IN = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308]
LIP_LOW_IN = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308]
LIP_UP_OUT = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291]
LIP_LOW_OUT = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291]

# The same curves the picture version uses (frontend/src/lib/avatars/pictureFace.ts), plus the lips' outline.
EYE_R = ([[428.7, 181], [433.7, 173.7], [442.5, 168.7], [455, 167], [466, 169], [474.5, 175.5], [479.5, 184.5]],
         [[428.7, 181], [433.7, 188.7], [442.5, 193], [455, 195.5], [467.5, 193], [476, 187.5], [479.5, 184.5]])
EYE_L = ([[526, 185.5], [531, 176], [540, 169], [552.5, 166.7], [565, 169], [573.7, 175.5], [578.7, 181]],
         [[526, 185.5], [532.5, 190], [541, 194], [552.5, 195.7], [563.7, 193.7], [572.5, 188.7], [578.7, 181]])
SEAM = [[461, 271], [475, 275], [490, 277.3], [505, 277.5], [520, 277.3], [535, 275], [549, 271]]
LIP_TOP = [[460, 271], [480, 267.5], [495, 266.2], [504, 268], [513.7, 265.7], [530, 268], [550, 271]]
LIP_BOTTOM = [[460, 271], [475, 281], [487.5, 288.7], [504, 292.5], [520, 289.5], [535, 281], [550, 271]]
# The edge of the hair around the head: degrees from the front, degrees down from the crown. In
# front it follows the picture; then the temple, in front of the ear, over it and down to the nape.
HAIRLINE = [(0, 34), (10, 34), (30, 35), (46, 39), (58, 48), (66, 62), (72, 76), (78, 90), (84, 98), (89, 98), (95, 90), (112, 93), (122, 104), (136, 115), (155, 121), (180, 123)]


def to_model(p):
    p = np.asarray(p, float)
    return np.stack([(p[..., 0] - CX) * SCALE, HEIGHT - (p[..., 1] - TOP) * SCALE, -(p[..., 2] - CZ) * SCALE], -1)


def dir_to_model(d):
    return np.asarray(d, float) * [SCALE, -SCALE, -SCALE]


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def along(curve, n):
    """n points spread evenly along a curve."""
    c = np.array(curve, float)
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
    t = np.linspace(0, s[-1], n)
    return np.c_[np.interp(t, s, c[:, 0]), np.interp(t, s, c[:, 1])]


def normals(p, tri):
    n = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]])
    out = np.zeros_like(p)
    for k in range(3):
        np.add.at(out, tri[:, k], n)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


# ------------------------------------------------------------------ the surface


JAWLINE = [[399, 170], [400, 215], [402, 250], [407, 285], [425, 315], [443, 335], [468, 350], [505, 356], [541, 348], [564, 333], [585, 308], [599, 276], [607, 237], [608, 170]]


def outline(p, oval):
    """Widens the measured face to the picture's own jaw, the cheeks following softly."""
    c = np.array([503.0, 200.0])
    line = along(JAWLINE, 200)
    angle = np.arctan2(*(line - c).T)
    ids = [i for i in oval if p[i, 1] > 185]
    move = []
    for i in ids:
        a = np.arctan2(*(p[i, :2] - c))
        move.append(line[np.abs(angle - a).argmin()] - p[i, :2])
    d2 = ((p[:, None, :2] - p[None, ids, :2]) ** 2).sum(-1)
    w = np.exp(-d2 / (2 * 14.0**2))
    p[:, :2] += (w[..., None] * np.array(move)[None]).sum(1) / np.maximum(w.sum(1), 1)[:, None]


def face_points():
    """The measured landmarks, moved so the lids and lips lie exactly on the picture's own edges."""
    d = json.loads((HERE / "face_landmarks.json").read_text())
    p = np.array(d["points"], float)
    outline(p, d["oval"])
    want = {}
    for ids, curve in [(UPPER_LID_R, EYE_R[0]), (LOWER_LID_R, EYE_R[1]), (UPPER_LID_L, EYE_L[0]), (LOWER_LID_L, EYE_L[1]),
                       (LIP_UP_IN, SEAM), (LIP_LOW_IN, SEAM), (LIP_UP_OUT, LIP_TOP), (LIP_LOW_OUT, LIP_BOTTOM)]:
        for i, q in zip(ids, along(curve, len(ids))):
            want[i] = q
    for i in LIP_UP_OUT[:1] + LIP_UP_OUT[-1:]:
        want[i] = want[i] + [(-1 if i == 61 else 1) * 1.5, 0]
    ids = np.array(list(want))
    move = np.array([want[i] for i in ids]) - p[ids, :2]
    d2 = ((p[:, None, :2] - p[None, ids, :2]) ** 2).sum(-1)
    w = np.exp(-d2 / (2 * 9.0**2))
    shift = (w[..., None] * move[None]).sum(1) / np.maximum(w.sum(1), 1)[:, None]
    shift[ids] = move
    p[:, :2] += shift
    # The two lip edges touch where they meet, the lower one a hair behind.
    for a, b in zip(LIP_UP_IN, LIP_LOW_IN):
        z = (p[a, 2] + p[b, 2]) / 2
        p[a, 2] = p[b, 2] = z
    return p, np.array(d["triangles"]), d["oval"]


# A turned face shows the wall behind the far corner of the mouth. It goes from the lip's red into the dark.
INNER_LIP = (0.42, 0.25, 0.25)
DEEP_LIP = (0.12, 0.05, 0.06)


class Cage:
    """A coarse mesh with labels, subdivided at the end. Blend shapes are made on the coarse mesh."""

    def __init__(self):
        p, tri, oval = face_points()
        self.p = [*p]
        self.tri = [list(t) for t in tri]
        self.oval = oval
        n = len(p)
        self.lip = np.zeros(n)  # -1 upper inner edge, 1 lower inner edge
        self.lip[LIP_UP_IN[1:-1]] = -1
        self.lip[LIP_LOW_IN[1:-1]] = 1
        self.loft = [0.0] * n
        self.rim = [-1] * n  # the vertex a rim point follows
        self.shade = {}  # how much of its colour a point deep behind the lips keeps

    def add(self, q, follow=-1, loft=0.0):
        self.p.append(np.array(q, float))
        self.loft.append(loft)
        self.rim.append(follow)
        return len(self.p) - 1

    def band(self, a, b, closed=True):
        n = len(a)
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            self.tri += [[a[i], b[i], b[j]], [a[i], b[j], a[j]]]

    def build(self):
        # Lids and lips get a rim that goes inward, so an open edge shows thickness.
        for ring in (UPPER_LID_R + LOWER_LID_R[-2:0:-1], UPPER_LID_L + LOWER_LID_L[-2:0:-1]):
            prev = ring
            for dz in (3.0, 9.0):
                cur = [self.add(self.p[i] + [0, 0, dz], follow=i) for i in ring]
                self.band(prev, cur)
                prev = cur
        ring = LIP_UP_IN + LIP_LOW_IN[-2:0:-1]
        prev = ring
        for dz, open_, shade in ((3.5, 0.6, INNER_LIP), (6.5, 1.2, DEEP_LIP)):
            cur = [self.add(self.p[i] + [0, (self.lip[i] if i < 468 else 0) * open_, dz], follow=i) for i in ring]
            self.shade |= {i: shade for i in cur}
            self.band(prev, cur)
            prev = cur
        self.mouth_ring = prev  # the open edge behind the lips, where the inside of the mouth begins
        # From the face's outline over the skull and under the jaw to a point at the back.
        prev = list(self.oval)
        steps = 11
        for k in range(1, steps):
            t = k / steps
            cur = []
            for i in self.oval:
                d = self.p[i] - SKULL
                r0 = np.linalg.norm(d)
                d = d / r0
                back = np.array([0, 0.12, 1.0])
                back /= np.linalg.norm(back)
                ang = np.arccos(np.clip(d @ back, -1, 1))
                e = (np.sin((1 - t) * ang) * d + np.sin(t * ang) * back) / np.sin(ang)
                skull = 1 / np.linalg.norm(e / [101, 137, 122])
                r = r0 + (skull - r0) * smooth(0, 0.55, t)
                cur.append(self.add(SKULL + e * r, loft=t))
            self.band(prev, cur)
            prev = cur
        back = np.array([0, 0.12, 1.0])
        end = self.add(SKULL + back / np.linalg.norm(back / [101, 137, 122]), loft=1.0)
        for i in range(len(prev)):
            self.tri.append([prev[i], end, prev[(i + 1) % len(prev)]])
        self.p = np.array(self.p)
        self.tri = np.array(self.tri)
        self.loft = np.array(self.loft)
        self.rim = np.array(self.rim)
        self.lip = np.r_[self.lip, np.zeros(len(self.p) - len(self.lip))]
        follow = self.rim >= 0
        self.lip[follow] = self.lip[self.rim[follow]]
        self.orient()

    def orient(self):
        """One direction for every triangle, facing out."""
        tri = self.tri
        edges = {}
        for t, (a, b, c) in enumerate(tri):
            for e in ((a, b), (b, c), (c, a)):
                edges.setdefault(frozenset(e), []).append((t, e))
        seen = np.zeros(len(tri), bool)
        flip = np.zeros(len(tri), bool)
        stack = [0]
        seen[0] = True
        while stack:
            t = stack.pop()
            a, b, c = tri[t]
            for e in ((a, b), (b, c), (c, a)):
                for u, f in edges[frozenset(e)]:
                    if u != t and not seen[u]:
                        seen[u] = True
                        flip[u] = flip[t] ^ (e == f)
                        stack.append(u)
        tri[flip] = tri[flip][:, ::-1]
        n = np.cross(self.p[tri[:, 1]] - self.p[tri[:, 0]], self.p[tri[:, 2]] - self.p[tri[:, 0]])
        out = ((self.p[tri].mean(1) - SKULL) * n).sum()
        if out < 0:
            self.tri = tri[:, ::-1].copy()


def loop_matrix(n, tri):
    """One step of Loop subdivision as a matrix, so shapes and offsets are smoothed the same way."""
    from scipy.sparse import csr_matrix

    edge = {}
    opp = {}
    for a, b, c in tri:
        for i, j, k in ((a, b, c), (b, c, a), (c, a, b)):
            key = (min(i, j), max(i, j))
            edge.setdefault(key, len(edge))
            opp.setdefault(key, []).append(k)
    rows, cols, vals = [], [], []

    def put(r, c, v):
        rows.append(r), cols.append(c), vals.append(v)

    near = [set() for _ in range(n)]
    border = [[] for _ in range(n)]
    for (i, j), o in opp.items():
        near[i].add(j), near[j].add(i)
        if len(o) == 1:
            border[i].append(j), border[j].append(i)
    for v in range(n):
        if border[v]:
            put(v, v, 0.75)
            for u in border[v]:
                put(v, u, 0.25 / len(border[v]))
        elif near[v]:
            k = len(near[v])
            beta = 3 / 16 if k == 3 else 3 / (8 * k)
            put(v, v, 1 - k * beta)
            for u in near[v]:
                put(v, u, beta)
        else:
            put(v, v, 1)
    for (i, j), e in edge.items():
        o = opp[(i, j)]
        if len(o) == 2:
            put(n + e, i, 3 / 8), put(n + e, j, 3 / 8), put(n + e, o[0], 1 / 8), put(n + e, o[1], 1 / 8)
        else:
            put(n + e, i, 0.5), put(n + e, j, 0.5)
    e = lambda i, j: n + edge[(min(i, j), max(i, j))]
    new = []
    for a, b, c in tri:
        ab, bc, ca = e(a, b), e(b, c), e(c, a)
        new += [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]
    m = n + len(edge)
    return csr_matrix((vals, (rows, cols)), shape=(m, n)), np.array(new)


# ------------------------------------------------------------------ blend shapes

MOUTH = np.array([505.0, 271.0])
HALF = 44.0
JAW_HINGE = np.array([503.0, 222.0, 95.0])


def seam_y(x):
    c = np.array(SEAM)
    return np.interp(x, c[:, 0], c[:, 1])


def turn_x(p, pivot, angle):
    """Turns points about the left-right axis; a positive angle opens the jaw."""
    q = p - pivot
    c, s = np.cos(angle), np.sin(angle)
    # The chin is in front (-z) and swings down (+y) and back.
    return np.stack([q[:, 0], q[:, 1] * c - q[:, 2] * s, q[:, 1] * s + q[:, 2] * c], 1) + pivot


JAW_ANGLE = 0.30


def jaw_weight(p, lip, loft):
    """How much each point follows the jaw: the lower lip and chin fully, the cheeks partly."""
    u = np.abs(p[:, 0] - MOUTH[0]) / HALF
    dv = (p[:, 1] - seam_y(p[:, 0])) / HALF
    lips = np.where(u < 1, np.maximum(0, 1 - u**2) ** 0.55, 0)
    chin = 1 - smooth(0.9, 2.45, u)
    w = lips + (chin - lips) * smooth(0.12, 1.0, dv)
    low = np.where(lip != 0, lip > 0, dv > 0)
    return np.where(low, w, 0) * (1 - smooth(0.0, 0.42, loft))


def face_shapes(p, lip, loft, ball_z):
    """ARKit name -> offsets. `ball_z(side, x, y)` is the front of an eyeball at a point."""
    x, y, z = p.T
    n = len(p)
    u = (x - MOUTH[0]) / HALF
    dv = (y - seam_y(x)) / HALF
    au = np.abs(u)
    front = 1 - smooth(0, 0.25, loft)
    low = np.where(lip != 0, lip > 0, dv > 0)
    up = ~low
    lips = np.where(au < 1, np.maximum(0, 1 - u**2) ** 0.55, 0)
    near = (1 - smooth(0.9, 2.0, au)) * (1 - smooth(0.3, 1.0, -dv)) * (1 - smooth(0.6, 1.6, dv)) * front
    edge_up = np.where(up, lips * (1 - smooth(0.0, 0.62, -dv)), 0)
    edge_low = np.where(low, lips * (1 - smooth(0.0, 0.75, dv)), 0)
    out = {}

    def add(name, dx=0, dy=0, dz=0):
        out[name] = np.stack([np.broadcast_to(np.asarray(v, float), n) for v in (dx, dy, dz)], 1).copy()

    def spot(cx, cy, rx, ry):
        return np.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2)) * front

    jw = jaw_weight(p, lip, loft)
    jaw = (turn_x(p, JAW_HINGE, JAW_ANGLE) - p) * jw[:, None]
    out["jawOpen"] = jaw + np.stack([0 * x, -2.5 * edge_up, 0 * x], 1)
    # With the jaw open by the same amount, this brings the lips back together.
    out["mouthClose"] = -out["jawOpen"] * np.where(low, 1 - smooth(0.25, 1.1, dv), 1)[:, None]
    chin = jw + np.where(up, 0, 0)
    add("jawForward", dz=-7 * chin)
    add("jawLeft", dx=8 * chin)
    add("jawRight", dx=-8 * chin)

    narrow = -(x - MOUTH[0]) * near
    # The seam of the resting mouth curves up to its corners; round lips have them level with the middle.
    level = (seam_y(MOUTH[0]) - seam_y(x)) * near
    rel = y - seam_y(x)
    # The red of a lip and the skin beside it: 1 on the lip, 0 where the face stays still.
    red_up = np.where(up, near * (1 - smooth(12, 34, -rel)), 0)
    red_low = np.where(low, near * (1 - smooth(16, 44, rel)), 0)
    add("mouthPucker", dx=0.52 * narrow, dy=0.9 * level - 2.0 * edge_up + 2.5 * edge_low, dz=-13 * near * (1 - 0.6 * np.minimum(1, au)))
    add("mouthFunnel", dx=0.34 * narrow, dy=0.6 * level - 4.0 * edge_up + 9.0 * edge_low, dz=-9 * near * (1 - 0.5 * np.minimum(1, au)))
    add("mouthLeft", dx=14 * near)
    add("mouthRight", dx=-14 * near)
    # The lower lip goes in under the upper teeth, so most of its red is gone (the letter F).
    add("mouthRollLower", dy=-0.62 * rel * red_low - 2.0 * edge_low, dz=6 * red_low * lips)
    add("mouthRollUpper", dy=2.0 * edge_up * (1 - smooth(0, 0.3, -dv)), dz=4 * edge_up * (1 - smooth(0.05, 0.35, -dv)))
    add("mouthShrugLower", dy=-5 * np.where(low, near * (1 - smooth(0.9, 1.5, au)), 0) * smooth(0.0, 0.5, dv), dz=-3 * edge_low)
    add("mouthShrugUpper", dy=-3 * edge_up, dz=-3 * edge_up)

    for side, s in (("Left", 1), ("Right", -1)):
        half = smooth(-0.35, 0.35, s * u)
        corner = spot(MOUTH[0] + s * HALF, 271, 24, 20)
        cheek = spot(CX + s * 66, 228, 26, 22)
        add(f"mouthSmile{side}", dx=s * 12 * corner, dy=-15 * corner - 7 * cheek, dz=7 * corner - 5 * cheek)
        add(f"mouthFrown{side}", dx=s * 1.5 * corner, dy=19 * corner, dz=2.5 * corner)
        add(f"mouthDimple{side}", dx=s * 4 * corner, dy=-1 * corner, dz=5 * corner)
        add(f"mouthStretch{side}", dx=s * 9 * corner, dy=2.5 * corner, dz=3 * corner)
        # Pressed lips are thin: their red goes in, and the skin above and below comes nearer (B, M, P).
        add(f"mouthPress{side}", dy=-0.55 * rel * (red_up + red_low) * half, dz=(3.0 * red_up + 3.5 * red_low) * lips * half)
        add(f"mouthLowerDown{side}", dy=8 * edge_low * half, dz=1.0 * edge_low * half)
        add(f"mouthUpperUp{side}", dy=-6.5 * edge_up * half, dz=0.5 * edge_up * half)
        add(f"cheekSquint{side}", dy=-7 * spot(CX + s * 52, 212, 26, 14), dz=-4 * spot(CX + s * 52, 212, 26, 14))
        add(f"noseSneer{side}", dy=-4 * spot(CX + s * 17, 240, 13, 20), dz=-1 * spot(CX + s * 17, 240, 13, 16))
        brow = lambda c, rx: spot(CX + s * c, 150, rx, 17)
        add(f"browDown{side}", dx=-s * 4 * brow(30, 26), dy=15 * brow(26, 30) + 3 * brow(60, 22), dz=-2 * brow(30, 30))
        add(f"browOuterUp{side}", dy=-17 * brow(62, 28), dz=0.5 * brow(66, 24))
    out["browInnerUp"] = np.stack([0 * x, -16 * np.minimum(1, spot(CX - 20, 152, 24, 18) + spot(CX + 20, 152, 24, 18)), 0 * x], 1)
    puff = spot(CX - 60, 268, 28, 30) + spot(CX + 60, 268, 28, 30)
    add("cheekPuff", dx=8 * np.sign(x - CX) * puff, dz=-7 * puff)

    for side, (upper, lower), cx in (("Right", EYE_R, 454.0), ("Left", EYE_L, 552.5)):
        U, L = np.array(upper), np.array(lower)
        inside = smooth(U[0, 0] - 2, U[0, 0] + 3, x) * (1 - smooth(U[-1, 0] - 3, U[-1, 0] + 2, x))
        yu = np.interp(x, U[:, 0], U[:, 1])
        yl = np.interp(x, L[:, 0], L[:, 1])
        mid = (yu + yl) / 2
        lid_up = np.where(y <= mid, inside * (1 - smooth(2, 15, yu - y)), 0) * front
        lid_low = np.where(y > mid, inside * (1 - smooth(1, 12, y - yl)), 0) * front
        gap = yl - yu

        def shut(du, dl):
            """Moves the lids by a share of the opening, riding on the eyeball."""
            dy = lid_up * du * gap - lid_low * dl * gap
            w = np.maximum(lid_up, lid_low)
            before = ball_z(side, x, y)
            after = ball_z(side, x, y + dy)
            return np.stack([0 * x, dy, np.where(w > 0, w * (after - before), 0) - 1.2 * lid_up * abs(du)], 1)

        out[f"eyeBlink{side}"] = shut(0.93, 0.05)
        out[f"eyeSquint{side}"] = shut(0.26, 0.30) + out[f"cheekSquint{side}"] * 0.4
        out[f"eyeWide{side}"] = shut(-0.27, -0.10)
        out[f"eyeLookDown{side}"] = shut(0.24, -0.08)
        out[f"eyeLookUp{side}"] = shut(-0.12, 0.04)
    return out


# ------------------------------------------------------------------ pictures


def clean_lids(rgb):
    """A shut lid is the few pixels above the open eye, drawn out over the whole ball. Its pale rim and
    ragged lashes would become streaks, so the rim takes the lid's own skin and the lashes one even line."""
    y, x = np.mgrid[: rgb.shape[0], : rgb.shape[1]].astype(float)
    for U, L in (EYE_R, EYE_L):
        U, L = np.array(U), np.array(L)
        cols = np.arange(int(U[0, 0]) - 3, int(U[-1, 0]) + 4)
        edge = ndimage.gaussian_filter1d(np.interp(cols, U[:, 0], U[:, 1]), 1.5)
        low = ndimage.gaussian_filter1d(np.interp(cols, L[:, 0], L[:, 1]), 1.5)
        above = np.stack([rgb[np.round(edge - 9 + k).astype(int), cols] for k in range(3)]).mean(0)
        lid = ndimage.gaussian_filter1d(above, 5, axis=0) * 1.04
        part = np.s_[int(edge.min()) - 8 : int(low.max()) + 5, cols[0] : cols[-1] + 1]
        dy = y[part] - edge
        ends = smooth(U[0, 0] - 3, U[0, 0] + 5, x[part]) * (1 - smooth(U[-1, 0] - 5, U[-1, 0] + 3, x[part]))
        over = dy < (low - edge) / 2
        rim = np.where(over, smooth(-5.5, -3.5, dy) * ends, 0)[..., None]
        lash = np.where(over, smooth(-1.3, -0.3, dy) * ends, 0)[..., None]
        below = np.where(over, 0, (1 - smooth(1.0, 2.5, y[part] - low)) * ends)[..., None]
        under = ndimage.gaussian_filter1d(rgb[np.round(low + 4).astype(int), cols], 4, axis=0)
        out = rgb[part] * (1 - rim) + lid * rim
        out = out * (1 - lash) + np.array([52, 30, 22.0]) * lash
        rgb[part] = out * (1 - below) + under * below


def clean_lip(rgb):
    """The lower lip's red without the beard's hairs at its corners: an open mouth draws them out into spots."""
    X = np.array(SEAM)[:, 0]
    cols = np.arange(int(X.min()) + 2, int(X.max()) - 1)
    top = np.interp(cols, *np.array(SEAM).T)
    low = np.interp(cols, *np.array(LIP_BOTTOM).T)
    y = np.arange(rgb.shape[0])[:, None]
    v = np.linspace(0.15, 0.85, 12)
    # The lip's colour from its edge to its lower side, taken from the middle and carried out to the corners.
    rows = top + (low - top) * v[:, None]
    lip = ndimage.map_coordinates(rgb[..., 0], [rows, np.broadcast_to(cols, rows.shape)], order=1)
    lips = np.stack([lip] + [ndimage.map_coordinates(rgb[..., k], [rows, np.broadcast_to(cols, rows.shape)], order=1) for k in (1, 2)], -1)
    side = np.abs(cols - MOUTH[0]) / HALF
    middle = lips[:, side < 0.45].mean(1)
    at = np.clip((y - top) / np.maximum(low - top, 1), 0, 1)
    clean = np.stack([np.interp(at, v, middle[:, k]) for k in range(3)], -1) * (1 - 0.38 * smooth(0.55, 1.0, side))[None, :, None]
    inside = smooth(-1.3, -0.3, y - top) * (1 - smooth(0.3, 2.5, y - low)) * smooth(0.4, 0.65, side)
    part = rgb[:, cols]
    rgb[:, cols] = part + (clean - part) * inside[..., None]


def picture():
    im = Image.open(PICTURES / "studio-cartoon.webp").convert("RGBA")
    a = np.asarray(im).astype(float)
    # The inside of the eyes becomes skin: the eyeballs are their own meshes.
    rgb = a[..., :3].copy()
    mask = Image.new("L", im.size, 0)
    draw = ImageDraw.Draw(mask)
    for U, L in (EYE_R, EYE_L):
        c = np.array(U + L[::-1])
        m = c.mean(0)
        draw.polygon([tuple(m + (q - m) * 0.985) for q in c], fill=255)
    hole = np.asarray(mask) > 0
    skin = np.array([188, 128, 92.0])
    for (U, L) in (EYE_R, EYE_L):
        U = np.array(U)
        for x in range(int(U[0, 0]) - 1, int(U[-1, 0]) + 2):
            rows = np.flatnonzero(hole[:, x])
            if len(rows):
                rgb[rows, x] = skin
    clean_lids(rgb)
    clean_lip(rgb)
    return rgb, a[..., 3] / 255


def sphere_uv(p):
    """Where a point lies on the head's round texture. Seen from the skull's middle, every point is unique."""
    d = p - SKULL
    r = np.linalg.norm(d, axis=-1)
    lon = np.arctan2(d[..., 0], -d[..., 2])
    lat = np.arcsin(np.clip(d[..., 1] / r, -1, 1))
    return np.stack([lon / (2 * np.pi) + 0.5, lat / np.pi + 0.5], -1)


def bake(p, nrm, tri, uv, width=2048, height=1024):
    """Paints the head's texture: the picture where the head faces the viewer, carried on around the sides."""
    rgb, _ = picture()
    pos = np.zeros((height, width, 3))
    face = np.full((height, width), -1.0)
    T = uv[tri] * [width, height]
    for t, (a, b, c) in zip(tri, T):
        lo = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1
        hi = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
        if hi[0] - lo[0] > width // 4:
            continue
        gx, gy = np.meshgrid(np.arange(max(lo[0], 0), min(hi[0], width)), np.arange(max(lo[1], 0), min(hi[1], height)))
        if gx.size == 0:
            continue
        q = np.stack([gx + 0.5, gy + 0.5], -1)
        den = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(den) < 1e-9:
            continue
        wb = ((q[..., 0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (q[..., 1] - a[1])) / den
        wc = ((b[0] - a[0]) * (q[..., 1] - a[1]) - (q[..., 0] - a[0]) * (b[1] - a[1])) / den
        wa = 1 - wb - wc
        depth = -(wa * p[t[0], 2] + wb * p[t[1], 2] + wc * p[t[2], 2]) + 1000
        ok = (wa > -0.02) & (wb > -0.02) & (wc > -0.02) & (depth > face[gy, gx])
        w = np.stack([wa, wb, wc], -1)[ok]
        pos[gy[ok], gx[ok]] = w @ p[t]
        face[gy[ok], gx[ok]] = depth[ok]
    hit = face >= 0
    idx = ndimage.distance_transform_edt(~hit, return_distances=False, return_indices=True)
    pos = pos[idx[0], idx[1]]
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    # The face's edges on each row, a little inside the outline, so the sides carry on its edge colors.
    left = np.interp(y, [60, 130, 165, 250, 285, 310, 330, 345, 352], [420, 418, 408, 408, 418, 434, 452, 478, 498])
    right = np.interp(y, [60, 130, 165, 250, 285, 310, 330, 345, 352], [586, 588, 600, 598, 588, 572, 552, 528, 508])
    past = np.maximum(smooth(-11, 7, left - x), smooth(-11, 7, x - right))
    out = np.stack([ndimage.map_coordinates(rgb[..., k], [np.clip(y, 64, 350), np.clip(x, left, right)], order=1) for k in range(3)], -1)
    # A turned head shows its side, so the side is painted, not stretched: each row carries on the
    # colour just inside the edge, evened out up and down, and settles into skin above and beard below.
    rows = np.arange(rgb.shape[0])
    edge_l = np.interp(rows, [60, 130, 165, 250, 285, 310, 330, 345, 352], [420, 418, 408, 408, 418, 434, 452, 478, 498])
    edge_r = np.interp(rows, [60, 130, 165, 250, 285, 310, 330, 345, 352], [586, 588, 600, 598, 588, 572, 552, 528, 508])
    clear = np.r_[64:118, 205:351]  # without the brow and the corner of the eye

    def tone(edge, way):
        inside = np.mean([[rgb[r, int(edge[r] + way * k)] for r in clear] for k in range(14, 28)], 0)
        return ndimage.gaussian_filter1d(np.stack([np.interp(rows, clear, inside[:, k]) for k in range(3)], -1), 7, axis=0)

    tones = tone(edge_l, 1), tone(edge_r, -1)
    at = np.clip(y, 64, 350)
    side = np.where((x < CX)[..., None], np.stack([np.interp(at, rows, tones[0][:, k]) for k in range(3)], -1), np.stack([np.interp(at, rows, tones[1][:, k]) for k in range(3)], -1))
    away = np.maximum(left - x, x - right)
    # The beard's upper edge climbs from the cheek to the sideburn in front of the ear.
    rng = np.random.default_rng(3)
    grain = lambda s: (lambda g: g / g.std())(ndimage.gaussian_filter(rng.normal(size=x.shape), s))
    top = 262 - 75 * smooth(20, 74, z) + 2.5 * grain((3, 3))
    hairy = smooth(-14, 16, y - top)[..., None]
    settled = np.array([192, 133, 98.0]) * (1 - hairy) + np.array([74, 51, 41.0]) * hairy
    side += (settled - side) * smooth(-4, 16, away)[..., None]
    side *= 1 + (0.05 * hairy + 0.008) * grain((3, 0.9))[..., None]
    out = out * (1 - past[..., None]) + side * past[..., None]
    skin = np.array([196, 138, 102.0])
    beard = np.array([66, 46, 38.0])
    # Behind the ear and on the neck side the beard ends; the scalp under the hair is dark.
    burns = smooth(66, 80, z) * smooth(120, 150, y) * (1 - smooth(300, 340, y))
    out = out * (1 - burns[..., None]) + np.array([58, 41, 34.0]) * burns[..., None]
    behind = smooth(98, 116, z) * smooth(170, 200, y)
    out = out * (1 - behind[..., None]) + skin * behind[..., None]
    under = smooth(352, 362, y) * (1 - smooth(20, 70, z))
    out = out * (1 - under[..., None]) + beard * under[..., None]
    scalp = np.maximum(1 - smooth(56, 64, y), smooth(100, 140, z) * (1 - smooth(205, 258, y)))
    out = out * (1 - scalp[..., None]) + np.array([48, 34, 28.0]) * scalp[..., None]
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.4))
