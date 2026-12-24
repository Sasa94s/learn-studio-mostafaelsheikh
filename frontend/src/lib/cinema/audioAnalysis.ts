/**
 * How loud a sound is over time, whole and in three ranges, for lip-sync without word times and
 * for effects that follow the sound. Worked out once per file from its samples, then every
 * frame reads it at its own time.
 */
import type { AudioAnalysis, AudioBand } from "@/types/cinema";
import { clamp, lerp } from "./interpolate";

export const HOP_MS = 20;
/** Where low ends and high begins, in Hz: chest and drums, the voice, then breath and cymbals. */
const LOW_HZ = 250;
const HIGH_HZ = 2500;

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Scales so the loud parts of the file reach 1, whatever its level; near silence stays silent. */
function normalize(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const top = sorted[Math.floor((sorted.length - 1) * 0.97)] ?? 0;
  if (top < 1e-3) return values.map(() => 0);
  return values.map((v) => round(clamp(v / top, 0, 1)));
}

export function analyzeAudio(channels: Float32Array[], sampleRate: number): AudioAnalysis {
  const length = channels[0]?.length ?? 0;
  const hop = Math.max(1, Math.round((sampleRate * HOP_MS) / 1000));
  const a = 1 - Math.exp((-2 * Math.PI * LOW_HZ) / sampleRate);
  const b = 1 - Math.exp((-2 * Math.PI * HIGH_HZ) / sampleRate);
  const rms: number[] = [];
  const low: number[] = [];
  const mid: number[] = [];
  const high: number[] = [];
  let lp = 0;
  let mp = 0;
  for (let from = 0; from < length; from += hop) {
    const to = Math.min(length, from + hop);
    let all = 0;
    let l = 0;
    let m = 0;
    let h = 0;
    for (let i = from; i < to; i++) {
      let x = 0;
      for (const ch of channels) x += ch[i];
      x /= channels.length;
      lp += a * (x - lp);
      mp += b * (x - mp);
      all += x * x;
      l += lp * lp;
      m += (mp - lp) * (mp - lp);
      h += (x - mp) * (x - mp);
    }
    const n = to - from;
    rms.push(Math.sqrt(all / n));
    low.push(Math.sqrt(l / n));
    mid.push(Math.sqrt(m / n));
    high.push(Math.sqrt(h / n));
  }
  return { hopMs: HOP_MS, rms: normalize(rms), low: normalize(low), mid: normalize(mid), high: normalize(high) };
}

/** The level at a time in the file, between the measured steps; 0 outside it. */
export function levelAt(a: AudioAnalysis | undefined, band: AudioBand, sourceMs: number): number {
  const list = a?.[band];
  if (!a || !list?.length || sourceMs < 0) return 0;
  const x = sourceMs / a.hopMs - 0.5;
  const i = Math.floor(x);
  if (i >= list.length) return 0;
  return lerp(list[Math.max(0, i)], list[Math.min(list.length - 1, i + 1)], clamp(x - i, 0, 1));
}

/** The level around a time, so a mouth does not flutter. */
export function smoothLevelAt(a: AudioAnalysis | undefined, band: AudioBand, sourceMs: number, windowMs: number): number {
  let sum = 0;
  for (const k of [-1, -0.5, 0, 0.5, 1]) sum += levelAt(a, band, sourceMs + (k * windowMs) / 2);
  return sum / 5;
}
