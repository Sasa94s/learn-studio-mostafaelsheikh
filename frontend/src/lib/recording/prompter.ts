/**
 * Reading the lesson's script while recording (the script reader): the script as lines, where the
 * reader is in it, a voice gate that lets the text wait while nobody speaks, and the script
 * track saved with the take (which line was read when). Pure code, tested without a browser.
 */

import type { Lesson, ScriptSegment } from "@/types/course";
import type { CaptionCue, CaptionWord } from "@/types/captions";
import type { LocalMediaRef, Scene } from "@/types/timeline";
import type { MediaStore } from "@/lib/media/localStore";
import { cuesFromWords, type CueRules } from "@/lib/captions/words";
import { keptPart, lengthOf, toKept } from "./redo";
import type { TakeRange } from "./sound";

/** The schema name of the script track file. */
export const SCRIPT_SCHEMA = "script-v1";

export interface ScriptLine {
  text: string;
  /** The lesson segment the line comes from; missing for the user's own text. */
  segmentId?: string;
  /** The shot code, shown small beside the line. */
  label?: string;
  /** The visual note: what is on screen while the line is read. */
  note?: string;
}

export interface ScriptSource {
  /** The concept's id, or "lesson" for every script of the lesson in order. */
  id: string;
  title: string;
  conceptId?: string;
  lines: ScriptLine[];
}

const lineOf = (s: ScriptSegment): ScriptLine => ({
  text: s.spokenText.trim(),
  segmentId: s.id,
  ...(s.shotCode ? { label: s.shotCode } : {}),
  ...(s.visualNote ? { note: s.visualNote } : {}),
});

/** The scripts a lesson offers: one per concept that has one, and all of them together. */
export function scriptSources(lesson: Lesson | null): ScriptSource[] {
  const each: ScriptSource[] = (lesson?.concepts ?? [])
    .map((c) => ({ id: c.id, title: c.title, conceptId: c.id, lines: (c.videoMeta?.scriptSegments ?? []).map(lineOf).filter((l) => l.text) }))
    .filter((s) => s.lines.length > 0);
  if (each.length < 2) return each;
  return [...each, { id: "lesson", title: "The whole lesson", lines: each.flatMap((s) => s.lines) }];
}

