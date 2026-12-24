"""Scores movements against real people the network never saw.

    python -m motion_model.evaluate data/train.npz data/base.pt --clips-dir data/beat

With `--clips-dir` (the reduced clips) the studio's own rules (scripts/rules.mjs) play the same voices.

- **like people**: how far the movements are from real ones in size, speed and jerkiness, and in which
  of them go together (a Frechet distance on 4-second pieces, 0 is the same).
- **with the voice**: a listener trained on real clips hears a voice and sees two movements, the right
  one and one from another moment of the same clip. The share it gets right; 50% is a guess.
"""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import torch
from torch import nn

from .audio import MELS
from .channels import FPS
from .dataset import MOVES, SCALE, SOUND
from .model import load
from .take import perform, style_of, tidy
from .train import HALF, Clips

PIECE = 4 * FPS


def pieces(tracks: list[np.ndarray]) -> np.ndarray:
    """One row of plain measures for each 4 seconds."""
    rows = []
    for m in tracks:
        for a in range(0, len(m) - PIECE + 1, PIECE // 2):
            x = m[a : a + PIECE]
            v = np.diff(x, axis=0) * FPS
            j = np.diff(v, axis=0)
            c = np.corrcoef(v[:, :9].T + 1e-6 * np.random.default_rng(0).normal(size=(9, len(v))))
            rows.append(np.concatenate([np.log(x.std(0) + 0.02), np.log(v.std(0) + 0.05), np.log(j.std(0) + 0.05), c[np.triu_indices(9, 1)]]))
    return np.array(rows)


def frechet(a: np.ndarray, b: np.ndarray, scale: np.ndarray) -> float:
    a, b = a / scale, b / scale
    ca, cb = np.cov(a.T), np.cov(b.T)
    w, q = np.linalg.eigh(ca)
    root = (q * np.sqrt(np.maximum(w, 0))) @ q.T
    cross = np.sqrt(np.maximum(np.linalg.eigvalsh(root @ cb @ root), 0)).sum()
    return float((((a.mean(0) - b.mean(0)) ** 2).sum() + np.trace(ca) + np.trace(cb) - 2 * cross) / a.shape[1])


class Listener(nn.Module):
    def __init__(self, width: int = 48):
        super().__init__()

        def side(size):
            layers, w = [], size
            for _ in range(4):
                layers += [nn.Conv1d(w, width, 5, stride=2 if w == width else 1, padding=2), nn.GELU(), nn.GroupNorm(4, width)]
                w = width
            return nn.Sequential(*layers)

        self.voice, self.body = side(SOUND), side(len(MOVES) * 2)
        self.join = nn.Sequential(nn.Conv1d(width * 3, width, 3, padding=1), nn.GELU(), nn.Conv1d(width, 1, 1))

    def forward(self, sound, move):
        # Speed as well as place, each scaled by its own size, so a small or a large mover is judged on timing alone.
        speed = nn.functional.pad(move[:, :, 1:] - move[:, :, :-1], (1, 0))
        scaled = [x / (x.std(2, keepdim=True) + 0.02) for x in (move - move.mean(2, keepdim=True), speed)]
        a, b = self.voice(sound), self.body(torch.cat(scaled, 1))
        return self.join(torch.cat([a, b, a * b], 1)).mean((1, 2))


def pairs(starts, lengths, size, rng):
    """Rows of the right moment and, for each, rows of another moment of the same clip."""
    pick = rng.choice(len(starts), size, p=lengths / lengths.sum())
    room = lengths[pick] - PIECE
    a = (rng.random(size) * room).astype(int)
    away = FPS + (rng.random(size) * np.maximum(1, room - 2 * FPS)).astype(int)
    b = (a + away) % np.maximum(1, room)
    at = lambda s: (starts[pick] + s)[:, None] + np.arange(PIECE)
    return at(a), at(b)


def train_listener(clips: Clips, steps: int) -> Listener:
    torch.manual_seed(0)
    net, rng = Listener(), np.random.default_rng(0)
    opt = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=0.05)
    t = lambda x: torch.from_numpy(x.astype(np.float32)).transpose(1, 2)
    for i in range(steps):
        a, b = pairs(clips.start, clips.length, 48, rng)
        s, right, wrong = t(clips.sound[a]), t(clips.move[a]), t(clips.move[b])
        with torch.autocast("cpu", torch.bfloat16, enabled=HALF):
            score = net(torch.cat([s, s]), torch.cat([right, wrong])).float()
        loss = nn.functional.softplus(score[48:] - score[:48]).mean()
        opt.param_groups[0]["lr"] = 2e-3 * (1 - i / steps)
        opt.zero_grad()
        loss.backward()
        opt.step()
    return net.eval()


