/**
 * What the motion model hears: 30 times a second, how the voice sounds around that moment. The
 * same numbers as ml/motion-model (audio.py, and `hear` in dataset.py); hear.test.ts compares them.
 */
import network from "./network.json";

export const RATE = 16000;
const FPS = network.fps;
const WINDOW = 1024;
const FFT = 2048;
const BINS = FFT / 2 + 1;
const MELS = 40;
const LAG_MIN = Math.floor(RATE / 400);
const LAG_MAX = Math.floor(RATE / 60);
/** Loudness (log) below which there is nobody speaking, however quiet the recording is. */
const SILENCE = Math.log(3e-4);

const COS = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / FFT));
const SIN = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / FFT));

/** In-place FFT of FFT points. */
function fft(re: Float64Array, im: Float64Array): void {
  for (let i = 1, j = 0; i < FFT; i++) {
    let bit = FFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= FFT; size <<= 1) {
    const half = size >> 1;
    const step = FFT / size;
    for (let a = 0; a < FFT; a += size) {
      for (let k = 0; k < half; k++) {
        const c = COS[k * step];
        const s = SIN[k * step];
        const p = a + k;
        const q = p + half;
        const x = re[q] * c + im[q] * s;
        const y = im[q] * c - re[q] * s;
        re[q] = re[p] - x;
        im[q] = im[p] - y;
        re[p] += x;
        im[p] += y;
      }
    }
  }
}

const re = new Float64Array(FFT);
const im = new Float64Array(FFT);
const power = new Float64Array(BINS);

/** The power of each band of the first WINDOW points, then how much they repeat at each lag (in `re`). */
function spectrum(cut: Float64Array): void {
  re.fill(0);
  im.fill(0);
  re.set(cut);
  fft(re, im);
  for (let k = 0; k < BINS; k++) power[k] = re[k] * re[k] + im[k] * im[k];
  for (let k = 0; k < BINS; k++) re[k] = power[k];
  for (let k = BINS; k < FFT; k++) re[k] = power[FFT - k];
  im.fill(0);
  // The power is even and real, so going forward again gives the inverse times FFT.
  fft(re, im);
}

const HANN = Float64Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW));
const FILTERS = (() => {
  const mel = (f: number) => 2595 * Math.log10(1 + f / 700);
  const [from, to] = [mel(50), mel(RATE / 2)];
  const edge = Array.from({ length: MELS + 2 }, (_, i) => 700 * (10 ** ((from + ((to - from) * i) / (MELS + 1)) / 2595) - 1));
  return Array.from({ length: MELS }, (_, m) => {
    const [lo, mid, hi] = edge.slice(m, m + 3);
    const first = Math.ceil((lo * FFT) / RATE);
    const weights: number[] = [];
    for (let k = first; k < BINS; k++) {
      const f = (k * RATE) / FFT;
      if (f >= hi) break;
      weights.push(Math.max(0, Math.min((f - lo) / (mid - lo), (hi - f) / (hi - mid))));
    }
    return { first, weights };
  });
})();
let hannRepeats: Float64Array | null = null;

function percentile(values: number[], p: number): number {
  const v = [...values].sort((a, b) => a - b);
  const x = (v.length - 1) * p;
  const i = Math.floor(x);
  return v[i] + (v[Math.min(i + 1, v.length - 1)] - v[i]) * (x - i);
}

const clip = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Mono samples at 16 kHz to the network's input: `network.sound` rows of `frames` numbers, one row
 * after the other. Null when nobody speaks.
 */
