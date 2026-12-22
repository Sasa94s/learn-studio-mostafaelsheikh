"""The 3D head that training faces are drawn from.

GNM Head v3 (Google, Apache-2.0) is geometry: a mesh with identity and expression shapes, eyes,
teeth and a tongue. It is not a tracker and it never sees a picture. The tracker's own weights
start from random numbers.
"""

from __future__ import annotations

import hashlib
import json
import os
import urllib.request
from pathlib import Path

import numpy as np

from .labels import INDEX, gnm_matrix

URL = "https://huggingface.co/google/gnm-v3/resolve/main/v3_0/gnm_openxr_head.npz"
SHA256 = "3c48cc404448da815d8df0efe518777d6a6678ef15354e17a1f49b2ec8d63800"
CACHE = Path(os.environ.get("MOTION_TRACKER_DATA", Path.home() / ".cache" / "motion-tracker"))

#: How far the eyeball turns, in radians, when a look shape is 1.
GAZE_H = 0.60
GAZE_V = 0.45


def fetch() -> Path:
    """Downloads the head once and checks its SHA-256."""
    dest = CACHE / "gnm_openxr_head.npz"
    if not dest.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        part = dest.with_suffix(".part")
        urllib.request.urlretrieve(URL, part)
        part.rename(dest)
    got = hashlib.sha256(dest.read_bytes()).hexdigest()
    if got != SHA256:
        raise RuntimeError(f"{dest} has SHA-256 {got}, expected {SHA256}. Delete it and try again.")
    return dest


def rotation(pitch: float, yaw: float, roll: float) -> np.ndarray:
    """Head rotation, with the signs of `headChannels`: + nods down, + turns to the person's left."""
    cp, sp, cy, sy, cr, sr = np.cos(pitch), np.sin(pitch), np.cos(yaw), np.sin(yaw), np.cos(roll), np.sin(roll)
    rx = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]])
    ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    rz = np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])
    return (ry @ rx @ rz).astype(np.float32)


class Head:
    def __init__(self, path: Path | None = None):
        d = np.load(path or fetch(), allow_pickle=False)
        self.template = d["template_vertex_positions"]
        n = len(self.template)
        self.identity_basis = d["vertex_identity_basis"].reshape(-1, n * 3)
        self.identity_dim = len(self.identity_basis)
        m = gnm_matrix([str(x) for x in d["expression_names"]])
        self.shapes = m @ d["expression_basis"].reshape(-1, n * 3)
        self.joints = d["template_joint_positions"]
        self.joint_basis = d["joint_identity_basis"]
        names = [str(x) for x in d["vertex_group_names"]]
        self.groups = {k: v for k, v in zip(names, d["vertex_groups"])}
        marks = json.loads((Path(__file__).parent / "landmarks68.json").read_text())
        self.mark_ids, self.mark_weights = np.array(marks["indices"]), np.array(marks["weights"], np.float32)[..., None]
        # The clear cornea shell would hide the iris, so it is not drawn.
        shell = self.groups["eye_exteriors"] > 0.5
        tri = d["triangles"]
        self.triangles = tri[~shell[tri].any(1)].astype(np.int32)

    def landmarks(self, v: np.ndarray) -> np.ndarray:
        """The 70 landmarks of posed vertices (see `labels.POINTS`)."""
        iris = [v[self.groups["pupils"] * self.groups[k] > 0.5].mean(0) for k in ("right_eye", "left_eye")]
        return np.concatenate([(v[self.mark_ids] * self.mark_weights).sum(1), np.array(iris)])

    def vertices(self, identity: np.ndarray, arkit: np.ndarray) -> np.ndarray:
        """Posed vertices in metres, before the head turn. Eyeballs turn with the look shapes."""
        v = self.template + (identity @ self.identity_basis + arkit @ self.shapes).reshape(-1, 3)
        joints = self.joints + np.tensordot(identity, self.joint_basis, 1)
        for side, group, joint in (("Left", "left_eye", 2), ("Right", "right_eye", 3)):
            a = lambda k: arkit[INDEX[f"eyeLook{k}{side}"]]  # noqa: E731
            left = a("Out") - a("In") if side == "Left" else a("In") - a("Out")
            r = rotation((a("Down") - a("Up")) * GAZE_V, left * GAZE_H, 0)
            m = self.groups[group] > 0.5
            v[m] = (v[m] - joints[joint]) @ r.T + joints[joint]
        return v
