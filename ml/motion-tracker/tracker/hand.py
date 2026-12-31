"""Google's GNM Body (Apache-2.0, numbers only), cut down to one right hand and its forearm.

The hand opens, closes and turns by bones, so its 21 points are known exactly in three dimensions.
A left hand is the same hand in a mirror.
"""

from __future__ import annotations

import hashlib
import urllib.request

import numpy as np

from .head import CACHE

URL = "https://huggingface.co/google/gnm-v4/resolve/main/v4_0/gnm_body.npz"
SHA256 = "262c7a3ff1a3b28926b3b251324a58c465eace7a8d1950c9da28f41db3556353"
FINGERS = ("thumb", "index", "middle", "ring", "pinky")
#: The 21 points: the wrist, then each finger from its root to its tip, as MediaPipe orders them.
POINTS = ["wrist"] + [f"{f}_{i}" for f in FINGERS for i in range(1, 5)]

#: People mark these joints a little further along than the model's bones turn. Measured on flat hands:
#: (point, the point it moves toward, how much of the way).
MARKS = ((0, 9, 0.06), (1, 2, 0.27), (3, 4, 0.19), (6, 7, 0.1), (7, 8, 0.15), (10, 11, 0.19), (14, 15, 0.24), (18, 19, 0.1), (19, 18, 0.1), (20, 19, 0.15))


def fetch():
    """Downloads the body once and checks its SHA-256."""
    dest = CACHE / "gnm_body.npz"
    if not dest.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        part = dest.with_suffix(".part")
        urllib.request.urlretrieve(URL, part)
        part.rename(dest)
    got = hashlib.sha256(dest.read_bytes()).hexdigest()
    if got != SHA256:
        raise RuntimeError(f"{dest} has SHA-256 {got}, expected {SHA256}. Delete it and try again.")
    return dest


def turn(axis: np.ndarray, angle: float) -> np.ndarray:
    x, y, z = axis
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(angle) * k + (1 - np.cos(angle)) * k @ k


class Hand:
    def __init__(self):
        d = np.load(fetch(), allow_pickle=False)
        names = [str(x) for x in d["joint_names"]]
        groups = {str(k): v for k, v in zip(d["vertex_group_names"], d["vertex_groups"])}
        keep = np.flatnonzero(np.maximum(groups["right_hand"], groups["right_forearm"]) > 0.5)
        self.is_hand = groups["right_hand"][keep] > 0.5
        at = np.full(len(groups["skin"]), -1)
        at[keep] = np.arange(len(keep))
        tri = at[d["triangles"]]
        self.triangles = tri[(tri >= 0).all(1)].astype(d["triangles"].dtype)
        joints = [names.index("right_hand")] + [names.index(f"right_hand_{f}_{i}") for f in FINGERS for i in range(1, 5)]
        elbow = d["template_joint_positions"][names.index("right_elbow")]
        self.origin = d["template_joint_positions"][joints[0]].copy()
        self.template = (d["template_vertex_positions"][keep] - self.origin).astype(np.float64)
        self.joints = (d["template_joint_positions"][joints] - self.origin).astype(np.float64)
        self.axes = d["bone_aligned_template_joint_orientations"][joints].astype(np.float64)
        self.fore = (elbow - self.origin) / np.linalg.norm(elbow - self.origin)
        w = d["skinning_weights"][joints][:, keep].astype(np.float64)
        self.weights = np.vstack([w, np.maximum(1 - w.sum(0), 0)])  # the last row stays with the forearm
        self.weights /= self.weights.sum(0)
        ids = [str(x) for x in d["identity_names"]]
        self.bones = [ids.index(f"skel_right_hand_{p}") for p in POINTS[1:]]
        self.flesh = [i for i, n in enumerate(ids) if n.startswith("hand_") or n in {f"body_{k:03d}" for k in range(20)}]
        self.bone_v = d["vertex_identity_basis"][self.bones][:, keep].astype(np.float64)
        self.bone_j = d["joint_identity_basis"][self.bones][:, joints].astype(np.float64)
        self.flesh_v = d["vertex_identity_basis"][self.flesh][:, keep].astype(np.float64)
        # In the hand's own frame: to the fingers, to the thumb's side, and out of the palm.
        self.along = self.axes[9][:, 2]
        self.side = self.axes[9][:, 1]
        self.palm = self.axes[9][:, 0]

    def pose(self, bend: np.ndarray, spread: np.ndarray, wrist: np.ndarray, twist: float = 0.0, bones: np.ndarray | None = None,
             flesh: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray]:
        """Vertices and the 21 points, in metres from the wrist. `bend` is 5 fingers x 3 joints, `spread` one angle a
        finger, `wrist` bends toward the palm and toward the thumb, `twist` rolls the thumb across the palm. Radians."""
        v, j = self.template, self.joints
        if bones is not None:
            v, j = v + np.tensordot(bones, self.bone_v, 1), j + np.tensordot(bones, self.bone_j, 1)
        if flesh is not None:
            v = v + np.tensordot(flesh, self.flesh_v, 1)
        rot, move = [turn(self.side, wrist[0]) @ turn(self.palm, -wrist[1])], [np.zeros(3)]
        for f in range(5):
            up = 0
            for k in range(4):
                i = 1 + f * 4 + k
                r = np.eye(3)
                if k < 3:
                    x, y, z = self.axes[i].T
                    r = turn(y, bend[f, k])
                    if k == 0:
                        r = turn(x, spread[f]) @ (turn(z, twist) if f == 0 else np.eye(3)) @ r
                g = rot[up] @ r
                rot.append(g)
                move.append(rot[up] @ j[i] + move[up] - g @ j[i])
                up = i
        rot.append(np.eye(3))
        move.append(np.zeros(3))
        rot, move = np.array(rot), np.array(move)
        out = np.einsum("jv,jab,vb->va", self.weights, rot, v) + self.weights.T @ move
        p = np.einsum("jab,jb->ja", rot[:21], j) + move[:21]
        marks = p.copy()
        for i, to, part in MARKS:
            marks[i] += part * (p[to] - p[i])
        return out, marks
