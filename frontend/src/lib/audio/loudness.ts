/**
 * Loudness measurement and levelling (ITU-R BS.1770-4 / EBU R128), in the browser.
 *
 * - Integrated loudness in LUFS: K-weighting, 400 ms blocks with 75% overlap, the −70 LUFS
 *   absolute gate and the −10 LU relative gate.
 * - True peak in dBTP from 4× oversampling.
 * - `levelGainDb` says how much gain brings a clip to a target without the peak passing the
 *   ceiling.
 */
import { applyBiquad, type Biquad } from "./dsp";

/** BS.1770 K-weighting for any sample rate (the coefficients libebur128 derives). */
export function kWeighting(fs: number): [Biquad, Biquad] {
  // Stage 1: head-related high shelf.
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / fs);
  const Vh = Math.pow(10, G / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf: Biquad = {
    b0: (Vh + (Vb * K) / Q + K * K) / a0,
    b1: (2 * (K * K - Vh)) / a0,
    b2: (Vh - (Vb * K) / Q + K * K) / a0,
    a1: (2 * (K * K - 1)) / a0,
    a2: (1 - K / Q + K * K) / a0,
  };
  // Stage 2: RLB high-pass.
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / fs);
  a0 = 1 + K / Q + K * K;
  const hp: Biquad = { b0: 1, b1: -2, b2: 1, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 };
  return [shelf, hp];
}

export interface LoudnessReport {
  /** Integrated loudness; −Infinity for silence. */
  integratedLufs: number;
  /** Highest momentary (400 ms) loudness. */
  maxMomentaryLufs: number;
  truePeakDbtp: number;
  samplePeakDbfs: number;
  durationS: number;
}

const toDb = (x: number) => (x <= 0 ? -Infinity : 10 * Math.log10(x));

/** Mean-square energy of each 400 ms block (100 ms step), summed over channels. */
function blockEnergies(channels: Float32Array[], fs: number): number[] {
  const [shelf, hp] = kWeighting(fs);
  const weighted = channels.map((ch) => applyBiquad(applyBiquad(ch, shelf), hp));
  const n = channels[0]?.length ?? 0;
  const step = Math.round(fs * 0.1);
  const block = step * 4;
  // Energy of each 100 ms step, then sums of four.
  const steps: number[] = [];
  for (let s = 0; s + step <= n; s += step) {
    let e = 0;
    for (const w of weighted) for (let i = s; i < s + step; i++) e += w[i] * w[i];
    steps.push(e);
  }
  const out: number[] = [];
  for (let b = 0; b + 4 <= steps.length; b++) out.push((steps[b] + steps[b + 1] + steps[b + 2] + steps[b + 3]) / block);
  if (out.length === 0 && n > 0) {
    // Shorter than one block: measure what there is.
    let e = 0;
    for (const w of weighted) for (let i = 0; i < n; i++) e += w[i] * w[i];
    out.push(e / n);
  }
  return out;
}

export function integratedLoudness(channels: Float32Array[], fs: number): number {
  const blocks = blockEnergies(channels, fs);
  const abs = blocks.filter((z) => -0.691 + toDb(z) > -70);
  if (abs.length === 0) return -Infinity;
  const ungated = -0.691 + toDb(abs.reduce((a, b) => a + b, 0) / abs.length);
  const rel = abs.filter((z) => -0.691 + toDb(z) > ungated - 10);
  if (rel.length === 0) return -Infinity;
  return -0.691 + toDb(rel.reduce((a, b) => a + b, 0) / rel.length);
}

/** 4× oversampled peak with a 32-tap windowed-sinc interpolator, in dBTP. */
export function truePeakDb(channels: Float32Array[]): number {
  const taps = 16; // each side
  const phases = [0.25, 0.5, 0.75];
  const kernels = phases.map((p) => {
    const k = new Float32Array(taps * 2);
    for (let j = -taps + 1; j <= taps; j++) {
      const x = j - p;
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
      const win = 0.5 + 0.5 * Math.cos((Math.PI * x) / (taps + 1));
      k[j + taps - 1] = sinc * win;
    }
    return k;
  });
  let peak = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      peak = Math.max(peak, Math.abs(ch[i]));
      for (const k of kernels) {
        let v = 0;
        for (let j = -taps + 1; j <= taps; j++) {
          const idx = i + j;
          if (idx >= 0 && idx < ch.length) v += ch[idx] * k[j + taps - 1];
        }
        peak = Math.max(peak, Math.abs(v));
      }
    }
  }
  return peak <= 0 ? -Infinity : 20 * Math.log10(peak);
}

export function samplePeakDb(channels: Float32Array[]): number {
  let p = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) p = Math.max(p, Math.abs(ch[i]));
  return p <= 0 ? -Infinity : 20 * Math.log10(p);
}

export function measureLoudness(channels: Float32Array[], fs: number, opts: { truePeak?: boolean } = {}): LoudnessReport {
  const blocks = blockEnergies(channels, fs);
  const maxM = blocks.reduce((m, z) => Math.max(m, -0.691 + toDb(z)), -Infinity);
  const sp = samplePeakDb(channels);
  return {
    integratedLufs: integratedLoudness(channels, fs),
    maxMomentaryLufs: maxM,
    truePeakDbtp: opts.truePeak === false ? sp : truePeakDb(channels),
    samplePeakDbfs: sp,
    durationS: (channels[0]?.length ?? 0) / fs,
  };
}

/**
 * Gain in dB that brings `report` to `targetLufs`, lowered if needed so the true peak stays
 * under `ceilingDbtp`. Silence gets 0.
 */
export function levelGainDb(report: LoudnessReport, targetLufs: number, ceilingDbtp: number): number {
  if (!Number.isFinite(report.integratedLufs)) return 0;
  const want = targetLufs - report.integratedLufs;
  const room = Number.isFinite(report.truePeakDbtp) ? ceilingDbtp - report.truePeakDbtp : want;
  return Math.round(Math.min(want, room) * 10) / 10;
}
