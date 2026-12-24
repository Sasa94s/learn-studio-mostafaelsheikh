/**
 * Lines up takes of the same words. Every take says the caption at its own pace, so comparing them
 * at one place, or using the start of one and the end of another, needs to know which moment of one
 * take is which moment of the next. The sounds themselves are matched (dynamic time warping over
 * their mel spectrum), so it needs no model and no network. Pure code, tested without a browser.
 */
import { fft, frameLevels } from "@/lib/audio/analysis";
import type { Pcm } from "@/lib/voice/takes";
import { phrasesOf, type TakeRange } from "./sound";

const RATE = 16_000;
const FRAME = 512;
export const HOP_MS = 20;
const HOP = (RATE * HOP_MS) / 1000;
const MELS = 20;
const LEVEL_STEP_MS = 20;
/** Longer takes than this are matched by their speech alone. */
const MAX_FRAMES = 4000;
/** Sound kept before the first word and after the last. */
const LEAD_MS = 150;
const TAIL_MS = 250;

/** Averages down to 16 kHz; enough for telling sounds apart. */
export function toSpeechRate({ samples, sampleRate }: Pcm): Float32Array {
  if (sampleRate === RATE) return samples;
  const step = sampleRate / RATE;
  const out = new Float32Array(Math.floor(samples.length / step));
  for (let i = 0; i < out.length; i++) {
    const from = Math.floor(i * step);
    const to = Math.max(from + 1, Math.floor((i + 1) * step));
    let sum = 0;
    for (let n = from; n < to; n++) sum += samples[n] ?? 0;
    out[i] = sum / (to - from);
  }
  return out;
}

const mel = (hz: number) => 2595 * Math.log10(1 + hz / 700);
const hz = (m: number) => 700 * (10 ** (m / 2595) - 1);

/** What each 20 ms sounds like, without how loud the whole take is or how the microphone colours it. */
export function soundFrames(samples: Float32Array): Float32Array[] {
  const edges = Array.from({ length: MELS + 2 }, (_, i) => Math.round((hz(mel(100) + ((mel(7000) - mel(100)) * i) / (MELS + 1)) * FRAME) / RATE));
  const frames: Float32Array[] = [];
  const re = new Float64Array(FRAME);
  const im = new Float64Array(FRAME);
  for (let at = 0; at + HOP <= samples.length; at += HOP) {
    for (let i = 0; i < FRAME; i++) {
      re[i] = (samples[at + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1)));
      im[i] = 0;
    }
    fft(re, im);
    const bands = new Float32Array(MELS);
    for (let b = 0; b < MELS; b++) {
      let sum = 0;
      const to = Math.max(edges[b] + 1, edges[b + 2]);
      for (let k = edges[b]; k < to; k++) sum += re[k] * re[k] + im[k] * im[k];
      bands[b] = Math.log(sum / (to - edges[b]) + 1e-6);
    }
    frames.push(bands);
  }
  for (let b = 0; b < MELS; b++) {
    const mean = frames.reduce((s, f) => s + f[b], 0) / Math.max(1, frames.length);
    const spread = Math.sqrt(frames.reduce((s, f) => s + (f[b] - mean) ** 2, 0) / Math.max(1, frames.length)) || 1;
    for (const f of frames) f[b] = (f[b] - mean) / spread;
  }
  return frames;
}

/** For each frame of `a`, the frame of `b` that sounds like it, never going back. */
export function warp(a: Float32Array[], b: Float32Array[]): number[] {
  const n = a.length;
  const m = b.length;
  if (!n || !m) return [];
  const came = new Uint8Array(n * m);
  let before = new Float32Array(m);
  let row = new Float32Array(m);
  const far = (x: Float32Array, y: Float32Array) => {
    let d = 0;
    for (let k = 0; k < x.length; k++) d += (x[k] - y[k]) ** 2;
    return Math.sqrt(d);
  };
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const d = far(a[i], b[j]);
      const both = i && j ? before[j - 1] : i || j ? Infinity : 0;
      const up = i ? before[j] : Infinity;
      const left = j ? row[j - 1] : Infinity;
      // Moving on in both is one step for two frames, so waiting in one take costs no less.
      if (both + d <= up && both + d <= left) {
        row[j] = both + 2 * d;
        came[i * m + j] = 0;
      } else if (up <= left) {
        row[j] = up + d;
        came[i * m + j] = 1;
      } else {
        row[j] = left + d;
        came[i * m + j] = 2;
      }
    }
    [before, row] = [row, before];
  }
  const map = new Array<number>(n).fill(0);
  let i = n - 1;
  let j = m - 1;
  while (i >= 0 && j >= 0) {
    map[i] = j;
    const c = came[i * m + j];
    if (c !== 2) i--;
    if (c !== 1) j--;
  }
  return map;
}

