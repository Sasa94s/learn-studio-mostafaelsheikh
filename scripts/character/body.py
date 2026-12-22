"""The character's skeleton, clothes and hands. Metres, Y up, facing +Z, the person's left at +X."""
import numpy as np
from scipy import ndimage
from scipy.interpolate import PchipInterpolator
from skimage import measure

from head import smooth

ARM = np.array([np.sin(np.radians(42)), -np.cos(np.radians(42)), 0.03])
ARM /= np.linalg.norm(ARM)
ARM_IN = np.array([-ARM[1], ARM[0], 0]) / np.hypot(ARM[0], ARM[1])  # up and out from the arm
FRONT = np.cross(ARM, np.cross(np.array([0, 0, 1.0]), ARM))
FRONT /= np.linalg.norm(FRONT)

SHOULDER = np.array([0.152, 1.368, -0.022])
UPPER, FORE = 0.265, 0.245
ELBOW = SHOULDER + ARM * UPPER
WRIST = ELBOW + ARM * FORE

# finger: base (along the arm, toward the front), segment lengths, radius, splay toward the front
FINGERS = {
    "Index": ((0.088, 0.027), (0.036, 0.024, 0.021), 0.0096, 0.09),
    "Middle": ((0.092, 0.008), (0.040, 0.027, 0.022), 0.0099, 0.02),
    "Ring": ((0.088, -0.011), (0.037, 0.025, 0.021), 0.0094, -0.06),
    "Pinky": ((0.080, -0.028), (0.029, 0.019, 0.018), 0.0084, -0.15),
}


def finger_points():
    out = {}
    for name, ((a, f), segs, _, splay) in FINGERS.items():
        d = ARM + FRONT * splay
        d /= np.linalg.norm(d)
        pts = [WRIST + ARM * a + FRONT * f]
        for s in segs:
            pts.append(pts[-1] + d * s)
        out[name] = pts
    palm = -np.cross(FRONT, ARM)
    palm = palm if palm @ np.array([-1, -1, 0]) > 0 else -palm
    d = ARM * 0.62 + FRONT * 0.70 + palm * 0.28
    d /= np.linalg.norm(d)
    d2 = ARM * 0.80 + FRONT * 0.50 + palm * 0.22
    d2 /= np.linalg.norm(d2)
    p = [WRIST + ARM * 0.022 + FRONT * 0.022 + palm * 0.006]
    p.append(p[0] + d * 0.044)
    p.append(p[1] + d2 * 0.031)
    p.append(p[2] + d2 * 0.026)
    out["Thumb"] = p
    return out, palm


def bones():
    b = {
        "Hips": (None, (0, 0.93, 0)),
        "Spine": ("Hips", (0, 1.02, -0.004)),
        "Spine1": ("Spine", (0, 1.13, -0.010)),
        "Spine2": ("Spine1", (0, 1.25, -0.016)),
        "Neck": ("Spine2", (0, 1.420, -0.026)),
        "Head": ("Neck", (0, 1.485, -0.018)),
        "HeadTop_End": ("Head", (0, 1.793, -0.01)),
    }
    pts, _ = finger_points()
    for S, s in (("Left", 1), ("Right", -1)):
        m = lambda q: tuple(np.array(q) * [s, 1, 1])
        b[f"{S}Shoulder"] = ("Spine2", m((0.045, 1.395, -0.02)))
        b[f"{S}Arm"] = (f"{S}Shoulder", m(SHOULDER))
        b[f"{S}ForeArm"] = (f"{S}Arm", m(ELBOW))
        b[f"{S}Hand"] = (f"{S}ForeArm", m(WRIST))
        for f, ps in pts.items():
            for j, q in enumerate(ps):
                b[f"{S}Hand{f}{j + 1}"] = (f"{S}Hand" if j == 0 else f"{S}Hand{f}{j}", m(q))
        b[f"{S}UpLeg"] = ("Hips", m((0.085, 0.90, 0)))
        b[f"{S}Leg"] = (f"{S}UpLeg", m((0.092, 0.49, 0.004)))
        b[f"{S}Foot"] = (f"{S}Leg", m((0.097, 0.085, -0.02)))
        b[f"{S}ToeBase"] = (f"{S}Foot", m((0.102, 0.025, 0.085)))
    return b


