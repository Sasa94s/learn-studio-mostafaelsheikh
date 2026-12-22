/**
 * A take: one recording, saved to the local media store, and how it lands on the timeline.
 * Each source becomes its own track (screen and camera video, mic and system audio, the cursor
 * data), and all of a take's clips share a group id so they move and trim together.
 */

import type { Clip, LocalMediaRef, Scene, Track } from "@/types/timeline";
import { addClip, clipEnd, createTrack, newId, removeClip, sourceTimeAt, splitClip } from "@/lib/timeline";
import type { MediaRecord, MediaStore } from "@/lib/media/localStore";
import { parseCursorTrack, type CursorTrack } from "./cursorTrack";
import type { ScriptTrack } from "./prompter";
import { LAYOUT_PRESET_IDS, defaultLayoutFor, layoutPreset, mirrorRect, type LayoutPresetId, type StageRect } from "./layouts";
import { SOURCE_LABELS, type RecordingResult, type SourceKind } from "./session";

/** The schema name of the cursor track file on a `data` clip. */
export const CURSOR_SCHEMA = "cursor-v1";

declare module "@/types/timeline" {
  interface ClipExtensions {
    /** Which source of a recorded take the clip plays. */
    recordingSource?: SourceKind | "cursor";
    /** Where a recorded screen or camera clip sits on the stage. Missing means full stage. */
    recordingLayout?: { preset: LayoutPresetId; rect: StageRect | null; radius: number };
  }
}

export interface TakeMedia {
  kind: SourceKind;
  ref: LocalMediaRef;
  label?: string;
}

export interface RecordedTake {
  id: string;
  name: string;
  startedAt: string;
  durationMs: number;
  media: TakeMedia[];
  cursor: LocalMediaRef | null;
  /** Which script line was read when (`script-v1`), for a take made with the script reader. */
  script?: LocalMediaRef;
  warnings: string[];
}

export function refFromRecord(r: MediaRecord): LocalMediaRef {
  return {
    mediaId: r.id,
    sha256: r.sha256,
    durationMs: r.durationMs ?? 0,
    mimeType: r.mime,
    ...(r.width ? { width: r.width } : {}),
    ...(r.height ? { height: r.height } : {}),
  };
}

const EXT: Record<SourceKind, string> = { screen: "webm", camera: "webm", mic: "weba", "system-audio": "weba" };

