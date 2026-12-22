"""A small software renderer, so making training pictures needs no GPU, Blender or OpenGL."""

from __future__ import annotations

import numba as nb
import numpy as np


@nb.njit(cache=True, fastmath=True)
def vertex_normals(v, tri):
    n = np.zeros_like(v)
    for t in range(len(tri)):
        a, b, c = tri[t]
        ux, uy, uz = v[b, 0] - v[a, 0], v[b, 1] - v[a, 1], v[b, 2] - v[a, 2]
        wx, wy, wz = v[c, 0] - v[a, 0], v[c, 1] - v[a, 1], v[c, 2] - v[a, 2]
        x, y, z = uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx
        for i in (a, b, c):
            n[i, 0] += x
            n[i, 1] += y
            n[i, 2] += z
    for i in range(len(n)):
        length = np.sqrt(n[i, 0] ** 2 + n[i, 1] ** 2 + n[i, 2] ** 2) + 1e-12
        n[i] /= length
    return n


@nb.njit(cache=True, fastmath=True)
def rasterize(xy, depth, color, tri, img, zbuf):
    """Draws triangles with colours given at their corners. Smaller depth is nearer the camera."""
    h, w = zbuf.shape
    for t in range(len(tri)):
        a, b, c = tri[t]
        x0, y0, x1, y1, x2, y2 = xy[a, 0], xy[a, 1], xy[b, 0], xy[b, 1], xy[c, 0], xy[c, 1]
        area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if area >= -1e-9:  # facing away (y points down in the picture)
            continue
        lo_x, hi_x = max(int(np.floor(min(x0, x1, x2))), 0), min(int(np.ceil(max(x0, x1, x2))), w - 1)
        lo_y, hi_y = max(int(np.floor(min(y0, y1, y2))), 0), min(int(np.ceil(max(y0, y1, y2))), h - 1)
        inv = 1.0 / area
        for y in range(lo_y, hi_y + 1):
            for x in range(lo_x, hi_x + 1):
                px, py = x + 0.5, y + 0.5
                wa = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) * inv
                wb = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) * inv
                wc = 1.0 - wa - wb
                if wa < 0 or wb < 0 or wc < 0:
                    continue
                z = wa * depth[a] + wb * depth[b] + wc * depth[c]
                if z < zbuf[y, x]:
                    zbuf[y, x] = z
                    for k in range(3):
                        img[y, x, k] = wa * color[a, k] + wb * color[b, k] + wc * color[c, k]


def shade(normals, albedo, gloss, light_dirs, light_rgb, ambient_up, ambient_down):
    """Diffuse light from a few directions, a soft sky and ground, and a highlight."""
    up = normals[:, 1:2] * 0.5 + 0.5
    lit = ambient_up * up + ambient_down * (1 - up)
    spec = np.zeros_like(lit)
    for d, rgb in zip(light_dirs, light_rgb):
        lit = lit + np.maximum(normals @ d, 0)[:, None] * rgb
        half = d + np.array([0, 0, 1], np.float32)
        half /= np.linalg.norm(half)
        spec += (np.maximum(normals @ half, 0) ** 24)[:, None] * rgb
    return albedo * lit + spec * gloss[:, None]