# ------------------------------------------------------------------ distance fields


def capsule(p, a, b, ra, rb):
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    t = np.clip((p - a) @ d / (d @ d), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)


def ellipse_tube(p, rows):
    """A body made of ellipses: rows of (y, half width, half depth, centre z)."""
    r = np.array(sorted(rows))
    y = np.clip(p[..., 1], r[0, 0], r[-1, 0])
    w, d, cz = (PchipInterpolator(r[:, 0], r[:, k])(y) for k in (1, 2, 3))
    x, z = p[..., 0], p[..., 2] - cz
    q = np.sqrt((x / w) ** 2 + (z / d) ** 2)
    side = (q - 1) * np.minimum(w, d)
    cap = np.abs(p[..., 1] - y)
    return np.where(cap > 0, np.hypot(np.maximum(side, 0), cap) + np.minimum(side, 0) * 0, side)


def union(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def surface(f, lo, hi, step):
    lo, hi = np.array(lo, float), np.array(hi, float)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    ax = [lo[k] + np.arange(n[k]) * step for k in range(3)]
    vol = np.stack([f(np.stack(np.meshgrid(x, ax[1], ax[2], indexing="ij"), -1))[0] for x in np.array_split(ax[0], len(ax[0]))])
    vol = ndimage.gaussian_filter(vol, 0.6)
    v, t, _, _ = measure.marching_cubes(vol, 0)
    grad = np.stack([ndimage.map_coordinates(g, v.T, order=1) for g in np.gradient(vol)], -1)
    grad /= np.maximum(np.linalg.norm(grad, axis=1, keepdims=True), 1e-9)
    v = lo + v * step
    n = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    if (n * grad[t[:, 0]]).sum() < 0:
        t = t[:, ::-1]
    return v, grad, t.astype(np.uint32)


TORSO = [(0.885, 0.166, 0.114, 0.000), (0.93, 0.180, 0.125, 0.002), (1.00, 0.177, 0.124, 0.004), (1.12, 0.174, 0.120, 0.004),
         (1.25, 0.178, 0.122, 0.000), (1.33, 0.170, 0.114, -0.006), (1.385, 0.135, 0.098, -0.012), (1.43, 0.092, 0.090, -0.020), (1.48, 0.076, 0.082, -0.020)]


def mirror(p):
    return np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1)


def folds(p):
    """Soft creases at the waist, inside the elbows and across the belly."""
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    waist = np.exp(-(((y - 0.93) / 0.05) ** 2)) * np.sin(y * 210 + 3 * np.sin(x * 14) + 2 * np.sin(z * 17))
    t = (mirror(p) - SHOULDER) @ ARM
    arm = np.exp(-(((t - UPPER) / 0.055) ** 2)) * np.sin(t * 190 + 2 * np.sin(z * 40)) * (np.abs(x) > 0.2)
    wrist = np.exp(-(((t - UPPER - FORE + 0.05) / 0.04) ** 2)) * np.sin(t * 230 + 2 * np.sin(z * 50)) * (np.abs(x) > 0.2)
    return 0.0022 * waist + 0.0020 * arm + 0.0018 * wrist


NECK_Z = -0.018


def neckline(a):
    """The collar's height and distance from the neck's middle; `a` is 0 in front and pi at the back."""
    c = np.cos(a)
    height = 1.440 - 0.026 * c + 0.004 * np.cos(2 * a)
    return height, 0.079 + 0.004 * c + 0.003 * np.cos(2 * a)