/** The user's own text as lines: one per paragraph or line break. */
export function linesFromText(text: string): ScriptLine[] {
  return text
    .split(/\n+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => ({ text: t }));
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** Right to left as soon as there is Arabic, so a line that starts with an English term still reads right. */
export function scriptDirection(lines: ScriptLine[]): "rtl" | "ltr" {
  return lines.some((l) => /[\u0600-\u06FF]/.test(l.text)) ? "rtl" : "ltr";
}

export const MIN_WPM = 50;
export const MAX_WPM = 220;
export const DEFAULT_WPM = 115;

export function clampWpm(wpm: number): number {
  return Number.isFinite(wpm) ? Math.min(MAX_WPM, Math.max(MIN_WPM, Math.round(wpm))) : DEFAULT_WPM;
}

/** A script with its word counts. A position in it is a number of words from the start. */
export interface MeasuredScript {
  lines: ScriptLine[];
  /** Words before each line, and the total as the last item. */
  offsets: number[];
  total: number;
}

export function measureScript(lines: ScriptLine[]): MeasuredScript {
  const offsets = [0];
  // A line without words (only a symbol) still takes one step, so it can be reached.
  for (const l of lines) offsets.push(offsets[offsets.length - 1] + Math.max(1, countWords(l.text)));
  return { lines, offsets, total: offsets[offsets.length - 1] };
}

export function clampPosition(script: MeasuredScript, position: number): number {
  return Math.min(script.total, Math.max(0, position));
}

/** Where the reader is after `dtMs` of reading. */
export function advance(script: MeasuredScript, position: number, dtMs: number, wpm: number): number {
  return clampPosition(script, position + (Math.max(0, dtMs) * wpm) / 60_000);
}

/** The line at a position and how far into it, 0 to 1. The end of the script is the last line at 1. */
export function lineAt(script: MeasuredScript, position: number): { index: number; fraction: number } {
  const n = script.lines.length;
  if (n === 0) return { index: -1, fraction: 0 };
  const p = clampPosition(script, position);
  let index = 0;
  while (index < n - 1 && p >= script.offsets[index + 1]) index++;
  return { index, fraction: (p - script.offsets[index]) / (script.offsets[index + 1] - script.offsets[index]) };
}

/** The start of the line `step` lines away. Going back first returns to the start of a line already under way. */
export function stepLine(script: MeasuredScript, position: number, step: 1 | -1): number {
  const { index, fraction } = lineAt(script, position);
  if (index < 0) return 0;
  if (step === 1) return script.offsets[index + 1];
  return script.offsets[fraction > 0.15 ? index : Math.max(0, index - 1)];
}

/** Estimated reading time from a position to the end, in ms. */
export function remainingMs(script: MeasuredScript, position: number, wpm: number): number {
  return ((script.total - clampPosition(script, position)) / wpm) * 60_000;
}

/** Which line was read when, in ms from the start of the take (pauses left out). */
export interface ScriptTrack {
  version: 1;
  language: string;
  conceptId?: string;
  wordsPerMinute: number;
  lines: { segmentId?: string; text: string; startMs: number; endMs: number }[];
}

/** A line passed faster than this was skipped over, not read. */
const SKIPPED_MS = 300;

/** Notes which line is being read while a take records. A line read twice is listed twice. */
export class ScriptLog {
  private visits: { index: number; at: number }[] = [];

  constructor(private readonly script: MeasuredScript, private readonly info: { wordsPerMinute: number; conceptId?: string }) {}

  /** The line at `position` is under the reading mark at `elapsedMs`. The end of the script closes the last line. */
  mark(position: number, elapsedMs: number) {
    const index = position >= this.script.total ? -1 : lineAt(this.script, position).index;
    if (this.visits[this.visits.length - 1]?.index === index) return;
    this.visits.push({ index, at: Math.max(0, Math.round(elapsedMs)) });
  }

  /** The line at `position` starts again now, even when it is the one already being read. */
  restart(position: number, elapsedMs: number) {
    this.visits.push({ index: lineAt(this.script, position).index, at: Math.max(0, Math.round(elapsedMs)) });
  }

  /** When the line was last started, or null when it was not read. */
  startOf(index: number): number | null {
    for (let i = this.visits.length - 1; i >= 0; i--) {
      if (this.visits[i].index !== index) continue;
      const leftAt = this.visits[i + 1]?.at ?? Infinity;
      if (leftAt - this.visits[i].at >= SKIPPED_MS) return this.visits[i].at;
    }
    return null;
  }

  finish(durationMs: number): ScriptTrack | null {
    const lines: ScriptTrack["lines"] = [];
    this.visits.forEach((v, i) => {
      if (v.index < 0) return;
      const endMs = Math.min(durationMs, this.visits[i + 1]?.at ?? durationMs);
      if (endMs - v.at < SKIPPED_MS) return;
      const { text, segmentId } = this.script.lines[v.index];
      lines.push({ ...(segmentId ? { segmentId } : {}), text, startMs: v.at, endMs });
    });
    if (lines.length === 0) return null;
    return {
      version: 1,
      language: scriptDirection(this.script.lines) === "rtl" ? "ar-EG" : "en",
      ...(this.info.conceptId ? { conceptId: this.info.conceptId } : {}),
      wordsPerMinute: this.info.wordsPerMinute,
      lines,
    };
  }
}

/** Checks a stored script track; null when it is not one. */
export function parseScriptTrack(raw: unknown): ScriptTrack | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1 || !Array.isArray(r.lines)) return null;
  const lines = r.lines.filter(
    (l): l is ScriptTrack["lines"][number] =>
      !!l && typeof l === "object" && typeof l.text === "string" && Number.isFinite(l.startMs) && Number.isFinite(l.endMs) && l.startMs >= 0 && l.endMs > l.startMs
  );
  return {
    version: 1,
    language: typeof r.language === "string" ? r.language : "ar-EG",
    ...(typeof r.conceptId === "string" ? { conceptId: r.conceptId } : {}),
    wordsPerMinute: clampWpm(Number(r.wordsPerMinute)),
    lines: [...lines].sort((a, b) => a.startMs - b.startMs),
  };
}

/** The script track with a take's cuts closed: lines said again are listed once, at the try that is used. */
export function cutScript(track: ScriptTrack, kept: TakeRange[]): ScriptTrack {
  return {
    ...track,
    lines: track.lines.flatMap((l) => {
      const length = lengthOf(keptPart(l, kept));
      if (length < SKIPPED_MS) return [];
      const startMs = Math.round(toKept(l.startMs, kept));
      return [{ ...l, startMs, endMs: Math.round(startMs + length) }];
    }),
  };
}

/** Reads a take's script track back from the store. */
export async function loadScriptTrack(store: MediaStore, ref: LocalMediaRef): Promise<ScriptTrack | null> {
  const got = await store.getMedia(ref.mediaId);
  if (!got) return null;
  try {
    return parseScriptTrack(JSON.parse(await got.blob.text()));
  } catch {
    return null;
  }
}

