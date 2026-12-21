/**
 * Captions on the lesson timeline. A caption track is a timeline track of kind "caption";
 * each cue is a "caption" clip. This file adds, with module augmentation:
 *
 * - `words` on the caption payload: word timings in ms from the clip's **source** start, so a
 *   split or `rippleDeleteRange` (which move `sourceInMs`) keeps the right words in each part;
 * - `captions` on every track: the track's language, direction, content source, sign-off,
 *   origin and edge.
 *
 * It registers the "caption" clip kind again with a sanitizer that keeps those fields.
 */
import type { Clip, Scene, Track } from "@/types/timeline";
import type { CaptionCue, CaptionTrack, CaptionWord } from "@/types/captions";
import { clipEnd, createTrack, newId, registerClipKind, rippleDeleteRange } from "@/lib/timeline";
import { mergeRanges, type TimeRange } from "@/lib/captions/edit";
import { directionFor } from "@/lib/captions/track";

/** A word in a caption clip, in ms from the clip's source start. */
export interface CaptionClipWord {
  id: string;
  text: string;
  startMs: number;
  endMs: number;
  filler?: boolean;
}

export type CaptionTrackMeta = Omit<CaptionTrack, "id" | "cues">;

declare module "@/types/timeline" {
  interface CaptionClipPayload {
    words?: CaptionClipWord[];
  }
  interface TrackExtensions {
    captions?: CaptionTrackMeta;
  }
}

function obj(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
}

function cleanWords(raw: unknown): CaptionClipWord[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const words: CaptionClipWord[] = [];
  for (const item of raw.slice(0, 400)) {
    const w = obj(item);
    if (!w || typeof w.id !== "string" || typeof w.text !== "string") continue;
    const startMs = Math.round(Number(w.startMs));
    const endMs = Math.round(Number(w.endMs));
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs < startMs) continue;
    words.push({ id: w.id, text: w.text.slice(0, 200), startMs, endMs, ...(w.filler === true ? { filler: true } : {}) });
  }
  return words.length > 0 ? words.sort((a, b) => a.startMs - b.startMs) : undefined;
}

registerClipKind("caption", {
  trackKinds: ["caption"],
  sanitizePayload(raw) {
    const o = obj(raw);
    if (!o || typeof o.text !== "string") return null;
    const words = cleanWords(o.words);
    return { text: o.text.slice(0, 2000), lang: o.lang === "en" ? "en" : "ar", ...(words ? { words } : {}) };
  },
});

const sec = (ms: number) => ms / 1000;
const ms = (s: number) => Math.round(s * 1000);

function timelineLang(language: string): "ar" | "en" {
  return language.toLowerCase().startsWith("en") ? "en" : "ar";
}

/** Reads a caption track off the timeline, in seconds from the scene start. */
export function captionTrackFromTimeline(track: Track): CaptionTrack {
  const cues: CaptionCue[] = [];
  for (const clip of track.clips) {
    if (clip.kind !== "caption") continue;
    const c = clip as Clip<"caption">;
    const from = c.sourceInMs;
    const to = c.sourceInMs + c.durationMs;
    const visible = c.payload.words?.filter((w) => w.endMs > from && w.startMs < to);
    const words: CaptionWord[] | undefined = visible?.length
      ? visible.map((w) => ({
          id: w.id,
          text: w.text,
          startSec: sec(c.startMs + Math.max(0, w.startMs - from)),
          endSec: sec(c.startMs + Math.min(c.durationMs, w.endMs - from)),
          ...(w.filler ? { filler: true } : {}),
        }))
      : undefined;
    cues.push({
      id: c.id,
      startSec: sec(c.startMs),
      endSec: sec(clipEnd(c)),
      text: words ? words.map((w) => w.text).join(" ") : c.payload.text,
      words,
    });
  }
  const meta: CaptionTrackMeta = track.captions ?? {
    language: "ar",
    direction: "rtl",
    label: track.name,
    contentSource: "ai-generated",
    origin: "manual",
    style: { highlightWords: false },
  };
  return { ...meta, id: track.id, cues };
}

function cueToClip(cue: CaptionCue, language: string): Clip<"caption"> {
  const startMs = ms(cue.startSec);
  const words = cue.words?.map((w) => ({
    id: w.id,
    text: w.text,
    startMs: Math.max(0, ms(w.startSec) - startMs),
    endMs: Math.max(0, ms(w.endSec) - startMs),
    ...(w.filler ? { filler: true } : {}),
  }));
  return {
    id: cue.id,
    kind: "caption",
    startMs,
    durationMs: Math.max(1, ms(cue.endSec) - startMs),
    sourceInMs: 0,
    speed: 1,
    payload: { text: cue.text, lang: timelineLang(language), ...(words?.length ? { words } : {}) },
  };
}

/** Writes a caption track into a scene: replaces the timeline track with the same id, or adds it on top. */
export function writeCaptionTrack(scene: Scene, captions: CaptionTrack): Scene {
  const { id, cues, ...meta } = captions;
  const existing = scene.tracks.find((t) => t.id === id);
  if (existing?.locked) return scene;
  const base: Track = existing ?? { ...createTrack("caption", captions.label), id };
  const track: Track = {
    ...base,
    name: captions.label,
    captions: { ...meta, direction: directionFor(meta.language) },
    clips: [...cues].sort((a, b) => a.startSec - b.startSec).map((c) => cueToClip(c, meta.language)),
  };
  const tracks = existing ? scene.tracks.map((t) => (t.id === id ? track : t)) : [...scene.tracks, track];
  const lastEnd = track.clips.reduce((m, c) => Math.max(m, clipEnd(c)), 0);
  return { ...scene, tracks, durationMs: Math.max(scene.durationMs, lastEnd) };
}

/** Caption tracks of a scene, in timeline order. */
export function captionTracks(scene: Scene): CaptionTrack[] {
  return scene.tracks.filter((t) => t.kind === "caption").map(captionTrackFromTimeline);
}

/**
 * Applies a text-based edit to the whole scene: the cut ranges (from `deleteWords`) are
 * ripple-deleted on every unlocked track, latest first so earlier ranges keep their times.
 */
export function applyCutsToScene(scene: Scene, cuts: TimeRange[]): Scene {
  return mergeRanges(cuts)
    .sort((a, b) => b.startSec - a.startSec)
    .reduce((s, r) => rippleDeleteRange(s, ms(r.startSec), ms(r.endSec)), scene);
}

export function newCaptionTrackId(): string {
  return newId("captions");
}
