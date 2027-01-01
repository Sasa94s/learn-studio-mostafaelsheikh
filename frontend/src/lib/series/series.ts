/**
 * Series: the pure rules for parts, their numbers, captions and hashtags, and the text a part
 * hands to the Publish tab. No storage here (see store.ts). The text that goes out is only ever
 * handed to the composer; nothing is posted from this module.
 */
import type { Series, SeriesPart } from "@/types/series";
import { cleanStoryFrame, frameForPart, withStoryFrame, storyFrameOf } from "@/lib/storyFrame/settings";
import type { StoryFrameSettings } from "@/lib/storyFrame/types";
import { assertPublishable } from "@/lib/avatars/privateAvatars";
import type { StudioProject } from "@/types/project";

export const MAX_SERIES_NAME = 80;
export const MAX_PART_TITLE = 120;
export const MAX_CAPTION = 2000;
export const MAX_HASHTAGS = 30;
export const MAX_SERIES = 50;
export const MAX_PARTS = 200;
const VERSION = 1;

export function newSeriesId(prefix: string): string {
  const rnd = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  return `${prefix}_${rnd}`;
}

const clip = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+$/g, "").slice(0, max) : "");

/** A name on one line: spaces collapsed, trimmed, and never empty. */
export function cleanName(v: unknown, max: number, fallback: string): string {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max).trim() : "";
  return s || fallback;
}

/** Hashtags from what was typed: split on spaces, commas or new lines; each becomes #tag once, without repeats. */
export function parseHashtags(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[\s,،]+/)) {
    const tag = raw.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "");
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(`#${tag}`);
  }
  return out.slice(0, MAX_HASHTAGS);
}

/** Puts the parts in order and numbers them 1, 2, 3 ... with no gaps. Parts with the same number keep their order. */
export function renumber(parts: SeriesPart[]): SeriesPart[] {
  return [...parts].sort((a, b) => a.number - b.number).map((p, i) => ({ ...p, number: i + 1 }));
}

export function createSeries(name: string, now = new Date().toISOString()): Series {
  return { id: newSeriesId("series"), name: cleanName(name, MAX_SERIES_NAME, "Untitled series"), createdAt: now, updatedAt: now, frame: null, parts: [] };
}

export function addPart(
  series: Series,
  input: { title: string; project: Pick<StudioProject, "id" | "name"> | null },
  now = new Date().toISOString()
): Series {
  if (series.parts.length >= MAX_PARTS) return series;
  const part: SeriesPart = {
    id: newSeriesId("part"),
    number: series.parts.length + 1,
    title: cleanName(input.title, MAX_PART_TITLE, ""),
    projectId: input.project?.id ?? null,
    projectName: input.project?.name ?? "",
    caption: "",
    hashtags: [],
    createdAt: now,
  };
  return { ...series, parts: renumber([...series.parts, part]), updatedAt: now };
}

export function updatePart(series: Series, partId: string, patch: Partial<Pick<SeriesPart, "title" | "caption" | "hashtags">>, now = new Date().toISOString()): Series {
  const parts = series.parts.map((p) =>
    p.id !== partId
      ? p
      : {
          ...p,
          ...(patch.title !== undefined ? { title: cleanName(patch.title, MAX_PART_TITLE, "") } : {}),
          ...(patch.caption !== undefined ? { caption: clip(patch.caption, MAX_CAPTION) } : {}),
          ...(patch.hashtags !== undefined ? { hashtags: patch.hashtags.slice(0, MAX_HASHTAGS) } : {}),
        }
  );
  return { ...series, parts, updatedAt: now };
}

