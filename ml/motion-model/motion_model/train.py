"""Trains the network from random weights, or goes on from a trained one with a person's own clips.

    python -m motion_model.train data/train.npz data/base.pt --minutes 60
    python -m motion_model.train data/mine.npz data/mine.pt --from data/base.pt --minutes 10
"""
import argparse
import time
from pathlib import Path

import numpy as np
import torch

from .dataset import EMOTIONS
from .model import MotionModel, load, save

WINDOW = 256
# Below this many blinks a minute the camera missed them (people do about 10 to 30), so such clips do not teach blinking.
BLINKS_SEEN = 7


class Clips:
    def __init__(self, path: Path, training: bool):
        d = np.load(path)
        self.sound, self.move, self.blink = d["sound"], d["move"], d["blink"]
        ends = np.cumsum(d["length"])
        keep = d["training"] == training
        self.start, self.length = (ends - d["length"])[keep], d["length"][keep]
        self.style, self.emotion, self.rate = d["style"][keep], d["emotion"][keep], d["rate"][keep]
        self.name, self.speaker = d["name"][keep], d["speaker"][keep]
        self.style_mean, self.style_std = d["style_mean"], d["style_std"]
        self.chance = self.length / self.length.sum()

    def batch(self, size: int, rng: np.random.Generator):
        pick = rng.choice(len(self.start), size, p=self.chance)
        at = self.start[pick] + (rng.random(size) * (self.length[pick] - WINDOW)).astype(int)
        rows = at[:, None] + np.arange(WINDOW)
        t = lambda a: torch.from_numpy(a[rows].astype(np.float32))
        return (t(self.move).transpose(1, 2), t(self.sound).transpose(1, 2), t(self.blink),
                torch.from_numpy(self.style[pick]), torch.nn.functional.one_hot(torch.from_numpy(self.emotion[pick]), len(EMOTIONS)).float(),
                torch.from_numpy((self.rate[pick] >= BLINKS_SEEN).astype(np.float32)))


# Some processors multiply in half precision several times faster.
HALF = torch.cpu._is_amx_tile_supported() or torch.cpu._is_avx512_bf16_supported()


def losses(model, batch, noise, t):
    move, sound, blink, style, emotion, seen = batch
    x = move / model.spread
    mixed = noise * (1 - t[:, None, None]) + x * t[:, None, None]
    with torch.autocast("cpu", torch.bfloat16, enabled=HALF and move.device.type == "cpu"):
        way, shut = model(mixed, t, sound, style, emotion), model.blinking(sound, style, emotion)
    flow = ((way.float() - (x - noise)) ** 2).mean()
    b = torch.nn.functional.binary_cross_entropy_with_logits(shut.float(), blink, reduction="none")
    return flow, (b.mean(1) * seen).sum() / seen.sum().clamp(min=1)


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("data", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("--from", dest="base", type=Path)
    p.add_argument("--minutes", type=float, default=60)
    p.add_argument("--batch", type=int, default=32)
    p.add_argument("--rate", type=float, default=1e-3)
    p.add_argument("--width", type=int, default=192)
    p.add_argument("--seed", type=int, default=1)
    a = p.parse_args()
    torch.manual_seed(a.seed)
    rng = np.random.default_rng(a.seed)
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    train, held = Clips(a.data, True), Clips(a.data, False)
    if a.base:
        model, _ = load(a.base)
        model.train()
    else:
        model = MotionModel(a.width)
        rows = rng.integers(0, len(train.move), 200_000)
        model.spread.copy_(torch.from_numpy(train.move[np.sort(rows)].astype(np.float32).std(0))[:, None])
        model.style_mean.copy_(torch.from_numpy(train.style_mean))
        model.style_std.copy_(torch.from_numpy(train.style_std))
    model.to(device)
    smooth = {k: v.detach().clone() for k, v in model.state_dict().items()}
    opt = torch.optim.AdamW(model.parameters(), a.rate, betas=(0.9, 0.98), weight_decay=0.01)
    print(f"{sum(q.numel() for q in model.parameters()) / 1e6:.2f} M weights on {device}, {train.length.sum() / 108000:.1f} h", flush=True)

    fixed = None
    if len(held.start):
        r = np.random.default_rng(0)
        g = torch.Generator().manual_seed(0)
        fixed = []
        for _ in range(8):
            b = held.batch(32, r)
            fixed.append((b, torch.randn(b[0].shape, generator=g), (torch.arange(32) + 0.5) / 32))

    @torch.no_grad()
    def check() -> str:
        if not fixed:
            return ""
        keep = {k: v.clone() for k, v in model.state_dict().items()}
        model.load_state_dict(smooth)
        model.eval()
        got = np.mean([[float(v) for v in losses(model, [q.to(device) for q in b], n.to(device), t.to(device))] for b, n, t in fixed], 0)
        model.load_state_dict(keep)
        model.train()
        return f"  held out: move {got[0]:.4f} blink {got[1]:.4f}"

    start, step, seen, shown = time.time(), 0, [], time.time()
    total = a.minutes * 60
    while (gone := time.time() - start) < total:
        warm = min(1, (step + 1) / 500)
        for q in opt.param_groups:
            q["lr"] = a.rate * warm * (0.5 * (1 + np.cos(np.pi * gone / total)) * 0.98 + 0.02)
        b = [q.to(device) for q in train.batch(a.batch, rng)]
        # Now and then the voice is taken away, so the network also knows how a face rests and listens.
        gone_quiet = (torch.rand(len(b[1]), device=device) < 0.08)[:, None, None]
        b[1] = torch.where(gone_quiet, torch.zeros_like(b[1]), b[1])
        t = torch.sigmoid(torch.randn(len(b[0]), device=device))
        flow, blink = losses(model, b, torch.randn_like(b[0]), t)
        opt.zero_grad(set_to_none=True)
        (flow + blink).backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        opt.step()
        step += 1
        keep = min(0.999, step / (step + 20))
        with torch.no_grad():
            for k, v in model.state_dict().items():
                smooth[k].lerp_(v, 1 - keep)
        seen.append((flow.item(), blink.item()))
        if time.time() - shown > 60:
            shown = time.time()
            m = np.mean(seen, 0)
            seen = []
            print(f"{gone / 60:5.1f} min  step {step}  move {m[0]:.4f} blink {m[1]:.4f}{check()}", flush=True)
            save_smooth(model, smooth, a.out, step, train)
    print(f"end  step {step}{check()}")
    save_smooth(model, smooth, a.out, step, train)


def save_smooth(model, smooth, out: Path, step: int, train: Clips) -> None:
    copy = MotionModel(**model.config)
    copy.load_state_dict({k: v.cpu() for k, v in smooth.items()})
    part = out.with_suffix(".part")
    save(copy, part, steps=step, hours=float(train.length.sum() / 108000), people=len(set(train.speaker.tolist())))
    part.rename(out)


if __name__ == "__main__":
    main()
