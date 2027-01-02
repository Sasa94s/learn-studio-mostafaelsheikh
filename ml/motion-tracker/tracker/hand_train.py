"""Trains the hand network from random weights, and writes it for the app.

    python -m tracker.hand_train data/hands/train data/hand.pt --minutes 90   # also writes hand.onnx
    python -m tracker.hand_train data/fresh data/hand.pt --fresh 40000 --width 1.6 --minutes 480   # little disk
"""

from __future__ import annotations

import argparse
import math
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import torch
from torch.nn import functional as F

from .hand_synth import NET, SIZE
from .model import MAP, REACH, HandNet
from .realphotos import FILL
from .train import device

#: The point each point hangs from, so the direction of every bone can be taught.
PARENT = [0, 0, 1, 2, 3, 0, 5, 6, 7, 0, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19]


def smear(x: torch.Tensor, share: float = 0.4, far: float = 0.2) -> torch.Tensor:
    """Some of the pictures as a camera sees a hand that moves while the shutter is open, up to `far` of the
    picture. The hand stays where it was in the middle of that time, so the points do not change."""
    hit = torch.rand(len(x)) < share
    n = int(hit.sum())
    if not n:
        return x
    a = torch.rand(n) * 2 * np.pi
    go = torch.stack([a.cos(), a.sin()], 1) * torch.rand(n, 1) * far * 2  # the grid is 2 wide
    eye = torch.eye(2).expand(n, 2, 2)
    some = x[hit.to(x.device)]
    blurred = sum(F.grid_sample(some, F.affine_grid(torch.cat([eye, (go * s)[..., None]], 2), list(some.shape), align_corners=False).to(x.device), padding_mode="border", align_corners=False) for s in np.linspace(-0.5, 0.5, 9)) / 9
    x = x.clone()
    x[hit.to(x.device)] = blurred
    return x


def cut_off(x: torch.Tensor, flat: torch.Tensor, share: float = 0.35) -> tuple[torch.Tensor, torch.Tensor]:
    """Some of the hands reach out of the camera's picture, mostly at the bottom: what is past the edge is black.
    The points stay where they are. Also gives the points as far as they can be seen, for half of the cut hands:
    the finder frames only what it sees."""
    n, size = len(x), x.shape[-1]
    hit, side = torch.rand(n) < share, torch.randint(0, 6, (n,)).clamp(max=3)  # left, right, top, or bottom (3, 4, 5)
    lo, hi = flat.amin(1), flat.amax(1)
    deep = torch.empty(n).uniform_(0.05, 0.45)
    at, axis = (torch.arange(size) + 0.5) / size, (side > 1).long()
    first = side % 2 == 0
    rows = torch.arange(n)
    edge = torch.where(first, lo[rows, axis] + deep * (hi - lo)[rows, axis], hi[rows, axis] - deep * (hi - lo)[rows, axis])
    keep = torch.where(first[:, None], at > edge[:, None], at < edge[:, None]) | ~hit[:, None]
    mask = torch.where(axis[:, None, None] == 1, keep[:, :, None], keep[:, None, :])
    seen, framed = flat.clone(), hit & (torch.rand(n) < 0.5)
    along = seen[rows, :, axis]
    seen[rows, :, axis] = torch.where(framed[:, None], torch.where(first[:, None], along.maximum(edge[:, None]), along.minimum(edge[:, None])), along)
    return x * mask[:, None].to(x.device), seen


