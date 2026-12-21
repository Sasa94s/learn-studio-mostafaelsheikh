/**
 * Caption editing: cue text and timing, split and merge, and text-based editing (deleting
 * words from the transcript cuts that time out of the video). All functions are pure and
 * return a new track; the editor keeps them on its undo stack.
 */
import type { CaptionCue, CaptionTrack, CaptionWord } from "@/types/captions";

/** A stretch of lesson time to remove, in seconds. */
export interface TimeRange {
  startSec: number;
  endSec: number;
}

export const MIN_CUE_SEC = 0.3;

function sortCues(cues: CaptionCue[]): CaptionCue[] {
  return [...cues].sort((a, b) => a.startSec - b.startSec);
}

/**
 * Changes a cue's text. Word timings are kept only when the words are unchanged; otherwise the
 * cue loses them and the word highlight stops for that cue.
 */
export function setCueText(track: CaptionTrack, cueId: string, text: string): CaptionTrack {
  const clean = text.replace(/\s+/g, " ").trim();
  return {
    ...track,
    cues: track.cues.map((c) => {
      if (c.id !== cueId) return c;
      const sameWords = c.words && c.words.map((w) => w.text).join(" ") === clean;
      return { ...c, text: clean, words: sameWords ? c.words : undefined };
    }),
  };
}

/**
 * Moves a cue's start or end. The cue never overlaps its neighbours and stays at least
 * `MIN_CUE_SEC` long.
 */
export function setCueTiming(track: CaptionTrack, cueId: string, startSec: number, endSec: number): CaptionTrack {
  const cues = sortCues(track.cues);
  const i = cues.findIndex((c) => c.id === cueId);
  if (i === -1) return track;
  const prevEnd = i > 0 ? cues[i - 1].endSec : 0;
  const nextStart = i < cues.length - 1 ? cues[i + 1].startSec : Number.POSITIVE_INFINITY;
  let start = Math.max(prevEnd, Math.min(startSec, endSec));
  let end = Math.min(nextStart, Math.max(startSec, endSec));
  if (end - start < MIN_CUE_SEC) {
    end = Math.min(nextStart, start + MIN_CUE_SEC);
    start = Math.max(prevEnd, end - MIN_CUE_SEC);
  }
  const cue = { ...cues[i], startSec: round(start), endSec: round(end) };
  if (cue.words) {
    cue.words = cue.words.filter((w) => w.endSec > cue.startSec && w.startSec < cue.endSec);
    if (cue.words.length === 0) cue.words = undefined;
  }
  cues[i] = cue;
  return { ...track, cues };
}

/** Splits a cue in two at `atSec`. With word timings the split falls between words. */
export function splitCue(track: CaptionTrack, cueId: string, atSec: number): CaptionTrack {
  const cue = track.cues.find((c) => c.id === cueId);
  if (!cue || atSec - cue.startSec < MIN_CUE_SEC || cue.endSec - atSec < MIN_CUE_SEC) return track;
  let first: CaptionCue;
  let second: CaptionCue;
  if (cue.words && cue.words.length > 1) {
    const cut = cue.words.findIndex((w) => w.startSec >= atSec);
    const at = cut <= 0 ? Math.ceil(cue.words.length / 2) : cut;
    const a = cue.words.slice(0, at);
    const b = cue.words.slice(at);
    first = { ...cue, endSec: a[a.length - 1].endSec, text: join(a), words: a };
    second = { id: `${cue.id}b`, startSec: b[0].startSec, endSec: cue.endSec, text: join(b), words: b };
  } else {
    const parts = cue.text.split(" ");
    const share = (atSec - cue.startSec) / (cue.endSec - cue.startSec);
    const at = Math.min(parts.length - 1, Math.max(1, Math.round(parts.length * share)));
    first = { ...cue, endSec: round(atSec), text: parts.slice(0, at).join(" "), words: undefined };
    second = { id: `${cue.id}b`, startSec: round(atSec), endSec: cue.endSec, text: parts.slice(at).join(" ") };
    if (parts.length < 2) second.text = first.text = cue.text;
  }
  return { ...track, cues: sortCues(track.cues.flatMap((c) => (c.id === cueId ? [first, second] : [c]))) };
}

/** Merges a cue with the one after it. */
export function mergeWithNext(track: CaptionTrack, cueId: string): CaptionTrack {
  const cues = sortCues(track.cues);
  const i = cues.findIndex((c) => c.id === cueId);
  if (i === -1 || i === cues.length - 1) return track;
  const a = cues[i];
  const b = cues[i + 1];
  const words = a.words && b.words ? [...a.words, ...b.words] : undefined;
  const merged: CaptionCue = { ...a, endSec: b.endSec, text: `${a.text} ${b.text}`.trim(), words };
  return { ...track, cues: [...cues.slice(0, i), merged, ...cues.slice(i + 2)] };
}