/**
 * Captions from a script track, starting at `atMs` on the scene. Long lines are split into
 * readable cues; the time inside a line is shared out by word length. These are estimates, so
 * the cues carry no word timings.
 */
export function cuesFromScript(track: ScriptTrack, atMs: number, rules: CueRules, idPrefix: string): CaptionCue[] {
  const cues: CaptionCue[] = [];
  track.lines.forEach((line, i) => {
    const words = line.text.split(/\s+/).filter(Boolean);
    const weight = words.reduce((n, w) => n + w.length + 1, 0);
    let at = line.startMs;
    const timed: CaptionWord[] = words.map((text, j) => {
      const start = at;
      at += ((line.endMs - line.startMs) * (text.length + 1)) / weight;
      return { id: `${idPrefix}-${i}-${j}`, text, startSec: (atMs + start) / 1000, endSec: (atMs + at) / 1000 };
    });
    for (const { words: _words, ...cue } of cuesFromWords(timed, rules, `${idPrefix}-${i}`)) {
      void _words;
      cues.push(cue);
    }
  });
  return cues;
}

/** The script to open first: the scene's concept, else the lesson's first one. */
export function defaultSource(sources: ScriptSource[], scene: Scene | null): string | null {
  return (sources.find((s) => s.conceptId && s.conceptId === scene?.conceptId) ?? sources[0])?.id ?? null;
}

/**
 * Tells speech from silence by the mic level (RMS, 0 to 1), against the room's own noise. It
 * stays open for a moment after the last sound, so the gaps between words don't stop the text.
 */
export class VoiceGate {
  private floor: number | null = null;
  private lastLoud = -Infinity;
  private last: number | null = null;

  constructor(private readonly holdMs = 450, private readonly minLevel = 0.012) {}

  feed(level: number, nowMs: number): boolean {
    const dt = this.last === null ? 0 : Math.max(0, nowMs - this.last);
    this.last = nowMs;
    // The floor drops to a quieter room quickly and rises slowly, so speech doesn't become the floor.
    if (this.floor === null) this.floor = Math.min(level, this.minLevel);
    else if (level < this.floor) this.floor += (level - this.floor) * Math.min(1, dt / 200);
    else this.floor += (level - this.floor) * Math.min(1, dt / 20_000);
    if (level > Math.max(this.minLevel, this.floor * 2.5)) this.lastLoud = nowMs;
    return nowMs - this.lastLoud <= this.holdMs;
  }
}

export type FollowMode = "steady" | "voice" | "manual";
export type Framing = "none" | "waist" | "full";

export interface PrompterSettings {
  wpm: number;
  fontPx: number;
  follow: FollowMode;
  /** Flip the text left to right, for a glass prompter in front of the camera. */
  mirrorText: boolean;
  showNotes: boolean;
  /** A guide drawn over the self view, never in the recording. */
  framing: Framing;
  /** The user's own text, by lesson id. */
  ownText: Record<string, string>;
}

export const DEFAULT_PROMPTER: PrompterSettings = { wpm: DEFAULT_WPM, fontPx: 44, follow: "steady", mirrorText: false, showNotes: false, framing: "none", ownText: {} };

export const MIN_FONT_PX = 24;
export const MAX_FONT_PX = 96;

export function parsePrompterSettings(raw: string | null): PrompterSettings {
  let r: Record<string, unknown>;
  try {
    const data = JSON.parse(raw ?? "null");
    if (!data || typeof data !== "object") return DEFAULT_PROMPTER;
    r = data;
  } catch {
    return DEFAULT_PROMPTER;
  }
  const font = Number(r.fontPx);
  const own = r.ownText && typeof r.ownText === "object" ? Object.entries(r.ownText).filter((e): e is [string, string] => typeof e[1] === "string") : [];
  return {
    wpm: clampWpm(Number(r.wpm ?? DEFAULT_WPM)),
    fontPx: Number.isFinite(font) && font > 0 ? Math.min(MAX_FONT_PX, Math.max(MIN_FONT_PX, font)) : DEFAULT_PROMPTER.fontPx,
    follow: r.follow === "voice" || r.follow === "manual" ? r.follow : "steady",
    mirrorText: r.mirrorText === true,
    showNotes: r.showNotes === true,
    framing: r.framing === "waist" || r.framing === "full" ? r.framing : "none",
    ownText: Object.fromEntries(own),
  };
}
