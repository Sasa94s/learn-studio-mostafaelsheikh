"""What the model moves, in the names and units of the animation script (docs/Motion-Capture.md)."""

FPS = 30

HEAD = ["head.pitch", "head.yaw", "head.roll"]
BODY = ["body.lean", "body.side", "body.twist"]
BROWS = ["browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft", "browOuterUpRight"]
LIDS = ["eyeBlinkLeft", "eyeBlinkRight"]
GAZE = [
    "eyeLookDownLeft", "eyeLookDownRight", "eyeLookInLeft", "eyeLookInRight",
    "eyeLookOutLeft", "eyeLookOutRight", "eyeLookUpLeft", "eyeLookUpRight",
]
CHEEKS = ["cheekSquintLeft", "cheekSquintRight", "eyeSquintLeft", "eyeSquintRight", "eyeWideLeft", "eyeWideRight"]

# The lips are not here: the shared mouth shapes (frontend/src/lib/cinema/avatar.ts) own them.
FACE = BROWS + LIDS + GAZE + CHEEKS
CHANNELS = HEAD + BODY + [f"face.{n}" for n in FACE]
