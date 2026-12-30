"""Trains the hand network from random weights, and writes it for the app.

    python -m tracker.hand_train data/hands/train data/hand.pt --minutes 90   # also writes hand.onnx
"""

from __future__ import annotations

import argparse
import time
from pathlib import Path

import numpy as np
import torch
from torch.nn import functional as F

from .model import HandNet
from .train import seen_again

#: The point each point hangs from, so the direction of every bone can be taught.
PARENT = [0, 0, 1, 2, 3, 0, 5, 6, 7, 0, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19]


def look_again(x: torch.Tensor, points: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
    """The same hands a little larger, smaller, aside or tilted. Depth grows with the picture."""
    x, _, flat, (turn, _) = seen_again(x, torch.zeros(len(x), 3), points[..., :2])
    zoom = torch.linalg.det(turn.cpu()).rsqrt()[:, None, None]
    return x, torch.cat([flat, points[..., 2:] * zoom], 2)


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("data", type=Path)
    a.add_argument("out", type=Path)
    a.add_argument("--minutes", type=float, default=90)
    a.add_argument("--batch", type=int, default=128)
    a.add_argument("--lr", type=float, default=3e-3)
    a.add_argument("--start", type=Path, help="go on from an earlier hand network of ours")
    o = a.parse_args()
    torch.manual_seed(0)
    images = np.load(o.data / "images.npy", mmap_mode="r")
    truth, left = torch.from_numpy(np.load(o.data / "points.npy")), torch.from_numpy(np.load(o.data / "left.npy")).float()
    net = HandNet()
    if o.start:
        net.load_state_dict(torch.load(o.start, weights_only=True))
    opt = torch.optim.AdamW(net.parameters(), o.lr, weight_decay=0.02)
    start, step, done, order = time.time(), 0, 0.0, np.array([], int)
    while done < 1:
        done = min((time.time() - start) / 60 / o.minutes, 1)
        for g in opt.param_groups:
            g["lr"] = o.lr * min(1, (step + 1) / 200) * (0.5 + 0.5 * np.cos(np.pi * done))
        if len(order) < o.batch:
            order = np.random.default_rng(step).permutation(len(images))
        idx, order = np.sort(order[: o.batch]), order[o.batch :]
        x, t, side = torch.from_numpy(images[idx]).permute(0, 3, 1, 2).float() / 255, truth[idx].clone(), left[idx]
        if torch.rand(()) < 0.5:  # in a mirror a right hand is a left hand
            x, side = x.flip(3), 1 - side
            t[..., 0] = 1 - t[..., 0]
        x, t = look_again(x, t)
        with torch.autocast("cpu", torch.bfloat16):
            p, s = net(x)
        p, s = p.float(), s.float()
        flat = F.smooth_l1_loss(p[..., :2], t[..., :2], beta=0.01)
        depth = F.smooth_l1_loss(p[..., 2], t[..., 2], beta=0.02)
        bones = F.smooth_l1_loss(p - p[:, PARENT], t - t[:, PARENT], beta=0.01)
        loss = flat * 12 + depth * 4 + bones * 6 + F.binary_cross_entropy_with_logits(s, side) * 0.05
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 2.0)
        opt.step()
        step += 1
        if step % 200 == 0:
            print(f"step {step} {done:.0%} points {flat.item():.4f} depth {depth.item():.4f} bones {bones.item():.4f} side right {((s > 0) == (side > 0.5)).float().mean():.0%}", flush=True)
            torch.save(net.state_dict(), o.out)
    net.eval()
    torch.save(net.state_dict(), o.out)
    torch.onnx.export(net, (torch.rand(1, 3, 128, 128),), str(o.out.with_suffix(".onnx")), input_names=["image"], output_names=["points", "left"], external_data=False,
                      dynamic_axes={k: {0: "n"} for k in ("image", "points", "left")}, dynamo=False)


if __name__ == "__main__":
    main()
