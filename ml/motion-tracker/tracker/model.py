"""The face network. Every weight starts random: no pretrained backbone and no teacher model."""

from __future__ import annotations

import torch
from torch import nn

from .labels import SHAPES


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
        self.shapes = nn.Linear(384, len(SHAPES))
        self.pose = nn.Linear(384, 3)
        self.marks = nn.Linear(384, points * 2)

    def forward(self, x):
        """`x` is RGB, 0 to 1."""
        h = self.neck(self.stages((x - 0.5) * 4))
        return torch.sigmoid(self.shapes(h)), self.pose(h), self.marks(h).view(-1, self.points, 2) + 0.5