def sweater_parts(p):
    q = mirror(p)
    torso = ellipse_tube(p, TORSO)
    arm = union(capsule(q, SHOULDER + ARM * 0.0, ELBOW, 0.057, 0.046), capsule(q, ELBOW, WRIST - ARM * 0.022, 0.046, 0.035), 0.012)
    slope = capsule(q, (0.060, 1.390, -0.024), SHOULDER, 0.042, 0.053)
    return torso, arm, slope


def sweater(p):
    torso, arm, slope = sweater_parts(p)
    d = union(union(torso, slope, 0.05), arm, 0.035)
    q = mirror(p)
    cuff = capsule(q, WRIST - ARM * 0.052, WRIST - ARM * 0.012, 0.0365, 0.0355)
    hem = ellipse_tube(p, [(0.872, 0.172, 0.119, 0), (0.915, 0.174, 0.120, 0.001)])
    d = np.minimum(np.minimum(d + folds(p), cuff), hem)
    d = np.maximum(d, np.where(q[..., 0] > 0.25, (q - WRIST) @ ARM + 0.004, -1))
    ring, radius = neckline(np.arctan2(p[..., 0], p[..., 2] - NECK_Z))
    away = np.hypot(p[..., 0], p[..., 2] - NECK_Z)
    hole = np.maximum(away - radius + 0.002, ring - 0.03 - p[..., 1])
    return np.maximum(np.maximum(d, -hole), p[..., 1] - ring - 0.35 * np.maximum(0, radius - away) + 0.5 * np.clip(away - radius, 0, 0.02) - 5 * np.maximum(0, away - radius - 0.03))


def trousers(p):
    q = mirror(p)
    hips = ellipse_tube(p, [(0.83, 0.150, 0.108, -0.004), (0.92, 0.156, 0.108, 0)])
    leg = union(capsule(q, (0.082, 0.86, 0), (0.092, 0.49, 0.006), 0.082, 0.062), capsule(q, (0.092, 0.49, 0.006), (0.097, 0.085, -0.012), 0.062, 0.050), 0.02)
    d = union(hips, leg, 0.03)
    y = p[..., 1]
    crease = np.exp(-(((y - 0.49) / 0.05) ** 2)) + np.exp(-(((y - 0.12) / 0.05) ** 2))
    d = d + 0.002 * crease * np.sin(y * 190 + 3 * np.sin(p[..., 0] * 30))
    return np.maximum(d, 0.062 - y)


def shoes(p):
    q = mirror(p)
    c = np.array([0.100, 0.0, 0.0])
    body = union(capsule(q, c + [0, 0.045, -0.045], c + [0.004, 0.036, 0.095], 0.043, 0.036), capsule(q, c + [0, 0.05, -0.03], c + [0, 0.085, -0.02], 0.045, 0.043), 0.02)
    return np.maximum(body, 0.004 - p[..., 1])


def hand(p):
    pts, palm = finger_points()
    local = p - WRIST
    a, f, n = local @ ARM, local @ FRONT, local @ palm
    box = np.stack([np.abs(a - 0.052) - 0.034, np.abs(f - 0.0) - 0.026, np.abs(n) - 0.003], -1)
    d = np.linalg.norm(np.maximum(box, 0), axis=-1) + np.minimum(box.max(-1), 0) - 0.0125
    d = union(d, capsule(p, WRIST - ARM * 0.045, WRIST + ARM * 0.02, 0.0265, 0.0255), 0.02)
    fingers = None
    for name, (_, _, r, _) in FINGERS.items():
        q = pts[name]
        one = np.minimum(np.minimum(capsule(p, q[0] - ARM * 0.02, q[1], r * 1.08, r), capsule(p, q[1], q[2], r, r * 0.95)), capsule(p, q[2], q[3] - (q[3] - q[2]) * 0.35, r * 0.95, r * 0.84))
        fingers = one if fingers is None else union(fingers, one, 0.0025)
    q = pts["Thumb"]
    thumb = union(capsule(p, q[0], q[1], 0.0165, 0.0122), union(capsule(p, q[1], q[2], 0.0122, 0.0112), capsule(p, q[2], q[3] - (q[3] - q[2]) * 0.3, 0.0112, 0.0095), 0.003), 0.004)
    return union(union(d, fingers, 0.008), thumb, 0.012)