export function hear(wave: Float32Array, frames: number): Float32Array | null {
  if (!hannRepeats) {
    spectrum(HANN);
    hannRepeats = Float64Array.from(re, (v) => v / re[0] + 1e-3);
  }
  const mel = Array.from({ length: MELS }, () => new Float64Array(frames));
  const loud: number[] = new Array(frames);
  const pitch = new Float64Array(frames);
  const cut = new Float64Array(WINDOW);
  const last = wave.length + WINDOW / 2;
  for (let i = 0; i < frames; i++) {
    const start = Math.min(Math.round((i * RATE) / FPS), last) - WINDOW / 2;
    let mean = 0;
    for (let k = 0; k < WINDOW; k++) mean += cut[k] = wave[start + k] ?? 0;
    mean /= WINDOW;
    let energy = 0;
    for (let k = 0; k < WINDOW; k++) {
      cut[k] = (cut[k] - mean) * HANN[k];
      energy += cut[k] * cut[k];
    }
    loud[i] = Math.log(Math.sqrt(energy / WINDOW) + 1e-5);
    spectrum(cut);
    FILTERS.forEach(({ first, weights }, m) => {
      let sum = 0;
      for (let k = 0; k < weights.length; k++) sum += power[first + k] * weights[k];
      mel[m][i] = Math.log(sum + 1e-6);
    });
    const whole = Math.max(re[0] / FFT, 1e-9) * FFT;
    let best = LAG_MIN;
    let most = -Infinity;
    for (let lag = LAG_MIN; lag <= LAG_MAX; lag++) {
      const v = re[lag] / whole / hannRepeats[lag];
      if (v > most) [most, best] = [v, lag];
    }
    pitch[i] = most > 0.5 ? Math.log2(RATE / best) : 0;
  }

  // From here on the numbers no longer depend on the speaker or the microphone.
  const top = percentile(loud, 0.95);
  const speech = loud.map((v) => v > Math.max(top - 3.5, SILENCE));
  const said = speech.flatMap((on, i) => (on ? [i] : []));
  if (said.length < 10) return null;
  const out = new Float32Array(network.sound * frames);
  const row = (n: number) => out.subarray(n * frames, (n + 1) * frames);
  mel.forEach((band, m) => {
    const mean = said.reduce((s, i) => s + band[i], 0) / said.length;
    const spread = Math.sqrt(said.reduce((s, i) => s + (band[i] - mean) ** 2, 0) / said.length) + 0.3;
    const to = row(m);
    for (let i = 0; i < frames; i++) to[i] = clip((band[i] - mean) / spread, -4, 3);
  });
  const voiced = speech.map((on, i) => on && pitch[i] > 0);
  const heights = Array.from(pitch).filter((_, i) => voiced[i]);
  const middle = heights.length ? percentile(heights, 0.5) : 0;
  const [level, rise, tone, isVoiced, isSpeech] = [0, 1, 2, 3, 4].map((k) => row(MELS + k));
  for (let i = 0; i < frames; i++) {
    level[i] = clip(1 + (loud[i] - top) / 3.5, 0, 1.3);
    tone[i] = voiced[i] ? clip((pitch[i] - middle) * 2, -2, 2) : 0;
    isVoiced[i] = voiced[i] ? 1 : 0;
    isSpeech[i] = speech[i] ? 1 : 0;
  }
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let d = -15; d <= 15; d++) sum += level[clip(i + d, 0, frames - 1)];
    rise[i] = level[i] - sum / 31;
  }
  return out;
}

/** Half the width of the low-pass, in samples of the slower of the two rates. */
const REACH = 12;

/** Adds a piece of a sound to a 16 kHz track. `speed` 2 plays it twice as fast. */
export function addVoice(track: Float32Array, channels: Float32Array[], sampleRate: number, piece: { startMs: number; fromMs: number; durationMs: number; speed: number }): void {
  const step = (sampleRate * piece.speed) / RATE;
  const cut = Math.min(1, 1 / step);
  const reach = Math.ceil(REACH / cut);
  const begin = Math.round((piece.startMs * RATE) / 1000);
  const from = (piece.fromMs * sampleRate) / 1000;
  const n = Math.round((piece.durationMs * RATE) / 1000);
  const length = channels[0]?.length ?? 0;
  for (let i = Math.max(0, -begin); i < n && begin + i < track.length; i++) {
    const x = from + i * step;
    const c = Math.floor(x);
    if (c - reach >= length) break;
    let sum = 0;
    for (let k = Math.max(0, c - reach + 1); k <= Math.min(length - 1, c + reach); k++) {
      const d = x - k;
      const a = Math.PI * d * cut;
      const w = (a === 0 ? 1 : Math.sin(a) / a) * (0.5 + 0.5 * Math.cos((Math.PI * d) / reach)) * cut;
      for (const ch of channels) sum += ch[k] * w;
    }
    track[begin + i] += sum / channels.length;
  }
}
