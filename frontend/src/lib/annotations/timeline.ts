/**
 * Annotations on the lesson video timeline: the "annotation" clip kind and track kind, and the
 * scene edits the Annotations panel and the stage use. Clips on one track never overlap, so
 * annotations that are on screen together sit on separate annotation tracks; track order is
 * the stacking order (back to front), like every other track.
 */
import type { AnnotationKind, AnnotationPayload, StageAnnotation } from "@/types/annotation";
import type { Clip, Scene, Track } from "@/types/timeline";
import {
  MIN_CLIP_MS,
  MAX_SCENE_MS,
  addClip,
  createTrack,
  locateClip,
  newId,
  registerClipKind,
  removeClip,
  updateClip,
} from "@/lib/timeline";
import { ANNOTATION_LIMITS, DEFAULT_ANNOTATION_MS, defaultPayload, limitText, payloadOf, sanitizeAnnotationPayload } from "./annotations";

declare module "@/types/timeline" {
  interface ClipPayloads {
    annotation: AnnotationPayload;
  }
  interface TrackKinds {
    annotation: true;
  }
}

registerClipKind("annotation", {
  trackKinds: ["annotation"],
  sanitizePayload: (raw) => sanitizeAnnotationPayload(raw),
});

type AnnotationClip = Clip<"annotation">;

function isAnnotationTrack(t: Track): boolean {
  return t.kind === "annotation";
}

function flatten(track: Track, clip: AnnotationClip): StageAnnotation {
  const payload = sanitizeAnnotationPayload(clip.payload, clip.durationMs) ?? defaultPayload("rectangle");
  return { ...payload, id: clip.id, trackId: track.id, startMs: clip.startMs, durationMs: clip.durationMs, name: clip.label ?? "" };
}

/** Every annotation in the scene on a visible track, back to front. */
export function sceneAnnotations(scene: Scene | null | undefined): StageAnnotation[] {
  if (!scene) return [];
  const out: StageAnnotation[] = [];
  for (const track of scene.tracks) {
    if (!isAnnotationTrack(track) || track.hidden) continue;
    for (const clip of track.clips) if (clip.kind === "annotation") out.push(flatten(track, clip as AnnotationClip));
  }
  return out;
}

export function annotationCount(scene: Scene): number {
  return scene.tracks.filter(isAnnotationTrack).reduce((n, t) => n + t.clips.length, 0);
}

/** The scene with `clip` on the first unlocked annotation track it fits on, from `fromIndex`; a new track on top when none fits. */
function place(scene: Scene, clip: AnnotationClip, fromIndex = 0): Scene {
  const tracks = scene.tracks.map((t, i) => ({ t, i })).filter(({ t, i }) => i >= fromIndex && isAnnotationTrack(t) && !t.locked);
  for (const { t } of tracks) {
    const next = addClip(scene, t.id, clip);
    if (next !== scene) return next;
  }
  const n = scene.tracks.filter(isAnnotationTrack).length + 1;
  const track = createTrack("annotation", `Annotations ${n}`);
  const withTrack = { ...scene, tracks: [...scene.tracks, track] };
  return addClip(withTrack, track.id, clip);
}

/** Adds an annotation of `kind` at `atMs`. Returns the scene and the new clip id (null when full). */
export function addAnnotation(scene: Scene, kind: AnnotationKind, atMs: number, payload?: Partial<AnnotationPayload>): { scene: Scene; id: string | null } {
  if (annotationCount(scene) >= ANNOTATION_LIMITS.count) return { scene, id: null };
  const startMs = Math.round(Math.max(0, Math.min(atMs, MAX_SCENE_MS - DEFAULT_ANNOTATION_MS)));
  const clip = {
    id: newId("clip"),
    kind: "annotation",
    payload: sanitizeAnnotationPayload({ ...defaultPayload(kind), ...payload, kind }, DEFAULT_ANNOTATION_MS)!,
    startMs,
    durationMs: DEFAULT_ANNOTATION_MS,
    sourceInMs: 0,
    speed: 1,
  } as AnnotationClip;
  const next = place(scene, clip);
  return next === scene ? { scene, id: null } : { scene: next, id: clip.id };
}

