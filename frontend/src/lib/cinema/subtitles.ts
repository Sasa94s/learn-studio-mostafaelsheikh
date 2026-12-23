/**
 * Subtitles that move with the voice: word times (with an estimate when there are none), the
 * ready-made styles, how each word looks at a time, and where the lines go. Pure: the text is
 * measured by a function the drawing passes in.
 */
import type { CaptionCue, CaptionWord } from "@/types/captions";
import type { SubtitleSegment, SubtitleStyle, SubtitleWord, SubtitleWordState } from "@/types/cinema";
import type { CaptionLook } from "./timeline";
import { clamp, curveAt, smoothstep } from "./interpolate";

const BASE: Omit<SubtitleStyle, "presetId"> = {
  fontFamily: "",
  fontWeight: 600,
  sizeScale: 1,
  textColor: "white",
  activeColor: "white",
  upcomingOpacity: 1,
  strokeWidth: 0,
  strokeColor: "black",
  shadow: 0,
  pillColor: "black",
  pillOpacity: 0.7,
  motion: "none",
  curve: "ease-out",
  moveMs: 160,
};

export const SUBTITLE_PRESETS: { id: string; label: string; note: string; style: SubtitleStyle }[] = [
  { id: "studio", label: "Studio (the preset's own)", note: "As the preset draws captions, without motion", style: { ...BASE, presetId: "studio", fontWeight: 400 } },
  { id: "lower-third", label: "Clean lower third", note: "Quiet and easy to read", style: { ...BASE, presetId: "lower-third", shadow: 0.3, moveMs: 220 } },
  {
    id: "karaoke", label: "Karaoke", note: "Each word fills as it is said",
    style: { ...BASE, presetId: "karaoke", fontWeight: 700, sizeScale: 1.15, activeColor: "marker", upcomingOpacity: 0.7, motion: "fill", curve: "linear" },
  },
  {
    id: "pop", label: "Pop and bounce", note: "The word being said jumps up",
    style: { ...BASE, presetId: "pop", fontWeight: 800, sizeScale: 1.35, activeColor: "marker", strokeWidth: 0.12, shadow: 0.6, pillColor: "none", pillOpacity: 0, motion: "pop", curve: "spring", moveMs: 180 },
  },
  {
    id: "typewriter", label: "Typewriter", note: "Letters appear with the voice",
    style: { ...BASE, presetId: "typewriter", fontWeight: 600, upcomingOpacity: 0, motion: "type", curve: "linear" },
  },
  {
    id: "highlight-box", label: "Highlight box", note: "A box moves behind the word being said",
    style: { ...BASE, presetId: "highlight-box", fontWeight: 700, sizeScale: 1.15, activeColor: "black", shadow: 0.2, motion: "box", curve: "brand", moveMs: 140 },
  },
];

const presetStyle = (id: string) => (SUBTITLE_PRESETS.find((p) => p.id === id) ?? SUBTITLE_PRESETS[0]).style;

const COLORS = ["accent", "ink", "surface", "danger", "ok", "marker", "white", "black", "none"];
const LIMITS: Partial<Record<keyof SubtitleStyle, [number, number]>> = {
  fontWeight: [100, 900], sizeScale: [0.5, 2.5], upcomingOpacity: [0, 1], strokeWidth: [0, 0.3], shadow: [0, 1], pillOpacity: [0, 1], moveMs: [0, 1000],
};