@torch.no_grad()
def right_moment(net: Listener, sounds: list[np.ndarray], moves: list[np.ndarray], count: int = 1500) -> float:
    lengths = np.array([len(m) for m in moves])
    starts = np.cumsum(lengths) - lengths
    sound, move = np.concatenate(sounds).astype(np.float32), np.concatenate(moves).astype(np.float32)
    a, b = pairs(starts, lengths, count, np.random.default_rng(1))
    t = lambda x: torch.from_numpy(x).transpose(1, 2)
    return float((net(t(sound[a]), t(move[a])) > net(t(sound[a]), t(move[b]))).float().mean())


def rules(folder: Path, names: list[str]) -> dict[str, np.ndarray]:
    """The studio's rules at full strength for these clips' voices, as (pictures, MOVES)."""
    voices = []
    for name in names:
        loud = np.exp(np.load(folder / f"{name}.npz")["sound"][:, MELS].astype(np.float64))
        voices.append({"name": name, "rms": np.clip(loud / np.sort(loud)[int((len(loud) - 1) * 0.97)], 0, 1).round(3).tolist()})
    with tempfile.TemporaryDirectory() as tmp:
        (Path(tmp) / "in.json").write_text(json.dumps(voices))
        subprocess.run(["node", "--no-warnings", str(Path(__file__).parents[1] / "scripts/rules.mjs"), f"{tmp}/in.json", f"{tmp}/out.json"], check=True)
        got = json.loads((Path(tmp) / "out.json").read_text())
    out = {}
    for name, d in got.items():
        f = lambda k: np.array([p.get(k, 0) for p in d["pictures"]], np.float32)
        out[name] = np.stack([*(f(k) for k in MOVES[:6]), f("face.browDownLeft"), f("face.browInnerUp"), f("face.browOuterUpLeft"), f("face.eyeSquintLeft"),
                              f("face.eyeLookOutLeft") - f("face.eyeLookInLeft"), f("face.eyeLookUpLeft") - f("face.eyeLookDownLeft")], 1)
    return out


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("data", type=Path)
    p.add_argument("model", type=Path)
    p.add_argument("--clips-dir", type=Path)
    p.add_argument("--clips", type=int, default=40)
    p.add_argument("--steps", type=int, default=8)
    p.add_argument("--listener-steps", type=int, default=1200)
    p.add_argument("--out", type=Path)
    a = p.parse_args()
    held, train = Clips(a.data, False), Clips(a.data, True)
    model, about = load(a.model)
    keep = np.random.default_rng(3).permutation(len(held.start))[: a.clips]
    cut = [slice(held.start[i], held.start[i] + min(held.length[i], 60 * FPS)) for i in keep]
    sounds = [held.sound[c].astype(np.float32) for c in cut]
    real = [held.move[c].astype(np.float32) for c in cut]
    sets = {"people": real}
    # Once told how lively each person was, and once as the studio plays it, knowing only the voice.
    for name in ("ours, style known", "ours"):
        sets[name] = []
        for i, s in zip(keep, sounds):
            style = held.style[i] if name != "ours" else style_of(model)
            sets[name].append(perform(model, s, style, int(held.emotion[i]) if name != "ours" else 0, seed=int(i), steps=a.steps)[0] / SCALE)
    if a.clips_dir:
        got = rules(a.clips_dir, [str(held.name[i]) for i in keep])
        sets["rules"] = [got[str(held.name[i])][: len(r)] / SCALE for i, r in zip(keep, real)]
    others = [train.move[s : s + 60 * FPS].astype(np.float32) for s in train.start[:: max(1, len(train.start) // 60)]]
    base = pieces([tidy(m) for m in real])
    scale = base.std(0) + 1e-3
    listener = train_listener(train, a.listener_steps)
    result = {"other people": {"like_people": frechet(base, pieces([tidy(m) for m in others]), scale)}}
    for name, tracks in sets.items():
        smooth = [tidy(m) if name == "people" else m for m in tracks]
        speed = np.concatenate([np.abs(np.diff(m[:, :3] * SCALE[:3], axis=0)).sum(1) for m in smooth]) * FPS
        result[name] = {
            "like_people": 0.0 if name == "people" else frechet(base, pieces(smooth), scale),
            "with_the_voice": right_moment(listener, sounds, smooth),
            "head_speed_deg_s": [round(float(np.degrees(q)), 1) for q in np.percentile(speed, [50, 95])],
        }
    print(json.dumps({"model": about, "clips": len(keep), "scores": result}, indent=1))
    if a.out:
        a.out.write_text(json.dumps({"model": about, "clips": len(keep), "scores": result}, indent=1) + "\n")


if __name__ == "__main__":
    main()
