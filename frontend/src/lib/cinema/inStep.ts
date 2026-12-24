/**
 * Puts word times in step with the sound itself. An aligner knows which word comes where, but it
 * lets a word run on into the silence after it, or start late: the lips then talk while nobody
 * does. The loudness of the speech has the last word on when there is a voice.
 */
import type { AudioAnalysis } from "@/types/cinema";
import { clamp } from "./interpolate";

/** A part of the sound, in ms: from, to. */
export type Span = [number, number];

export interface TimedText {
  text: string;
  startMs: number;
  endMs: number;
  /** Silences inside the word, when it is said in parts. */
  gaps?: Span[];
}

/** A silence shorter than this belongs to the letters around it: the lips of a ب or a ت make one. */
const SILENCE_MS = 100;
/** A sound shorter than this on its own is a click, not speech. */
const VOICE_MS = 40;
/** Speech that no word claims goes to the word beside it, up to this much. */
const REACH_MS = 260;
/** A word that a silence cuts short keeps this much of its time, and pushes the words beside it. */
const KEEP = 0.6;
/** The least time a word is said in. */
const WORD_MS = 60;

/** A sound after the sentence is a breath or a gasp if it is quieter than the speech by this share. */
const BREATH = 0.75;

/** How many letters a word has to say, without its vowel marks and punctuation. */
const letters = (text: string) => Math.max(1, text.replace(/[^\p{L}\p{N}]/gu, "").length);

/**
 * A quiet sound on its own after the sentence (a gasp, a breath, the end of a laugh) says no word.
 * If the last word was timed there, the speech before it has the room for that word: it was said in
 * there, and the word before it was drawn out over both. Both get their share back.
 */
function offTheBreath(said: TimedText[], spans: Span[], { rms, hopMs }: AudioAnalysis): void {
  const last = said[said.length - 1];
  const before = said[said.length - 2];
  const alone = spans.findIndex(([a, b]) => last.startMs < b && last.endMs > a);
  if (said.length < 4 || alone < 1 || before.endMs > spans[alone][0]) return;
  const loud = ([a, b]: Span) => {
    const part = rms.slice(Math.floor(a / hopMs), Math.ceil(b / hopMs));
    return part.reduce((sum, v) => sum + v, 0) / part.length;
  };
  const speech = spans[alone - 1];
  if (before.startMs >= speech[1] || loud(spans[alone]) > loud(speech) * BREATH) return;
  const pace = said.slice(0, -2).map((w) => (w.endMs - w.startMs) / letters(w.text)).sort((a, b) => a - b);
  const letterMs = pace[pace.length >> 1];
  const [own, both] = [letters(before.text), letters(before.text) + letters(last.text)];
  const room = speech[1] - before.startMs;
  if (room < letterMs * own * 1.5 || room < letterMs * both * 0.8) return;
  before.endMs = last.startMs = Math.round(before.startMs + Math.min((room * own) / both, letterMs * own));
  last.endMs = speech[1];
}

/** Where there is a voice. Quiet is told from speech by the sound's own loud parts and its own noise. */
export function voicedSpans({ rms, hopMs }: AudioAnalysis): Span[] {
  const floor = [...rms].sort((a, b) => a - b)[Math.floor(rms.length * 0.05)] ?? 0;
  const speech = clamp(floor * 2.5, 0.08, 0.25);
  const out: Span[] = [];
  rms.forEach((v, i) => {
    if (v < speech) return;
    const last = out[out.length - 1];
    if (last && i * hopMs - last[1] < SILENCE_MS) last[1] = (i + 1) * hopMs;
    else out.push([i * hopMs, (i + 1) * hopMs]);
  });
  return out.filter(([from, to]) => to - from >= VOICE_MS);
}

/** The words with no speech in them, and the speech with no word, put right. Times are from the start of the sound. */
export function wordsInStep<T extends TimedText>(words: T[], analysis: AudioAnalysis): T[] {
  const spans = voicedSpans(analysis);
  if (!spans.length || !words.length) return words;
  const said = words.map((w) => ({ ...w }));
  // A word that lies in a silence is said at the nearest edge of the speech, beside its neighbours.
  said.forEach((w, i) => {
    if (w.endMs - w.startMs <= 1) return;
    if (spans.some(([a, b]) => Math.min(b, w.endMs) - Math.max(a, w.startMs) >= Math.min(WORD_MS, (w.endMs - w.startMs) / 2))) return;
    const before = said[i - 1];
    const after = said[i + 1];
    const next = spans.find(([a]) => a >= w.startMs);
    const last = [...spans].reverse().find(([, b]) => b <= w.endMs);
    const long = w.endMs - w.startMs;
    if (next && (!last || next[0] - w.endMs <= w.startMs - last[1])) {
      const room = after ? Math.max(after.startMs, next[0] + Math.min(long, (after.endMs - next[0]) / 2)) : next[1];
      [w.startMs, w.endMs] = [next[0], Math.min(next[1], next[0] + long, room)];
      if (after && after.startMs < w.endMs && after.endMs > w.endMs) after.startMs = w.endMs;
    } else if (last) {
      const room = before ? Math.min(before.endMs, last[1] - Math.min(long, (last[1] - before.startMs) / 2)) : last[0];
      [w.startMs, w.endMs] = [Math.max(last[0], last[1] - long, room), last[1]];
      if (before && before.endMs > w.startMs && before.startMs < w.startMs) before.endMs = w.startMs;
    }
  });
  offTheBreath(said, spans, analysis);
  // Every stretch of speech is filled by the words in it, from its first sound to its last.
  for (const [from, to] of spans) {
    const inside = said.filter((w) => w.endMs - w.startMs > 1 && Math.min(to, w.endMs) - Math.max(from, w.startMs) > VOICE_MS / 2);
    inside.forEach((w, k) => {
      const next = inside[k + 1];
      if (k === 0 && w.startMs > from && w.startMs - from <= REACH_MS) w.startMs = from;
      if (next && next.startMs > w.endMs) w.endMs = next.startMs;
      if (!next && w.endMs < to && to - w.endMs <= REACH_MS) w.endMs = to;
    });
    let limit = to;
    for (const w of [...inside].reverse()) {
      const keep = (w.endMs - w.startMs) * KEEP;
      // A word that goes on after the silence has its time there.
      if (w.endMs > limit && spans.some(([a]) => a > to && a < w.endMs - VOICE_MS)) break;
      w.endMs = Math.min(w.endMs, limit);
      if (w.endMs - w.startMs >= keep) break;
      w.startMs = Math.max(Math.min(from, w.startMs), w.endMs - keep);
      limit = w.startMs;
    }
  }
  // What is left of a word in a silence is cut off its ends, or kept as a gap in its middle.
  return said.map((w) => {
    const parts = spans.map(([a, b]): Span => [Math.max(a, w.startMs), Math.min(b, w.endMs)]).filter(([a, b]) => b - a >= Math.min(VOICE_MS, w.endMs - w.startMs));
    if (!parts.length) return w;
    const gaps = parts.slice(1).map((p, i): Span => [parts[i][1], p[0]]);
    const { gaps: _old, ...rest } = w;
    void _old;
    return { ...rest, startMs: Math.round(parts[0][0]), endMs: Math.round(parts[parts.length - 1][1]), ...(gaps.length ? { gaps } : {}) } as T;
  });
}
