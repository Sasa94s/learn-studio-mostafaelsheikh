/**
 * Creating, reading and cleaning lesson video timelines. Every function is pure and returns
 * new objects; nothing here touches storage.
 */
import type { Clip, LessonVideo, Marker, Scene, Track, TrackKind, Transition, TransitionType } from "@/types/timeline";
import { STAGE_LAYERS } from "@/lib/stage/layout";
import { cleanSkit } from "@/lib/skits/skit";
import { cleanStory } from "@/lib/story/story";
import { cleanWalk } from "@/lib/walk/walk";
import { parseLineVoices } from "@/lib/voice/lineVoice";
import { parseReadings } from "@/lib/voice/senses";
import { clipKindSpec } from "./registry";

export const MIN_CLIP_MS = 40; // one frame at 25 fps
export const MAX_SCENE_MS = 4 * 3600_000;
export const SPEED_LIMITS = { min: 0.1, max: 10 } as const;
export const DEFAULT_SCENE_MS = 10_000;
export const TRANSITION_TYPES: TransitionType[] = ["cut", "fade", "slide-left", "slide-right", "slide-up", "wipe", "zoom", "whip-pan", "glitch"];

let counter = 0;
/** A new id; `prefix` says what it names. Ids are random so two devices never clash. */
export function newId(prefix: string): string {
  counter = (counter + 1) % 1_000_000;
  const rand = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${rand}`;
}

const ms = (v: unknown, min = 0, max = MAX_SCENE_MS, fallback = 0): number => {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.round(Math.min(max, Math.max(min, n)));
};

const str = (v: unknown, fallback: string): string => (typeof v === "string" && v ? v : fallback);

export function clipEnd(clip: Pick<Clip, "startMs" | "durationMs">): number {
  return clip.startMs + clip.durationMs;
}

/** How much source time a clip uses. */
export function clipSourceMs(clip: Pick<Clip, "durationMs" | "speed" | "freeze">): number {
  return clip.freeze ? 0 : Math.round(clip.durationMs * clip.speed);
}

/** The source time shown at timeline time `timeMs`, or null when the clip is not playing. */
export function sourceTimeAt(clip: Clip, timeMs: number): number | null {
  if (timeMs < clip.startMs || timeMs >= clipEnd(clip)) return null;
  if (clip.freeze) return clip.sourceInMs;
  return Math.round(clip.sourceInMs + (timeMs - clip.startMs) * clip.speed);
}

function sortClips(clips: Clip[]): Clip[] {
  return [...clips].sort((a, b) => a.startMs - b.startMs || a.id.localeCompare(b.id));
}

/** Cleans one stored clip; returns null when it cannot be used. Unknown kinds pass through. */
export function normalizeClip(raw: unknown): Clip | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.kind !== "string" || typeof r.id !== "string" || !r.id) return null;
  const spec = clipKindSpec(r.kind);
  const payload = spec ? spec.sanitizePayload(r.payload) : r.payload;
  if (payload === null || payload === undefined) return null;
  const clip = {
    ...r,
    id: r.id,
    kind: r.kind,
    payload,
    startMs: ms(r.startMs),
    durationMs: ms(r.durationMs, MIN_CLIP_MS, MAX_SCENE_MS, MIN_CLIP_MS),
    sourceInMs: ms(r.sourceInMs),
    speed: Math.min(SPEED_LIMITS.max, Math.max(SPEED_LIMITS.min, typeof r.speed === "number" && Number.isFinite(r.speed) ? r.speed : 1)),
  } as Record<string, unknown>;
  if (r.freeze === true) clip.freeze = true;
  else delete clip.freeze;
  return clip as unknown as Clip;
}

/** Drops clips that overlap an earlier clip on the same track. */
function withoutOverlaps(clips: Clip[]): Clip[] {
  const out: Clip[] = [];
  for (const c of sortClips(clips)) {
    const prev = out[out.length - 1];
    if (prev && c.startMs < clipEnd(prev)) continue;
    out.push(c);
  }
  return out;
}

export function normalizeTrack(raw: unknown): Track | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id || typeof r.kind !== "string") return null;
  const clips = Array.isArray(r.clips) ? r.clips.map(normalizeClip).filter((c): c is Clip => c !== null) : [];
  return {
    ...r,
    id: r.id,
    kind: r.kind as TrackKind,
    name: str(r.name, r.kind),
    hidden: r.hidden === true,
    locked: r.locked === true,
    muted: r.muted === true,
    clips: withoutOverlaps(clips),
  } as Track;
}

export function normalizeMarker(raw: unknown): Marker | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id || typeof r.kind !== "string") return null;
  return {
    ...r,
    id: r.id,
    kind: r.kind,
    timeMs: ms(r.timeMs),
    label: typeof r.label === "string" ? r.label : "",
    payload: r.payload && typeof r.payload === "object" ? r.payload : {},
  } as unknown as Marker;
}

export function normalizeTransition(raw: unknown): Transition | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  if (!TRANSITION_TYPES.includes(r.type as TransitionType)) return undefined;
  const t: Transition = {
    type: r.type as TransitionType,
    durationMs: r.type === "cut" ? 0 : ms(r.durationMs, 0, 5_000, 500),
    scope: r.scope === "layers" ? "layers" : "scene",
  };
  if (t.scope === "layers") {
    const ids = Array.isArray(r.layerIds) ? r.layerIds.filter((id) => STAGE_LAYERS.includes(id as never)) : [];
    t.layerIds = [...new Set(ids)] as Transition["layerIds"];
  }
  return t;
}

/** The end of the last clip or marker in the scene. */
export function contentEnd(scene: Pick<Scene, "tracks" | "markers">): number {
  let end = 0;
  for (const t of scene.tracks) for (const c of t.clips) end = Math.max(end, clipEnd(c));
  for (const m of scene.markers) end = Math.max(end, m.timeMs);
  return end;
}

export function normalizeScene(raw: unknown): Scene | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id) return null;
  const tracks = Array.isArray(r.tracks) ? r.tracks.map(normalizeTrack).filter((t): t is Track => t !== null) : [];
  const ids = new Set<string>();
  const uniqueTracks = tracks.filter((t) => (ids.has(t.id) ? false : (ids.add(t.id), true)));
  const markers = (Array.isArray(r.markers) ? r.markers.map(normalizeMarker).filter((m): m is Marker => m !== null) : []).sort(
    (a, b) => a.timeMs - b.timeMs
  );
  const scene: Scene = {
    id: r.id,
    title: str(r.title, "Scene"),
    durationMs: 0,
    tracks: uniqueTracks,
    markers,
  };
  if (typeof r.conceptId === "string" && r.conceptId) scene.conceptId = r.conceptId;
  if (typeof r.presetId === "string" && r.presetId) scene.presetId = r.presetId;
  const tr = normalizeTransition(r.transitionIn);
  if (tr) scene.transitionIn = tr;
  if (r.lineStyles && typeof r.lineStyles === "object" && !Array.isArray(r.lineStyles)) {
    const styles = Object.entries(r.lineStyles).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1].trim());
    if (styles.length) scene.lineStyles = Object.fromEntries(styles.map(([id, name]) => [id, name.trim().slice(0, 40)]));
  }
  const readings = parseReadings(r.readings);
  if (readings) scene.readings = readings;
  const lineVoices = parseLineVoices(r.lineVoices);
  if (lineVoices) scene.lineVoices = lineVoices;
  const skit = cleanSkit(r.skit);
  if (skit) scene.skit = skit;
  const story = cleanStory(r.story);
  if (story) scene.story = story;
  const walk = cleanWalk(r.walk);
  if (walk) scene.walk = walk;
  if (Array.isArray(r.voicedLines)) {
    const voiced = [...new Set(r.voicedLines.filter((id): id is string => typeof id === "string" && !!id))];
    if (voiced.length) scene.voicedLines = voiced;
  }
  scene.durationMs = Math.max(ms(r.durationMs, MIN_CLIP_MS, MAX_SCENE_MS, DEFAULT_SCENE_MS), contentEnd(scene));
  return scene;
}

export function normalizeLessonVideo(raw: unknown): LessonVideo {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const scenes = Array.isArray(r.scenes) ? r.scenes.map(normalizeScene).filter((s): s is Scene => s !== null) : [];
  const ids = new Set<string>();
  return { version: 1, scenes: scenes.filter((s) => (ids.has(s.id) ? false : (ids.add(s.id), true))) };
}

/** A new scene with one stage-layer track per stage layer, each showing for the whole scene. */
export function createScene(opts: { title?: string; conceptId?: string; presetId?: string; durationMs?: number } = {}): Scene {
  const durationMs = ms(opts.durationMs, MIN_CLIP_MS, MAX_SCENE_MS, DEFAULT_SCENE_MS);
  const scene: Scene = {
    id: newId("scene"),
    title: opts.title ?? "Scene",
    durationMs,
    tracks: STAGE_LAYERS.map((layerId) => ({
      id: newId("track"),
      kind: "stage-layer" as const,
      name: layerId,
      hidden: false,
      locked: false,
      muted: false,
      clips: [
        { id: newId("clip"), kind: "stage-layer", payload: { layerId }, startMs: 0, durationMs, sourceInMs: 0, speed: 1 } as Clip,
      ],
    })),
    markers: [],
  };
  if (opts.conceptId) scene.conceptId = opts.conceptId;
  if (opts.presetId) scene.presetId = opts.presetId;
  return scene;
}

export function createTrack(kind: TrackKind, name?: string): Track {
  return { id: newId("track"), kind, name: name ?? kind, hidden: false, locked: false, muted: false, clips: [] } as Track;
}

/** Clips playing at `timeMs` on visible tracks, back to front. */
export function clipsAt(scene: Scene, timeMs: number): { track: Track; clip: Clip }[] {
  const out: { track: Track; clip: Clip }[] = [];
  for (const track of scene.tracks) {
    if (track.hidden) continue;
    const clip = track.clips.find((c) => timeMs >= c.startMs && timeMs < clipEnd(c));
    if (clip) out.push({ track, clip });
  }
  return out;
}

/** The lesson time where each scene starts, counting transitions as overlaps. */
export function sceneStarts(video: LessonVideo): number[] {
  const starts: number[] = [];
  let t = 0;
  video.scenes.forEach((s, i) => {
    const overlap = i === 0 ? 0 : Math.min(s.transitionIn?.durationMs ?? 0, s.durationMs, video.scenes[i - 1].durationMs);
    t -= overlap;
    starts.push(t);
    t += s.durationMs;
  });
  return starts;
}

export function lessonDuration(video: LessonVideo): number {
  const starts = sceneStarts(video);
  return video.scenes.length ? starts[starts.length - 1] + video.scenes[video.scenes.length - 1].durationMs : 0;
}

export function addScene(video: LessonVideo, scene: Scene, index = video.scenes.length): LessonVideo {
  const scenes = [...video.scenes];
  scenes.splice(Math.max(0, Math.min(index, scenes.length)), 0, scene);
  return { ...video, scenes };
}

export function removeScene(video: LessonVideo, sceneId: string): LessonVideo {
  return { ...video, scenes: video.scenes.filter((s) => s.id !== sceneId) };
}

export function moveScene(video: LessonVideo, sceneId: string, toIndex: number): LessonVideo {
  const from = video.scenes.findIndex((s) => s.id === sceneId);
  if (from < 0) return video;
  const scenes = [...video.scenes];
  const [s] = scenes.splice(from, 1);
  scenes.splice(Math.max(0, Math.min(toIndex, scenes.length)), 0, s);
  return { ...video, scenes };
}

export function updateScene(video: LessonVideo, sceneId: string, fn: (s: Scene) => Scene): LessonVideo {
  return { ...video, scenes: video.scenes.map((s) => (s.id === sceneId ? fn(s) : s)) };
}
