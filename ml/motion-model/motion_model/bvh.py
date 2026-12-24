"""Head and torso angles, as the animation script measures them, from a motion-capture skeleton."""
import numpy as np


def read(text: str) -> tuple[list[str], np.ndarray, float]:
    """Joint names in channel order, rotations (frames, joints, xyz degrees) and seconds a frame."""
    head, body = text.split("MOTION", 1)
    joints, width = [], 0
    for line in head.splitlines():
        w = line.split()
        if w and w[0] in ("ROOT", "JOINT"):
            joints.append(w[1])
        if w and w[0] == "CHANNELS":
            width += int(w[1])
        if w and w[0] == "CHANNELS" and w[-3:] != ["Xrotation", "Yrotation", "Zrotation"]:
            raise ValueError(f"rotation order not known: {line.strip()}")
    lines = body.strip().split("\n", 2)
    count, step = round(float(lines[0].split()[1])), float(lines[1].split()[2])
    values = np.fromstring(lines[2], dtype=np.float64, sep=" ")
    # Some files hold fewer pictures than their header says: a few at the end do not matter, but
    # with many gone nobody knows from where, and the movement may no longer fit the voice.
    values = values[: values.size // width * width].reshape(-1, width)
    if len(values) < 0.98 * count:
        raise ValueError(f"only {len(values)} of {count} pictures are there")
    count = len(values)
    if values.shape[1] == 3 + 3 * len(joints):
        rotations = values[:, 3:]
    elif values.shape[1] == 6 * len(joints):
        rotations = values.reshape(count, len(joints), 6)[:, :, 3:].reshape(count, -1)
    else:
        raise ValueError(f"{values.shape[1]} values a frame for {len(joints)} joints")
    return joints, rotations.reshape(count, len(joints), 3), step


def matrices(deg: np.ndarray) -> np.ndarray:
    """Rx Ry Rz, the order the channels are written in."""
    x, y, z = np.moveaxis(np.radians(deg), -1, 0)
    cx, sx, cy, sy, cz, sz = np.cos(x), np.sin(x), np.cos(y), np.sin(y), np.cos(z), np.sin(z)
    rows = [cy * cz, -cy * sz, sy,
            sx * sy * cz + cx * sz, cx * cz - sx * sy * sz, -sx * cy,
            sx * sz - cx * sy * cz, cx * sy * sz + sx * cz, cx * cy]
    return np.stack(rows, -1).reshape(*x.shape, 3, 3)


def yaw_matrix(a: np.ndarray) -> np.ndarray:
    c, s, o, i = np.cos(a), np.sin(a), np.zeros_like(a), np.ones_like(a)
    return np.stack([c, o, s, o, i, o, -s, o, c], -1).reshape(*a.shape, 3, 3)


def angles(joints: list[str], deg: np.ndarray) -> np.ndarray:
    """head.pitch, yaw, roll against the chest and body.lean, side, twist against the hips, radians.

    The skeleton stands with its left along +x, up along +y and faces +z.
    """
    chain = ["Hips", "Spine", "Spine1", "Spine2", "Spine3", "Neck", "Neck1", "Head"]
    m = {n: matrices(deg[:, joints.index(n)]) for n in chain}
    world = m["Hips"]
    hips = world
    for n in chain[1:5]:
        world = world @ m[n]
    chest = world
    neck = m["Neck"] @ m["Neck1"] @ m["Head"]
    clip = lambda v: np.clip(v, -1, 1)
    pitch = np.arcsin(clip(-neck[:, 1, 2]))
    yaw = np.arctan2(neck[:, 0, 2], neck[:, 2, 2])
    roll = np.arctan2(neck[:, 1, 0], neck[:, 1, 1])
    facing = yaw_matrix(np.arctan2(hips[:, 0, 2], hips[:, 2, 2]))
    rel = np.swapaxes(facing, 1, 2) @ chest
    lean = np.arcsin(clip(rel[:, 2, 1]))
    side = np.arcsin(clip(rel[:, 0, 1]))
    twist = -np.arctan2(rel[:, 0, 2], rel[:, 2, 2])
    return np.stack([pitch, yaw, roll, lean, side, twist], 1)
