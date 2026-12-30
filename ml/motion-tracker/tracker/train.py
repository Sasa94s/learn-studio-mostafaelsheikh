"""Trains the face network from random weights on drawn faces."""

from __future__ import annotations

import argparse
import time
from pathlib import Path

import numpy as np
import torch
from torch.nn import functional as F

from .labels import LIP_SHAPES, POINT_MIRROR, SHAPES, mirror_index
from .model import FaceNet


def device() -> str:
    return "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("data", type=Path)
    a.add_argument("out", type=Path)
    a.add_argument("--epochs", type=int, default=10)
    a.add_argument("--batch", type=int, default=128)
    a.add_argument("--lr", type=float, default=3e-3)
    a.add_argument("--width", type=float, default=1.0)
    a.add_argument("--minutes", type=float, default=0, help="stop within this time; the learning rate follows the clock")
    a.add_argument("--start", type=Path, help="go on from an earlier network of ours, instead of random weights")
    o = a.parse_args()
    dev = device()
    torch.manual_seed(0)
    images = np.load(o.data / "images.npy", mmap_mode="r")
    y = {k: torch.from_numpy(np.load(o.data / f"{k}.npy")).float() for k in ("shapes", "pose", "points")}
    net = FaceNet(y["points"].shape[1], o.width).to(dev)
    mean = y["shapes"].mean(0).clamp(0.01, 0.99)
    net.shapes.bias.data = torch.logit(mean).to(dev)  # start from the average face
    if o.start:
        old, now = torch.load(o.start, map_location=dev, weights_only=True)["model"], net.state_dict()
        # Parts whose design changed since then start random again.
        net.load_state_dict({k: old[k] if k in old and old[k].shape == v.shape else v for k, v in now.items()})
    spread = (((y["shapes"] - y["shapes"].mean(0)) ** 2).mean(0) * torch.tensor([2.0 if s in LIP_SHAPES else 1.0 for s in SHAPES])).mean()
    print(f"answering the average face would score {spread:.4f}", flush=True)
    opt = torch.optim.AdamW(net.parameters(), o.lr, weight_decay=0.02)
    weight = torch.tensor([2.0 if s in LIP_SHAPES else 1.0 for s in SHAPES], device=dev)
    flip = torch.from_numpy(mirror_index())
    steps, step, start = o.epochs * (len(images) // o.batch), 0, time.time()
    print(f"{dev}, {sum(p.numel() for p in net.parameters()) / 1e6:.2f} M weights, {len(images)} faces, {steps} steps", flush=True)
    done = 0.0
    while done < 1:
        order = np.random.default_rng(step).permutation(len(images))
        for b in range(0, len(order) - o.batch + 1, o.batch):
            done = max(step / steps, (time.time() - start) / 60 / o.minutes if o.minutes else 0)
            if done >= 1:
                break
            for g in opt.param_groups:
                g["lr"] = o.lr * min(1, (step + 1) / 200) * (0.5 + 0.5 * np.cos(np.pi * done))
            idx = np.sort(order[b : b + o.batch])
            x = torch.from_numpy(images[idx]).to(dev).permute(0, 3, 1, 2).float() / 255
            i = torch.from_numpy(idx)
            t_shapes, t_pose, t_points = (y[k][i] for k in ("shapes", "pose", "points"))
            if torch.rand(()) < 0.5:  # a flipped face is a new face, with left and right swapped
                x = x.flip(3)
                t_shapes = t_shapes[:, flip]
                t_pose = t_pose * torch.tensor([1.0, -1.0, -1.0])
                t_points = t_points[:, POINT_MIRROR] * torch.tensor([-1.0, 1.0]) + torch.tensor([1.0, 0.0])
            # The same face a little larger, smaller or aside: the points have to follow exactly.
            zoom, shift = torch.empty(len(x), 1, 1).uniform_(0.85, 1.2), torch.empty(len(x), 1, 2).uniform_(-0.05, 0.05)
            t_points = (t_points - 0.5) * zoom + 0.5 + shift
            theta = torch.cat([torch.eye(2) / zoom, (-2 * shift / zoom).transpose(1, 2)], 2)
            x = F.grid_sample(x, F.affine_grid(theta.to(dev), list(x.shape), align_corners=False), padding_mode="border", align_corners=False)
            t_shapes, t_pose, t_points = t_shapes.to(dev), t_pose.to(dev), t_points.to(dev)
            with torch.autocast(dev, torch.bfloat16, enabled=dev != "mps"):
                shapes, pose, points = (t.float() for t in net(x))
            # Squared error, not absolute: most shapes are 0 in most faces, and absolute error is
            # smallest when the network answers 0 to everything.
            loss_s = ((shapes - t_shapes) ** 2 * weight).mean()
            loss_p = F.smooth_l1_loss(pose, t_pose, beta=0.1)
            loss_m = F.smooth_l1_loss(points, t_points, beta=0.01)
            loss = loss_s * 20 + loss_p + loss_m * 12
            opt.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 2.0)
            opt.step()
            step += 1
            if step % 100 == 0:
                print(f"step {step} {done:.0%} shapes {loss_s.item():.4f} pose {loss_p.item():.4f} points {loss_m.item():.4f} {(time.time() - start) / 60:.1f} min", flush=True)
    o.out.parent.mkdir(parents=True, exist_ok=True)
    torch.save({"model": net.state_dict(), "points": net.points, "width": o.width, "steps": step, "faces": len(images)}, o.out)


if __name__ == "__main__":
    main()