/** A track's look as a full style: its preset, then what the author changed, with values in range. */
export function resolveSubtitleStyle(look: CaptionLook | undefined): SubtitleStyle {
  const base = presetStyle(look?.presetId ?? "studio");
  const out: Record<string, unknown> = { ...base };
  for (const [key, was] of Object.entries(base)) {
    const v = (look as Record<string, unknown> | undefined)?.[key];
    if (key === "presetId" || v === undefined) continue;
    const range = LIMITS[key as keyof SubtitleStyle];
    if (range) out[key] = typeof v === "number" && Number.isFinite(v) ? clamp(v, range[0], range[1]) : was;
    else if (key.endsWith("Color")) out[key] = COLORS.includes(v as string) ? v : was;
    else if (key === "fontFamily") out[key] = typeof v === "string" ? v.replace(/["\\;]/g, "").slice(0, 80) : was;
    else if (key === "motion") out[key] = ["none", "fill", "pop", "type", "box"].includes(v as string) ? v : was;
    else if (key === "curve") out[key] = ["linear", "ease-out", "ease-in-out", "brand", "spring"].includes(v as string) ? v : was;
  }
  return out as unknown as SubtitleStyle;
}

// ------------------------------------------------------------------ word times

/** How long a word is likely to take: Arabic by its letters (short vowels are not written), English by its syllables. */
export function wordWeight(word: string): number {
  const bare = word.normalize("NFC").replace(/[\u064B-\u065F\u0670\u0640]/g, "");
  const arabic = (bare.match(/[\u0621-\u064A\u066E-\u06D3]/g) ?? []).length;
  const latin = bare.toLowerCase().replace(/[^a-z]/g, "");
  const syllables = latin ? Math.max(1, (latin.replace(/e$/, "").match(/[aeiouy]+/g) ?? []).length) : 0;
  const digits = (bare.match(/[0-9\u0660-\u0669]/g) ?? []).length;
  const pause = /[.!?؟…]$/.test(word) ? 1.5 : /[,،؛;:]$/.test(word) ? 0.8 : 0;
  return Math.max(1, arabic * 0.75 + syllables * 1.8 + digits * 2) + pause;
}

const splitWords = (text: string) => text.trim().split(/\s+/).filter(Boolean);

/** Word times inside [startMs, endMs] when nothing timed them: shared by the words' likely lengths. */
export function distributeWords(text: string, startMs: number, endMs: number): SubtitleWord[] {
  const words = splitWords(text);
  const total = words.reduce((n, w) => n + wordWeight(w), 0);
  const span = Math.max(0, endMs - startMs);
  let used = 0;
  return words.map((w) => {
    const from = Math.round(startMs + (span * used) / total);
    used += wordWeight(w);
    return { text: w, startMs: from, endMs: Math.round(startMs + (span * used) / total) };
  });
}

const bare = (w: string) => w.toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[^\p{L}\p{N}]/gu, "");

/** The times of a caption's words from the narration heard with it, when the two say the same words. */
export function wordsFromSpeech(text: string, startMs: number, endMs: number, spoken: SubtitleWord[]): SubtitleWord[] | null {
  const words = splitWords(text);
  const heard = spoken.filter((w) => w.endMs > startMs && w.startMs < endMs);
  if (!words.length || heard.length !== words.length || words.some((w, i) => bare(w) !== bare(heard[i].text))) return null;
  return words.map((w, i) => ({ text: w, startMs: Math.max(startMs, heard[i].startMs), endMs: Math.min(endMs, heard[i].endMs) }));
}

// ------------------------------------------------------------------ segments

export interface LineRules {
  maxLines: number;
  maxChars: number;
}

/** Title-safe lines: two at most, and about 42 letters each (fewer on a tall frame). */
export const lineRules = (aspect: number): LineRules => ({ maxLines: 2, maxChars: aspect < 0.8 ? 22 : aspect < 1.2 ? 30 : 42 });

/** Words into lines of at most `maxChars` letters; one long word keeps its own line. Gives word indexes. */
export function wrapWords(words: { text: string }[], maxChars: number): number[][] {
  const lines: number[][] = [];
  let length = 0;
  words.forEach((w, i) => {
    const n = Array.from(w.text).length;
    if (!lines.length || length + 1 + n > maxChars) {
      lines.push([i]);
      length = n;
    } else {
      lines[lines.length - 1].push(i);
      length += 1 + n;
    }
  });
  // Two lines of near length read better than a full one and a leftover word.
  if (lines.length === 2) {
    const len = (idx: number[]) => idx.reduce((s, i) => s + Array.from(words[i].text).length + 1, -1);
    while (lines[0].length > 1 && len([lines[0][lines[0].length - 1], ...lines[1]]) <= len(lines[0].slice(0, -1))) lines[1].unshift(lines[0].pop()!);
  }
  return lines;
}

/** Cuts a segment that needs more than the allowed lines into parts shown one after the other. */
export function paginate(seg: SubtitleSegment, rules: LineRules): SubtitleSegment[] {
  const lines = wrapWords(seg.words, rules.maxChars);
  if (lines.length <= rules.maxLines) return [seg];
  // The greedy lines before balancing keep each page full.
  const pages: SubtitleWord[][] = [];
  for (let i = 0; i < lines.length; i += rules.maxLines) pages.push(lines.slice(i, i + rules.maxLines).flat().map((w) => seg.words[w]));
  return pages.map((words, i) => ({
    ...seg,
    id: `${seg.id}#${i + 1}`,
    startMs: i === 0 ? seg.startMs : words[0].startMs,
    endMs: i === pages.length - 1 ? seg.endMs : pages[i + 1][0].startMs,
    text: words.map((w) => w.text).join(" "),
    words,
  }));
}

/** Segments in time order with none of them over another: an earlier one ends where the next starts. */
export function resolveOverlaps(segments: SubtitleSegment[], minMs = 200): SubtitleSegment[] {
  const sorted = [...segments].filter((s) => s.endMs > s.startMs).sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const out: SubtitleSegment[] = [];
  for (const s of sorted) {
    const prev = out[out.length - 1];
    let next = s;
    if (prev && s.startMs < prev.endMs) {
      if (s.startMs - prev.startMs >= minMs) {
        prev.endMs = s.startMs;
        prev.words = prev.words.filter((w) => w.startMs < prev.endMs).map((w) => ({ ...w, endMs: Math.min(w.endMs, prev.endMs) }));
      } else if (s.endMs - prev.endMs >= minMs) next = { ...s, startMs: prev.endMs, words: s.words.filter((w) => w.endMs > prev.endMs).map((w) => ({ ...w, startMs: Math.max(w.startMs, prev.endMs) })) };
      else continue;
    }
    out.push({ ...next, words: [...next.words] });
  }
  return out;
}

// ------------------------------------------------------------------ at a time

/** How every word of a segment looks at `timeMs`. */
export function wordStates(seg: SubtitleSegment, style: SubtitleStyle, timeMs: number): SubtitleWordState[] {
  return seg.words.map((w) => {
    const length = Math.max(1, w.endMs - w.startMs);
    const since = timeMs - w.startMs;
    const after = timeMs - w.endMs;
    const state = since < 0 ? "upcoming" : after < 0 ? "active" : "past";
    const progress = clamp(since / length, 0, 1);
    const rise = curveAt(style.curve, since, style.moveMs);
    const fall = smoothstep(0, Math.max(1, style.moveMs), after);
    const lit = rise * (1 - fall);
    const out: SubtitleWordState = { text: w.text, state, progress, highlight: 0, scale: 1, dy: 0, opacity: 1, reveal: 1 };
    switch (style.motion) {
      case "fill":
        out.highlight = progress;
        out.opacity = style.upcomingOpacity + (1 - style.upcomingOpacity) * smoothstep(-80, 80, since);
        break;
      case "pop":
        out.highlight = clamp(lit, 0, 1);
        out.scale = 1 + 0.16 * lit;
        out.dy = -0.12 * lit;
        out.opacity = style.upcomingOpacity + (1 - style.upcomingOpacity) * clamp(rise, 0, 1);
        break;
      case "type":
        out.reveal = state === "upcoming" ? 0 : clamp(since / Math.min(length, Math.max(120, length * 0.8)), 0, 1);
        out.opacity = state === "upcoming" ? style.upcomingOpacity : 1;
        if (style.upcomingOpacity > 0) out.reveal = 1;
        break;
      case "box":
        out.highlight = clamp(lit, 0, 1);
        out.opacity = style.upcomingOpacity + (1 - style.upcomingOpacity) * clamp(rise, 0, 1);
        break;
    }
    return out;
  });
}

/** The whole caption's fade in and out; the studio look cuts, as it always did. */
export function segmentOpacity(seg: SubtitleSegment, style: SubtitleStyle, timeMs: number): number {
  if (style.presetId === "studio") return 1;
  const fade = Math.min(120, (seg.endMs - seg.startMs) / 4);
  return smoothstep(0, fade, timeMs - seg.startMs + 16) * (1 - smoothstep(-fade, 0, timeMs - seg.endMs));
}

// ------------------------------------------------------------------ where it goes

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Share of the frame kept clear at each edge. */
export const SAFE_INSET = 0.08;

export const safeRect = (width: number, height: number): Rect => ({ x: width * SAFE_INSET, y: height * SAFE_INSET, w: width * (1 - 2 * SAFE_INSET), h: height * (1 - 2 * SAFE_INSET) });

const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/**
 * Where a caption box goes: `wanted`, kept inside the safe area, then moved up or down past
 * what it would cover (the presenter's face, a lower third). When nothing is free it takes the
 * place that covers least.
 */
export function placeSubtitle(wanted: Rect, frame: { width: number; height: number }, avoid: Rect[], gap = frame.height * 0.015): Rect {
  const safe = safeRect(frame.width, frame.height);
  const fit = (y: number): Rect => ({
    ...wanted,
    x: wanted.w >= safe.w ? (frame.width - wanted.w) / 2 : clamp(wanted.x, safe.x, safe.x + safe.w - wanted.w),
    y: clamp(y, safe.y, Math.max(safe.y, safe.y + safe.h - wanted.h)),
  });
  const cover = (r: Rect) => avoid.reduce((n, a) => n + overlap(r, a), 0);
  const first = fit(wanted.y);
  if (cover(first) === 0) return first;
  const places = avoid.flatMap((a) => [fit(a.y - wanted.h - gap), fit(a.y + a.h + gap)]);
  return places.reduce((best, p) => {
    const c = cover(p);
    const b = cover(best);
    return c < b - 1 || (Math.abs(c - b) <= 1 && Math.abs(p.y - first.y) < Math.abs(best.y - first.y) && c <= b) ? p : best;
  }, first);
}

export interface PlacedWord {
  index: number;
  /** Left edge and width within the box, and the line's middle. */
  x: number;
  y: number;
  w: number;
}

export interface SubtitleLayout {
  width: number;
  height: number;
  fontPx: number;
  lineHeight: number;
  words: PlacedWord[];
}

const RTL = /[\u0590-\u08FF\uFB1D-\uFEFC]/;
const wordDirection = (text: string) => (RTL.test(text) ? "rtl" : /\p{L}/u.test(text) ? "ltr" : null);

/** A line's words from left to right on screen: English words inside an Arabic line keep their own order, and the reverse. */
export function visualOrder(line: number[], words: { text: string }[], direction: "rtl" | "ltr"): number[] {
  const runs: { dir: "rtl" | "ltr"; at: number[] }[] = [];
  line.forEach((i, k) => {
    const last = runs[runs.length - 1];
    // Numbers and signs between two words of a run belong to it; elsewhere they follow the line.
    const next = line.slice(k + 1).map((j) => wordDirection(words[j].text)).find(Boolean) ?? null;
    const dir = wordDirection(words[i].text) ?? (last && last.dir === next ? last.dir : direction);
    if (last?.dir === dir) last.at.push(i);
    else runs.push({ dir, at: [i] });
  });
  const shown = runs.map((r) => (r.dir === "rtl" ? [...r.at].reverse() : r.at));
  return (direction === "rtl" ? shown.reverse() : shown).flat();
}

/** Lines of words, centred, read in their direction. Text too wide for `maxWidth` gets smaller. */
export function layoutSubtitle(
  words: { text: string }[],
  opts: { fontPx: number; maxWidth: number; padX: number; padY: number; direction: "rtl" | "ltr"; rules: LineRules; /** Wider spaces, for looks that grow or box a word. */ gap?: number; measure: (text: string, fontPx: number) => number }
): SubtitleLayout {
  const lines = wrapWords(words, opts.rules.maxChars);
  const room = Math.max(1, opts.maxWidth - opts.padX * 2);
  const sizes = (px: number) => {
    const space = (opts.measure(" ", px) || px * 0.28) * (opts.gap ?? 1);
    const rows = lines.map((line) => line.map((i) => opts.measure(words[i].text, px)));
    return { space, rows, widths: rows.map((r) => r.reduce((a, b) => a + b, 0) + space * (r.length - 1)) };
  };
  let fontPx = opts.fontPx;
  let at = sizes(fontPx);
  const widest = Math.max(1, ...at.widths);
  if (widest > room) {
    fontPx *= room / widest;
    at = sizes(fontPx);
  }
  const lineHeight = fontPx * 1.45;
  const width = Math.max(...at.widths, 0) + opts.padX * 2;
  const placed: PlacedWord[] = [];
  lines.forEach((line, row) => {
    let x = (width - at.widths[row]) / 2;
    for (const index of visualOrder(line, words, opts.direction)) {
      const k = line.indexOf(index);
      placed.push({ index, x, y: opts.padY + lineHeight * (row + 0.5), w: at.rows[row][k] });
      x += at.rows[row][k] + at.space;
    }
  });
  return { width, height: lines.length * lineHeight + opts.padY * 2, fontPx, lineHeight, words: placed.sort((a, b) => a.index - b.index) };
}

// ------------------------------------------------------------------ word-level transcripts

/** A speech-to-text or alignment engine. The studio's own Whisper is one; others can be added. */
export interface TranscriptProvider {
  id: string;
  label: string;
  /** Whether the sound stays on this device. */
  offline: boolean;
  transcribe(audio: Blob, opts: { language: string; signal?: AbortSignal; onProgress?: (message: string, fraction?: number) => void }): Promise<SubtitleSegment[]>;
}

const seconds = (o: Record<string, unknown>, ...keys: string[]): number | null => {
  for (const k of keys) {
    const v = typeof o[k] === "string" && o[k] !== "" ? Number(o[k]) : o[k];
    if (typeof v === "number" && Number.isFinite(v)) return /ms$/i.test(k) ? v / 1000 : v;
  }
  return null;
};
const words = (raw: unknown): Record<string, unknown>[] => (Array.isArray(raw) ? raw.filter((w): w is Record<string, unknown> => !!w && typeof w === "object") : []);

/**
 * Reads a word-level transcript: a list of words, or segments with words, in the shapes Whisper,
 * WhisperX and the cloud services write (`word` or `text`; `start`/`end` in seconds or
 * `startMs`/`endMs`). A segment without word times gets an estimate. Times are in seconds.
 */
export function parseWordTranscript(source: string, idPrefix = "cue"): { words: CaptionWord[]; cues: CaptionCue[]; skipped: number } {
  let data: unknown;
  try {
    data = JSON.parse(source.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("This file is not readable JSON.");
  }
  const root = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const segments = words(root.segments);
  let skipped = 0;
  let n = 0;
  const read = (list: Record<string, unknown>[]): CaptionWord[] =>
    list.flatMap((w) => {
      const text = String(w.word ?? w.text ?? w.punctuated_word ?? "").trim();
      const start = seconds(w, "start", "startSec", "startMs", "start_ms", "start_time");
      const end = seconds(w, "end", "endSec", "endMs", "end_ms", "end_time");
      if (!text || start === null || end === null || end < start || start < 0) {
        skipped += 1;
        return [];
      }
      return [{ id: `${idPrefix}-w${++n}`, text, startSec: start, endSec: end }];
    });
  if (segments.length) {
    const cues: CaptionCue[] = [];
    for (const s of segments) {
      let own = read(words(s.words));
      const start = seconds(s, "start", "startSec", "startMs") ?? own[0]?.startSec ?? null;
      const end = seconds(s, "end", "endSec", "endMs") ?? own[own.length - 1]?.endSec ?? null;
      const text = String(s.text ?? own.map((w) => w.text).join(" ")).replace(/\s+/g, " ").trim();
      if (start === null || end === null || end <= start || !text) {
        skipped += 1;
        continue;
      }
      if (!own.length) own = distributeWords(text, start * 1000, end * 1000).map((w) => ({ id: `${idPrefix}-w${++n}`, text: w.text, startSec: w.startMs / 1000, endSec: w.endMs / 1000 }));
      cues.push({ id: `${idPrefix}-${cues.length + 1}`, startSec: start, endSec: end, text, words: own });
    }
    return { words: cues.flatMap((c) => c.words ?? []), cues, skipped };
  }
  const flat = read(words(Array.isArray(data) ? data : root.words)).sort((a, b) => a.startSec - b.startSec);
  return { words: flat, cues: [], skipped };
}