/** A readable take name from its start time, such as "Take 2026-12-21 16:05". */
export function takeName(startedAt: string, timeZone?: string): string {
  const d = new Date(startedAt);
  if (Number.isNaN(d.getTime())) return "Take";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `Take ${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

/** Saves every source, the cursor track and the script track to the store, and returns the take. */
export async function saveTake(store: MediaStore, result: RecordingResult, name = takeName(result.startedAt), scriptTrack: ScriptTrack | null = null): Promise<RecordedTake> {
  const media: TakeMedia[] = [];
  for (const s of result.sources) {
    const rec = await store.putMedia(s.blob, {
      name: `${name} - ${SOURCE_LABELS[s.kind]}.${EXT[s.kind]}`,
      source: "recording",
      mime: s.mimeType,
      durationMs: s.durationMs,
      width: s.width ?? null,
      height: s.height ?? null,
    });
    media.push({ kind: s.kind, ref: refFromRecord(rec), ...(s.label ? { label: s.label } : {}) });
  }
  let cursor: LocalMediaRef | null = null;
  if (result.cursor) {
    const rec = await store.putMedia(new Blob([JSON.stringify(result.cursor)], { type: "application/json" }), {
      name: `${name} - Cursor.json`,
      source: "recording",
      mime: "application/json",
      durationMs: result.durationMs,
      width: result.cursor.width,
      height: result.cursor.height,
    });
    cursor = refFromRecord(rec);
  }
  let script: LocalMediaRef | null = null;
  if (scriptTrack) {
    const rec = await store.putMedia(new Blob([JSON.stringify(scriptTrack)], { type: "application/json" }), {
      name: `${name} - Script.json`,
      source: "recording",
      mime: "application/json",
      durationMs: result.durationMs,
    });
    script = refFromRecord(rec);
  }
  return { id: newId("take"), name, startedAt: result.startedAt, durationMs: result.durationMs, media, cursor, ...(script ? { script } : {}), warnings: result.warnings };
}

/** Reads a take's cursor track back from the store. */
export async function loadCursorTrack(store: MediaStore, ref: LocalMediaRef): Promise<CursorTrack | null> {
  const got = await store.getMedia(ref.mediaId);
  if (!got) return null;
  try {
    return parseCursorTrack(JSON.parse(await got.blob.text()));
  } catch {
    return null;
  }
}

export interface PlaceTakeOptions {
  /** Where the take starts on the scene's timeline. */
  atMs?: number;
  layout?: LayoutPresetId;
  /** Mirror the layout for a right-to-left lesson. */
  mirror?: boolean;
  /** When the take makes the scene longer, keep the stage layers that ran to its end on screen to the new end. */
  keepLayers?: boolean;
  /** Take the presenter (the avatar) off the stage while the take plays. */
  hidePresenter?: boolean;
}

/** Cuts the presenter's clips out of a time range. Locked tracks are left alone. */
function withoutPresenter(scene: Scene, fromMs: number, toMs: number): Scene {
  let next = scene;
  for (const track of scene.tracks) {
    if (track.locked) continue;
    for (const c of track.clips) {
      if (c.kind !== "stage-layer" || (c as Clip<"stage-layer">).payload.layerId !== "presenter") continue;
      if (clipEnd(c) <= fromMs || c.startMs >= toMs) continue;
      const left = splitClip(next, c.id, fromMs);
      const middleId = left.rightId ?? c.id;
      next = removeClip(splitClip(left.scene, middleId, toMs).scene, middleId);
    }
  }
  return next;
}

function layoutFor(kind: SourceKind, id: LayoutPresetId, mirror: boolean): Clip["recordingLayout"] {
  const p = layoutPreset(id);
  const rect = kind === "screen" ? p.screen : p.camera;
  return { preset: id, rect: mirror ? mirrorRect(rect) : rect, radius: kind === "camera" ? p.cameraRadius : 0 };
}

/**
 * Adds a take to a scene: one new track per source, from back to front screen, camera, then
 * the audio tracks and the cursor data. The scene grows to fit the take.
 */
export function placeTake(scene: Scene, take: RecordedTake, opts: PlaceTakeOptions = {}): Scene {
  const atMs = Math.max(0, Math.round(opts.atMs ?? 0));
  const has = (k: SourceKind) => take.media.some((m) => m.kind === k);
  const layout = opts.layout && LAYOUT_PRESET_IDS.includes(opts.layout) ? opts.layout : defaultLayoutFor(has("screen"), has("camera"));
  const order: SourceKind[] = ["screen", "camera", "mic", "system-audio"];
  const groupId = take.id;
  let next: Scene = { ...scene, durationMs: Math.max(scene.durationMs, atMs + take.durationMs) };
  const common = (label: string) => ({ id: newId("clip"), startMs: atMs, durationMs: take.durationMs, sourceInMs: 0, speed: 1, label, groupId });

  if (opts.keepLayers && next.durationMs > scene.durationMs) {
    next = {
      ...next,
      tracks: next.tracks.map((t) =>
        t.kind !== "stage-layer" || t.locked
          ? t
          : { ...t, clips: t.clips.map((c) => (clipEnd(c) === scene.durationMs ? ({ ...c, durationMs: next.durationMs - c.startMs } as Clip) : c)) }
      ),
    };
  }
  if (opts.hidePresenter) next = withoutPresenter(next, atMs, atMs + take.durationMs);

  for (const kind of order) {
    const m = take.media.find((x) => x.kind === kind);
    if (!m) continue;
    const isVideo = kind === "screen" || kind === "camera";
    const track = createTrack(isVideo ? "video" : "audio", `${SOURCE_LABELS[kind]} (${take.name})`);
    next = { ...next, tracks: [...next.tracks, track] };
    const clip = isVideo
      ? ({ ...common(SOURCE_LABELS[kind]), kind: "media", payload: { media: m.ref, mediaType: "video" }, recordingSource: kind, recordingLayout: layoutFor(kind, layout, !!opts.mirror) } as Clip)
      : ({ ...common(SOURCE_LABELS[kind]), kind: "audio", payload: { media: m.ref, volume: 1, fadeInMs: 0, fadeOutMs: 0 }, recordingSource: kind } as Clip);
    next = addClip(next, track.id, clip);
  }
  if (take.cursor) {
    const track = createTrack("data", `Cursor (${take.name})`);
    next = { ...next, tracks: [...next.tracks, track] };
    next = addClip(next, track.id, { ...common("Cursor"), kind: "data", payload: { schema: CURSOR_SCHEMA, media: take.cursor }, recordingSource: "cursor" } as Clip);
  }
  return next;
}

/** Applies a layout preset to every recorded screen and camera clip of a take (or all takes). */
export function applyLayout(scene: Scene, layout: LayoutPresetId, opts: { groupId?: string; mirror?: boolean } = {}): Scene {
  let changed = false;
  const tracks = scene.tracks.map((t) => {
    const clips = t.clips.map((c) => {
      if ((c.recordingSource !== "screen" && c.recordingSource !== "camera") || (opts.groupId && c.groupId !== opts.groupId)) return c;
      changed = true;
      return { ...c, recordingLayout: layoutFor(c.recordingSource, layout, !!opts.mirror) } as Clip;
    });
    return clips === t.clips ? t : { ...t, clips };
  });
  return changed ? { ...scene, tracks } : scene;
}

/** Recorded screen, camera and audio clips playing at `timeMs` on visible tracks, back to front. */
export function recordedClipsAt(tracks: Track[], timeMs: number): { track: Track; clip: Clip; sourceMs: number }[] {
  const out: { track: Track; clip: Clip; sourceMs: number }[] = [];
  for (const track of tracks) {
    if (track.hidden) continue;
    for (const clip of track.clips) {
      if (!clip.recordingSource || clip.recordingSource === "cursor") continue;
      if (clip.kind !== "media" && clip.kind !== "audio") continue;
      const sourceMs = sourceTimeAt(clip, timeMs);
      if (sourceMs !== null) out.push({ track, clip, sourceMs });
    }
  }
  return out;
}

/** Where a take ends on the scene, from its clips. */
export function takeEnd(scene: Scene, takeId: string): number | null {
  let end: number | null = null;
  for (const t of scene.tracks) for (const c of t.clips) if (c.groupId === takeId) end = Math.max(end ?? 0, clipEnd(c));
  return end;
}

/** Takes kept on this device, newest first. Metadata only; the files are in the media store. */
export const TAKES_STORAGE_KEY = "learn-studio.recording-takes.v1";

export function parseTakes(raw: string | null): RecordedTake[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter(
      (t): t is RecordedTake =>
        t && typeof t.id === "string" && typeof t.name === "string" && typeof t.durationMs === "number" && Array.isArray(t.media)
    );
  } catch {
    return [];
  }
}
