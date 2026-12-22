"""Writes the trained network as ONNX, the form the app will run, and checks it gives the same answers."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch

from .predict import load
from .synth import SIZE

if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("model", type=Path)
    a.add_argument("out", type=Path)
    o = a.parse_args()
    net = load(o.model)
    x = torch.rand(1, 3, SIZE, SIZE)
    torch.onnx.export(net, (x,), str(o.out), input_names=["image"], output_names=["shapes", "pose", "points"], external_data=False)
    got = ort.InferenceSession(str(o.out)).run(None, {"image": x.numpy()})
    with torch.no_grad():
        gap = max(float(np.abs(a - b.numpy()).max()) for a, b in zip(got, net(x)))
    if gap > 1e-3:
        raise SystemExit(f"The ONNX file differs from the network by {gap:.4f}.")
    print(f"{o.out}: {o.out.stat().st_size / 1e6:.1f} MB, largest difference {gap:.1e}")
