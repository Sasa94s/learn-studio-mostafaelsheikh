/**
 * Audio analysis for the editor: waveform peaks, speech activity for ducking, auto sync by
 * cross-correlation, and visualizer bars. Plain functions over sample arrays.
 */
import type { DuckingSettings, VolumePoint } from "./mix";
import { volumeDbAt } from "./mix";

export interface Peaks {
  /** Lowest and highest sample of each bucket, interleaved: [min0, max0, min1, max1, ...]. */
  data: Float32Array;
  buckets: number;
}

/** Min/max per bucket across all channels, for drawing a waveform `buckets` pixels wide. */
export function waveformPeaks(channels: Float32Array[], buckets: number, from = 0, to?: number): Peaks {
  const n = channels[0]?.length ?? 0;
  const end = Math.min(n, to ?? n);
  const start = Math.max(0, Math.min(from, end));
  const count = Math.max(1, Math.floor(buckets));
  const data = new Float32Array(count * 2);
  const span = (end - start) / count;
  for (let b = 0; b < count; b++) {
    const s = Math.floor(start + b * span);
    const e = Math.max(s + 1, Math.floor(start + (b + 1) * span));
    let lo = 0, hi = 0;
    for (const ch of channels) {
      for (let i = s; i < e && i < end; i++) {
        const v = ch[i];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    data[b * 2] = lo;
    data[b * 2 + 1] = hi;
  }
  return { data, buckets: count };
}

/** RMS level in dBFS per frame of `frameS` seconds. */
export function frameLevels(mono: Float32Array, fs: number, frameS = 0.02): Float32Array {
  const len = Math.max(1, Math.round(fs * frameS));
  const frames = Math.ceil(mono.length / len);
  const out = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let s = 0;
    const a = f * len;
    const b = Math.min(mono.length, a + len);
    for (let i = a; i < b; i++) s += mono[i] * mono[i];
    const r = Math.sqrt(s / Math.max(1, b - a));
    out[f] = r <= 1e-9 ? -180 : 20 * Math.log10(r);
  }
  return out;
}

export interface Segment {
  start: number;
  end: number;
}

/**
 * Where someone is speaking: frames louder than `thresholdDb`, joined across gaps shorter than
 * `holdS`, and dropped when shorter than `minS` (a click is not speech).
 */
export function speechSegments(mono: Float32Array, fs: number, opts: { thresholdDb?: number; holdS?: number; minS?: number } = {}): Segment[] {
  const frameS = 0.02;
  const levels = frameLevels(mono, fs, frameS);
  // Relative to the loud part of the voice, never below −50 dBFS.
  const sorted = Array.from(levels).filter((v) => v > -120).sort((a, b) => a - b);
  const p90 = sorted.length ? sorted[Math.floor(sorted.length * 0.9)] : -180;
  const thr = opts.thresholdDb ?? Math.max(-50, p90 - 30);
  const hold = opts.holdS ?? 0.3;
  const minS = opts.minS ?? 0.08;
  const segs: Segment[] = [];
  let cur: Segment | null = null;
  for (let f = 0; f < levels.length; f++) {
    const t = f * frameS;
    if (levels[f] >= thr) {
      if (cur && t - cur.end <= hold) cur.end = t + frameS;
      else {
        if (cur) segs.push(cur);
        cur = { start: t, end: t + frameS };
      }
    }
  }
  if (cur) segs.push(cur);
  return segs.filter((s) => s.end - s.start >= minS);
}

/**
 * Ducking as editable volume points: the music ramps down `attack` before speech, stays down
 * through it (and `hold` after), then comes back over `release`. Close segments merge so the
 * music does not pump between words.
 */
export function duckingPoints(segments: Segment[], d: DuckingSettings): VolumePoint[] {
  if (!d.enabled || segments.length === 0) return [];
  const att = d.attackMs / 1000;
  const rel = d.releaseMs / 1000;
  const hold = d.holdMs / 1000;
  const merged: Segment[] = [];
  for (const s of segments) {
    const last = merged[merged.length - 1];
    if (last && s.start - att <= last.end + hold + rel) last.end = Math.max(last.end, s.end);
    else merged.push({ ...s });
  }
  const pts: VolumePoint[] = [{ t: 0, gainDb: 0 }];
  for (const s of merged) {
    const down = Math.max(0, s.start - att);
    const lastT = pts[pts.length - 1].t;
    if (down > lastT) pts.push({ t: down, gainDb: 0 });
    pts.push({ t: Math.max(down, s.start), gainDb: d.amountDb });
    pts.push({ t: s.end + hold, gainDb: d.amountDb });
    pts.push({ t: s.end + hold + rel, gainDb: 0 });
  }
  // Drop duplicate times (the first ramp may start at 0).
  return pts.filter((p, i) => i === 0 || p.t > pts[i - 1].t + 1e-6 || p.gainDb !== pts[i - 1].gainDb);
}

/** Ducking gain in dB at time `t` (seconds on the timeline). */
export const duckDbAt = (points: VolumePoint[], t: number) => (points.length ? volumeDbAt(points, t) : 0);

/** Onset strength at `rate` frames per second: how fast the level rises. */
function onsetEnvelope(mono: Float32Array, fs: number, rate: number): Float32Array {
  const lv = frameLevels(mono, fs, 1 / rate);
  const env = new Float32Array(lv.length);
  for (let i = 1; i < lv.length; i++) env[i] = Math.max(0, Math.max(-80, lv[i]) - Math.max(-80, lv[i - 1]));
  let mean = 0;
  for (const v of env) mean += v;
  mean /= Math.max(1, env.length);
  for (let i = 0; i < env.length; i++) env[i] -= mean;
  return env;
}

export interface SyncResult {
  /** Move clip B by this many seconds to line it up with A (positive: later). */
  offsetS: number;
  /** Peak correlation divided by the next best one far from it; above ~1.5 is a clear match. */
  confidence: number;
}

/**
 * Auto sync: lines up two recordings of the same moment (camera audio and the mic, say) by
 * cross-correlating their onset envelopes at 200 frames per second (5 ms steps).
 */
export function autoSync(a: Float32Array, fsA: number, b: Float32Array, fsB: number, maxLagS = 10): SyncResult {
  const rate = 200;
  const ea = onsetEnvelope(a, fsA, rate);
  const eb = onsetEnvelope(b, fsB, rate);
  const maxLag = Math.round(maxLagS * rate);
  const scores: number[] = [];
  let best = -Infinity;
  let bestLag = 0;
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    let s = 0;
    // B moved by `lag` frames: B[i] lines up with A[i + lag].
    const lo = Math.max(0, -lag);
    const hi = Math.min(eb.length, ea.length - lag);
    for (let i = lo; i < hi; i++) s += eb[i] * ea[i + lag];
    scores.push(s);
    if (s > best) {
      best = s;
      bestLag = lag;
    }
  }
  let second = 0;
  scores.forEach((s, i) => {
    if (Math.abs(i - maxLag - bestLag) > rate * 0.1) second = Math.max(second, s);
  });
  return { offsetS: bestLag / rate, confidence: second > 0 ? best / second : best > 0 ? Infinity : 0 };
}

