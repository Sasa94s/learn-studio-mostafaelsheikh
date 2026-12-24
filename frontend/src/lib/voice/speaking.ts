/**
 * How the narrator speaks, apart from whose voice it is: every way of speaking works with every
 * voice. The voice also brings the manner of its own recording; these settings go on top of it.
 *
 * The engine only follows the pace. Its sampling settings (position and class temperature, guidance)
 * were tried on 2026-12-22 and did not move the tone in any steady way, so they are not offered.
 * Pauses are changed in the finished audio.
 */
import { pitchTrack } from "@/lib/audio/intonation";
import { decodeWav, encodeWav } from "@/lib/audio/voicePreview";

export interface Speaking {
  /** 1 is the model's own pace for the voice; 0.9 is slower. */
  pace: number;
  /** How long the quiet between phrases lasts, against the model's own. */
  pauses: number;
}

export const PACE = { min: 0.75, max: 1.25, step: 0.05 };
export const PAUSES = { min: 0.5, max: 2.5, step: 0.25 };
export const NATURAL: Speaking = { pace: 1, pauses: 1 };

export interface SpeakingStyle {
  id: string;
  label: string;
  speaking: Speaking;
}

export const SPEAKING_STYLES: SpeakingStyle[] = [
  { id: "natural", label: "Natural", speaking: NATURAL },
  { id: "calm", label: "Calm, for explaining", speaking: { pace: 0.9, pauses: 1.75 } },
  { id: "lively", label: "Lively", speaking: { pace: 1.1, pauses: 0.75 } },
  { id: "rapid", label: "Rapid, no breath", speaking: { pace: 1.2, pauses: 0.5 } },
  { id: "slow-burn", label: "Slow burn", speaking: { pace: 0.95, pauses: 1.5 } },
  { id: "heavy", label: "Heavy and slow", speaking: { pace: 0.8, pauses: 2.25 } },
  { id: "dry", label: "Dry, with long stops", speaking: { pace: 0.9, pauses: 2.5 } },
];

export const sameSpeaking = (a: Speaking, b: Speaking) => a.pace === b.pace && a.pauses === b.pauses;

/** The named style with these settings, or null for the owner's own mix. */
export const styleOf = (s: Speaking) => SPEAKING_STYLES.find((x) => sameSpeaking(x.speaking, s)) ?? null;

function step(v: unknown, range: typeof PACE): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return 1;
  const kept = Math.min(range.max, Math.max(range.min, v));
  return Math.round(Math.round(kept / range.step) * range.step * 100) / 100;
}

export function parseSpeaking(raw: unknown): Speaking {
  const s = (raw ?? {}) as Partial<Record<keyof Speaking, unknown>>;
  return { pace: step(s.pace, PACE), pauses: step(s.pauses, PAUSES) };
}

/** One way of speaking on top of another, kept within what the engine can do. */
export const combineSpeaking = (a: Speaking, b: Speaking): Speaking => parseSpeaking({ pace: a.pace * b.pace, pauses: a.pauses * b.pauses });

/** Quiet shorter than this is part of a word, not a pause. */
const MIN_PAUSE_SEC = 0.12;
const FRAME_SEC = 0.01;
/** Against the loudest frame: about -40 dB. */
const QUIET = 0.01;

interface Span {
  /** Frames, `to` not included. */
  from: number;
  to: number;
}

/** Where there is sound in the line, frame by frame. */
function soundsOf(samples: Float32Array, frame: number): Span[] {
  const levels = Array.from({ length: Math.floor(samples.length / frame) }, (_, i) => {
    let sum = 0;
    for (let k = i * frame; k < (i + 1) * frame; k++) sum += samples[k] * samples[k];
    return Math.sqrt(sum / frame);
  });
  const limit = levels.reduce((a, b) => Math.max(a, b), 0) * QUIET;
  const spans: Span[] = [];
  levels.forEach((l, i) => {
    if (l <= limit) return;
    const last = spans[spans.length - 1];
    if (last?.to === i) last.to++;
    else spans.push({ from: i, to: i + 1 });
  });
  return spans;
}

/** The hold before the last letter of a word such as النت or جهازك, in the Egyptian dubs: 60 to 180 ms. */
export const LAST_LETTER_SEC = 0.08;
/** A longer quiet than this is a real pause, and what follows it is not a letter of the word before. */
const HELD_AT_MOST_SEC = 0.45;
/** The release of a ت or ك is a short puff without voice. */
const PUFF_AT_MOST_SEC = 0.16;

