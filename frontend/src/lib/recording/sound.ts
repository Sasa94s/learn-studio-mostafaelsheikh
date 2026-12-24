/**
 * The sound of a take as levels over time: where the speaker is talking, whether the microphone
 * is set well, and the levels kept with the take for its waveform and for cutting silence. Pure
 * code, tested without a browser.
 */
import type { LocalMediaRef } from "@/types/timeline";
import type { MediaStore } from "@/lib/media/localStore";

/** A stretch of a take, in ms from its start. */
export interface TakeRange {
  startMs: number;
  endMs: number;
}

/** The schema name of the sound file kept with a take. */
export const SOUND_SCHEMA = "sound-v1";
export const SOUND_STEP_MS = 50;
export const SILENT_DB = -100;

export interface TakeSound {
  version: 1;
  stepMs: number;
  /** Loudness (RMS) of each step in whole dBFS. */
  db: number[];
}

export function toDb(level: number): number {
  return level <= 1e-5 ? SILENT_DB : Math.max(SILENT_DB, 20 * Math.log10(level));
}

/** Collects levels while a take records. */
export class SoundLog {
  private power: number[] = [];
  private count: number[] = [];

  add(atMs: number, rms: number) {
    const i = Math.max(0, Math.floor(atMs / SOUND_STEP_MS));
    while (this.power.length <= i) {
      this.power.push(0);
      this.count.push(0);
    }
    this.power[i] += rms * rms;
    this.count[i]++;
  }

  /** The levels, or only those from `fromMs` on (rounded down to a step). */
  levels(fromMs = 0): number[] {
    const from = Math.max(0, Math.floor(fromMs / SOUND_STEP_MS));
    const out: number[] = [];
    for (let i = from; i < this.power.length; i++) {
      // A step that no sound block landed in repeats the one before it.
      out.push(this.count[i] ? Math.round(toDb(Math.sqrt(this.power[i] / this.count[i]))) : (out[out.length - 1] ?? SILENT_DB));
    }
    return out;
  }

  finish(): TakeSound {
    return { version: 1, stepMs: SOUND_STEP_MS, db: this.levels() };
  }
}

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

/** Quieter than this is never speech. */
const SPEECH_FLOOR_DB = -55;

/**
 * Where someone talks: steps clearly above the room's own noise, joined across the short gaps
 * inside a sentence. A knock shorter than `minMs` is not speech.
 */
export function phrasesOf(db: number[], opts: { stepMs?: number; offsetMs?: number; joinMs?: number; minMs?: number } = {}): TakeRange[] {
  const { stepMs = SOUND_STEP_MS, offsetMs = 0, joinMs = 350, minMs = 120 } = opts;
  if (db.length === 0) return [];
  const sorted = [...db].sort((a, b) => a - b);
  const room = percentile(sorted, 0.1);
  const loud = percentile(sorted, 0.95);
  const threshold = Math.max(SPEECH_FLOOR_DB, room + Math.max(6, (loud - room) * 0.4));
  // A steady level all through is one sound (or a silent room), not phrases with gaps.
  if (loud - room < 8) return loud > SPEECH_FLOOR_DB + 10 ? [{ startMs: offsetMs, endMs: offsetMs + db.length * stepMs }] : [];
  const out: TakeRange[] = [];
  db.forEach((v, i) => {
    if (v < threshold) return;
    const startMs = offsetMs + i * stepMs;
    const last = out[out.length - 1];
    if (last && startMs - last.endMs <= joinMs) last.endMs = startMs + stepMs;
    else out.push({ startMs, endMs: startMs + stepMs });
  });
  return out.filter((r) => r.endMs - r.startMs >= minMs);
}

export type MicVerdict = "waiting" | "silent" | "quiet" | "loud" | "noisy" | "good";

export const MIC_ADVICE: Record<MicVerdict, string> = {
  waiting: "Say a sentence the way you will in the lesson.",
  silent: "No sound is coming in. Check that the microphone is on and that the right one is picked.",
  quiet: "Too quiet. Come closer to the microphone or turn its level up.",
  loud: "Too loud, the sound will crackle. Move back a little or turn the microphone down.",
  noisy: "Your voice is close to the room's noise. Come closer, or turn off fans and the air conditioner.",
  good: "Sounds good.",
};

/** One reading of the microphone. */
export interface MicReading {
  atMs: number;
  rmsDb: number;
  peakDb: number;
}

/** What the last seconds say about the microphone. Speech should peak about -24 to -3 dBFS. */
export function micVerdict(readings: MicReading[], nowMs: number, windowMs = 6000): MicVerdict {
  const recent = readings.filter((r) => r.atMs >= nowMs - windowMs);
  if (recent.length === 0 || recent[recent.length - 1].atMs - recent[0].atMs < 1200) return "waiting";
  const rms = recent.map((r) => r.rmsDb).sort((a, b) => a - b);
  const room = percentile(rms, 0.1);
  const voice = percentile(rms, 0.9);
  const peaks = recent.map((r) => r.peakDb).sort((a, b) => a - b);
  // One knock on the desk is not a level problem.
  if (percentile(peaks, 0.97) > -1) return "loud";
  if (peaks[peaks.length - 1] < -75) return "silent";
  if (voice - room < 8) return room > -40 ? "noisy" : "waiting";
  if (percentile(peaks, 0.95) < -28) return "quiet";
  if (room > -48 && voice - room < 18) return "noisy";
  return "good";
}

export function parseSound(raw: unknown): TakeSound | null {
  const r = raw as Partial<TakeSound> | null;
  if (!r || typeof r !== "object" || r.version !== 1 || !Array.isArray(r.db) || !(Number(r.stepMs) > 0)) return null;
  return { version: 1, stepMs: Number(r.stepMs), db: r.db.map((v) => (Number.isFinite(v) ? Math.min(0, Math.max(SILENT_DB, Number(v))) : SILENT_DB)) };
}

export async function loadSound(store: MediaStore, ref: LocalMediaRef): Promise<TakeSound | null> {
  const got = await store.getMedia(ref.mediaId);
  if (!got) return null;
  try {
    return parseSound(JSON.parse(await got.blob.text()));
  } catch {
    return null;
  }
}

/** The loudest level in each of `buckets` equal parts, 0 to 1, for drawing. */
export function waveform(sound: TakeSound, durationMs: number, buckets: number): number[] {
  return Array.from({ length: buckets }, (_, b) => {
    const from = Math.floor((b * durationMs) / buckets / sound.stepMs);
    const to = Math.max(from + 1, Math.ceil(((b + 1) * durationMs) / buckets / sound.stepMs));
    let top = SILENT_DB;
    for (let i = from; i < to && i < sound.db.length; i++) top = Math.max(top, sound.db[i]);
    return Math.min(1, Math.max(0, (top + 60) / 54));
  });
}
