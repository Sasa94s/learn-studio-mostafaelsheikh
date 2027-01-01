"""The face finder: a small network, from random weights, that says where a face is in a whole picture.

It only has to be roughly right. The face network then looks at that place, and corrects it from its
own landmarks. The answer is a 24 x 24 grid: how sure each cell is that a face's middle is in it, and
the middle and size of that face.
"""

from __future__ import annotations

import argparse
import time
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from .finder_pick import GRID, SIZE
from .model import Residual, conv


class FinderNet(nn.Module):
    """192 x 192 RGB picture (the whole frame, made square with black) -> 4 x 24 x 24."""

    def __init__(self):
        super().__init__()
        self.body = nn.Sequential(conv(3, 16, 2), conv(16, 32, 2), Residual(32), conv(32, 64, 2), Residual(64))
        # Large faces need a wide view, so a coarser branch is added back to the grid.
        self.wide = nn.Sequential(conv(64, 96, 2), Residual(96))
        self.wider = nn.Sequential(conv(96, 128, 2), Residual(128), conv(128, 128, 2), Residual(128), nn.Upsample(scale_factor=4, mode="nearest"), nn.Conv2d(128, 96, 1))
        self.back = nn.Sequential(nn.Upsample(scale_factor=2, mode="nearest"), nn.Conv2d(96, 64, 1))
        self.head = nn.Sequential(conv(64, 64), nn.Conv2d(64, 4, 1))

    def forward(self, x):
        """Sureness as a logit, then the middle's offset inside the cell, then log(side)."""
        h = self.body((x - 0.5) * 4)
        w = self.wide(h)
        return self.head(torch.relu(h + self.back(torch.relu(w + self.wider(w)))))


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("data", type=Path)
    a.add_argument("out", type=Path, help="a .pt file; the .onnx goes next to it")
    a.add_argument("--minutes", type=float, default=15)
    a.add_argument("--batch", type=int, default=128)
    a.add_argument("--lr", type=float, default=3e-3)
    o = a.parse_args()
    torch.manual_seed(0)
    images = np.load(o.data / "images.npy", mmap_mode="r")
    boxes = torch.from_numpy(np.load(o.data / "boxes.npy"))
    net = FinderNet()
    net.head[1].bias.data[0] = -5
    opt = torch.optim.AdamW(net.parameters(), o.lr, weight_decay=0.02)
    rng, start, step, done = np.random.default_rng(0), time.time(), 0, 0.0
    while done < 1:
        done = min((time.time() - start) / 60 / o.minutes, 1)
        for g in opt.param_groups:
            g["lr"] = o.lr * min(1, (step + 1) / 200) * (0.5 + 0.5 * np.cos(np.pi * done))
        i = np.sort(rng.integers(0, len(images), o.batch))
        x, b = torch.from_numpy(images[i]).permute(0, 3, 1, 2).float() / 255, boxes[i].clone()
        if rng.random() < 0.5:
            x, b[..., 0] = x.flip(3), torch.where(b[..., 2] > 0, 1 - b[..., 0], b[..., 0])
        with torch.autocast("cpu", torch.bfloat16):
            out = net(x)
        out = out.float()
        k, face = torch.nonzero(b[..., 2] > 0, as_tuple=True)
        b = b[k, face]
        cell = (b[:, :2] * GRID).long().clamp(0, GRID - 1)
        target = torch.zeros(len(x), GRID, GRID)
        target[k, cell[:, 1], cell[:, 0]] = 1
        p = torch.sigmoid(out[:, 0])
        # Focal loss: nearly every cell is empty, and easy ones must not drown the rest. The cells
        # around the right one are not counted, because they are nearly right.
        near = F.max_pool2d(target[:, None], 3, 1, 1)[:, 0] * (1 - target)
        focal = F.binary_cross_entropy_with_logits(out[:, 0], target, reduction="none") * (target - p).abs().detach() ** 2 * (1 - near)
        got = out[k, 1:, cell[:, 1], cell[:, 0]]
        want = torch.cat([b[:, :2] * GRID - cell, b[:, 2:].log()], 1)
        loss = focal.sum() / max(len(b), 1) * 4 + F.smooth_l1_loss(got, want, beta=0.1)
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 2.0)
        opt.step()
        step += 1
        if step % 200 == 0:
            print(f"step {step} {done:.0%} loss {loss.item():.4f}", flush=True)
    net.eval()
    torch.save(net.state_dict(), o.out)
    torch.onnx.export(net, (torch.rand(1, 3, SIZE, SIZE),), str(o.out.with_suffix(".onnx")), input_names=["image"], output_names=["grid"], external_data=False, dynamic_axes={"image": {0: "n"}, "grid": {0: "n"}}, dynamo=False)


if __name__ == "__main__":
    main()
