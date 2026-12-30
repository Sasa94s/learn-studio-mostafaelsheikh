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


def seen_again(x, pose, points):
    """The same faces a little larger, smaller, aside or tilted, as from one video picture to the next.

    Also returns what takes the new points back: `(points - move) @ turn`.
    """
    n = len(x)
    zoom, shift = torch.empty(n, 1, 1).uniform_(0.85, 1.2), torch.empty(n, 1, 2).uniform_(-0.05, 0.05)
    a = torch.empty(n).uniform_(-0.25, 0.25)
    c, s, zero = a.cos(), a.sin(), torch.zeros(n)
    turn = torch.stack([c, -s, s, c], 1).view(n, 2, 2)  # clockwise in the picture, where y points down
    points = (points - 0.5) @ turn.transpose(1, 2) * zoom + 0.5 + shift
    grid = F.affine_grid(torch.cat([turn.transpose(1, 2) / zoom, -2 * turn.transpose(1, 2) @ shift.transpose(1, 2) / zoom], 2).to(x.device), list(x.shape), align_corners=False)
    x = F.grid_sample(x, grid, padding_mode="border", align_corners=False)
    x = (x * torch.empty(n, 1, 1, 1).uniform_(0.85, 1.15).to(x.device) + torch.randn_like(x) * 0.015).clamp(0, 1)
    # Tilting the picture turns the head about the camera's axis: + roll is the other way round.
    (sp, sy, sr), (cp, cy, cr) = pose.sin().unbind(1), pose.cos().unbind(1)
    r = torch.stack([cy * cr + sy * sp * sr, -cy * sr + sy * sp * cr, sy * cp, cp * sr, cp * cr, -sp, -sy * cr + cy * sp * sr, sy * sr + cy * sp * cr, cy * cp], 1).view(n, 3, 3)
    r = torch.stack([c, s, zero, -s, c, zero, zero, zero, zero + 1], 1).view(n, 3, 3) @ r
    pose = torch.stack([torch.asin(-r[:, 1, 2].clamp(-1, 1)), torch.atan2(r[:, 0, 2], r[:, 2, 2]), torch.atan2(r[:, 1, 0], r[:, 1, 1])], 1)
    return x, pose, points, ((turn / zoom).to(x.device), (0.5 + shift).to(x.device))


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
    a.add_argument("--pairs", type=float, default=0, help="how strongly two looks at one face must agree; 0 looks once")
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
            if o.pairs:  # every face twice, seen two ways
                x, t_shapes, t_pose, t_points = (torch.cat([t, t]) for t in (x, t_shapes, t_pose, t_points))
            x, t_pose, t_points, back = seen_again(x, t_pose, t_points)
            t_shapes, t_pose, t_points = t_shapes.to(dev), t_pose.to(dev), t_points.to(dev)
            with torch.autocast(dev, torch.bfloat16, enabled=dev != "mps"):
                shapes, pose, points = (t.float() for t in net(x))
            # Squared error, not absolute: most shapes are 0 in most faces, and absolute error is
            # smallest when the network answers 0 to everything.
            loss_s = ((shapes - t_shapes) ** 2 * weight).mean()
            loss_p = F.smooth_l1_loss(pose, t_pose, beta=0.1)
            loss_m = F.smooth_l1_loss(points, t_points, beta=0.01)
            # How far apart the lips are matters more than where they are: speech is read from it.
            apart = lambda p: p[:, 61:64] - p[:, [67, 66, 65]]  # noqa: E731
            loss_g = F.smooth_l1_loss(apart(points), apart(t_points), beta=0.005)
            loss = loss_s * 20 + loss_p + loss_m * 12 + loss_g * 6
            if o.pairs:  # both looks have to agree on the face, or the points shake in a video
                one, two = (((points - back[1]) @ back[0])).chunk(2)
                a, b = shapes.chunk(2)
                loss = loss + F.smooth_l1_loss(one, two, beta=0.005) * o.pairs + ((a - b) ** 2).mean() * 10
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
