"""The network: from noise to a performance, step by step, listening to the voice.

The same sentence can be said with many good movements, so asking for "the" movement gives their
average, a face that barely moves. Flow matching learns the whole range instead: it starts from
random numbers (the take) and carries them to one performance that fits this voice.

It is only convolutions, about 6 seconds of hearing to each side, so a line of any length is one
pass with no joins, and the same take of the same line is always the same performance.
"""
import math

import torch
from torch import nn

from .dataset import EMOTIONS, MOVES, SOUND, STYLE


class Even(nn.Module):
    """Evens out each picture by itself, so a picture never depends on how long the line is."""

    def forward(self, x):
        x = x - x.mean(1, keepdim=True)
        return x / (x.pow(2).mean(1, keepdim=True) + 1e-5).sqrt()


class Mix(nn.Linear):
    """Mixes the channels of each picture. The same as a convolution of width 1, and trains faster."""

    def forward(self, x):
        return super().forward(x.transpose(1, 2)).transpose(1, 2)


class Block(nn.Module):
    def __init__(self, width: int, dilation: int, cond: int):
        super().__init__()
        self.near = nn.Conv1d(width, width, 7, padding=3 * dilation, dilation=dilation, groups=width)
        self.norm = Even()
        self.film = nn.Linear(cond, width * 3)
        self.up = Mix(width, width * 2)
        self.down = Mix(width * 2, width)
        nn.init.zeros_(self.film.weight)
        nn.init.zeros_(self.film.bias)

    def forward(self, x, c):
        scale, move, gate = self.film(c).unsqueeze(-1).chunk(3, 1)
        h = self.norm(self.near(x)) * (1 + scale) + move
        return x + self.down(nn.functional.gelu(self.up(h))) * (1 + gate)


class MotionModel(nn.Module):
    DILATIONS = (1, 2, 4, 8, 16, 1, 2, 4, 8, 16, 1, 2)

    def __init__(self, width: int = 192, cond: int = 128):
        super().__init__()
        self.config = {"width": width, "cond": cond}
        self.hear = nn.Sequential(nn.Conv1d(SOUND, width, 5, padding=2), nn.GELU(), nn.Conv1d(width, width, 5, padding=2))
        self.start = Mix(len(MOVES), width)
        self.cond = nn.Sequential(nn.Linear(32 + len(STYLE) + len(EMOTIONS), cond), nn.GELU(), nn.Linear(cond, cond), nn.GELU())
        self.blocks = nn.ModuleList(Block(width, d, cond) for d in self.DILATIONS)
        self.end = nn.Sequential(Even(), Mix(width, len(MOVES)))
        nn.init.zeros_(self.end[1].weight)
        nn.init.zeros_(self.end[1].bias)
        # Blinks come from the voice and the person alone, never from the take's noise.
        self.blink_in = nn.Conv1d(SOUND, 48, 5, padding=2)
        self.blink = nn.ModuleList(Block(48, d, cond) for d in (1, 2, 4, 8))
        self.blink_out = Mix(48, 1)
        nn.init.constant_(self.blink_out.bias, -4.5)
        self.register_buffer("spread", torch.ones(len(MOVES), 1))
        self.register_buffer("style_mean", torch.zeros(len(STYLE)))
        self.register_buffer("style_std", torch.ones(len(STYLE)))

    def condition(self, time, style, emotion):
        f = torch.exp(torch.arange(16, device=time.device) * (-math.log(1000) / 15)) * 100
        a = time[:, None] * f[None]
        s = (style - self.style_mean) / self.style_std
        return self.cond(torch.cat([a.sin(), a.cos(), s, emotion], 1))

    def forward(self, x, time, sound, style, emotion):
        """x: (batch, moves, pictures), scaled to one; sound: (batch, SOUND, pictures). Where x should go."""
        c = self.condition(time, style, emotion)
        h = self.start(x) + self.hear(sound)
        for b in self.blocks:
            h = b(h, c)
        return self.end(h)

    def blinking(self, sound, style, emotion):
        """How likely a blink is at each picture (logit)."""
        c = self.condition(torch.ones(len(sound), device=sound.device), style, emotion)
        h = self.blink_in(sound)
        for b in self.blink:
            h = b(h, c)
        return self.blink_out(h)[:, 0]

    @torch.no_grad()
    def perform(self, sound, style, emotion, steps: int = 8, seed: int = 0, noise=None):
        """One take, in the units of the dataset: (batch, moves, pictures)."""
        if noise is None:
            g = torch.Generator().manual_seed(seed)
            noise = torch.randn(len(sound), len(MOVES), sound.shape[-1], generator=g)
        x = noise.to(sound)
        for i in range(steps):
            t = torch.full((len(x),), i / steps, device=x.device)
            v = self(x, t, sound, style, emotion)
            t2 = torch.full((len(x),), (i + 1) / steps, device=x.device)
            v2 = self(x + v / steps, t2, sound, style, emotion) if i + 1 < steps else v
            x = x + (v + v2) / 2 / steps
        return x * self.spread


def save(model: MotionModel, path, **about) -> None:
    torch.save({"config": model.config, "weights": model.state_dict(), "about": about}, path)


def load(path) -> tuple[MotionModel, dict]:
    d = torch.load(path, map_location="cpu", weights_only=True)
    m = MotionModel(**d["config"])
    m.load_state_dict(d["weights"])
    return m.eval(), d["about"]