/** Changes the box or style of an annotation. Timing changes go through setAnnotationTiming. */
export function updateAnnotation(scene: Scene, id: string, patch: Partial<AnnotationPayload> & { name?: string }): Scene {
  const at = locateClip(scene, id);
  if (!at || at.clip.kind !== "annotation") return scene;
  return updateClip(scene, id, (c) => {
    const clip = c as AnnotationClip;
    const { name, ...rest } = patch;
    const payload = sanitizeAnnotationPayload({ ...clip.payload, ...rest, kind: clip.payload.kind }, clip.durationMs) ?? clip.payload;
    const next = { ...clip, payload } as AnnotationClip;
    if (name !== undefined) {
      const label = limitText(name.trim(), ANNOTATION_LIMITS.nameChars);
      if (label) next.label = label;
      else delete next.label;
    }
    return next as Clip;
  });
}

/**
 * Moves an annotation in time and sets how long it shows. It stays on its track when it fits
 * there, and otherwise moves to another annotation track (or a new one) above it.
 */
export function setAnnotationTiming(scene: Scene, id: string, startMs: number, durationMs: number): Scene {
  const at = locateClip(scene, id);
  if (!at || at.clip.kind !== "annotation" || at.track.locked) return scene;
  const start = Math.round(Math.max(0, Math.min(startMs, MAX_SCENE_MS - MIN_CLIP_MS)));
  const dur = Math.round(Math.max(Math.max(MIN_CLIP_MS, 200), Math.min(durationMs, ANNOTATION_LIMITS.maxMs, MAX_SCENE_MS - start)));
  const old = at.clip as AnnotationClip;
  const clip = { ...old, startMs: start, durationMs: dur, payload: sanitizeAnnotationPayload(old.payload, dur) ?? old.payload } as AnnotationClip;
  const removed = removeClip(scene, id);
  const sameTrack = addClip(removed, at.track.id, clip);
  if (sameTrack !== removed) return sameTrack;
  return place(removed, clip, scene.tracks.findIndex((t) => t.id === at.track.id));
}

export function removeAnnotation(scene: Scene, id: string): Scene {
  return removeClip(scene, id);
}

/** A copy a little down and to the right, at the same time (on another track when needed). */
export function duplicateAnnotation(scene: Scene, id: string): { scene: Scene; id: string | null } {
  const at = locateClip(scene, id);
  if (!at || at.clip.kind !== "annotation" || annotationCount(scene) >= ANNOTATION_LIMITS.count) return { scene, id: null };
  const src = at.clip as AnnotationClip;
  const payload = sanitizeAnnotationPayload({ ...src.payload, x: src.payload.x + 3, y: src.payload.y + 3 }, src.durationMs)!;
  const copy = { ...src, id: newId("clip"), payload } as AnnotationClip;
  const next = place(scene, copy, scene.tracks.findIndex((t) => t.id === at.track.id));
  return next === scene ? { scene, id: null } : { scene: next, id: copy.id };
}

/**
 * Brings an annotation one track forward (+1) or back (-1) among the annotation tracks,
 * making a new top track when it is already in front. Returns the same scene when it cannot move.
 */
export function restackAnnotation(scene: Scene, id: string, dir: 1 | -1): Scene {
  const at = locateClip(scene, id);
  if (!at || at.clip.kind !== "annotation" || at.track.locked) return scene;
  const annTracks = scene.tracks.filter(isAnnotationTrack);
  const idx = annTracks.findIndex((t) => t.id === at.track.id);
  const removed = removeClip(scene, id);
  const candidates = dir > 0 ? annTracks.slice(idx + 1) : annTracks.slice(0, idx).reverse();
  for (const t of candidates) {
    if (t.locked) continue;
    const next = addClip(removed, t.id, at.clip);
    if (next !== removed) return next;
  }
  if (dir < 0) return scene;
  const track = createTrack("annotation", `Annotations ${annTracks.length + 1}`);
  return addClip({ ...removed, tracks: [...removed.tracks, track] }, track.id, at.clip);
}

/** Puts a box or style change from the stage back into the scene (drag, resize, nudge). */
export function applyStageEdit(scene: Scene, a: StageAnnotation): Scene {
  return updateAnnotation(scene, a.id, payloadOf(a));
}