/** One take's sound, ready to be lined up. */
export interface HeardTake {
  durationMs: number;
  /** Levels every 20 ms, in dBFS. */
  db: number[];
  /** Where someone talks, short gaps inside a sentence included as gaps. */
  phrases: TakeRange[];
  frames: Float32Array[];
}

export function hear(pcm: Pcm): HeardTake {
  const db = Array.from(frameLevels(pcm.samples, pcm.sampleRate, LEVEL_STEP_MS / 1000), (v) => Math.max(-100, v));
  const speech = toSpeechRate(pcm);
  return {
    durationMs: (pcm.samples.length / pcm.sampleRate) * 1000,
    db,
    phrases: phrasesOf(db, { stepMs: LEVEL_STEP_MS, joinMs: 160, minMs: 60 }),
    frames: soundFrames(speech),
  };
}

const ENDS_A_PART = /[.,!?،؛؟…:;]["'»”)]*$/;

const weight = (word: string) => [...word.replace(/[^\p{L}\p{N}]/gu, "")].length + 1;

/**
 * Where each word starts and ends when nobody timed them: the words are shared out over the phrases that
 * were heard, by length, and a comma or full stop likes to fall on a pause.
 */
export function guessWords(words: string[], heard: Pick<HeardTake, "phrases" | "durationMs">): TakeRange[] {
  if (!words.length) return [];
  const phrases = heard.phrases.length ? heard.phrases : [{ startMs: 0, endMs: heard.durationMs }];
  const weights = words.map(weight);
  const total = weights.reduce((a, b) => a + b, 0);
  const spoken = phrases.reduce((s, p) => s + p.endMs - p.startMs, 0);
  const sum = [0];
  for (const w of weights) sum.push(sum[sum.length - 1] + w);
  // best[p][w]: the first p phrases say the first w words.
  const W = words.length;
  const best = phrases.map(() => new Array<number>(W + 1).fill(Infinity));
  const from = phrases.map(() => new Array<number>(W + 1).fill(0));
  phrases.forEach((p, i) => {
    const share = ((p.endMs - p.startMs) / spoken) * total;
    for (let to = 0; to <= W; to++) {
      for (let at = 0; at <= to; at++) {
        const prior = i === 0 ? (at === 0 ? 0 : Infinity) : best[i - 1][at];
        if (prior === Infinity) continue;
        const off = (sum[to] - sum[at] - share) ** 2 / (share + 1);
        const breaks = i < phrases.length - 1 && to > 0 && to < W && !ENDS_A_PART.test(words[to - 1]) ? 1.5 : 0;
        const cost = prior + off + breaks;
        if (cost < best[i][to]) {
          best[i][to] = cost;
          from[i][to] = at;
        }
      }
    }
  });
  const out = new Array<TakeRange>(W);
  let to = W;
  for (let i = phrases.length - 1; i >= 0; i--) {
    const at = from[i][to];
    const p = phrases[i];
    const inside = sum[to] - sum[at] || 1;
    for (let w = at; w < to; w++) {
      const place = (n: number) => Math.round(p.startMs + ((sum[n] - sum[at]) / inside) * (p.endMs - p.startMs));
      out[w] = { startMs: place(w), endMs: place(w + 1) };
    }
    to = at;
  }
  return out;
}

/** The quietest moment close to `atMs`; in a pause, its middle, so half of it stays with each side. */
function quietCut(atMs: number, heard: HeardTake, minMs: number, maxMs: number): number {
  const near = 220;
  for (let i = 1; i < heard.phrases.length; i++) {
    const gap = { startMs: heard.phrases[i - 1].endMs, endMs: heard.phrases[i].startMs };
    const middle = (gap.startMs + gap.endMs) / 2;
    if (atMs >= gap.startMs - near && atMs <= gap.endMs + near && middle > minMs && middle < maxMs) return Math.round(middle);
  }
  let best = Math.round(atMs / LEVEL_STEP_MS);
  let low = Infinity;
  for (let i = Math.max(0, Math.ceil((atMs - 90) / LEVEL_STEP_MS)); i <= (atMs + 90) / LEVEL_STEP_MS && i < heard.db.length; i++) {
    const v = heard.db[i] + (Math.abs(i * LEVEL_STEP_MS - atMs) / 90) * 3;
    if (v < low && i * LEVEL_STEP_MS > minMs && i * LEVEL_STEP_MS < maxMs) [low, best] = [v, i];
  }
  return Math.min(maxMs, Math.max(minMs, best * LEVEL_STEP_MS + LEVEL_STEP_MS / 2));
}

/** One take against the caption's words. */
export interface LinedUp {
  words: TakeRange[];
  /** Where the take can be cut: before each word, and after the last. One more than there are words. */
  cuts: number[];
  /** The take says only these words, as [from, to); the cuts outside them are at its ends. */
  span?: [number, number];
}

function cutsFor(words: TakeRange[], heard: HeardTake): number[] {
  const first = heard.phrases[0]?.startMs ?? 0;
  const last = heard.phrases[heard.phrases.length - 1]?.endMs ?? heard.durationMs;
  const start = Math.max(0, Math.round(first - LEAD_MS));
  const end = Math.round(Math.min(heard.durationMs, last + TAIL_MS));
  const cuts = [start];
  for (let w = 1; w < words.length; w++) cuts.push(quietCut((words[w - 1].endMs + words[w].startMs) / 2, heard, cuts[w - 1], end));
  cuts.push(end);
  return cuts;
}

/**
 * The words of the caption in every take. `lead` is the take the others are matched to; `timed` are its
 * words when something that understands speech timed them.
 */
export function lineUp(words: string[], heard: HeardTake[], lead = 0, timed?: TakeRange[]): LinedUp[] {
  const base = heard[lead];
  if (!base) return [];
  const said = timed?.length === words.length ? timed : guessWords(words, base);
  return heard.map((h, i) => {
    if (i === lead) return { words: said, cuts: cutsFor(said, h) };
    if (!h.phrases.length || h.frames.length > MAX_FRAMES || base.frames.length > MAX_FRAMES) {
      const own = guessWords(words, h);
      return { words: own, cuts: cutsFor(own, h) };
    }
    // Only the talking is matched: a long wait before the first word says nothing about the words.
    const part = (t: HeardTake) => {
      const from = Math.max(0, Math.floor(((t.phrases[0]?.startMs ?? 0) - 60) / HOP_MS));
      const to = Math.ceil(((t.phrases[t.phrases.length - 1]?.endMs ?? t.durationMs) + 60) / HOP_MS);
      return { from, frames: t.frames.slice(from, to) };
    };
    const a = part(base);
    const b = part(h);
    const map = warp(a.frames, b.frames);
    const there = (ms: number) => {
      if (!map.length) return ms;
      const f = Math.min(map.length - 1, Math.max(0, Math.round(ms / HOP_MS) - a.from));
      return Math.min(h.durationMs, (map[f] + b.from) * HOP_MS);
    };
    const moved = said.map((w) => ({ startMs: there(w.startMs), endMs: there(w.endMs) }));
    return { words: moved, cuts: cutsFor(moved, h) };
  });
}

/** A stretch of a take as a take of its own. */
function stretch(h: HeardTake, { startMs, endMs }: TakeRange): HeardTake {
  const [from, to] = [Math.floor(startMs / HOP_MS), Math.ceil(endMs / HOP_MS)];
  const phrases = h.phrases.flatMap((p) => {
    const cut = { startMs: Math.max(p.startMs, startMs) - startMs, endMs: Math.min(p.endMs, endMs) - startMs };
    return cut.endMs - cut.startMs >= 40 ? [cut] : [];
  });
  return { durationMs: endMs - startMs, db: h.db.slice(from, to), frames: h.frames.slice(from, to), phrases };
}

const between = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

/**
 * A recording of only some words of the caption, matched to the same words of the take it replaces. It
 * starts and ends with about as much quiet as that part had, so the words around it keep their pace.
 */
export function lineUpPart(words: string[], [a, b]: [number, number], part: HeardTake, whole: HeardTake, lined: LinedUp): LinedUp {
  const range = { startMs: lined.cuts[a], endMs: lined.cuts[b] };
  const said = lined.words.slice(a, b).map((w) => ({ startMs: Math.max(0, w.startMs - range.startMs), endMs: Math.max(0, w.endMs - range.startMs) }));
  const own = lineUp(words.slice(a, b), [stretch(whole, range), part], 0, said)[1];
  const cuts = [...own.cuts];
  const talk = { startMs: part.phrases[0]?.startMs ?? 0, endMs: part.phrases[part.phrases.length - 1]?.endMs ?? part.durationMs };
  cuts[0] = Math.max(0, Math.round(talk.startMs - between(lined.words[a].startMs - range.startMs, 30, LEAD_MS)));
  cuts[cuts.length - 1] = Math.round(Math.min(part.durationMs, talk.endMs + between(range.endMs - lined.words[b - 1].endMs, 50, TAIL_MS)));
  const end = cuts[cuts.length - 1];
  return {
    span: [a, b],
    cuts: [...new Array<number>(a).fill(cuts[0]), ...cuts.map((c) => between(c, cuts[0], end)), ...new Array<number>(words.length - b).fill(end)],
    words: words.map((_, w) => (w < a ? { startMs: cuts[0], endMs: cuts[0] } : w >= b ? { startMs: end, endMs: end } : own.words[w - a])),
  };
}

/** How far into the caption a moment of a take is, in words: 2.5 is the middle of the third word. */
export function placeOf(ms: number, take: Pick<LinedUp, "cuts" | "span">): number {
  const { cuts } = take;
  const [first, last] = take.span ?? [0, cuts.length - 1];
  if (ms <= cuts[first]) return first;
  if (ms >= cuts[last]) return last;
  const i = cuts.findIndex((c) => c > ms);
  return i - 1 + (ms - cuts[i - 1]) / (cuts[i] - cuts[i - 1]);
}

/** The moment of a take that is this far into the caption. */
export function momentAt(place: number, take: Pick<LinedUp, "cuts">): number {
  const { cuts } = take;
  const last = cuts.length - 1;
  if (place >= last) return cuts[last];
  const i = Math.max(0, Math.floor(place));
  return cuts[i] + Math.max(0, place - i) * (cuts[i + 1] - cuts[i]);
}

/** The same place in another take: how far along the word (or the pause) it is. */
export const samePlace = (ms: number, from: Pick<LinedUp, "cuts" | "span">, to: Pick<LinedUp, "cuts">): number => momentAt(placeOf(ms, from), to);

/** Where the caption is worth splitting: after a comma or full stop, and where the takes pause. Word numbers, the first is 0. */
export function naturalParts(words: string[], heard: HeardTake[], lined: LinedUp[]): number[] {
  const starts = [0];
  for (let w = 1; w < words.length; w++) {
    const pauses = lined.filter((l, i) => heard[i].phrases.some((p, n) => n > 0 && p.startMs - heard[i].phrases[n - 1].endMs >= 180 && l.cuts[w] > heard[i].phrases[n - 1].endMs && l.cuts[w] < p.startMs)).length;
    if (ENDS_A_PART.test(words[w - 1]) || pauses > lined.length / 2) starts.push(w);
  }
  return starts;
}

/** How loud the talking is, in dBFS; null when nobody talks. */
export function speechDb(heard: Pick<HeardTake, "db" | "phrases">): number | null {
  let sum = 0;
  let n = 0;
  for (const p of heard.phrases)
    for (let i = Math.floor(p.startMs / LEVEL_STEP_MS); i < p.endMs / LEVEL_STEP_MS && i < heard.db.length; i++) {
      sum += 10 ** (heard.db[i] / 10);
      n++;
    }
  return n && sum > 0 ? 10 * Math.log10(sum / n) : null;
}
