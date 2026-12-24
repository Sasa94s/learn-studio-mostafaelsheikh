#!/usr/bin/env python3
"""Builds the Cartoon avatar's rigged 3D model from its own kit picture. See docs/Character-Model.md.

    pip install numpy scipy scikit-image pillow
    python3 scripts/character/build.py

Writes frontend/public/brand-kit/derived/models/studio-cartoon.glb. No ready-made character is
used: the face comes from the picture, and the rest is made here.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.spatial import cKDTree

import body
import head as H
from glb import Glb

OUT = H.HERE.parent.parent / "frontend/public/brand-kit/derived/models/studio-cartoon.glb"
smooth = H.smooth
lin = lambda rgb: tuple(np.where((c := np.array(rgb) / 255) <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4))
SKIN = (203, 146, 110)
CLOTH = (66, 68, 72)


def grid(rows, cols, wrap=True):
    t = []
    for i in range(rows - 1):
        for j in range(cols if wrap else cols - 1):
            a, b = i * cols + j, i * cols + (j + 1) % cols
            t += [[a, a + cols, b], [b, a + cols, b + cols]]
    return np.array(t)


def outward(p, tri, centre):
    n = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]])
    return tri if ((p[tri].mean(1) - centre) * n).sum() > 0 else tri[:, ::-1]


def morphs(p, tri, shapes):
    """Position and normal offsets in metres, for the shapes that move this mesh."""
    base = H.normals(p, tri)
    out = {}
    for name, d in shapes.items():
        if np.abs(d).max() < 1e-6:
            continue
        moved = H.dir_to_model(H.normals(p + d, tri) - base) / H.SCALE
        small = np.abs(d).max(1) < 0.12
        moved[small] = 0
        offs = H.dir_to_model(d)
        offs[small] = 0
        out[name] = (offs, moved)
    return out


def open_edge(tri, start):
    """The loop of points around a hole, in order, from any of the points in `start`."""
    after = {}
    count = {}
    for a, b, c in tri:
        for i, j in ((a, b), (b, c), (c, a)):
            count[frozenset((i, j))] = count.get(frozenset((i, j)), 0) + 1
            after.setdefault(i, []).append(j)
    after = {i: [j for j in js if count[frozenset((i, j))] == 1] for i, js in after.items()}
    first = next(i for i in sorted(start) if after[i])
    loop = [first]
    while (n := after[loop[-1]][0]) != first:
        loop.append(n)
    return np.array(loop)


class Character:
    def __init__(self):
        self.g = Glb("Learn Studio scripts/character")
        self.g.skeleton(body.bones())

    def px_mesh(self, name, p, tri, weights, mat, shapes=None, uv=None, color=None):
        """Adds a mesh given in the picture's pixels."""
        n = H.normals(p, tri)
        nm = H.dir_to_model(n)
        nm /= np.maximum(np.linalg.norm(nm, axis=1, keepdims=True), 1e-9)
        self.g.mesh(name, H.to_model(p), nm, tri, weights, mat, uv=uv, color=color, morphs=morphs(p, tri, shapes) if shapes else None)

    # -------------------------------------------------------------- head

    def face(self):
        cage = H.Cage()
        cage.build()
        M1, t1 = H.loop_matrix(len(cage.p), cage.tri)
        M2, t2 = H.loop_matrix(M1.shape[0], t1)
        M = M2 @ M1
        n = len(cage.p)
        # Subdivision pulls corners in: push the cage out until the result passes through the measured points.
        q = cage.p.copy()
        keep = cage.rim < 0
        for _ in range(12):
            q[keep] += (cage.p - (M @ q)[:n])[keep] * 0.9
        self.eyes = {}
        for side, ring, cx in (("Right", H.UPPER_LID_R + H.LOWER_LID_R, 454.0), ("Left", H.UPPER_LID_L + H.LOWER_LID_L, 552.5)):
            r = 29.5
            c = np.array([cx, 180.0])
            near = np.hypot(*(cage.p[:468, :2] - c).T) < r - 0.5
            lid = np.r_[cage.p[ring], cage.p[:468][near]]
            cz = max(v[2] + 0.8 + np.sqrt(max(0, r * r - ((v[:2] - c) ** 2).sum())) for v in lid)
            self.eyes[side] = (np.array([*c, cz]), r)

        def ball_z(side, x, y):
            c, r = self.eyes[side]
            return c[2] - np.sqrt(np.maximum(25, r * r - (x - c[0]) ** 2 - (y - c[1]) ** 2))

        self.lip_z = lambda x: np.interp(x, cage.p[H.LIP_UP_IN][:, 0], cage.p[H.LIP_UP_IN][:, 2])
        shapes = H.face_shapes(cage.p, cage.lip, cage.loft, ball_z)
        p = M @ q
        tri = t2
        shapes = {k: M @ d for k, d in shapes.items()}
        shade = np.ones((n, 3))
        for i, c in cage.shade.items():
            shade[i] = c
        shade = M @ shade
        skin = (M @ (cage.rim >= 0).astype(float)) < 1e-6
        self.skin = np.flatnonzero(skin & (np.abs(p[:, 0] - H.MOUTH[0]) < 90) & (np.abs(p[:, 1] - H.MOUTH[1]) < 60) & (p[:, 2] < cage.p[H.LIP_UP_IN][:, 2].max() + 60))
        self.face_moves = {k: shapes[k][self.skin] for k in ("mouthPucker", "mouthFunnel")}
        self.mouth_edge = open_edge(tri, {*cage.mouth_ring})
        self.mouth_edge_shapes = {k: d[self.mouth_edge] for k, d in shapes.items()}
        nrm = H.normals(p, tri)
        flat = q.copy()
        flat[~keep] = q[cage.rim[~keep]]  # a rim takes its color from the edge it follows
        uv = H.sphere_uv(M @ flat)
        texture = H.bake(p, nrm, tri, uv)
        self.texture = texture
        # Triangles that cross the back seam get their own points on the far side of the texture.
        cross = np.ptp(uv[tri][..., 0], axis=1) > 0.5
        extra = {}
        tri = tri.copy()
        for t in np.flatnonzero(cross):
            for k in range(3):
                v = tri[t, k]
                if uv[v, 0] < 0.5:
                    tri[t, k] = extra.setdefault(v, len(p) + len(extra))
        src = np.r_[np.arange(len(p)), np.array(list(extra), int)]
        uv = uv[src]
        uv[len(p):, 0] += 1
        self.surface, self.surface_tri = p, t2
        pos, nm = H.to_model(p), H.dir_to_model(nrm)
        nm /= np.linalg.norm(nm, axis=1, keepdims=True)
        mo = {k: (a[src], b[src]) for k, (a, b) in morphs(p, t2, shapes).items()}
        mat = self.g.material("face", texture, rough=0.75)
        self.g.mesh("Head", pos[src], nm[src], tri, {"Head": 1.0}, mat, uv=uv, color=shade[src], morphs=mo)

    def eyeballs(self):
        im = Image.new("RGB", (512, 512), (236, 232, 229))
        d = ImageDraw.Draw(im)
        disc = lambda r, c, dx=0, dy=0: d.ellipse([256 + dx - r, 256 + dy - r, 256 + dx + r, 256 + dy + r], fill=c)
        k = 256 / 29.5
        disc(14.2 * k, (38, 20, 16))
        disc(13.2 * k, (92, 50, 36))
        disc(10.2 * k, (112, 63, 45))
        disc(7.6 * k, (24, 14, 12))
        im = im.filter(ImageFilter.GaussianBlur(3))
        d = ImageDraw.Draw(im)
        disc(2.6 * k, (255, 255, 255), 5.0 * k, -5.0 * k)
        mat = self.g.material("eyes", im.filter(ImageFilter.GaussianBlur(1)), rough=0.25)
        R, C = 28, 40
        th, ph = np.meshgrid(np.linspace(0, np.pi * 0.62, R), np.linspace(0, 2 * np.pi, C, endpoint=False), indexing="ij")
        unit = np.stack([np.sin(th) * np.cos(ph), np.sin(th) * np.sin(ph), -np.cos(th)], -1).reshape(-1, 3)
        for side, (c, r) in self.eyes.items():
            p = c + unit * r
            tri = outward(p, grid(R, C), c)
            reach = np.where(unit[:, 2] < 0, 1, 1 / np.maximum(np.hypot(unit[:, 0], unit[:, 1]), 1e-6))
            uv = 0.5 + unit[:, :2] * reach[:, None] * 0.499

            def look(yaw, pitch):
                q = unit.copy()
                q = np.stack([q[:, 0] * np.cos(yaw) - q[:, 2] * np.sin(yaw), q[:, 1], q[:, 0] * np.sin(yaw) + q[:, 2] * np.cos(yaw)], 1)
                q = np.stack([q[:, 0], q[:, 1] * np.cos(pitch) - q[:, 2] * np.sin(pitch), q[:, 1] * np.sin(pitch) + q[:, 2] * np.cos(pitch)], 1)
                return (q - unit) * r

            left = 1 if side == "Left" else -1  # the person's left is +x
            a = 0.42
            shapes = {f"eyeLookOut{side}": look(left * a, 0), f"eyeLookIn{side}": look(-left * a, 0), f"eyeLookUp{side}": look(0, -0.3), f"eyeLookDown{side}": look(0, 0.36)}
            self.px_mesh(f"Eye{side}", p, tri, {"Head": 1.0}, mat, shapes, uv=uv)

    def mouth(self):
        def jaw_shapes(p, w):
            w = np.broadcast_to(w, len(p))[:, None]
            o = np.ones((len(p), 1))
            return {
                "jawOpen": (H.turn_x(p, H.JAW_HINGE, H.JAW_ANGLE) - p) * w,
                "jawForward": o * [0, 0, -7] * w, "jawLeft": o * [8, 0, 0] * w, "jawRight": o * [-8, 0, 0] * w,
            }

        flat = self.g.material("mouth", rough=0.55)
        # The dark inside: a bag that hangs on the edge behind the lips and moves with it, so no
        # smile or grin can open a gap beside it.  (metal: it reflects no grey light, so it stays dark)
        z0 = self.lip_z(505)
        edge = self.surface[self.mouth_edge]
        turn = np.arctan2(*(edge[:, :2] - [505, H.seam_y(505) - 3]).T[::-1])
        below = self.mouth_edge_shapes["jawOpen"][:, 1] > 0
        turn = np.where(below, np.abs(turn), -np.abs(turn))
        R, C = 14, len(edge)
        t = np.linspace(0, 1, R)[:, None]
        full = lambda v: np.sign(v) * np.abs(v) ** 0.55  # room for the back teeth in its corners
        wide = np.sin(np.pi * (0.5 + 0.5 * np.maximum(0, (t - 0.45) / 0.55)))
        bag = np.stack([505 + 44 * wide * full(np.cos(turn)), 277 + 27 * wide * full(np.sin(turn)), z0 + 12 + 22 * np.cos(turn) ** 2 + 44 * t], -1)
        # It opens out right behind the lips: a wall there would cut the teeth off when the face is turned.
        leave = smooth(0, 0.16, t)[..., None]
        p = (edge * (1 - leave) + bag * leave).reshape(-1, 3)
        inner = jaw_shapes(p, smooth(272, 288, p[:, 1]) * np.repeat(1 - 0.7 * smooth(0.4, 0.9, t[:, 0]), C))  # the back stays clear of the neck
        still = np.zeros_like(p)
        shapes = {}
        for k, d in self.mouth_edge_shapes.items():
            if np.abs(d).max() > 0.05:
                shapes[k] = (d * (1 - leave)).reshape(-1, 3) + inner.get(k, still) * np.tile(leave, (1, C, 1)).reshape(-1, 1)
        depth = np.repeat(smooth(0, 0.25, t[:, 0]), C)[:, None]
        dark = np.array(lin((84, 30, 32)))[None] * (1 - depth) + np.array(lin((74, 26, 28)))[None] * 0.8 * depth
        self.px_mesh("MouthInside", p, grid(R, C), {"Head": 1.0}, self.g.material("mouth-inside", rough=1.0, metal=1.0, double=True), shapes, color=dark)

        def teeth(name, gum, y0, y1, w, width):
            """A row along the jaw's arch, back to the molars. `gum` to `y0` is gum, `y0` to `y1` is teeth."""
            U, D = 97, 2
            rows = [gum, y0, y0, *np.linspace(y0, y1, 5)[1:]]
            V = len(rows)
            u = np.linspace(-1, 1, U)
            tooth = np.abs(np.cos(u * 6 * np.pi)) ** 0.3
            pts, col = [], []
            for layer in range(D):
                for n, row in enumerate(rows):
                    v = np.clip((row - y0) / (y1 - y0), 0, 1)
                    x = 505 + width * np.sin(u * 1.35) / np.sin(1.35)
                    # Close behind the lips all along: a wider gap at the sides is a hole when the face is turned.
                    z = z0 + 10.5 + 0.8 * (self.lip_z(x) - z0) + 14 * smooth(0.75, 1, np.abs(u)) + layer * 6 + 0.9 * (1 - tooth) - (0.6 if n < 2 else 0)
                    end = 1 if y1 > y0 else -1
                    y = row - (y1 - y0) * v * 0.10 * (1 - tooth) - end * 3.5 * np.abs(u) ** 2 * v
                    # The jaw turns about its hinge, so its back teeth stay high: they are low, and dark at both ends.
                    y = y + (9 * smooth(0.4, 0.85, np.abs(u)) * np.ones(U) if name == "TeethLower" else 0)
                    pts.append(np.stack([x, y, z], 1))
                    shade = (0.86 + 0.14 * tooth) * (1 - 0.75 * np.abs(u) ** 2.5)
                    col.append(np.array(lin((176, 88, 84) if n < 2 else (240, 233, 224)))[None] * shade[:, None])
            p = np.concatenate(pts)
            front, back = grid(V, U, wrap=False), grid(V, U, wrap=False) + V * U
            e = [(V - 1) * U + i for i in range(U)]
            edge = [[e[i], e[i] + V * U, e[i + 1]] for i in range(U - 1)] + [[e[i + 1], e[i] + V * U, e[i + 1] + V * U] for i in range(U - 1)]
            tri = np.concatenate([front, back[:, ::-1], np.array(edge)])
            if y1 < y0:
                tri = tri[:, ::-1]  # the lower row is built upside down; its outside still faces out
            shapes = jaw_shapes(p, w)
            # Round lips hide the upper teeth: they go up behind the lip, as in a real "oo". The row keeps
            # nearly its width, so a turned face never shows where it ends, and stays behind the skin.
            for shape, side, back, up, low in (("mouthPucker", 0.10, -7, -5.5, 4.0), ("mouthFunnel", 0.10, -5, -15.0, 5.0)):
                down = up if name == "TeethUpper" else low
                move = np.stack([-side * (p[:, 0] - 505), np.full(len(p), down), np.full(len(p), float(back))], 1)
                skin = self.surface[self.skin] + self.face_moves[shape]
                near = cKDTree(skin[:, :2]).query((p + move)[:, :2], k=6)[1]
                wall = skin[near, 2].max(1) + 5
                layer = np.repeat([0, 6], len(p) // 2)
                move[:, 2] = np.maximum(move[:, 2], wall + layer - p[:, 2])
                shapes[shape] = move
            self.px_mesh(name, p, tri, {"Head": 1.0}, flat, shapes, color=np.concatenate(col))

        teeth("TeethUpper", 254, 264, 280.5, 0.0, 38)
        teeth("TeethLower", 299, 292, 281.5, 1.0, 35)

        R, C = 18, 24
        th, ph = np.meshgrid(np.linspace(0, np.pi, R), np.linspace(0, 2 * np.pi, C, endpoint=False), indexing="ij")
        p = np.stack([505 + 21 * np.sin(th) * np.cos(ph), 290 + 4.5 * np.sin(th) * np.sin(ph) - 2 * np.sin(th) * np.abs(np.cos(ph)), z0 + 44 - 24 * np.cos(th)], -1).reshape(-1, 3)
        tri = outward(p, grid(R, C), p.mean(0))
        s = jaw_shapes(p, 1.0)
        tip = smooth(z0 + 62, z0 + 18, p[:, 2])
        # Not an ARKit name: the tip against the upper teeth, for L, N, T and D.
        s["tongueUp"] = np.stack([0 * tip, -14 * tip, -4 * tip], 1)
        s["mouthPucker"] = np.stack([-0.4 * (p[:, 0] - 505), 0 * tip + 3, 0 * tip + 8], 1)
        s["mouthFunnel"] = np.stack([0 * tip, 0 * tip + 6, 0 * tip + 10], 1)  # low and back, so an "o" is dark inside
        s["tongueOut"] = np.stack([0 * tip, -10 * tip, -30 * tip], 1)
        self.px_mesh("Tongue", p, tri, {"Head": 1.0}, flat, s, color=np.tile(lin((186, 92, 90)), (len(p), 1)))

    def hair(self):
        rng = np.random.default_rng(7)
        d = self.surface - H.SKULL
        r = np.linalg.norm(d, axis=1)
        tree = cKDTree(d / r[:, None])

        def head_r(e):
            dist, i = tree.query(e, k=6)
            w = 1 / (dist + 0.01)
            return (r[i] * w).sum(-1) / w.sum(-1)

        a, t = np.radians(np.array([(-p, q) for p, q in H.HAIRLINE[:0:-1]] + H.HAIRLINE)).T
        R, C = 56, 220
        phi = np.linspace(-np.pi, np.pi, C, endpoint=False)
        end = np.interp(phi, a, t)
        k = np.linspace(0, 1, R)[:, None]
        theta = 0.02 + (end[None] - 0.02) * k
        ph = np.broadcast_to(phi, theta.shape)
        e = np.stack([np.sin(theta) * np.sin(ph), -np.cos(theta), -np.sin(theta) * np.cos(ph)], -1)
        base = head_r(e.reshape(-1, 3)).reshape(R, C)
        up = np.clip(-e[..., 1], 0, 1)
        fwd = np.clip(-e[..., 2], 0, 1)
        thick = 11 + 13 * up**1.5 + 5 * fwd * up
        side = smooth(1.05, 1.5, np.abs(ph)) * smooth(0.9, 1.4, theta)
        thick = thick * (1 - 0.35 * side)
        edge = cKDTree(e[-1])
        gap = edge.query(e.reshape(-1, 3))[0].reshape(R, C)
        taper = np.sqrt(smooth(0, 0.16, gap))
        curl = 0
        for f, amp in ((9, 2.2), (19, 1.3), (34, 0.8)):
            w = rng.normal(size=(10, 3)) * f
            s0 = rng.uniform(0, 6.28, 10)
            curl = curl + amp * np.sin(e @ w.T + s0).sum(-1) / 3.2
        rr = base + (thick + curl) * taper - 1.5 * (1 - smooth(0, 0.03, gap))
        p = (H.SKULL + e * rr[..., None]).reshape(-1, 3)
        tri = outward(p, grid(R, C), H.SKULL)
        # Strands: thin streaks that run back from the hairline.
        N = 512
        streak = rng.normal(size=(N, N))
        from scipy.ndimage import gaussian_filter

        streak = gaussian_filter(streak, (14, 1.0), mode="wrap")
        wave = gaussian_filter(rng.normal(size=(N, N)), 26, mode="wrap")
        v = np.clip(1 + 0.55 * streak / streak.std() * 0.5 + 0.12 * wave / wave.std(), 0.35, 2)
        tex = Image.fromarray(np.clip(np.array([52, 37, 31.0]) * v[..., None], 0, 255).astype(np.uint8))
        uv = np.stack([(ph / (2 * np.pi) + 0.5) * 3, k * np.ones_like(ph)], -1).reshape(-1, 2)
        # The last column meets the first: 3 repeats line up, so the seam needs its own points.
        first = np.arange(R) * C
        p2 = np.r_[p, p[first]]
        uv = np.r_[uv, uv[first] + [3, 0]]
        tri = tri.copy()
        wrap = np.ptp(uv[tri][..., 0], axis=1) > 1.5
        for q in np.flatnonzero(wrap):
            for j in range(3):
                if tri[q, j] < R * C and tri[q, j] % C == 0:
                    tri[q, j] = R * C + tri[q, j] // C
        n = H.normals(p, outward(p, grid(R, C), H.SKULL))
        nm = H.dir_to_model(np.r_[n, n[first]])
        nm /= np.linalg.norm(nm, axis=1, keepdims=True)
        self.g.mesh("Hair", H.to_model(p2), nm, tri, {"Head": 1.0}, self.g.material("hair", tex, rough=0.8, double=True), uv=uv)

    def ears(self):
        mat = self.g.material("skin", rough=0.75)
        R, C = 22, 40
        rr = np.linspace(0, 1, R)
        ang = np.linspace(0, 2 * np.pi, C, endpoint=False)
        for side, s in (("Left", 1), ("Right", -1)):
            pts, col = [], []
            for face in (1, -1):
                for q in rr:
                    # An egg, wider at the top; q=1 is the outer edge.
                    a = q * (15 + 4.0 * np.maximum(0, -np.sin(ang))) * np.cos(ang)
                    b = q * 43 * np.sin(ang) * 0.5 * 2 * 0.98
                    if face == 1:
                        rim = 5.0 * np.exp(-(((q - 0.88) / 0.10) ** 2)) * (0.45 + 0.55 * smooth(0.9, -0.2, np.sin(ang)))
                        bowl = -7.0 * np.exp(-(((q * 1.0) / 0.52) ** 2)) + 2.2 * np.exp(-(((q - 0.62) / 0.09) ** 2)) * (np.cos(ang) < 0.5)
                        h = 5 + rim + bowl
                    else:
                        h = -4 * (1 - q**2) * np.ones(C)
                    h = h * (1 - smooth(0.93, 1.0, q)) + 2.0 * smooth(0.93, 1.0, q)
                    pts.append(np.stack([a, b, h], 1))
                    shade = 1 - 0.38 * np.exp(-((q / 0.5) ** 2)) * (face == 1)
                    col.append(np.array(lin((204, 134, 101)))[None] * np.repeat(shade, C)[:, None])
            loc = np.concatenate(pts)
            # Local axes: a toward the back, b down, h out of the head and a little forward.
            t = np.radians(52)
            back = np.array([s * np.sin(t), 0, np.cos(t)])
            out = np.array([s * np.cos(t), 0, -np.sin(t)])
            tilt = np.radians(9)
            a = loc[:, 0] * np.cos(tilt) - loc[:, 1] * np.sin(tilt)
            b = loc[:, 0] * np.sin(tilt) + loc[:, 1] * np.cos(tilt)
            p = np.array([H.CX + s * 108, 208, 96.0]) + a[:, None] * back + b[:, None] * [0, 1, 0] + loc[:, 2:3] * out
            tri = np.concatenate([outward(p, grid(R, C), p.mean(0) - out * 30), outward(p, grid(R, C) + R * C, p.mean(0) + out * 30)])
            self.px_mesh(f"Ear{side}", p, tri, {"Head": 1.0}, mat, color=np.concatenate(col))

    # -------------------------------------------------------------- body

    def neck(self):
        R, C = 18, 40
        t = np.linspace(0, 1, R)[:, None]
        a = np.linspace(0, 2 * np.pi, C, endpoint=False)[None]
        y = 1.395 + 0.150 * t
        rx = 0.066 - 0.006 * smooth(0, 0.4, t) + 0.002 * t
        rz = 0.064 - 0.004 * t - 0.034 * smooth(0.45, 1, t)  # the top stays behind the mouth
        p = np.stack([rx * np.sin(a), y * np.ones_like(a), -0.024 + 0.010 * t - 0.026 * smooth(0.45, 1, t) + rz * np.cos(a)], -1).reshape(-1, 3)
        tri = outward(p, grid(R, C), np.array([0, 1.48, -0.02]))
        n = H.normals(p, tri)
        h = smooth(1.45, 1.53, p[:, 1])
        c = smooth(1.45, 1.41, p[:, 1])
        shade = 1 - 0.25 * smooth(1.45, 1.50, p[:, 1])
        col = np.array(lin(SKIN))[None] * shade[:, None]
        self.g.mesh("Neck", p, n, tri, {"Spine2": c, "Neck": (1 - c) * (1 - h), "Head": h}, self.g.material("neck", rough=0.75, double=True), color=col)

    def collar(self):
        R, C = 16, 260
        a = np.linspace(0, 2 * np.pi, C, endpoint=False)
        b = np.linspace(0, 2 * np.pi, R, endpoint=False)
        lift, away = body.neckline(a)
        pts = []
        for t in b:
            rib = 0.0009 * np.sign(np.sin(a * 65)) * (np.cos(t) > -0.6)
            r = 0.0085 + rib
            rad = r * np.cos(t)
            pts.append(np.stack([(away + rad) * np.sin(a), lift + 0.0165 * np.sin(t) - 0.5 * rad, body.NECK_Z + (away + rad) * np.cos(a)], 1))
        p = np.concatenate(pts)
        tri = grid(R + 1, C) % (R * C)
        # Out of the ring's own middle line.
        mid = np.tile(np.stack([away * np.sin(a), lift, body.NECK_Z + away * np.cos(a)], 1), (R, 1))
        n = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]])
        if ((p[tri[:, 0]] - mid[tri[:, 0]]) * n).sum() < 0:
            tri = tri[:, ::-1]
        self.g.mesh("Collar", p, H.normals(p, tri), tri, {"Spine2": 1.0}, self.cloth)

    def clothes(self):
        self.cloth = self.g.material("sweater", color=lin(CLOTH), rough=0.95)
        v, n, t = body.surface(body.sweater, (-0.56, 0.85, -0.17), (0.56, 1.50, 0.17), 0.0075)
        self.g.mesh("Sweater", v, n, t, body.sweater_weights(v), self.cloth)
        v, n, t = body.surface(body.trousers, (-0.22, 0.04, -0.15), (0.22, 1.0, 0.15), 0.009)
        self.g.mesh("Trousers", v, n, t, body.trouser_weights(v), self.g.material("trousers", color=lin((42, 44, 50)), rough=0.95))
        v, n, t = body.surface(body.shoes, (-0.16, -0.01, -0.11), (0.16, 0.16, 0.16), 0.007)
        self.g.mesh("Shoes", v, n, t, body.shoe_weights(v), self.g.material("shoes", color=lin((226, 222, 214)), rough=0.8))

    def hands(self):
        lo = np.minimum(body.WRIST, body.WRIST + body.ARM * 0.21) - 0.11
        hi = np.maximum(body.WRIST, body.WRIST + body.ARM * 0.21) + 0.11
        v, n, t = body.surface(body.hand, lo, hi, 0.0030)
        mat = self.g.material("hands", color=lin((205, 148, 113)), rough=0.75)
        self.g.mesh("HandLeft", v, n, t, body.hand_weights(v, "Left"), mat)
        self.g.mesh("HandRight", v * [-1, 1, 1], n * [-1, 1, 1], t[:, ::-1], body.hand_weights(v, "Right"), mat)

    def build(self, path):
        self.face()
        self.eyeballs()
        self.mouth()
        self.hair()
        self.ears()
        self.neck()
        self.clothes()
        self.collar()
        self.hands()
        path.parent.mkdir(parents=True, exist_ok=True)
        self.g.write(path)


if __name__ == "__main__":
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else OUT
    c = Character()
    c.build(out)
    print(f"{out}: {out.stat().st_size / 1e6:.1f} MB")
