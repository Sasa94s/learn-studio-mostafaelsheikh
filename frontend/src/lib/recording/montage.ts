/**
 * Choosing between the takes of a caption: which take says each word, where the caption is split, and
 * the moved cuts. It turns into the parts that are played and placed. Pure code, tested without a browser.
 */
import type { ChosenPart, PlacedWord, TakePart } from "./captionTakes";
import { momentAt, speechDb, type HeardTake, type LinedUp } from "./lineUp";
import type { TakeRange } from "./sound";

export interface Montage {
  /** The take of each word; missing words take the newest take. */
  says: (string | undefined)[];
  /** The words that start a part. The first is always 0. */
  splits: number[] | null;
  /** Cuts moved by hand: `take:word:s` where a part starts, `take:word:e` where one ends. */
  moved: Record<string, number>;
}

export const EMPTY_MONTAGE: Montage = { says: [], splits: null, moved: {} };

/** Takes that sound different are brought to one level by at most this. */
const MAX_LEVEL_DB = 8;
/** A part is never moved shorter than this. */
const MIN_PART_MS = 80;

const startKey = (takeId: string, word: number) => `${takeId}:${word}:s`;
const endKey = (takeId: string, word: number) => `${takeId}:${word}:e`;

/** The choice that is on the timeline, opened again. `wholeTake` gives the take that a recording of only some words belongs to. */
export function openMontage(chosen: ChosenPart[], wordCount: number, wholeTake: (id: string) => string = (id) => id): Montage {
  if (!chosen.length || chosen.some((p) => p.words[1] > wordCount || p.words[0] >= p.words[1])) return EMPTY_MONTAGE;
  const says: Montage["says"] = new Array(wordCount).fill(undefined);
  const moved: Montage["moved"] = {};
  for (const { takeId, words, range } of chosen) {
    says.fill(wholeTake(takeId), words[0], words[1]);
    moved[startKey(takeId, words[0])] = range.startMs;
    moved[endKey(takeId, words[1])] = range.endMs;
  }
  return { says, splits: null, moved };
}

/** The parts of the caption as [from, to) words: where it was split, and wherever the take changes. */
export function partsOf(m: Montage, natural: number[], wordCount: number): [number, number][] {
  if (!wordCount) return [];
  const starts = new Set([0, ...(m.splits ?? natural).filter((w) => w > 0 && w < wordCount)]);
  for (let w = 1; w < wordCount; w++) if (m.says[w] !== m.says[w - 1]) starts.add(w);
  const list = [...starts].sort((a, b) => a - b);
  return list.map((w, i) => [w, list[i + 1] ?? wordCount]);
}

/** Splits the caption before a word, or joins it there again. Joined parts are said by the take of the first. */
export function toggleSplit(m: Montage, natural: number[], word: number, wordCount: number): Montage {
  const parts = partsOf(m, natural, wordCount);
  const starts = parts.map((p) => p[0]);
  if (!starts.includes(word)) return { ...m, splits: [...starts, word].sort((a, b) => a - b) };
  const i = starts.indexOf(word);
  const says = Array.from({ length: wordCount }, (_, w) => m.says[w]);
  says.fill(says[parts[i - 1][0]], word, parts[i][1]);
  return { ...m, says, splits: starts.filter((w) => w !== word) };
}

export function sayWith(m: Montage, takeId: string, words: [number, number], wordCount: number): Montage {
  const says = Array.from({ length: wordCount }, (_, w) => m.says[w]);
  return { ...m, says: says.fill(takeId, words[0], words[1]) };
}

export interface MontageTake {
  id: string;
  heard: Pick<HeardTake, "db" | "phrases" | "durationMs">;
  lined: LinedUp;
  /** Parts of it that were said again, the newest last. */
  again?: { id: string; words: [number, number]; heard: MontageTake["heard"]; lined: LinedUp }[];
}

type Recording = Pick<MontageTake, "id" | "heard" | "lined">;

/** The recording that says a word of a take: the newest that said it again, or the take itself. */
export function sourceOf(take: MontageTake, word: number): Recording {
  const again = take.again?.filter((p) => word >= p.words[0] && word < p.words[1]);
  return again?.[again.length - 1] ?? take;
}

const recordings = (takes: MontageTake[]): Recording[] => takes.flatMap((t) => [t, ...(t.again ?? [])]);

/** One take from its start to its end, with the parts that were said again in their places. */
export const wholeTake = (take: MontageTake, wordCount: number): TakePart[] => montageParts(EMPTY_MONTAGE, [take], wordCount);

