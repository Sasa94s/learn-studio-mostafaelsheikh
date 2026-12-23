/**
 * Measures how someone speaks in a clip: how fast, how much the voice rises and falls, how long the
 * pauses are. Plain arithmetic over the samples, so it runs on the device with nothing to download.
 *
 * Open emotion models were tried on 2026-12-22 on Mostafa's own ways of speaking (HuBERT-large
 * SUPERB, a Whisper-large-v3 and an Arabic wav2vec2 emotion model, and CLAP with descriptions). None
 * told them apart: they called nearly all of them neutral, angry or fearful.
 */
import { frameLevels } from "@/lib/audio/analysis";
import { resample } from "@/lib/audio/voicePreview";
import { STORY_WORDS, type MannerKind } from "./autoStyle";
import type { Pcm } from "./takes";

export interface MannerMeasure {
  seconds: number;
  /** The usual pitch, in Hz. */
  pitchHz: number;
  /** How much the pitch moves: standard deviation in semitones. */
  pitchSpread: number;
  /** The last word's pitch against the usual one, in semitones: above 0 it rises, as in a question. */
  endRise: number;
  /** Words per second while speaking, pauses left out. */
  wordsPerSec: number;
  /** Share of the clip that is pauses between phrases. */
  pauseShare: number;
}

const RATE = 8000;
const WINDOW = 0.04;
const HOP = 0.01;
const [LOW_HZ, HIGH_HZ] = [65, 350];
/** Quieter than the loud part of the voice by this much is not speech. */
const QUIET_DB = 20;
const PAUSE_SEC = 0.15;

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0;

/** Pitch of every voiced frame in Hz, with its time, by autocorrelation. */
function pitches(x: Float32Array, floor: number): { t: number; hz: number }[] {
  const n = Math.round(WINDOW * RATE);
  const hop = Math.round(HOP * RATE);
  const [from, to] = [Math.floor(RATE / HIGH_HZ), Math.ceil(RATE / LOW_HZ)];
  const out: { t: number; hz: number }[] = [];
  const f = new Float32Array(n);
  const match = new Float32Array(to + 2);
  for (let i = 0; i + n <= x.length; i += hop) {
    let mean = 0;
    for (let k = 0; k < n; k++) mean += x[i + k] / n;
    let energy = 0;
    for (let k = 0; k < n; k++) energy += (f[k] = x[i + k] - mean) ** 2;
    if (Math.sqrt(energy / n) < floor) continue;
    let best = 0;
    for (let l = from; l <= to; l++) {
      let sum = 0;
      for (let k = 0; k + l < n; k++) sum += f[k] * f[k + l];
      match[l] = sum;
      best = Math.max(best, sum);
    }
    // The first near-best peak: a later one is often the same pitch counted twice.
    let lag = from;
    while (match[lag] < best * 0.9 || match[lag + 1] > match[lag]) lag++;
    if (best / energy > 0.5) out.push({ t: i / RATE, hz: RATE / lag });
  }
  return out;
}

export function measureManner({ samples, sampleRate }: Pcm, text: string): MannerMeasure {
  const levels = frameLevels(samples, sampleRate, HOP);
  const loud = [...levels].sort((p, q) => p - q)[Math.floor(levels.length * 0.95)] ?? -180;
  const speaking = Array.from(levels, (l) => l > loud - QUIET_DB);
  const [first, last] = [speaking.indexOf(true), speaking.lastIndexOf(true)];
  let paused = 0;
  for (let i = first, quiet = 0; i <= last; i++) {
    if (!speaking[i]) quiet++;
    else {
      if (quiet * HOP >= PAUSE_SEC) paused += quiet;
      quiet = 0;
    }
  }
  const seconds = Math.max(HOP, (last - first + 1) * HOP);
  const spoken = Math.max(HOP, seconds - paused * HOP);
  const voiced = pitches(resample(samples, sampleRate / RATE), 10 ** ((loud - QUIET_DB) / 20));
  const pitchHz = median(voiced.map((p) => p.hz)) || 1;
  // Ten semitones off is the pitch finder halving or doubling, not the voice.
  const steps = voiced.map((p) => ({ t: p.t, st: 12 * Math.log2(p.hz / pitchHz) })).filter((p) => Math.abs(p.st) < 10);
  const mean = steps.reduce((sum, p) => sum + p.st, 0) / (steps.length || 1);
  const words = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  return {
    seconds,
    pitchHz,
    pitchSpread: Math.sqrt(steps.reduce((sum, p) => sum + (p.st - mean) ** 2, 0) / (steps.length || 1)),
    endRise: median(steps.filter((p) => p.t >= (steps[steps.length - 1]?.t ?? 0) - 0.4).map((p) => p.st)),
    wordsPerSec: words / spoken,
    pauseShare: Math.max(0, 1 - spoken / seconds),
  };
}

/** Asking words, at the start or the end. The speech model writes no question marks. */
const ASKING = /^\s*(هل|يا ترى|ليه|لي[هة]|[إا]زاي|[إا]يه|[إا]مت[ىي]|فين|مين|كام)(?=\s|$)|\s(ليه|[إا]زاي|[إا]يه|[إا]مت[ىي]|فين|مين|كام)\s*$/;

/**
 * The kind of delivery in a clip. A question is known by its mark, its rising end or its words, a story by its
 * words or a voice that moves a lot, a lively clip by speed without pauses, a calm one by being slow
 * and even. The limits come from Mostafa's six ways of speaking, one clip each, so this is a
 * suggestion that the owner can change, not a judgement.
 */
export function kindOfClip(m: MannerMeasure, text: string): MannerKind {
  if (/[؟?]\s*$/.test(text) || m.endRise >= 1.2 || (ASKING.test(text) && m.endRise > -0.5)) return "question";
  if (STORY_WORDS.test(text) || m.pitchSpread >= 2.2) return "story";
  if (m.wordsPerSec >= 3 && m.pauseShare < 0.12) return "lively";
  if (m.wordsPerSec < 2.8 && m.pitchSpread < 1.5) return "calm";
  return "explain";
}

/** The names the studio gives. `kindOfName` reads each of them back as its kind. */
export const KIND_NAMES: Record<MannerKind, string> = {
  explain: "Explaining",
  story: "Storytelling",
  question: "Asking",
  lively: "Lively",
  calm: "Calm",
};

/** The kind's name, with a number when the voice already has it. */
export function freeName(kind: MannerKind | "singing", taken: string[]): string {
  const used = new Set(taken.map((n) => n.toLowerCase()));
  const base = kind === "singing" ? "Singing" : KIND_NAMES[kind];
  let name = base;
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}`;
  return name;
}
