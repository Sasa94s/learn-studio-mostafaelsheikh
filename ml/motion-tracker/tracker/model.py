"""The face network. Every weight starts random: no pretrained backbone and no teacher model."""

from __future__ import annotations

import torch
from torch import nn

from .labels import SHAPES

#: Side of the maps the landmarks are read from, and how far they reach: a little past the picture.
MAP = 32
REACH = 1.2


def conv(cin: int, cout: int, stride: int = 1) -> nn.Sequential:
    return nn.Sequential(nn.Conv2d(cin, cout, 3, stride, 1, bias=False), nn.BatchNorm2d(cout), nn.ReLU(inplace=True))


class Residual(nn.Module):
    """Two plain 3 x 3 convolutions. They run faster on Apple GPUs and WebGPU than depthwise ones."""

    def __init__(self, c: int):
        super().__init__()
        self.body = nn.Sequential(conv(c, c), nn.Conv2d(c, c, 3, 1, 1, bias=False), nn.BatchNorm2d(c))

    def forward(self, x):
        return torch.relu(x + self.body(x))


class FaceNet(nn.Module):
    """128 x 128 RGB face crop -> 52 face shapes (0 to 1), head pitch/yaw/roll, and landmarks.

    The landmarks are not used by the app's animation. They teach the network where the lips and
    lids are, and they place the next picture's crop.
    """

    def __init__(self, points: int, width: float = 1.0):
        super().__init__()
        c = [max(8, int(k * width)) for k in (24, 48, 96, 160, 256)]
        self.points = points
        self.stages = nn.Sequential(
            conv(3, c[0], 2),
            conv(c[0], c[1], 2), Residual(c[1]),
            conv(c[1], c[2], 2), Residual(c[2]),
            conv(c[2], c[3], 2), Residual(c[3]),
            conv(c[3], c[4], 2), Residual(c[4]),
        )
        # The 4 x 4 grid is kept, not averaged away: where the mouth moved is the signal.
        self.neck = nn.Sequential(nn.Conv2d(c[4], 48, 1), nn.BatchNorm2d(48), nn.ReLU(inplace=True), nn.Flatten(), nn.Linear(48 * 16, 384), nn.ReLU(inplace=True))
        self.shapes = nn.Linear(384 + points * 2, len(SHAPES))
        self.pose = nn.Linear(384, 3)
        # Points are placed on a 32 x 32 map each, so they follow the picture instead of being
        # guessed from the 4 x 4 grid by one flat layer.
        self.lateral = nn.ModuleList(nn.Conv2d(k, 64, 1) for k in c[1:])
        self.smooth = nn.ModuleList(conv(64, 64) for _ in c[1:-1])
        self.maps = nn.Conv2d(64, points, 1)
        at = ((torch.arange(MAP) + 0.5) / MAP - 0.5) * REACH + 0.5
        self.register_buffer("at", at, persistent=False)

    def place(self, levels):
        """Each point is the average place of its map, weighted by how sure each cell is."""
        h = self.lateral[-1](levels[-1])
        for lateral, smooth, x in zip(reversed(self.lateral[:-1]), reversed(self.smooth), reversed(levels[:-1])):
            h = smooth(lateral(x) + nn.functional.interpolate(h, scale_factor=2.0, mode="nearest"))
        self.seen = self.maps(h).flatten(2).float()  # kept for training: how sure each cell is, before the softmax
        p = torch.softmax(self.seen, 2).view(-1, self.points, MAP, MAP)
        return torch.stack([(p.sum(2) * self.at).sum(2), (p.sum(3) * self.at).sum(2)], 2)

    def forward(self, x):
        """`x` is RGB, 0 to 1."""
        x, levels = (x - 0.5) * 4, []
        for i, stage in enumerate(self.stages):
            x = stage(x)
            if i in (2, 4, 6, 8):
                levels.append(x)
        h, points = self.neck(x), self.place(levels)
        # Shapes also see where the points are, measured from their own middle.
        near = (points - points.mean(1, keepdim=True)).flatten(1).detach() * 4
        return torch.sigmoid(self.shapes(torch.cat([h, near.to(h.dtype)], 1))), self.pose(h), points


class HandNet(FaceNet):
    """128 x 128 RGB hand crop -> the hand's 21 points: x and y (0 to 1), their depth from the wrist in
    the same unit (+ is farther), and whether it is a left hand (above 0)."""

    def __init__(self, width: float = 1.0):
        super().__init__(21, width)
        self.shapes = nn.Linear(384 + 42, 21)
        self.pose = nn.Linear(384, 1)

    def forward(self, x):
        x, levels = (x - 0.5) * 4, []
        for i, stage in enumerate(self.stages):
            x = stage(x)
            if i in (2, 4, 6, 8):
                levels.append(x)
        h, points = self.neck(x), self.place(levels)
        near = (points - points[:, :1]).flatten(1).detach() * 4
        depth = self.shapes(torch.cat([h, near.to(h.dtype)], 1)).float()
        return torch.cat([points, (depth - depth[:, :1])[..., None]], 2), self.pose(h)[:, 0]
