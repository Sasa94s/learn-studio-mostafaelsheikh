"""Runs MediaPipe's face landmarker over the same pictures, only to compare with it.

Nothing here is used in training. Needs `pip install mediapipe` and the face_landmarker.task file
that `npm run models:fetch:capture` already puts in frontend/public/vendor/mediapipe/models.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import cv2
import numpy as np

from .labels import INDEX, SHAPES


def run(task: Path, images: np.ndarray) -> dict[str, np.ndarray]:
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision

    lm = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(task)), num_faces=1, output_face_blendshapes=True, output_facial_transformation_matrixes=True))
    shapes = np.full((len(images), len(SHAPES)), np.nan, np.float32)
    pose = np.full((len(images), 3), np.nan, np.float32)
    for i, img in enumerate(images):
        # Enlarged with a border: its detector expects a face inside a larger picture.
        big = cv2.copyMakeBorder(cv2.resize(np.array(img), (384, 384), interpolation=cv2.INTER_AREA if len(img) > 384 else cv2.INTER_CUBIC), 64, 64, 64, 64, cv2.BORDER_REPLICATE)
        r = lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=big))
        if not r.face_blendshapes:
            continue
        shapes[i] = 0
        for c in r.face_blendshapes[0]:
            if c.category_name in INDEX:
                shapes[i, INDEX[c.category_name]] = c.score
        m = np.asarray(r.facial_transformation_matrixes[0])[:3, :3]
        pose[i] = (np.arcsin(np.clip(-m[1, 2], -1, 1)), np.arctan2(m[0, 2], m[2, 2]), np.arctan2(m[1, 0], m[1, 1]))
    return {"shapes": shapes, "pose": pose, "found": ~np.isnan(pose[:, 0])}


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("task", type=Path)
    a.add_argument("data", type=Path)
    a.add_argument("out", type=Path)
    o = a.parse_args()
    np.savez(o.out, **run(o.task, np.load(o.data / "images.npy", mmap_mode="r")))
