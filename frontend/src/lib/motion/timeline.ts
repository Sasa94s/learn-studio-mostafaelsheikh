/**
 * Motion on the lesson video timeline (docs/Timeline.md). A stage-layer clip carries its
 * keyframes, behavior and motion path in `clip.motion`; the camera is a "camera" track of
 * zoom-and-pan clips. This file adds both to the timeline model with module augmentation,
 * registers the camera clip kind, samples a whole scene at a time and makes the scene edits.
 */
import type { StageLayerId } from "@/types/blueprint";
import type { CameraClipPayload, CameraFocus, ClipMotion, CursorEvent, MotionFrame } from "@/types/motion";
import type { Clip, Scene, Track } from "@/types/timeline";
import { clipEnd, createTrack, newId, registerClipEditHook, registerClipKind, removeClip, updateClip } from "@/lib/timeline";
import { CAMERA_LIMITS, DEFAULT_CAMERA, sampleCamera, type CameraSpan } from "./camera";
import { isEasing } from "./easing";
import { cleanClipMotion, sampleLayer, shiftClipMotion, splitClipMotion } from "./layer";
import { DEFAULT_SMART_FOCUS, smartFocusClips, type SmartFocusOptions } from "./smartFocus";

declare module "@/types/timeline" {
  interface ClipPayloads {
    camera: CameraClipPayload;
  }
  interface TrackKinds {
    camera: true;
  }
  interface ClipExtensions {
    /** Keyframes, behavior and motion path of a stage-layer clip; times from the clip's start. */
    motion?: ClipMotion;
  }
}

function cleanFocus(raw: unknown): CameraFocus | undefined {
  const o = raw as { on?: unknown; lookers?: unknown } | null | undefined;
  if (!o || typeof o !== "object" || typeof o.on !== "string" || !o.on) return undefined;
  const lookers = Array.isArray(o.lookers) ? o.lookers.filter((id): id is string => typeof id === "string" && id !== "" && id !== o.on) : [];
  return { on: o.on, lookers: [...new Set(lookers)] };
}

function num(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.min(max, Math.max(min, n));
}

export function cleanCameraPayload(raw: unknown): CameraClipPayload | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const focus = cleanFocus(o.focus);
  return {
    x: Number(num(o.x, 0, 100, 50).toFixed(2)),
    y: Number(num(o.y, 0, 100, 50).toFixed(2)),
    zoom: Number(num(o.zoom, CAMERA_LIMITS.zoom.min, CAMERA_LIMITS.zoom.max, DEFAULT_CAMERA.zoom).toFixed(3)),
    inMs: Math.round(num(o.inMs, 0, CAMERA_LIMITS.inMs.max, DEFAULT_CAMERA.inMs)),
    outMs: Math.round(num(o.outMs, 0, CAMERA_LIMITS.outMs.max, DEFAULT_CAMERA.outMs)),
    easing: isEasing(o.easing) ? o.easing : DEFAULT_CAMERA.easing,
    source: o.source === "smartfocus" ? "smartfocus" : "manual",
    ...(focus ? { focus } : {}),
  };
}

registerClipKind("camera", { trackKinds: ["camera"], sanitizePayload: cleanCameraPayload });

function withMotion<C extends Clip>(clip: C, motion: ClipMotion | undefined): C {
  const next = { ...clip };
  if (motion) next.motion = motion;
  else delete next.motion;
  return next;
}

// Keyframes, paths and behaviors follow the clip through splits, start trims and ripple deletes.
registerClipEditHook("motion", {
  split: (left, right, offsetMs) => {
    if (!left.motion) return [left, right];
    const [l, r] = splitClipMotion(left.motion, offsetMs);
    return [withMotion(left, l), withMotion(right, r)];
  },
  trimStart: (clip, deltaMs) => (clip.motion ? withMotion(clip, shiftClipMotion(clip.motion, deltaMs)) : clip),
});

export type CameraClip = Clip<"camera">;
export type StageLayerClip = Clip<"stage-layer">;

export function cameraTrack(scene: Scene): Track | undefined {
  return scene.tracks.find((t) => t.kind === "camera");
}

/** The scene with a camera track (added on top when it has none) and that track's id. */
export function ensureCameraTrack(scene: Scene): { scene: Scene; trackId: string } {
  const found = cameraTrack(scene);
  if (found) return { scene, trackId: found.id };
  const track = createTrack("camera", "Camera");
  return { scene: { ...scene, tracks: [...scene.tracks, track] }, trackId: track.id };
}

/** The stage-layer clip of `layer` playing at tMs, if any. */
export function layerClipAt(scene: Scene, layer: StageLayerId, tMs: number): StageLayerClip | undefined {
  for (const track of scene.tracks) {
    if (track.kind !== "stage-layer" || track.hidden) continue;
    const clip = track.clips.find(
      (c) => c.kind === "stage-layer" && c.payload.layerId === layer && tMs >= c.startMs && tMs < clipEnd(c)
    ) as StageLayerClip | undefined;
    if (clip) return clip;
  }
  return undefined;
}

