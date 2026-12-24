/**
 * Animation scripts on the lesson timeline: a "performance" clip on a "performance" track says
 * that the presenter plays a captured script for that stretch of time. The stage preview and the
 * video export read it the same way. With a rigged model for the avatar, the model moves; with a
 * portrait or a kit cut-out, the picture follows the head and body (lean, tilt, turn, nod).
 * See docs/Motion-Capture.md.
 */
import type { Clip, LocalMediaRef, Scene, Track } from "@/types/timeline";
import type { AnimationScript, EmotionSettings, VisibleParts } from "@/types/animationScript";
import { addClip, createTrack, newId, registerClipKind, sanitizeMediaRef, sourceTimeAt } from "@/lib/timeline";
import { sanitizeEmotionSettings, withEmotions } from "./emotions";
import { VISIBLE_PARTS, VISIBLE_PARTS_IDS, partOf, sampleScript, type Frame } from "./animationScript";

export interface PerformanceClipPayload {
  /** The script's JSON file in the local media store. */
  script: LocalMediaRef;
  scriptId: string;
  /** Overrides the avatar's own setting for this clip. */
  visibleParts?: VisibleParts;
  /** Overrides the avatar's emotions for this clip. */
  emotions?: EmotionSettings;
}

declare module "@/types/timeline" {
  interface ClipPayloads {
    performance: PerformanceClipPayload;
  }
  interface TrackKinds {
    performance: true;
  }
}

registerClipKind("performance", {
  trackKinds: ["performance"],
  sanitizePayload(raw) {
    const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
    const script = o ? sanitizeMediaRef(o.script) : null;
    if (!o || !script || typeof o.scriptId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(o.scriptId)) return null;
    const out: PerformanceClipPayload = { script, scriptId: o.scriptId };
    if (VISIBLE_PARTS_IDS.includes(o.visibleParts as VisibleParts)) out.visibleParts = o.visibleParts as VisibleParts;
    const emotions = sanitizeEmotionSettings(o.emotions);
    if (emotions) out.emotions = emotions;
    return out;
  },
});

/**
 * Puts a script on the scene at `atMs`, on the first performance track with room, or on a new
 * one. Returns the scene unchanged when the clip does not fit (a locked track).
 */
export function placePerformance(
  scene: Scene,
  entry: { id: string; name: string; durationMs: number; mediaId: string; sha256: string },
  atMs: number,
  visibleParts?: VisibleParts
): Scene {
  const clip: Clip<"performance"> = {
    id: newId("clip"),
    kind: "performance",
    startMs: Math.max(0, Math.round(atMs)),
    durationMs: Math.max(40, Math.round(entry.durationMs)),
    sourceInMs: 0,
    speed: 1,
    label: entry.name,
    payload: {
      script: { mediaId: entry.mediaId, sha256: entry.sha256, durationMs: Math.round(entry.durationMs), mimeType: "application/json" },
      scriptId: entry.id,
      ...(visibleParts ? { visibleParts } : {}),
    },
  };
  for (const track of scene.tracks.filter((t) => t.kind === "performance" && !t.locked)) {
    const next = addClip(scene, track.id, clip);
    if (next !== scene) return next;
  }
  const track: Track = createTrack("performance", "Performance");
  return addClip({ ...scene, tracks: [...scene.tracks, track] }, track.id, clip);
}

/** The performance clip playing at a time (the topmost visible track wins), and its script time. */
export function performanceAt(scene: Scene, timeMs: number): { clip: Clip<"performance">; scriptMs: number } | null {
  for (let i = scene.tracks.length - 1; i >= 0; i--) {
    const track = scene.tracks[i];
    if (track.kind !== "performance" || track.hidden) continue;
    for (const clip of track.clips) {
      if (clip.kind !== "performance") continue;
      const t = sourceTimeAt(clip, timeMs);
      if (t !== null) return { clip: clip as Clip<"performance">, scriptMs: t };
    }
  }
  return null;
}

/** Every performance clip of a scene, for loading their scripts ahead of time. */
export function scenePerformances(scene: Scene): Clip<"performance">[] {
  return scene.tracks
    .filter((t) => t.kind === "performance" && !t.hidden)
    .flatMap((t) => t.clips.filter((c): c is Clip<"performance"> => c.kind === "performance"));
}

/** A script frame with its emotion, and only the parts the avatar shows. */
export function visibleFrame(script: Pick<AnimationScript, "channels" | "emotions">, scriptMs: number, visible: VisibleParts, emotions?: EmotionSettings): Frame {
  return onlyVisible(withEmotions(sampleScript(script, scriptMs), script.emotions, scriptMs, emotions), visible);
}

/** The channels of a frame that belong to the parts the avatar shows. */
export function onlyVisible(frame: Frame, visible: VisibleParts): Frame {
  const parts = new Set(VISIBLE_PARTS[visible]);
  const out: Frame = {};
  for (const [k, v] of Object.entries(frame)) {
    const part = partOf(k);
    if (part && parts.has(part)) out[k] = v;
  }
  return out;
}

// ------------------------------------------------------------------ a picture that follows

export interface PresenterPose {
  /** Turn of the whole picture around its bottom centre, in degrees (+ clockwise on screen). */
  rotateDeg: number;
  /** Shift, as a share of the box's width (x) and height (y). */
  dx: number;
  dy: number;
  /** Size, 1 as placed; leaning toward the camera makes it a little bigger. */
  scale: number;
}

export const NO_POSE: PresenterPose = { rotateDeg: 0, dx: 0, dy: 0, scale: 1 };

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/**
 * How a flat picture of the presenter (a portrait or a kit cut-out) follows a script frame: it
 * tilts with the body's side lean and the head's roll, slides a little with the head's turn,
 * dips with a nod and grows slightly when leaning in. The amounts are kept small, so the
 * picture never leaves its box. The person faces the camera, so their tilt to their left is a
 * tilt to the viewer's right.
 */
export function presenterPose(frame: Frame): PresenterPose {
  const g = (k: string) => (Number.isFinite(frame[k]) ? frame[k] : 0);
  const tilt = g("body.side") * 0.8 + g("head.roll") * 0.35;
  return {
    rotateDeg: clamp((tilt * 180) / Math.PI, -8, 8),
    dx: clamp(g("head.yaw") * 0.05 + g("body.twist") * 0.03, -0.04, 0.04),
    dy: clamp(g("head.pitch") * 0.03, -0.02, 0.02),
    scale: clamp(1 + g("body.lean") * 0.12, 0.95, 1.06),
  };
}

/** The pose when the picture's own head turns (lib/avatars/pictureFace.ts): only the body moves the whole picture. With `planted`, its lower edge never leaves the edge it stands on. */
export function bodyPose(frame: Frame, planted = false): PresenterPose {
  const pose = presenterPose(Object.fromEntries(Object.entries(frame).filter(([k]) => !k.startsWith("head."))));
  return planted ? { ...pose, rotateDeg: 0, dy: 0, scale: Math.max(1, pose.scale) } : pose;
}

/** A CSS transform for the pose, around the box's bottom centre. */
export function poseTransform(p: PresenterPose): string {
  return `translate(${(p.dx * 100).toFixed(2)}%, ${(p.dy * 100).toFixed(2)}%) rotate(${p.rotateDeg.toFixed(2)}deg) scale(${p.scale.toFixed(3)})`;
}