/** Moves a part one place earlier (-1) or later (+1); the numbers follow the places. */
export function movePart(series: Series, partId: string, by: 1 | -1, now = new Date().toISOString()): Series {
  const sorted = renumber(series.parts);
  const i = sorted.findIndex((p) => p.id === partId);
  const j = i + by;
  if (i < 0 || j < 0 || j >= sorted.length) return series;
  [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
  // The numbers follow the new places; sorting by the old numbers would undo the swap.
  return { ...series, parts: sorted.map((p, k) => ({ ...p, number: k + 1 })), updatedAt: now };
}

export function removePart(series: Series, partId: string, now = new Date().toISOString()): Series {
  return { ...series, parts: renumber(series.parts.filter((p) => p.id !== partId)), updatedAt: now };
}

/** The series' shared frame, on or off, and what it is for each part. */
export function setSeriesFrame(series: Series, frame: StoryFrameSettings | null, now = new Date().toISOString()): Series {
  return { ...series, frame: frame ? cleanStoryFrame({ ...frame, seriesName: series.name }) : null, updatedAt: now };
}

/** A part's own frame: the series' frame with the series name, the part's title and its number. Null when the series has none. */
export function partFrame(series: Series, part: SeriesPart): StoryFrameSettings | null {
  if (!series.frame) return null;
  return frameForPart(series.frame, { seriesName: series.name, episodeName: part.title, partNumber: part.number });
}

/**
 * The project's preset with the part's frame on (or the project's frame as it was, when the series has none).
 * The project must be publishable, as for a handoff (docs/Private-Avatars.md).
 */
export function presetWithPartFrame<P extends { storyFrame?: StoryFrameSettings; avatars?: unknown }>(series: Series, part: SeriesPart, project: { preset: P }): P {
  assertPublishable(project.preset as Parameters<typeof assertPublishable>[0]);
  const frame = partFrame(series, part);
  return frame ? withStoryFrame(project.preset, frame) : project.preset;
}

/** Whether a project's own frame is on, for the view to say so. */
export function projectFrameOn(project: { preset: { storyFrame?: StoryFrameSettings } }): boolean {
  return storyFrameOf(project.preset) !== null;
}

/** The line above a part's caption: "Series · Part 4: Title". */
export function partHeader(series: Series, part: SeriesPart): string {
  return `${series.name} · Part ${part.number}${part.title ? `: ${part.title}` : ""}`;
}

/** The whole text of a part's post: header, caption and hashtags, in that order, with blank lines between. */
export function partPostText(series: Series, part: SeriesPart): string {
  return [partHeader(series, part), part.caption.trim(), part.hashtags.join(" ")].filter(Boolean).join("\n\n");
}

/**
 * The text a part hands to the Publish tab's composer. When its project is known, the project must
 * be publishable: a project that uses a private avatar throws (docs/Private-Avatars.md).
 */
export function partHandoff(series: Series, part: SeriesPart, projects: StudioProject[]): { text: string; project: StudioProject | null } {
  const project = part.projectId ? projects.find((p) => p.id === part.projectId) ?? null : null;
  if (project) assertPublishable(project.preset);
  return { text: partPostText(series, part), project };
}

/** Saved series, as the device keeps them. Damaged entries are dropped, not shown. */
export function serializeSeriesList(list: Series[]): string {
  return JSON.stringify({ version: VERSION, series: list });
}

export function parseSeriesList(raw: string | null): Series[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as { version?: unknown; series?: unknown };
    if (v.version !== VERSION || !Array.isArray(v.series)) return [];
    return v.series.filter(isSeries).slice(0, MAX_SERIES).map((s) => ({
      ...s,
      name: cleanName(s.name, MAX_SERIES_NAME, "Untitled series"),
      frame: s.frame && typeof s.frame === "object" ? cleanStoryFrame(s.frame) : null,
      parts: renumber(s.parts.map(cleanPart)),
    }));
  } catch {
    return [];
  }
}

function isSeries(v: unknown): v is Series {
  const s = v as Series | null;
  return !!s && typeof s === "object" && typeof s.id === "string" && typeof s.name === "string" && Array.isArray(s.parts) && s.parts.every(isPart);
}

function isPart(v: unknown): v is SeriesPart {
  const p = v as SeriesPart | null;
  return !!p && typeof p === "object" && typeof p.id === "string" && typeof p.number === "number" && Number.isFinite(p.number);
}

function cleanPart(p: SeriesPart): SeriesPart {
  return {
    ...p,
    title: cleanName(p.title, MAX_PART_TITLE, ""),
    projectId: typeof p.projectId === "string" ? p.projectId : null,
    projectName: typeof p.projectName === "string" ? p.projectName.slice(0, 80) : "",
    caption: clip(p.caption, MAX_CAPTION),
    hashtags: Array.isArray(p.hashtags) ? p.hashtags.filter((t): t is string => typeof t === "string").slice(0, MAX_HASHTAGS) : [],
  };
}