def look_again(x: torch.Tensor, points: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
    """What the network reads of each picture: the hand filling it about as `bounds` gives, mostly turned
    so the fingers point up, as the app turns it once it has seen the hand. The rest are turned any way,
    as at the first look. Depth grows with the picture."""
    n, flat = len(x), points[..., :2]
    x, seen = cut_off(x, flat)
    along = flat[:, 9] - flat[:, 0]
    a = torch.where(torch.rand(n) < 0.6, -np.pi / 2 - torch.atan2(along[:, 1], along[:, 0]) + torch.randn(n) * 0.35, torch.rand(n) * 2 * np.pi)
    c, s = a.cos(), a.sin()
    turn = torch.stack([c, -s, s, c], 1).view(n, 2, 2)
    flat, seen = flat @ turn.transpose(1, 2), seen @ turn.transpose(1, 2)
    lo, hi = seen.amin(1), seen.amax(1)
    zoom = FILL / (hi - lo).amax(1).clamp(min=0.05) * torch.empty(n).uniform_(0.8, 1.2)
    middle = (lo + hi) / 2 + torch.empty(n, 2).uniform_(-0.07, 0.07) / zoom[:, None]
    zoom, points = zoom[:, None, None], points[..., 2:]
    # From a place in the new picture (-1 to 1) back to the old one.
    back = turn.transpose(1, 2)
    grid = F.affine_grid(torch.cat([back / zoom, 2 * back @ middle[..., None] - 1], 2), [n, 3, NET, NET], align_corners=False).to(x.device)
    x = F.grid_sample(x, grid, padding_mode="zeros", align_corners=False)
    x = smear(x)
    x = (x * torch.empty(n, 1, 1, 1).uniform_(0.7, 1.3).to(x.device) + torch.randn_like(x) * 0.01).clamp(0, 1)
    return x, torch.cat([(flat - middle[:, None]) * zoom + 0.5, points * zoom], 2)


def nudge(x: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
    """The same picture as the next one of a video might show it: a little moved, turned, enlarged, lit and
    grained. A point p of the old picture is at (p - 0.5) @ turn + go in the new one."""
    n = len(x)
    a, zoom = torch.randn(n) * 0.05, 1 + torch.randn(n) * 0.03
    go = 0.5 + torch.randn(n, 2) * 0.02
    c, s = a.cos() * zoom, a.sin() * zoom
    turn = torch.stack([c, s, -s, c], 1).view(n, 2, 2)
    back = torch.linalg.inv(turn).transpose(1, 2)  # from a place in the new picture to the old one
    grid = F.affine_grid(torch.cat([back, -2 * back @ (go - 0.5)[..., None]], 2), list(x.shape), align_corners=False).to(x.device)
    x = F.grid_sample(x, grid, padding_mode="zeros", align_corners=False)
    x = (x * torch.empty(n, 1, 1, 1).uniform_(0.93, 1.07).to(x.device) + torch.randn_like(x) * 0.02).clamp(0, 1)
    return x, turn, go


def map_loss(seen: torch.Tensor, flat: torch.Tensor) -> torch.Tensor:
    """Every cell learns whether the point is in it. From the average place alone a network that cannot
    tell one finger from another answers with the middle of the hand, and stays there."""
    at = ((torch.arange(MAP, device=flat.device) + 0.5) / MAP - 0.5) * REACH + 0.5
    x, y = ((flat[..., i, None] - at) / (REACH / MAP) for i in (0, 1))
    near = torch.exp(-0.5 * (x[:, :, None, :] ** 2 + y[:, :, :, None] ** 2)).flatten(2)
    total = near.sum(2, keepdim=True)
    inside = total[..., 0] > 0.5  # a point past the map's edge has no cell
    each = -(near / total.clamp(min=1e-6) * torch.log_softmax(seen, 2)).sum(2)
    return each[inside].mean()


def widen(old: torch.Tensor, new: torch.Tensor) -> torch.Tensor:
    """The old weights inside a wider layer: it answers as before, and the added channels are free to learn.
    A layer that changed in another way starts anew."""
    if old.shape == new.shape:
        return old
    if old.dim() != new.dim() or any(a > b for a, b in zip(old.shape, new.shape)) or old.shape[2:] != new.shape[2:]:
        return new
    out = new.clone()
    if old.dim() > 1:
        out[: len(old)] = 0  # what was there does not listen to the added channels yet
        out[: len(old), : old.shape[1]] = old
    else:
        out[: len(old)] = old
    return out


def rough(x: torch.Tensor) -> torch.Tensor:
    """Makes real photos harder than they were when our network gave their points: other light and colour,
    a smaller or smeared picture, and a patch over a part."""
    n, size = len(x), x.shape[-1]
    x = (x * torch.empty(n, 3, 1, 1).uniform_(0.75, 1.25)).clamp(0, 1) ** torch.empty(n, 1, 1, 1).uniform_(0.6, 1.6)
    for i in range(n):
        if torch.rand(()) < 0.5:
            small = F.interpolate(x[i : i + 1], size=int(torch.randint(size // 4, size, ())), mode="area")
            x[i] = F.interpolate(small, size=size, mode="bilinear", align_corners=False)[0]
        if torch.rand(()) < 0.3:
            h, w = torch.randint(size // 10, size // 3, (2,)).tolist()
            top, side = int(torch.randint(0, size - h, ())), int(torch.randint(0, size - w, ()))
            x[i, :, top : top + h, side : side + w] = torch.rand(3, 1, 1)
    return x


class Fresh:
    """Draws small sets of new hands while the network trains on the last one, so a night of new pictures
    needs the disk space of two sets only. It never starts a set that would leave less than `spare` GB."""

    def __init__(self, folder: Path, count: int, seed: int, spare: float = 6):
        self.folder, self.count, self.seed, self.spare, self.job = folder, count, seed, spare, None
        self.have = None
        self.beside = max(1, os.cpu_count() - 3)  # cores that draw while the network trains
        folder.mkdir(parents=True, exist_ok=True)
        for old in folder.glob("set-*"):  # left by a stopped run
            shutil.rmtree(old)

    def _draw(self, workers: int) -> None:
        if shutil.disk_usage(self.folder).free / 1e9 - self.count * SIZE * SIZE * 3 / 1e9 < self.spare:
            return
        self.next = self.folder / f"set-{self.seed}"
        cmd = [sys.executable, "-m", "tracker.hand_synth", str(self.next), "--count", str(self.count), "--seed", str(self.seed), "--workers", str(workers)]
        self.job = subprocess.Popen(["nice", "-n", "10", *cmd], stdout=subprocess.DEVNULL)
        self.seed += 1

    def new(self, wait: bool = False):
        """A newly drawn set, or None while there is none yet."""
        if self.job is None:
            self._draw(os.cpu_count() if wait else self.beside)
        if self.job is None:
            if wait:
                raise SystemExit("not enough free disk space to draw a set")
            return None
        if not wait and self.job.poll() is None:
            return None
        if self.job.wait():
            raise SystemExit("drawing a set failed")
        sets, old, self.job = _load(self.next), self.have, None
        self.have = self.next
        if old:
            shutil.rmtree(old)
        self._draw(self.beside)
        return sets

    def close(self) -> None:
        if self.job:
            self.job.terminate()
            self.job.wait()


def _load(folder: Path):
    return np.load(folder / "images.npy", mmap_mode="r"), torch.from_numpy(np.load(folder / "points.npy")), torch.from_numpy(np.load(folder / "left.npy")).float()


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("data", type=Path)
    a.add_argument("out", type=Path)
    a.add_argument("--minutes", type=float, default=90)
    a.add_argument("--batch", type=int, default=128)
    a.add_argument("--lr", type=float, default=3e-3)
    a.add_argument("--fresh", type=int, default=0, help="draw sets of this many while training; the data folder holds them")
    a.add_argument("--width", type=float, default=1.0)
    a.add_argument("--resume", action="store_true", help="go on where a stopped run of this command was")
    a.add_argument("--photos", type=Path, help="real photos with the points our own network gave them (tracker.hand_look); half of every batch")
    a.add_argument("--steady", type=float, default=0.5, help="share of the pictures that are seen twice, a little moved")
    a.add_argument("--start", type=Path, help="go on from an earlier hand or face network of ours; the parts that fit are kept")
    o = a.parse_args()
    dev = device()
    torch.manual_seed(0)
    net = HandNet(o.width).to(dev)
    if o.start:
        old, now = torch.load(o.start, weights_only=True, map_location=dev), net.state_dict()
        old = old.get("model", old)
        net.load_state_dict({k: widen(old[k], v) if k in old else v for k, v in now.items()})
    opt = torch.optim.AdamW(net.parameters(), o.lr, weight_decay=0.02)
    start, step, done, order = time.time(), 0, 0.0, np.array([], int)
    state = o.out.with_suffix(".state")
    if o.resume and state.exists():
        old = torch.load(state, weights_only=True, map_location="cpu")
        net.load_state_dict(old["net"])
        opt.load_state_dict(old["opt"])
        start, step = time.time() - old["seconds"], old["step"]
        torch.manual_seed(step)
    # What is saved is the average of the last thousand or so steps: single steps jump about.
    calm = old["calm"] if o.resume and state.exists() else net.state_dict()
    calm = {k: v.detach().clone().to(dev) for k, v in calm.items()}
    fresh = Fresh(o.data, o.fresh, 1000 + step) if o.fresh else None
    drawing = time.time()
    images, truth, left = fresh.new(wait=True) if fresh else _load(o.data)
    start += time.time() - drawing  # waiting for the first set is not training
    photos = _load(o.photos) if o.photos else None
    while done < 1:
        done = min((time.time() - start) / 60 / o.minutes, 1)
        for g in opt.param_groups:
            g["lr"] = o.lr * min(1, (step + 1) / 200) * (0.5 + 0.5 * math.cos(math.pi * done))
        more = fresh.new() if fresh and step % 50 == 0 else None
        if more:
            (images, truth, left), order = more, order[:0]
            print(f"step {step} a new set of {len(images)}", flush=True)
        drawn = o.batch // 2 if photos else o.batch
        if len(order) < drawn:
            order = np.random.default_rng(step).permutation(len(images))
        idx, order = np.sort(order[:drawn]), order[drawn:]
        x, t, side = torch.from_numpy(images[idx]).permute(0, 3, 1, 2).float() / 255, truth[idx].clone(), left[idx]
        if photos:
            i = np.random.default_rng(step).integers(len(photos[1]), size=o.batch - drawn)
            i.sort()
            real = torch.from_numpy(photos[0][i]).permute(0, 3, 1, 2).float() / 255
            x, t, side = torch.cat([x, rough(real)]), torch.cat([t, photos[1][i]]), torch.cat([side, photos[2][i]])
        x = x.to(dev)
        if torch.rand(()) < 0.5:  # in a mirror a right hand is a left hand
            x, side = x.flip(3), 1 - side
            t[..., 0] = 1 - t[..., 0]
        x, t = look_again(x, t)
        t, side = t.to(dev), side.to(dev)
        # Half of the pictures are seen twice, a little moved: the two answers must be the same hand.
        again = torch.randperm(len(x))[: int(len(x) * o.steady)]
        other, turn, go = nudge(x[again.to(dev)])
        with torch.autocast(dev, torch.bfloat16, enabled=dev != "mps"):
            p, s = net(torch.cat([x, other]))
        p, s = p.float(), s.float()
        seen, net.seen = net.seen, None
        p, p2, s = p[: len(x)], p[len(x) :], s[: len(x)]
        still = F.smooth_l1_loss(p2[..., :2], (p[again.to(dev)][..., :2] - 0.5) @ turn.to(dev) + go.to(dev)[:, None], beta=0.002) if len(again) else p.sum() * 0
        flat = F.smooth_l1_loss(p[..., :2], t[..., :2], beta=0.01)
        depth = F.smooth_l1_loss(p[..., 2], t[..., 2], beta=0.02)
        bones = F.smooth_l1_loss(p - p[:, PARENT], t - t[:, PARENT], beta=0.01)
        maps = map_loss(seen[: len(x)], t[..., :2])
        loss = flat * 12 + depth * 4 + bones * 6 + F.binary_cross_entropy_with_logits(s, side) * 0.1 + maps * 0.3 + still * 20
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 2.0)
        opt.step()
        step += 1
        with torch.no_grad():
            for k, v in net.state_dict().items():
                if v.is_floating_point():
                    calm[k].lerp_(v.to(calm[k].device), 0.001)
                else:
                    calm[k].copy_(v)
        if step % 200 == 0:
            print(f"step {step} {done:.0%} points {flat.item():.4f} depth {depth.item():.4f} bones {bones.item():.4f} still {still.item():.4f} maps {maps.item():.2f} side right {((s > 0) == (side > 0.5)).float().mean():.0%}", flush=True)
            torch.save(calm, o.out)
            part = state.with_suffix(".part")
            torch.save({"net": net.state_dict(), "calm": calm, "opt": opt.state_dict(), "seconds": float(time.time() - start), "step": step}, part)
            part.replace(state)
    state.unlink(missing_ok=True)
    if fresh:
        fresh.close()
    net.load_state_dict(calm)
    net.cpu().eval()
    torch.save(net.state_dict(), o.out)
    torch.onnx.export(net, (torch.rand(1, 3, 128, 128),), str(o.out.with_suffix(".onnx")), input_names=["image"], output_names=["points", "left"], external_data=False,
                      dynamic_axes={k: {0: "n"} for k in ("image", "points", "left")}, dynamo=False)


if __name__ == "__main__":
    main()