# ------------------------------------------------------------------ skin weights


def spine_weights(y):
    """Shares of Hips, Spine, Spine1, Spine2 by height."""
    at = [0.93, 1.05, 1.17, 1.30]
    names = ["Hips", "Spine", "Spine1", "Spine2"]
    return {n: np.interp(y, at, np.eye(4)[k]) for k, n in enumerate(names)}


def sweater_weights(p):
    torso, arm, slope = sweater_parts(p)
    q = mirror(p)
    along = (q - SHOULDER) @ ARM
    to_arm = smooth(-0.035, 0.06, along) * smooth(0.03, -0.035, arm - torso)
    to_arm = np.maximum(to_arm, smooth(0.10, 0.16, along) * (arm < torso))
    fore = smooth(UPPER - 0.045, UPPER + 0.045, along)
    out = {k: v * (1 - to_arm) for k, v in spine_weights(p[:, 1]).items()}
    for S, s in (("Left", 1), ("Right", -1)):
        me = p[:, 0] * s > 0
        out[f"{S}Arm"] = to_arm * (1 - fore) * me
        out[f"{S}ForeArm"] = to_arm * fore * me
    return out


def trouser_weights(p):
    y = p[:, 1]
    leg = smooth(0.94, 0.80, y)
    shin = smooth(0.55, 0.43, y)
    left = smooth(-0.03, 0.03, p[:, 0])
    out = {"Hips": 1 - leg}
    for S, m in (("Left", left), ("Right", 1 - left)):
        out[f"{S}UpLeg"] = leg * (1 - shin) * m
        out[f"{S}Leg"] = shin * m
    return out


def shoe_weights(p):
    toe = smooth(0.05, 0.10, p[:, 2])
    out = {}
    for S, m in (("Left", p[:, 0] > 0), ("Right", p[:, 0] <= 0)):
        out[f"{S}Foot"], out[f"{S}ToeBase"] = m * (1 - toe), m * toe
    return out


def hand_weights(p, S):
    """For the left hand's points; the right hand is its mirror image."""
    pts, _ = finger_points()
    d, names = [], []
    for f, q in pts.items():
        r = 0.013 if f == "Thumb" else FINGERS[f][2]
        d.append(capsule(p, q[0], q[3], r, r))
        names.append(f)
    d = np.array(d)
    who = d.argmin(0)
    out = {f"{S}Hand": np.ones(len(p)) * 1e-6}
    for k, f in enumerate(names):
        q = pts[f]
        ax = (q[3] - q[0]) / np.linalg.norm(q[3] - q[0])
        t = (p - q[0]) @ ax
        l1, l2 = (q[1] - q[0]) @ ax, (q[2] - q[0]) @ ax
        e = 0.007
        mine = (who == k) * smooth(0.010, 0.002, d[k])
        out[f"{S}Hand"] = out[f"{S}Hand"] + (who == k) * (1 - mine)
        on = smooth(-0.010, 0.008, t) if f != "Thumb" else smooth(-0.004, 0.022, t)
        s2, s3 = smooth(l1 - e, l1 + e, t), smooth(l2 - e, l2 + e, t)
        out[f"{S}Hand{f}1"] = mine * on * (1 - s2)
        out[f"{S}Hand{f}2"] = mine * on * s2 * (1 - s3)
        out[f"{S}Hand{f}3"] = mine * on * s3
        out[f"{S}Hand"] = out[f"{S}Hand"] + mine * (1 - on)
    return out
