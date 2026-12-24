"""What the model hears: 30 times a second, how the voice sounds around that moment.

Kept to plain FFTs, so the studio can compute the same numbers in the browser.
"""
import numpy as np

from .channels import FPS

RATE = 16000
WINDOW = 1024
FFT = 2048
MELS = 40
F0_RANGE = (60.0, 400.0)
# log-mel bands, loudness (log), pitch (log2 Hz, 0 when there is none), how voiced (0 to 1)
SIZE = MELS + 3


def mel_filters() -> np.ndarray:
    def mel(f):
        return 2595 * np.log10(1 + f / 700)

    edges = 700 * (10 ** (np.linspace(mel(50), mel(RATE / 2), MELS + 2) / 2595) - 1)
    f = np.arange(FFT // 2 + 1) * RATE / FFT
    lo, mid, hi = edges[:-2, None], edges[1:-1, None], edges[2:, None]
    return np.maximum(0, np.minimum((f - lo) / (mid - lo), (hi - f) / (hi - mid))).astype(np.float32)


_FILTERS = mel_filters()
_HANN = np.hanning(WINDOW + 1)[:-1].astype(np.float32)
_HANN_AC = np.fft.irfft(np.abs(np.fft.rfft(_HANN, FFT)) ** 2)


def features(wave: np.ndarray, frames: int | None = None) -> np.ndarray:
    """Mono samples at 16 kHz, -1 to 1, to one row for each picture."""
    n = frames if frames is not None else int(len(wave) * FPS / RATE)
    padded = np.pad(wave.astype(np.float32), (WINDOW // 2, WINDOW))
    starts = np.round(np.arange(n) * RATE / FPS).astype(int)
    starts = np.minimum(starts, len(padded) - WINDOW)
    out = np.zeros((n, SIZE), np.float32)
    lags = slice(int(RATE / F0_RANGE[1]), int(RATE / F0_RANGE[0]) + 1)
    for a in range(0, n, 2048):
        cut = padded[starts[a : a + 2048, None] + np.arange(WINDOW)]
        cut = (cut - cut.mean(1, keepdims=True)) * _HANN
        power = np.abs(np.fft.rfft(cut, FFT)) ** 2
        out[a : a + 2048, :MELS] = np.log(power @ _FILTERS.T + 1e-6)
        out[a : a + 2048, MELS] = np.log(np.sqrt((cut**2).mean(1)) + 1e-5)
        ac = np.fft.irfft(power)
        ac = ac / np.maximum(ac[:, :1], 1e-9) / (_HANN_AC / _HANN_AC[0] + 1e-3)[None]
        region = ac[:, lags]
        best = region.argmax(1)
        voiced = np.clip(region[np.arange(len(best)), best], 0, 1)
        pitch = np.log2(RATE / (best + lags.start))
        out[a : a + 2048, MELS + 1] = np.where(voiced > 0.5, pitch, 0)
        out[a : a + 2048, MELS + 2] = voiced
    return out
