/**
 * Zoom and pan: camera clips on the scene's camera track. Each clip eases the camera to look
 * at a point with a zoom, holds, then eases back to the whole stage (or holds until the next
 * clip, which pans straight on). The view never leaves the frame, so a zoom near an edge slides
 * inwards instead of showing the void.
 */
import type { CameraClipPayload, CameraView } from "@/types/motion";
import { ease } from "./easing";

export const CAMERA_LIMITS = { zoom: { min: 1, max: 4 }, inMs: { min: 0, max: 10_000 }, outMs: { min: 0, max: 10_000 } } as const;

export const WHOLE_STAGE: CameraView = { x: 50, y: 50, zoom: 1 };

/** The default zoom-and-pan clip: a 2x zoom that takes 0.6 s in and 0.6 s out. */
export const DEFAULT_CAMERA: CameraClipPayload = { x: 50, y: 50, zoom: 2, inMs: 600, outMs: 600, easing: "brand", source: "manual" };

export interface CameraSpan {
  startMs: number;
  durationMs: number;
  payload: CameraClipPayload;
}

/** Keeps the zoomed view inside the stage. */
export function clampCamera(c: CameraView): CameraView {
  const zoom = Math.min(CAMERA_LIMITS.zoom.max, Math.max(CAMERA_LIMITS.zoom.min, Number.isFinite(c.zoom) ? c.zoom : 1));
  const half = 50 / zoom;
  const fit = (v: number) => Math.min(100 - half, Math.max(half, Number.isFinite(v) ? v : 50));
  return { x: fit(c.x), y: fit(c.y), zoom };
}

/** Between two views; zoom is eased in log space so zooming in and out feel even. */
export function mixCamera(a: CameraView, b: CameraView, p: number): CameraView {
  const zoom = Math.exp(Math.log(a.zoom) + (Math.log(b.zoom) - Math.log(a.zoom)) * p);
  return clampCamera({ x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, zoom });
}

function focusOf(c: CameraSpan): CameraView {
  return clampCamera(c.payload);
}

/** Where the camera is at tMs, from camera clips sorted by start. */
export function sampleCamera(clips: CameraSpan[], tMs: number): CameraView {
  let idx = -1;
  for (let i = 0; i < clips.length; i++) if (clips[i].startMs <= tMs) idx = i;
  if (idx < 0) return { ...WHOLE_STAGE };
  const c = clips[idx];
  const prev = clips[idx - 1];
  const local = tMs - c.startMs;
  if (local >= c.durationMs) return c.payload.outMs === 0 ? focusOf(c) : { ...WHOLE_STAGE };
  const from = prev && prev.payload.outMs === 0 ? focusOf(prev) : WHOLE_STAGE;
  const inMs = Math.min(c.payload.inMs, c.durationMs);
  const outMs = Math.min(c.payload.outMs, c.durationMs - inMs);
  const focus = focusOf(c);
  if (local < inMs) return mixCamera(from, focus, ease(c.payload.easing, local / inMs));
  if (outMs > 0 && local > c.durationMs - outMs) {
    return mixCamera(focus, WHOLE_STAGE, ease(c.payload.easing, (local - (c.durationMs - outMs)) / outMs));
  }
  return focus;
}

/**
 * CSS transform for the stage content with transform-origin 0 0: moves the camera's centre to
 * the middle of the frame and scales by the zoom. Translate percentages are of the stage.
 */
export function cameraTransform(c: CameraView): string | undefined {
  const cam = clampCamera(c);
  if (cam.zoom === 1) return undefined;
  const tx = 50 - cam.zoom * cam.x;
  const ty = 50 - cam.zoom * cam.y;
  return `translate(${tx.toFixed(3)}%, ${ty.toFixed(3)}%) scale(${cam.zoom.toFixed(4)})`;
}

/** A point on the zoomed view (percent of the frame) in stage percent. */
export function viewToStage(c: CameraView, vx: number, vy: number): { x: number; y: number } {
  const cam = clampCamera(c);
  return { x: cam.x + (vx - 50) / cam.zoom, y: cam.y + (vy - 50) / cam.zoom };
}

/** The stage rectangle the camera shows, in stage percent, for the camera frame overlay. */
export function cameraRect(c: CameraView): { left: number; top: number; width: number; height: number } {
  const cam = clampCamera(c);
  const size = 100 / cam.zoom;
  return { left: cam.x - size / 2, top: cam.y - size / 2, width: size, height: size };
}
