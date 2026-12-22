/**
 * What viewers see: where the stage or the screen and the camera sit in the live picture, wide
 * (16:9) and upright (9:16). The wide layouts are the recording ones. Rects are percent of the
 * picture.
 */
import type { LiveShape } from "@/lib/desktop";
import { layoutPreset, mirrorRect, type LayoutPresetId, type StageRect } from "@/lib/recording/layouts";

export type LiveContent = "stage" | "screen";
/** A still picture with no sound, before the start or during a break. */
export type LiveHolding = "starting" | "break" | null;

export interface LiveScene {
  content: LiveContent;
  layout: LayoutPresetId;
  mirror: boolean;
  holding: LiveHolding;
}

export const DEFAULT_SCENE: LiveScene = { content: "stage", layout: "screen-focused", mirror: false, holding: null };

export const HOLDING_TEXT: Record<Exclude<LiveHolding, null>, { ar: string; en: string }> = {
  starting: { ar: "هنبدأ حالًا", en: "Starting soon" },
  break: { ar: "راجعين بعد شوية", en: "Be right back" },
};

export interface SceneRects {
  content: StageRect | null;
  camera: StageRect | null;
  /** Percent of the camera box's width. */
  cameraRadius: number;
  cameraOnTop: boolean;
}

/** Height of a full-width 16:9 box in an upright picture, in percent. */
const WIDE_IN_PORTRAIT = Math.round(((9 / 16) * (9 / 16) * 100) * 100) / 100;

export function sceneRects(shape: LiveShape, scene: LiveScene, hasCamera: boolean): SceneRects {
  const p = layoutPreset(hasCamera ? scene.layout : "screen-only");
  if (shape === "landscape") {
    const flip = (r: StageRect | null) => (scene.mirror ? mirrorRect(r) : r);
    return { content: flip(p.screen), camera: flip(p.camera), cameraRadius: p.cameraRadius, cameraOnTop: p.id !== "camera-focused" };
  }
  const full = { x: 0, y: 0, w: 100, h: 100 };
  if (!p.screen) return { content: null, camera: full, cameraRadius: 0, cameraOnTop: true };
  if (!p.camera) return { content: { x: 0, y: (100 - WIDE_IN_PORTRAIT) / 2, w: 100, h: WIDE_IN_PORTRAIT }, camera: null, cameraRadius: 0, cameraOnTop: true };
  // Upright, the two are stacked. The platforms' own buttons and comments cover the top and bottom.
  const top = 10;
  return {
    content: { x: 0, y: top, w: 100, h: WIDE_IN_PORTRAIT },
    camera: { x: 0, y: top + WIDE_IN_PORTRAIT, w: 100, h: 100 - top - WIDE_IN_PORTRAIT },
    cameraRadius: 0,
    cameraOnTop: true,
  };
}

/** Where a picture lands in a box, whole ("contain") or filling it ("cover", cropped by the caller's clip). */
export function fitBox(width: number, height: number, box: { x: number; y: number; w: number; h: number }, mode: "contain" | "cover") {
  const k = mode === "contain" ? Math.min(box.w / width, box.h / height) : Math.max(box.w / width, box.h / height);
  const w = width * k;
  const h = height * k;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/** Samples in one AAC packet. */
export const AAC_FRAME = 1024;

/**
 * Times for the sound packets, in ms on the picture's clock. The sound card and the computer's
 * clock drift apart slowly, and a busy moment can lose sound; past `slackMs` the count is moved
 * back in step. `next` returns null for a packet to leave out.
 */
export function createAudioClock(sampleRate: number, delayMs = 40, slackMs = 120) {
  let at: number | null = null;
  const step = (AAC_FRAME * 1000) / sampleRate;
  return {
    next(nowMs: number): number | null {
      const expected = Math.max(0, nowMs - delayMs);
      if (at === null || expected - at > slackMs) at = Math.max(at ?? 0, expected);
      else if (at - expected > slackMs) return null;
      const time = at;
      at += step;
      return time;
    },
  };
}
