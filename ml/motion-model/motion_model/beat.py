"""Reads BEAT (Apache-2.0) from Hugging Face one clip at a time and keeps only small numbers.

The set is 85 GB. Each clip is downloaded, turned into 30 rows a second and thrown away, so nothing
large touches the disk. A clip that is already there is skipped, so the command can be run again.

    python -m motion_model.beat data/beat --workers 16
"""
import argparse
import json
import re
import struct
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

import numpy as np
from scipy.signal import resample_poly

from . import audio, bvh
from .channels import FPS

REPO = "haiyangliu0/BEAT"  # also known as H-Liu1997/BEAT; the old name costs a second request for each file
ROOT = "beat_english_v0.2.1/beat_english_v0.2.1"
PARTS = ("wav", "json", "bvh", "TextGrid", "csv")


def fetch(url: str, tries: int = 12) -> tuple[bytes, str]:
    for i in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=120) as r:
                return r.read(), r.headers.get("Link", "")
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504):
                raise
            time.sleep(float(e.headers.get("Retry-After") or 5) + i)
        except OSError:
            time.sleep(2 + 2 * i)
    raise RuntimeError(f"no answer from {url}")


def listing() -> dict[str, set[str]]:
    clips: dict[str, set[str]] = {}
    url = f"https://huggingface.co/api/datasets/{REPO}/tree/main/{ROOT}?recursive=true&limit=1000"
    while url:
        body, link = fetch(url)
        for f in json.loads(body):
            stem, _, part = f["path"].removeprefix(ROOT + "/").rpartition(".")
            if part in PARTS:
                clips.setdefault(stem, set()).add(part)
        m = re.search(r'<([^>]+)>; rel="next"', link)
        url = m.group(1) if m else None
    return clips


def words(grid: str) -> tuple[np.ndarray, list[str]]:
    """Start and end (seconds) of each spoken word."""
    first = grid.split("item [2]:")[0]
    found = re.findall(r'xmin = ([\d.]+)\s+xmax = ([\d.]+)\s+text = "([^"]*)"', first)
    said = [(float(a), float(b), w) for a, b, w in found if w.strip()]
    return np.array([s[:2] for s in said], np.float32).reshape(-1, 2), [s[2] for s in said]


def samples(wav: bytes) -> np.ndarray:
    """The sound of a .wav at 16 kHz mono. Some speakers were saved as floats, some as whole numbers."""
    at, kind, data = 12, None, b""
    while at + 8 <= len(wav):
        name, size = struct.unpack_from("<4sI", wav, at)
        if name == b"fmt ":
            kind = struct.unpack_from("<HHIIHH", wav, at + 8)
        if name == b"data":
            data = wav[at + 8 : at + 8 + size]
        at += 8 + size + size % 2
    form, channels, rate, _, _, bits = kind
    if (form, bits) == (3, 32):
        x = np.frombuffer(data[: len(data) // 4 * 4], "<f4").astype(np.float64)
    elif (form, bits) == (1, 16):
        x = np.frombuffer(data[: len(data) // 2 * 2], "<i2") / 32768
    else:
        raise ValueError(f"sound format {form} with {bits} bits is not known")
    x = x[: len(x) // channels * channels].reshape(-1, channels).mean(1)
    if rate != audio.RATE:
        x = resample_poly(x, audio.RATE, rate)
    return x


def reduce(parts: dict[str, bytes], out: str) -> float:
    sound = samples(parts["wav"])
    face = json.loads(parts["json"])
    names = face["names"]
    ft = np.array([f["time"] for f in face["frames"]])
    fv = np.array([f["weights"] for f in face["frames"]], np.float32)
    joints, deg, step = bvh.read(parts["bvh"].decode())
    body = bvh.angles(joints, deg)
    body[:, [0, 1, 2, 3, 4, 5]] = np.unwrap(body, axis=0)
    bt = np.arange(len(body)) * step
    n = int(min(len(sound) / audio.RATE, ft[-1], bt[-1]) * FPS)
    t = np.arange(n) / FPS
    # Average over a picture's length before taking 30 a second, so fast shake does not fold in.
    k = max(1, round(1 / FPS / step))
    smooth = np.stack([np.convolve(np.pad(c, (k // 2, k - 1 - k // 2), "edge"), np.ones(k) / k, "valid") for c in body.T])
    span, said = words(parts["TextGrid"].decode(errors="replace"))
    emotion = parts["csv"].decode(errors="replace").strip()
    np.savez_compressed(
        out,
        sound=audio.features(sound, n).astype(np.float16),
        face=np.stack([np.interp(t, ft, c) for c in fv.T], 1).astype(np.float16),
        face_names=names,
        body=np.stack([np.interp(t, bt, c) for c in smooth], 1).astype(np.float32),
        joints=joints,
        pose=deg[np.minimum(np.round(t / step).astype(int), len(deg) - 1)].astype(np.float16),
        words=span, said=np.array(said, dtype=str), emotion=emotion,
    )
    return n / FPS


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("out", type=Path)
    p.add_argument("--workers", type=int, default=16)
    p.add_argument("--limit", type=int)
    a = p.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    clips = sorted(s for s, parts in listing().items() if parts >= set(PARTS))[: a.limit]
    todo = [c for c in clips if not (a.out / f"{Path(c).name}.npz").exists()]
    print(f"{len(clips)} clips, {len(todo)} to read", flush=True)
    done, seconds, failed, start, lock = 0, 0.0, [], time.time(), threading.Lock()

    def one(clip: str, pool: ProcessPoolExecutor) -> None:
        nonlocal done, seconds
        try:
            base = f"https://huggingface.co/datasets/{REPO}/resolve/main/{ROOT}/{clip}"
            parts = {x: fetch(f"{base}.{x}")[0] for x in PARTS}
            part = a.out / f".{Path(clip).name}.part.npz"
            length = pool.submit(reduce, parts, str(part)).result()
            part.rename(a.out / f"{Path(clip).name}.npz")
        except Exception as e:  # one broken clip must not stop the rest; it is named at the end
            with lock:
                failed.append(f"{clip}: {e}")
                print(f"failed {failed[-1]}", flush=True)
            return
        with lock:
            done, seconds = done + 1, seconds + length
            if done % 25 == 0:
                print(f"{done}/{len(todo)}  {seconds / 3600:.1f} h of motion  {time.time() - start:.0f} s", flush=True)

    with ProcessPoolExecutor() as pool, ThreadPoolExecutor(a.workers) as net:
        list(net.map(lambda c: one(c, pool), todo))
    print(f"done: {done} clips, {seconds / 3600:.1f} h, {len(failed)} failed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