/** The quiet stretches that are inside a word: before its last letter, where the narrator waits too long. */
export function heldLetters(samples: Float32Array, sampleRate: number): Span[] {
  const frame = Math.round(sampleRate * FRAME_SEC);
  const spans = soundsOf(samples, frame);
  let track: Float32Array | null = null;
  return spans.flatMap((puff, i) => {
    const word = spans[i - 1];
    const next = spans[i + 1];
    if (!word || (word.to - word.from) * FRAME_SEC < 0.1) return [];
    const hold = (puff.from - word.to) * FRAME_SEC;
    if (hold <= LAST_LETTER_SEC || hold > HELD_AT_MOST_SEC || (puff.to - puff.from) * FRAME_SEC > PUFF_AT_MOST_SEC) return [];
    // Only at the end of a phrase: a letter in the middle runs on into the next sound.
    if (next && (next.from - puff.to) * FRAME_SEC < MIN_PAUSE_SEC) return [];
    track ??= pitchTrack(samples, sampleRate);
    const hop = track.length / (samples.length / sampleRate);
    const voiced = track.subarray(Math.floor(puff.from * FRAME_SEC * hop), Math.ceil(puff.to * FRAME_SEC * hop)).some((hz) => hz > 0);
    return voiced ? [] : [{ from: word.to, to: puff.from }];
  });
}

/**
 * Says the last letter of a phrase right after its word. The narrator can close a final ت or ك for
 * 300 ms, and the pauses of a slow explanation would stretch that even more, so "النت" came out heavy
 * and pulled apart. Only the quiet is cut; the vowel and the letter stay as they were spoken.
 */
export function withLightEndings(wav: ArrayBuffer): ArrayBuffer {
  const { samples, sampleRate } = decodeWav(new Uint8Array(wav));
  const holds = heldLetters(samples, sampleRate);
  if (!holds.length) return wav;
  const frame = Math.round(sampleRate * FRAME_SEC);
  const half = Math.round((LAST_LETTER_SEC * sampleRate) / 2);
  let kept = 0;
  const parts: Float32Array[] = [];
  for (const { from, to } of holds) {
    parts.push(samples.subarray(kept, from * frame + half));
    kept = to * frame - half;
  }
  parts.push(samples.subarray(kept));
  return encodeWav(joined(parts), sampleRate).buffer as ArrayBuffer;
}

function joined(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/**
 * Makes the pauses inside a spoken line longer or shorter. Only the middle of each pause is
 * repeated or cut, so the ends and starts of words stay as they were spoken.
 */
export function withPauses(wav: ArrayBuffer, pauses: number): ArrayBuffer {
  if (pauses === 1) return wav;
  const { samples, sampleRate } = decodeWav(new Uint8Array(wav));
  const frame = Math.round(sampleRate * FRAME_SEC);
  const levels = Array.from({ length: Math.floor(samples.length / frame) }, (_, i) => {
    let sum = 0;
    for (let k = i * frame; k < (i + 1) * frame; k++) sum += samples[k] * samples[k];
    return Math.sqrt(sum / frame);
  });
  const limit = levels.reduce((a, b) => Math.max(a, b), 0) * QUIET;
  const parts: Float32Array[] = [];
  let kept = 0;
  let from = levels.findIndex((l) => l > limit);
  // The quiet before the first word and after the last one is not a pause.
  for (let i = from; from >= 0 && i < levels.length; i++) {
    if (levels[i] > limit) continue;
    let end = i;
    while (end < levels.length && levels[end] <= limit) end++;
    if (end === levels.length) break;
    const length = (end - i) * frame;
    if (length >= MIN_PAUSE_SEC * sampleRate) {
      const middle = (i + Math.floor((end - i) / 2)) * frame;
      const change = Math.round(length * (pauses - 1));
      if (change > 0) parts.push(samples.subarray(kept, middle), new Float32Array(change));
      else parts.push(samples.subarray(kept, middle - Math.floor(-change / 2)));
      kept = change > 0 ? middle : middle - Math.floor(-change / 2) - change;
    }
    i = end;
    from = end;
  }
  parts.push(samples.subarray(kept));
  return encodeWav(joined(parts), sampleRate).buffer as ArrayBuffer;
}
