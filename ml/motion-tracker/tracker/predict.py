"""Runs the face network over a drawn set and saves its answers for `evaluate`."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import torch

from .model import FaceNet


def load(path: Path) -> FaceNet:
    s = torch.load(path, map_location="cpu", weights_only=True)
    net = FaceNet(s["points"], s["width"])
    net.load_state_dict(s["model"])
    return net.eval()


@torch.no_grad()
def predict(net: FaceNet, images: np.ndarray, batch: int = 128) -> tuple[np.ndarray, np.ndarray]:
    shapes, poses = [], []
    for i in range(0, len(images), batch):
        x = torch.from_numpy(np.array(images[i : i + batch])).permute(0, 3, 1, 2).float() / 255
        s, p, _ = net(x)
        shapes.append(s.numpy())
        poses.append(p.numpy())
    return np.concatenate(shapes), np.concatenate(poses)


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("model", type=Path)
    a.add_argument("data", type=Path)
    a.add_argument("out", type=Path)
    o = a.parse_args()
    s, p = predict(load(o.model), np.load(o.data / "images.npy", mmap_mode="r"))
    np.savez(o.out, shapes=s, pose=p, found=np.ones(len(s), bool))
