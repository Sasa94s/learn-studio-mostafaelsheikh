/**
 * WebVTT and SRT import and export for caption tracks. Export uses the same time format and
 * line wrapping as the kit builder, so a track exported here matches `captions.ar.vtt`.
 */
import type { CaptionCue } from "@/types/captions";
import { formatSrtTime, formatVttTime, wrapCaption } from "@/lib/bundle/compile";

export type CaptionFileFormat = "vtt" | "srt";

const TIME_LINE =
  /^\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})(?:\s+.*)?$/;

/** Parses "01:02:03.456", "02:03,456" or "1:02:03.4" into seconds. */
export function parseTimestamp(value: string): number {
  const [clock, fraction = "0"] = value.trim().split(/[.,]/);
  const parts = clock.split(":").map((p) => Number(p));
  if (parts.some((p) => !Number.isFinite(p))) throw new Error(`Bad caption time: ${value}`);
  const [h, m, s] = parts.length === 3 ? parts : [0, parts[0], parts[1]];
  const ms = Number(fraction.padEnd(3, "0").slice(0, 3));
  return h * 3600 + m * 60 + s + ms / 1000;
}

/** Strips VTT voice and style tags (`<v Mostafa>`, `<b>`, `<00:01.000>`) from cue text. */
function stripTags(text: string): string {
  return text.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

export interface ParseResult {
  cues: CaptionCue[];
  /** Blocks that could not be read, so the editor can say how many were skipped. */
  skipped: number;
}

/** Reads a VTT or SRT file. The format is detected from the `WEBVTT` header. */
export function parseCaptions(source: string, idPrefix = "cue"): ParseResult {
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const blocks = text.split(/\n{2,}/);
  const cues: CaptionCue[] = [];
  let skipped = 0;
  for (const block of blocks) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    if (lines.length === 0) continue;
    if (/^WEBVTT/.test(lines[0]) || /^(NOTE|STYLE|REGION)\b/.test(lines[0])) continue;
    const timeIndex = lines.findIndex((l) => TIME_LINE.test(l));
    if (timeIndex === -1 || timeIndex > 1) {
      skipped += 1;
      continue;
    }
    const match = TIME_LINE.exec(lines[timeIndex]);
    if (!match) {
      skipped += 1;
      continue;
    }
    const startSec = parseTimestamp(match[1]);
    const endSec = parseTimestamp(match[2]);
    const body = stripTags(lines.slice(timeIndex + 1).join(" ")).replace(/\s+/g, " ").trim();
    if (endSec <= startSec || body === "") {
      skipped += 1;
      continue;
    }
    cues.push({ id: `${idPrefix}-${cues.length + 1}`, startSec, endSec, text: body });
  }
  cues.sort((a, b) => a.startSec - b.startSec);
  return { cues, skipped };
}

export function cuesToVtt(cues: CaptionCue[], maxChars: number): string {
  const blocks = cues.map(
    (c) => `${formatVttTime(c.startSec)} --> ${formatVttTime(c.endSec)}\n${wrapCaption(c.text, maxChars).join("\n")}`
  );
  return `WEBVTT\n\n${blocks.join("\n\n")}\n`;
}

export function cuesToSrt(cues: CaptionCue[], maxChars: number): string {
  const blocks = cues.map(
    (c, i) =>
      `${i + 1}\n${formatSrtTime(c.startSec)} --> ${formatSrtTime(c.endSec)}\n${wrapCaption(c.text, maxChars).join("\n")}`
  );
  return `${blocks.join("\n\n")}\n`;
}

export function exportCaptions(cues: CaptionCue[], format: CaptionFileFormat, maxChars: number): string {
  return format === "vtt" ? cuesToVtt(cues, maxChars) : cuesToSrt(cues, maxChars);
}
