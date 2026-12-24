"""The trained network as two ONNX files the studio can run in the browser, checked against PyTorch.

    python -m motion_model.export data/base.pt data/motion      # motion.onnx, motion-blinks.onnx

`--studio` writes the studio's own copy: the weights at half precision (half the size), and beside
the code the numbers the studio needs around the network. `--example` writes a short sound with what Python hears
in it, so the studio's tests can check that the browser hears the same.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import onnx
import onnxruntime
import torch
from onnx import numpy_helper
from torch import nn

from . import audio
from .channels import FPS
from .dataset import EMOTIONS, GROUPS, MOVES, SCALE, SOUND, STYLE, hear
from .model import load
from .take import BLINK, BLINK_PEAK, HEAD_RANGE, MIN_GAP, USUAL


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


def write(net, args, names, path: Path, half: bool = False) -> float:
    pictures = {k: {2: "pictures"} for k in names if k in ("x", "sound")}
    torch.onnx.export(net, args(300), str(path), input_names=names, output_names=["out"], dynamic_axes={**pictures, "out": {1 if path.stem.endswith("blinks") else 2: "pictures"}}, opset_version=18, dynamo=False)
    onnx.checker.check_model(str(path))
    if half:
        halve(path)
    run = onnxruntime.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    worst = 0.0
    for n in (90, 517):
        a = args(n)
        with torch.no_grad():
            want = net(*a).numpy()
        got = run.run(None, {k: v.numpy() for k, v in zip(names, a)})[0]
        worst = max(worst, float(np.abs(got - want).max()))
    return worst


def halve(path: Path) -> None:
    """Stores the weights at half precision. The network still counts in full: each weight is widened as it is loaded."""
    model = onnx.load(str(path))
    graph = model.graph
    casts = []
    for i, t in enumerate(graph.initializer):
        if t.data_type != onnx.TensorProto.FLOAT or np.prod(t.dims) < 64:
            continue
        small = numpy_helper.from_array(numpy_helper.to_array(t).astype(np.float16), f"{t.name}.half")
        casts.append(onnx.helper.make_node("Cast", [small.name], [t.name], to=onnx.TensorProto.FLOAT))
        graph.initializer[i].CopyFrom(small)
    nodes = [*casts, *graph.node]
    del graph.node[:]
    graph.node.extend(nodes)
    onnx.checker.check_model(model)
    onnx.save(model, str(path))


def about(model) -> dict:
    """What the studio has to know about this network to use it."""
    return {
        "fps": FPS, "moves": MOVES, "sound": SOUND, "emotions": len(EMOTIONS),
        # One unit of the network in the studio's units, for each move.
        "size": [float(x) for x in model.spread.numpy()[:, 0] * SCALE],
        "style": STYLE, "groups": {k: [v.start, v.stop] for k, v in GROUPS.items()},
        "person": [float(x) for x in model.style_mean.numpy()],
        "usual": {g: USUAL.get(g, 1) for g in GROUPS},
        "blink": [float(x) for x in BLINK.round(3)], "blinkPeak": BLINK_PEAK, "blinkGapSec": MIN_GAP,
        "headRange": HEAD_RANGE,
    }


def sound_example() -> dict:
    """What is heard in two notes with a gap. The studio's test makes the same notes itself (voiceMotion/hear.test.ts)."""
    t = np.arange(int(audio.RATE * 1.6)) / audio.RATE
    pitch = np.where(t < 0.8, 120 + 40 * t, 210 - 30 * t)
    phase = 2 * np.pi * np.cumsum(pitch) / audio.RATE
    voice = sum(np.sin(k * phase) / k for k in range(1, 12)) * 0.12
    voice *= ((t > 0.2) & (t < 0.7)) + 0.5 * ((t > 0.95) & (t < 1.4))
    heard = hear(audio.features(voice.astype(np.float32)))
    return {"rate": audio.RATE, "heard": [[round(float(x), 4) for x in row] for row in heard]}


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("model", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("--studio", type=Path, help="half the size, for frontend/public/motion-model/, and what the studio must know about the network in this file")
    p.add_argument("--example", type=Path, help="write the sound example for the studio's tests here")
    a = p.parse_args()
    if a.example:
        a.example.write_text(json.dumps(sound_example(), separators=(",", ":")))
    model, _ = load(a.model)
    for net, args, names, path in (
        (model, example, ["x", "time", "sound", "style", "emotion"], a.out.with_suffix(".onnx")),
        (Blinks(model).eval(), lambda n: example(n)[2:], ["sound", "style", "emotion"], a.out.with_name(f"{a.out.name}-blinks.onnx")),
    ):
        off = write(net, args, names, path, a.studio is not None)
        print(f"{path.name}: {path.stat().st_size / 1e6:.1f} MB, differs from PyTorch by at most {off:.1e}")
        if off > (0.02 if a.studio else 1e-3):
            raise SystemExit("the exported network does not give the same movements")
    if a.studio:
        a.studio.write_text(json.dumps(about(model), indent=1) + "\n")


if __name__ == "__main__":
    main()
