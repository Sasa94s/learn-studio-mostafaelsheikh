/**
 * Small, deterministic audio processors in plain TypeScript: biquad filters, EQ, compressor and
 * noise gate. They run the same in the browser, the Mac app and the tests, so an exported mix
 * is reproducible without Web Audio's per-browser differences.
 */
import type { CompressorSettings, EqSettings, GateSettings } from "./mix";
import { dbToGain } from "./mix";

export interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/** Runs a biquad over the signal (direct form I) and returns a new array. */
export function applyBiquad(input: Float32Array, f: Biquad): Float32Array {
  const out = new Float32Array(input.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i];
    const y = f.b0 * x + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    out[i] = y;
  }
  return out;
}

function normalize(b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): Biquad {
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

/** Robert Bristow-Johnson's cookbook filters. */
export function highPass(fs: number, f0: number, q = Math.SQRT1_2): Biquad {
  const w = (2 * Math.PI * f0) / fs;
  const alpha = Math.sin(w) / (2 * q);
  const c = Math.cos(w);
  return normalize((1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + alpha, -2 * c, 1 - alpha);
}

export function peaking(fs: number, f0: number, gainDb: number, q = 1): Biquad {
  const A = Math.pow(10, gainDb / 40);
  const w = (2 * Math.PI * f0) / fs;
  const alpha = Math.sin(w) / (2 * q);
  const c = Math.cos(w);
  return normalize(1 + alpha * A, -2 * c, 1 - alpha * A, 1 + alpha / A, -2 * c, 1 - alpha / A);
}

export function lowShelf(fs: number, f0: number, gainDb: number): Biquad {
  const A = Math.pow(10, gainDb / 40);
  const w = (2 * Math.PI * f0) / fs;
  const c = Math.cos(w);
  const alpha = (Math.sin(w) / 2) * Math.SQRT2;
  const sa = 2 * Math.sqrt(A) * alpha;
  return normalize(
    A * (A + 1 - (A - 1) * c + sa),
    2 * A * (A - 1 - (A + 1) * c),
    A * (A + 1 - (A - 1) * c - sa),
    A + 1 + (A - 1) * c + sa,
    -2 * (A - 1 + (A + 1) * c),
    A + 1 + (A - 1) * c - sa
  );
}

export function highShelf(fs: number, f0: number, gainDb: number): Biquad {
  const A = Math.pow(10, gainDb / 40);
  const w = (2 * Math.PI * f0) / fs;
  const c = Math.cos(w);
  const alpha = (Math.sin(w) / 2) * Math.SQRT2;
  const sa = 2 * Math.sqrt(A) * alpha;
  return normalize(
    A * (A + 1 + (A - 1) * c + sa),
    -2 * A * (A - 1 + (A + 1) * c),
    A * (A + 1 + (A - 1) * c - sa),
    A + 1 - (A - 1) * c + sa,
    2 * (A - 1 - (A + 1) * c),
    A + 1 - (A - 1) * c - sa
  );
}

/** The gain of a biquad at frequency `f`, in dB. Used by the EQ curve and the tests. */
export function biquadGainDb(f: Biquad, fs: number, hz: number): number {
  const w = (2 * Math.PI * hz) / fs;
  const re = (b0: number, b1: number, b2: number) => b0 + b1 * Math.cos(w) + b2 * Math.cos(2 * w);
  const im = (b1: number, b2: number) => -(b1 * Math.sin(w) + b2 * Math.sin(2 * w));
  const nr = re(f.b0, f.b1, f.b2), ni = im(f.b1, f.b2);
  const dr = re(1, f.a1, f.a2), di = im(f.a1, f.a2);
  return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
}

/** The EQ as a list of filters; bands at 0 dB are left out so a flat EQ costs nothing. */
export function eqFilters(eq: EqSettings, fs: number): Biquad[] {
  const out: Biquad[] = [];
  if (eq.highPassHz > 0) out.push(highPass(fs, eq.highPassHz));
  if (eq.lowDb) out.push(lowShelf(fs, 120, eq.lowDb));
  if (eq.midDb) out.push(peaking(fs, eq.midHz, eq.midDb, 1));
  if (eq.highDb) out.push(highShelf(fs, Math.min(8000, fs * 0.45), eq.highDb));
  return out;
}

export function applyEq(input: Float32Array, eq: EqSettings, fs: number): Float32Array {
  return eqFilters(eq, fs).reduce((sig, f) => applyBiquad(sig, f), input);
}

const coef = (ms: number, fs: number) => (ms <= 0 ? 0 : Math.exp(-1 / ((ms / 1000) * fs)));

/**
 * Feed-forward compressor with a soft 6 dB knee. `channels` share one detector so stereo
 * stays centred.
 */
export function compress(channels: Float32Array[], c: CompressorSettings, fs: number): Float32Array[] {
  if (!c.enabled || c.ratio <= 1) return channels;
  const n = channels[0]?.length ?? 0;
  const out = channels.map(() => new Float32Array(n));
  const att = coef(c.attackMs, fs);
  const rel = coef(c.releaseMs, fs);
  const knee = 6;
  const makeup = dbToGain(c.makeupDb);
  let env = 0; // gain reduction in dB, >= 0
  for (let i = 0; i < n; i++) {
    let peak = 0;
    for (const ch of channels) peak = Math.max(peak, Math.abs(ch[i]));
    const lvl = peak <= 1e-9 ? -180 : 20 * Math.log10(peak);
    const over = lvl - c.thresholdDb;
    let target = 0;
    if (over >= knee / 2) target = over * (1 - 1 / c.ratio);
    else if (over > -knee / 2) target = ((1 - 1 / c.ratio) * (over + knee / 2) ** 2) / (2 * knee);
    env = target > env ? att * env + (1 - att) * target : rel * env + (1 - rel) * target;
    const g = dbToGain(-env) * makeup;
    for (let k = 0; k < channels.length; k++) out[k][i] = channels[k][i] * g;
  }
  return out;
}

/**
 * Noise gate: lowers the sound by `reductionDb` while it stays under the threshold, so room hum
 * between sentences goes quiet. Hold keeps the gate open through short pauses.
 */
export function gate(channels: Float32Array[], g: GateSettings, fs: number): Float32Array[] {
  if (!g.enabled) return channels;
  const n = channels[0]?.length ?? 0;
  const out = channels.map(() => new Float32Array(n));
  const thr = dbToGain(g.thresholdDb);
  const floor = dbToGain(g.reductionDb);
  const att = coef(g.attackMs, fs);
  const rel = coef(g.releaseMs, fs);
  const detRel = coef(10, fs);
  const holdN = Math.round((g.holdMs / 1000) * fs);
  let det = 0;
  let held = 0;
  let gain = floor;
  for (let i = 0; i < n; i++) {
    let peak = 0;
    for (const ch of channels) peak = Math.max(peak, Math.abs(ch[i]));
    det = peak > det ? peak : detRel * det + (1 - detRel) * peak;
    if (det >= thr) held = holdN;
    else if (held > 0) held--;
    const target = det >= thr || held > 0 ? 1 : floor;
    gain = target > gain ? att * gain + (1 - att) * target : rel * gain + (1 - rel) * target;
    for (let k = 0; k < channels.length; k++) out[k][i] = channels[k][i] * gain;
  }
  return out;
}

/** RMS level in dBFS over the whole signal. */
export function rmsDb(x: Float32Array): number {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i] * x[i];
  const r = Math.sqrt(s / Math.max(1, x.length));
  return r <= 1e-9 ? -180 : 20 * Math.log10(r);
}
