"""The trained network as two ONNX files the studio can run in the browser, checked against PyTorch.

    python -m motion_model.export data/base.pt data/motion      # motion.onnx, motion-blinks.onnx
"""
import argparse
from pathlib import Path

import numpy as np
import onnx
import onnxruntime
import torch
from torch import nn

from .dataset import EMOTIONS, MOVES, SOUND, STYLE
from .model import load


class Blinks(nn.Module):
    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, sound, style, emotion):
        return self.model.blinking(sound, style, emotion)


def example(n: int):
    g = torch.Generator().manual_seed(n)
    emotion = torch.zeros(1, len(EMOTIONS))
    emotion[0, 0] = 1
    return torch.randn(1, len(MOVES), n, generator=g), torch.tensor([0.3]), torch.randn(1, SOUND, n, generator=g), torch.randn(1, len(STYLE), generator=g), emotion


def write(net, args, names, path: Path) -> float:
    pictures = {k: {2: "pictures"} for k in names if k in ("x", "sound")}
    torch.onnx.export(net, args(300), str(path), input_names=names, output_names=["out"], dynamic_axes={**pictures, "out": {1 if path.stem.endswith("blinks") else 2: "pictures"}}, opset_version=18, dynamo=False)
    onnx.checker.check_model(str(path))
    run = onnxruntime.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    worst = 0.0
    for n in (90, 517):
        a = args(n)
        with torch.no_grad():
            want = net(*a).numpy()
        got = run.run(None, {k: v.numpy() for k, v in zip(names, a)})[0]
        worst = max(worst, float(np.abs(got - want).max()))
    return worst


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("model", type=Path)
    p.add_argument("out", type=Path)
    a = p.parse_args()
    model, _ = load(a.model)
    for net, args, names, path in (
        (model, example, ["x", "time", "sound", "style", "emotion"], a.out.with_suffix(".onnx")),
        (Blinks(model).eval(), lambda n: example(n)[2:], ["sound", "style", "emotion"], a.out.with_name(f"{a.out.name}-blinks.onnx")),
    ):
        off = write(net, args, names, path)
        print(f"{path.name}: {path.stat().st_size / 1e6:.1f} MB, differs from PyTorch by at most {off:.1e}")
        if off > 1e-3:
            raise SystemExit("the exported network does not give the same movements")


if __name__ == "__main__":
    main()
