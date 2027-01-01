"""Makes the five sounds of a page walkthrough (docs/Page-Walkthrough.md).

They are made here from plain maths, with no recording of anyone's: a whoosh between parts, a click,
the keys of typing, a two-note chime when a page opens, and a pop for a label. Each is a small mono
WAV in frontend/public/walk-sounds/, with the list in frontend/src/lib/walk/sounds.json. Running it
again gives the same files, byte for byte.

    pip install numpy && python3 scripts/walk/sounds.py
"""
import hashlib
import json
import struct
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend/public/walk-sounds"
LIST = ROOT / "frontend/src/lib/walk/sounds.json"
RATE = 44100


def t(seconds):
    return np.arange(int(RATE * seconds)) / RATE


def noise(n, seed):
    return np.random.default_rng(seed).uniform(-1, 1, n)


def lowpass(x, hz):
    """One pole, its corner moving with `hz` (a number or one per sample)."""
    a = 1 - np.exp(-2 * np.pi * np.broadcast_to(hz, x.shape) / RATE)
    out = np.zeros_like(x)
    y = 0.0
    for i in range(len(x)):
        y += a[i] * (x[i] - y)
        out[i] = y
    return out


def whoosh():
    x = t(0.42)
    p = x / x[-1]
    # Air that opens and closes again, from dull to bright and back.
    band = lowpass(noise(len(x), 11), 500 + 5200 * np.sin(np.pi * p) ** 2)
    band -= lowpass(band, 180)
    return band * np.sin(np.pi * p) ** 1.6 * 2.2


def click(seed=3, pitch=1.0):
    x = t(0.07)
    body = np.sin(2 * np.pi * 1900 * pitch * x) * np.exp(-x * 95)
    tick = noise(len(x), seed) * np.exp(-x * 420) * 0.8
    thump = np.sin(2 * np.pi * 240 * pitch * x) * np.exp(-x * 70) * 0.5
    return body * 0.55 + tick + thump


def keys():
    x = np.zeros(int(RATE * 1.6))
    rng = np.random.default_rng(23)
    at = 0.0
    n = 0
    while at < 1.5:
        k = click(seed=40 + n, pitch=float(rng.uniform(0.82, 1.12))) * float(rng.uniform(0.55, 0.85))
        i = int(at * RATE)
        x[i : i + len(k)] += k[: len(x) - i]
        # People type in small runs, never like a machine.
        at += float(rng.uniform(0.055, 0.095)) + (0.06 if n % 5 == 4 else 0)
        n += 1
    return x


def chime():
    x = t(0.62)
    out = np.zeros_like(x)
    for start, hz in ((0.0, 659.25), (0.13, 987.77)):
        y = np.clip(x - start, 0, None)
        on = x >= start
        tone = np.sin(2 * np.pi * hz * y) + 0.32 * np.sin(2 * np.pi * hz * 2 * y) + 0.12 * np.sin(2 * np.pi * hz * 3.01 * y)
        out += on * tone * np.exp(-y * 7.5) * (1 - np.exp(-y * 900))
    return out * 0.6


def pop():
    x = t(0.16)
    sweep = 330 + 520 * np.exp(-x * 42)
    return np.sin(2 * np.pi * np.cumsum(sweep) / RATE) * np.exp(-x * 30) * (1 - np.exp(-x * 1200))


SOUNDS = [
    ("whoosh", "Whoosh", "هواء بين جزئين", whoosh, 0.5),
    ("click", "Click", "نقرة", click, 0.6),
    ("keys", "Typing", "كتابة على لوحة المفاتيح", keys, 0.5),
    ("chime", "Page opens", "نغمة فتح صفحة", chime, 0.5),
    ("pop", "Pop", "ظهور علامة", pop, 0.55),
]


def wav(x, peak):
    x = x / np.max(np.abs(x)) * peak
    edge = int(RATE * 0.004)
    x[:edge] *= np.linspace(0, 1, edge)
    x[-edge:] *= np.linspace(1, 0, edge)
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()
    head = b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, RATE, RATE * 2, 2, 16) + b"data" + struct.pack("<I", len(pcm))
    return head + pcm, round(len(x) * 1000 / RATE)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    listed = []
    for sound_id, label, arabic, make, peak in SOUNDS:
        data, ms = wav(make(), peak)
        (OUT / f"{sound_id}.wav").write_bytes(data)
        listed.append({"id": sound_id, "label": label, "arabic": arabic, "file": f"{sound_id}.wav", "sha256": hashlib.sha256(data).hexdigest(), "durationMs": ms})
    LIST.write_text(json.dumps(listed, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(listed)} sounds in {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
