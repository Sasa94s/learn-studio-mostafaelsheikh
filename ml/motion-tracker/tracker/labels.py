"""Names and order of what the face model predicts.

The names are the ones `frontend/src/lib/avatars/animationScript.ts` already uses, so a prediction
becomes `face.<name>` and `head.<pitch|yaw|roll>` channels with no conversion. Each ARKit shape is
written as a mix of the semantic shapes of the GNM head, which is what makes the labels of a
rendered face exact: the picture is drawn from the label, not the label guessed from the picture.
"""

from __future__ import annotations

import numpy as np


def _both(name: str) -> dict[str, float]:
    return {f"{name}_l": 1.0, f"{name}_r": 1.0}


#: ARKit shape -> {GNM OpenXR shape: weight}. Left and right are the person's own.
ARKIT_TO_GNM: dict[str, dict[str, float]] = {
    "browDownLeft": {"brow_lowerer_l": 1},
    "browDownRight": {"brow_lowerer_r": 1},
    "browInnerUp": _both("inner_brow_raiser"),
    "browOuterUpLeft": {"outer_brow_raiser_l": 1},
    "browOuterUpRight": {"outer_brow_raiser_r": 1},
    "cheekPuff": _both("cheek_puff"),
    "cheekSquintLeft": {"cheek_raiser_l": 1},
    "cheekSquintRight": {"cheek_raiser_r": 1},
    "eyeBlinkLeft": {"eyes_closed_l": 1},
    "eyeBlinkRight": {"eyes_closed_r": 1},
    "eyeLookDownLeft": {"eyes_look_down_l": 1},
    "eyeLookDownRight": {"eyes_look_down_r": 1},
    "eyeLookInLeft": {"eyes_look_right_l": 1},
    "eyeLookInRight": {"eyes_look_left_r": 1},
    "eyeLookOutLeft": {"eyes_look_left_l": 1},
    "eyeLookOutRight": {"eyes_look_right_r": 1},
    "eyeLookUpLeft": {"eyes_look_up_l": 1},
    "eyeLookUpRight": {"eyes_look_up_r": 1},
    "eyeSquintLeft": {"lid_tightener_l": 1},
    "eyeSquintRight": {"lid_tightener_r": 1},
    "eyeWideLeft": {"upper_lid_raiser_l": 1},
    "eyeWideRight": {"upper_lid_raiser_r": 1},
    "jawForward": {"jaw_thrust": 1},
    "jawLeft": {"jaw_sideways_left": 1},
    "jawOpen": {"jaw_drop": 1},
    "jawRight": {"jaw_sideways_right": 1},
    "mouthClose": {"lips_toward": 1},
    "mouthDimpleLeft": {"dimpler_l": 1},
    "mouthDimpleRight": {"dimpler_r": 1},
    "mouthFrownLeft": {"lip_corner_depressor_l": 1},
    "mouthFrownRight": {"lip_corner_depressor_r": 1},
    "mouthFunnel": {f"lip_funneler_{q}": 1 for q in ("lb", "lt", "rb", "rt")},
    "mouthLeft": {"mouth_left": 1},
    "mouthLowerDownLeft": {"lower_lip_depressor_l": 1},
    "mouthLowerDownRight": {"lower_lip_depressor_r": 1},
    "mouthPressLeft": {"lip_pressor_l": 1},
    "mouthPressRight": {"lip_pressor_r": 1},
    "mouthPucker": _both("lip_pucker"),
    "mouthRight": {"mouth_right": 1},
    "mouthRollLower": {"lip_suck_lb": 1, "lip_suck_rb": 1},
    "mouthRollUpper": {"lip_suck_lt": 1, "lip_suck_rt": 1},
    "mouthShrugLower": {"chin_raiser_b": 1},
    "mouthShrugUpper": {"chin_raiser_t": 1},
    "mouthSmileLeft": {"lip_corner_puller_l": 1},
    "mouthSmileRight": {"lip_corner_puller_r": 1},
    "mouthStretchLeft": {"lip_stretcher_l": 1},
    "mouthStretchRight": {"lip_stretcher_r": 1},
    "mouthUpperUpLeft": {"upper_lip_raiser_l": 1},
    "mouthUpperUpRight": {"upper_lip_raiser_r": 1},
    "noseSneerLeft": {"nose_wrinkler_l": 1},
    "noseSneerRight": {"nose_wrinkler_r": 1},
    "tongueOut": {"tongue_out": 1},
}

SHAPES: list[str] = list(ARKIT_TO_GNM)
HEAD: list[str] = ["pitch", "yaw", "roll"]
#: Every number the model returns for a face, as animation script channels.
CHANNELS: list[str] = [f"face.{s}" for s in SHAPES] + [f"head.{h}" for h in HEAD]
INDEX: dict[str, int] = {s: i for i, s in enumerate(SHAPES)}

#: The shapes that carry speech. They are scored on their own because lips matter most here.
LIP_SHAPES: list[str] = [s for s in SHAPES if s.startswith(("mouth", "jaw", "tongue"))]


#: Landmarks the network places: the usual 68 face points (jaw 0-16, brows 17-26, nose 27-35, eyes
#: 36-47, lips 48-67), then the centres of the person's right and left iris.
POINTS = 70
_FLIP68 = (
    list(range(16, -1, -1)) + list(range(26, 16, -1)) + [27, 28, 29, 30, 35, 34, 33, 32, 31]
    + [45, 44, 43, 42, 47, 46, 39, 38, 37, 36, 41, 40]
    + [54, 53, 52, 51, 50, 49, 48, 59, 58, 57, 56, 55, 64, 63, 62, 61, 60, 67, 66, 65]
)
#: For each landmark, the one it becomes when the picture is flipped.
POINT_MIRROR = np.array(_FLIP68 + [69, 68])


def mirror_index() -> np.ndarray:
    """For each shape, the index of the shape it becomes when the picture is flipped."""
    out = []
    for s in SHAPES:
        if s in ("jawLeft", "jawRight", "mouthLeft", "mouthRight") or s.endswith(("Left", "Right")):
            other = s[:-4] + "Right" if s.endswith("Left") else s[:-5] + "Left"
        else:
            other = s
        out.append(INDEX[other])
    return np.array(out)


def gnm_matrix(expression_names: list[str]) -> np.ndarray:
    """Matrix M so that `arkit @ M` is the GNM expression vector."""
    at = {n: i for i, n in enumerate(expression_names)}
    m = np.zeros((len(SHAPES), len(expression_names)), np.float32)
    for i, s in enumerate(SHAPES):
        for name, w in ARKIT_TO_GNM[s].items():
            m[i, at[name]] = w
    return m