export function deleteCue(track: CaptionTrack, cueId: string): CaptionTrack {
  return { ...track, cues: track.cues.filter((c) => c.id !== cueId) };
}

/** Adds a cue in the first free gap at or after `atSec`. */
export function insertCue(track: CaptionTrack, atSec: number, text: string, durationSec = 2): CaptionTrack {
  const cues = sortCues(track.cues);
  let start = Math.max(0, atSec);
  for (const c of cues) {
    if (start >= c.startSec && start < c.endSec) start = c.endSec;
  }
  const next = cues.find((c) => c.startSec >= start);
  const end = Math.min(start + durationSec, next ? next.startSec : Number.POSITIVE_INFINITY);
  if (end - start < MIN_CUE_SEC) return track;
  const id = `cue-${Date.now().toString(36)}`;
  return { ...track, cues: sortCues([...cues, { id, startSec: round(start), endSec: round(end), text }]) };
}

function join(words: CaptionWord[]): string {
  return words.map((w) => w.text).join(" ");
}

function round(sec: number): number {
  return Math.round(sec * 1000) / 1000;
}

/** Sorts and joins overlapping or touching ranges. */
export function mergeRanges(ranges: TimeRange[], joinGapSec = 0.05): TimeRange[] {
  const sorted = ranges.filter((r) => r.endSec > r.startSec).sort((a, b) => a.startSec - b.startSec);
  const out: TimeRange[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.startSec <= last.endSec + joinGapSec) last.endSec = Math.max(last.endSec, r.endSec);
    else out.push({ ...r });
  }
  return out;
}

/** Where a time lands once `cuts` are removed. A time inside a cut lands on the cut's start. */
export function rippleTime(timeSec: number, cuts: TimeRange[]): number {
  let shift = 0;
  for (const c of cuts) {
    if (timeSec >= c.endSec) shift += c.endSec - c.startSec;
    else if (timeSec > c.startSec) return round(c.startSec - shift);
    else break;
  }
  return round(timeSec - shift);
}

/** Removes the cut time from a caption track and moves everything after it earlier. */
export function rippleTrack(track: CaptionTrack, cuts: TimeRange[]): CaptionTrack {
  const merged = mergeRanges(cuts);
  const cues: CaptionCue[] = [];
  for (const c of track.cues) {
    const words = c.words
      ?.filter((w) => !merged.some((r) => w.startSec >= r.startSec && w.endSec <= r.endSec))
      .map((w) => ({ ...w, startSec: rippleTime(w.startSec, merged), endSec: rippleTime(w.endSec, merged) }));
    const startSec = rippleTime(c.startSec, merged);
    const endSec = rippleTime(c.endSec, merged);
    if (endSec - startSec < 0.05) continue;
    if (c.words && (!words || words.length === 0)) continue;
    cues.push({ ...c, startSec, endSec, words, text: words ? join(words) : c.text });
  }
  return { ...track, cues };
}

export interface TextEditResult {
  track: CaptionTrack;
  /** Time ranges, in the time before the edit, to cut from every other track (ripple delete). */
  cuts: TimeRange[];
}

/**
 * Text-based editing: deleting words from the transcript. Each deleted word's time is cut,
 * with the silence around it when the neighbours are deleted too. The caller applies `cuts`
 * to the timeline so the video, audio and other tracks lose the same time.
 */
export function deleteWords(track: CaptionTrack, wordIds: ReadonlySet<string>): TextEditResult {
  const all = track.cues.flatMap((c) => c.words ?? []);
  const ranges: TimeRange[] = [];
  all.forEach((w, i) => {
    if (!wordIds.has(w.id)) return;
    const prev = all[i - 1];
    const next = all[i + 1];
    // Take the gap before the word only if the word before is also deleted (or there is none),
    // so the cut never eats the tail of a kept word.
    const start = !prev || wordIds.has(prev.id) ? (prev ? prev.endSec : w.startSec) : w.startSec;
    const end = next && wordIds.has(next.id) ? next.startSec : w.endSec;
    ranges.push({ startSec: start, endSec: end });
  });
  const cuts = mergeRanges(ranges);
  return { track: rippleTrack(track, cuts), cuts };
}

/** All word ids marked as fillers, for "Remove all fillers". */
export function fillerWordIds(track: CaptionTrack): Set<string> {
  return new Set(track.cues.flatMap((c) => (c.words ?? []).filter((w) => w.filler).map((w) => w.id)));
}