/** The result: one part for every run of words from the same recording, at one level when there are several takes. */
export function montageParts(m: Montage, takes: MontageTake[], wordCount: number): TakePart[] {
  const newest = takes[takes.length - 1];
  if (!newest || !wordCount) return [];
  const takeAt = (w: number) => sourceOf(takes.find((t) => t.id === m.says[w]) ?? newest, w);
  const runs: { take: Recording; words: [number, number] }[] = [];
  for (let w = 0; w < wordCount; w++) {
    const last = runs[runs.length - 1];
    if (last?.take === takeAt(w)) last.words[1] = w + 1;
    else runs.push({ take: takeAt(w), words: [w, w + 1] });
  }
  const parts = runs.map(({ take, words }): TakePart => {
    const startMs = m.moved[startKey(take.id, words[0])] ?? take.lined.cuts[words[0]];
    const endMs = m.moved[endKey(take.id, words[1])] ?? take.lined.cuts[words[1]];
    return { takeId: take.id, words, range: { startMs, endMs: Math.min(take.heard.durationMs, Math.max(endMs, startMs + MIN_PART_MS)) } };
  });
  if (new Set(parts.map((p) => p.takeId)).size < 2) return parts;
  // The take that says the most sets the level.
  const said = new Map<string, number>();
  for (const p of parts) said.set(p.takeId, (said.get(p.takeId) ?? 0) + p.range.endMs - p.range.startMs);
  const levels = new Map(recordings(takes).map((t) => [t.id, speechDb(t.heard)]));
  const target = [...said].filter(([id]) => levels.get(id) != null).sort((a, b) => b[1] - a[1])[0];
  if (!target) return parts;
  return parts.map((p) => {
    const own = levels.get(p.takeId);
    if (own == null) return p;
    const db = Math.min(MAX_LEVEL_DB, Math.max(-MAX_LEVEL_DB, levels.get(target[0])! - own));
    return { ...p, volume: Math.min(2, Math.round(10 ** (db / 20) * 100) / 100) };
  });
}

/** Moves where a part ends or starts, in its take. */
export function moveCut(m: Montage, part: TakePart, edge: "start" | "end", byMs: number, durationMs: number): Montage {
  const { startMs, endMs } = part.range;
  if (edge === "start") return { ...m, moved: { ...m.moved, [startKey(part.takeId, part.words[0])]: Math.max(0, Math.min(endMs - MIN_PART_MS, startMs + byMs)) } };
  return { ...m, moved: { ...m.moved, [endKey(part.takeId, part.words[1])]: Math.min(durationMs, Math.max(startMs + MIN_PART_MS, endMs + byMs)) } };
}

/** When each word is said in the result, for the word highlight. */
export function montageWords(parts: TakePart[], takes: MontageTake[], words: string[]): PlacedWord[] {
  let at = 0;
  const all = recordings(takes);
  return parts.flatMap((p) => {
    const lined = all.find((t) => t.id === p.takeId)!.lined;
    const length = p.range.endMs - p.range.startMs;
    const put = (ms: number) => Math.round(at + Math.min(length, Math.max(0, ms - p.range.startMs)));
    const out = words.slice(...p.words).map((text, i) => {
      const w = lined.words[p.words[0] + i];
      return { text, startMs: put(w.startMs), endMs: Math.max(put(w.startMs) + 1, put(w.endMs)) };
    });
    at += length;
    return out;
  });
}

/** The parts between two places in the caption, for playing from the playhead or only some words. */
export function montageFrom(parts: TakePart[], takes: MontageTake[], from: number, to = Infinity): TakePart[] {
  const all = recordings(takes);
  return parts.flatMap((p) => {
    if (p.words[1] <= from || p.words[0] >= to) return [];
    const lined = all.find((t) => t.id === p.takeId)!.lined;
    const startMs = p.words[0] >= from ? p.range.startMs : Math.max(p.range.startMs, momentAt(from, lined));
    const endMs = p.words[1] <= to ? p.range.endMs : Math.min(p.range.endMs, momentAt(to, lined));
    return startMs < endMs ? [{ ...p, range: { startMs, endMs } }] : [];
  });
}

/** How long someone talks in these parts, without the quiet. */
export function talkMs(parts: TakePart[], takes: MontageTake[]): number {
  const all = recordings(takes);
  return parts.reduce((n, p) => n + all.find((t) => t.id === p.takeId)!.heard.phrases.reduce((m, h) => m + Math.max(0, Math.min(h.endMs, p.range.endMs) - Math.max(h.startMs, p.range.startMs)), 0), 0);
}

/** Quiet after the last word that means the part is over. */
const DONE_MS = 900;

/**
 * Whether the part that is said again has been said: about as much talking as it had, then quiet. A short stop
 * in the middle does not count, because too little was said by then.
 */
export function saidAgain(phrases: TakeRange[], nowMs: number, partTalkMs: number): boolean {
  const last = phrases[phrases.length - 1];
  if (!last || nowMs - last.endMs < DONE_MS) return false;
  return phrases.reduce((n, p) => n + p.endMs - p.startMs, 0) >= partTalkMs * 0.7;
}

/**
 * Where each word starts across the screen, 0 to 1, the same for the text and every take, so one playhead
 * crosses them all at the same word. Words take the time they take in the first take, but never less than their letters need.
 */
export function wordScale(words: string[], cuts: number[]): number[] {
  const total = Math.max(1, cuts[words.length] - cuts[0]);
  const letters = words.reduce((n, w) => n + [...w].length + 2, 0);
  const wide = words.map((w, i) => Math.max((cuts[i + 1] - cuts[i]) / total, (([...w].length + 2) / letters) * 0.95));
  const sum = wide.reduce((a, b) => a + b, 0);
  const out = [0];
  for (const w of wide) out.push(out[out.length - 1] + w / sum);
  out[words.length] = 1;
  return out;
}

export const montageLength = (parts: TakePart[]) => parts.reduce((n, p) => n + p.range.endMs - p.range.startMs, 0);