function cameraSpans(scene: Scene): CameraSpan[] {
  const track = cameraTrack(scene);
  if (!track || track.hidden) return [];
  return (track.clips.filter((c) => c.kind === "camera") as CameraClip[]).map((c) => ({
    startMs: c.startMs,
    durationMs: c.durationMs,
    payload: c.payload,
  }));
}

/** Everything the stage draws at tMs of the scene. Layers with no motion are left out. */
export function sampleSceneMotion(scene: Scene, tMs: number, aspect = 16 / 9): MotionFrame {
  const layers: MotionFrame["layers"] = {};
  for (const track of scene.tracks) {
    if (track.kind !== "stage-layer" || track.hidden) continue;
    for (const c of track.clips) {
      if (c.kind !== "stage-layer" || !c.motion || tMs < c.startMs || tMs >= clipEnd(c)) continue;
      layers[c.payload.layerId] = sampleLayer(c.motion, tMs - c.startMs, c.durationMs, aspect);
    }
  }
  return { tMs, layers, camera: sampleCamera(cameraSpans(scene), tMs) };
}

/** Whether anything in the scene moves. */
export function sceneHasMotion(scene: Scene): boolean {
  return scene.tracks.some((t) => t.kind === "camera" ? t.clips.length > 0 : t.clips.some((c) => Boolean(c.motion)));
}

/** Replaces a clip's motion through the timeline's own edit, so locked tracks stay unchanged. */
export function setClipMotion(scene: Scene, clipId: string, motion: ClipMotion | undefined): Scene {
  const clean = cleanClipMotion(motion);
  return updateClip(scene, clipId, (c) => {
    const next = { ...c } as Clip;
    if (clean) next.motion = clean;
    else delete next.motion;
    return next;
  });
}

/** Adds a zoom-and-pan clip at startMs, fitted into the free room on the camera track. */
export function addCameraClip(scene: Scene, startMs: number, durationMs: number, payload: Partial<CameraClipPayload> = {}): { scene: Scene; clipId: string | null } {
  const { scene: withTrack, trackId } = ensureCameraTrack(scene);
  const track = withTrack.tracks.find((t) => t.id === trackId)!;
  if (track.locked) return { scene, clipId: null };
  const start = Math.max(0, Math.round(startMs));
  const next = track.clips.find((c) => c.startMs > start);
  const covering = track.clips.find((c) => start >= c.startMs && start < clipEnd(c));
  if (covering) return { scene, clipId: null };
  const room = (next ? next.startMs : Math.max(withTrack.durationMs, start + durationMs)) - start;
  const length = Math.min(Math.round(durationMs), room);
  if (length < 40) return { scene, clipId: null };
  const clip = {
    id: newId("clip"),
    kind: "camera",
    payload: cleanCameraPayload({ ...DEFAULT_CAMERA, ...payload })!,
    startMs: start,
    durationMs: length,
    sourceInMs: 0,
    speed: 1,
    label: payload.source === "smartfocus" ? "SmartFocus" : payload.focus ? "Focus on a character" : "Zoom-n-pan",
  } as CameraClip;
  const clips = [...track.clips, clip].sort((a, b) => a.startMs - b.startMs);
  const tracks = withTrack.tracks.map((t) => (t.id === trackId ? ({ ...t, clips } as Track) : t));
  return { scene: { ...withTrack, tracks, durationMs: Math.max(withTrack.durationMs, start + length) }, clipId: clip.id };
}

export function setCameraPayload(scene: Scene, clipId: string, patch: Partial<CameraClipPayload>): Scene {
  return updateClip(scene, clipId, (c) =>
    c.kind === "camera" ? ({ ...c, payload: cleanCameraPayload({ ...c.payload, ...patch, source: "manual" })! } as Clip) : c
  );
}

/**
 * Runs SmartFocus on a cursor track (with its clip's start in the scene) and puts the clips it
 * makes on the camera track, replacing the earlier SmartFocus clips and keeping manual ones.
 * A SmartFocus clip that would overlap a manual clip is left out.
 */
export function applySmartFocus(
  scene: Scene,
  track: CursorEvent[],
  offsetMs = 0,
  opts: SmartFocusOptions = DEFAULT_SMART_FOCUS
): { scene: Scene; added: number } {
  let out = scene;
  const cam = cameraTrack(out);
  if (cam?.locked) return { scene, added: 0 };
  for (const c of cam?.clips ?? []) {
    if (c.kind === "camera" && c.payload.source === "smartfocus") out = removeClip(out, c.id);
  }
  let added = 0;
  for (const span of smartFocusClips(track, out.durationMs - offsetMs, opts)) {
    const start = span.startMs + offsetMs;
    const end = start + span.durationMs;
    const taken = (cameraTrack(out)?.clips ?? []).some((c) => start < clipEnd(c) && end > c.startMs);
    if (taken) continue;
    const res = addCameraClip(out, span.startMs + offsetMs, span.durationMs, span.payload);
    if (res.clipId) {
      out = res.scene;
      added++;
    }
  }
  return { scene: out, added };
}