/** In-place radix-2 FFT; `re` and `im` have a power-of-two length. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/**
 * Visualizer bars at time `t`: the level of `bars` bands from 60 Hz to 8 kHz (log spaced),
 * each 0..1, from a 2048-sample Hann-windowed FFT. Drives the waveform/bars visualizer.
 */
export function visualizerBars(mono: Float32Array, fs: number, t: number, bars = 16): Float32Array {
  const N = 2048;
  const start = Math.max(0, Math.round(t * fs) - N / 2);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const x = start + i < mono.length ? mono[start + i] : 0;
    re[i] = x * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  }
  fft(re, im);
  const out = new Float32Array(bars);
  const lo = Math.log(60), hi = Math.log(Math.min(8000, fs * 0.45));
  for (let k = 0; k < bars; k++) {
    const f0 = Math.exp(lo + ((hi - lo) * k) / bars);
    const f1 = Math.exp(lo + ((hi - lo) * (k + 1)) / bars);
    const b0 = Math.max(1, Math.floor((f0 * N) / fs));
    const b1 = Math.max(b0 + 1, Math.ceil((f1 * N) / fs));
    let peak = 0;
    for (let b = b0; b < b1 && b < N / 2; b++) peak = Math.max(peak, Math.hypot(re[b], im[b]));
    // A full-scale sine peaks at N/4 with a Hann window.
    const amp = peak / (N / 4);
    const db = amp <= 1e-9 ? -90 : 20 * Math.log10(amp);
    out[k] = Math.min(1, Math.max(0, (db + 60) / 60));
  }
  return out;
}
