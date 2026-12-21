/**
 * One-click layouts for recorded media on the stage, like Camtasia's Rev looks: where the screen
 * and the camera sit on the 16:9 stage. Rects are percent of the stage (x, y, w, h, 0-100).
 */

export type LayoutPresetId = "screen-only" | "screen-focused" | "balanced" | "camera-focused" | "camera-only";

export interface StageRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutPreset {
  id: LayoutPresetId;
  label: string;
  hint: string;
  /** null hides that source. */
  screen: StageRect | null;
  camera: StageRect | null;
  /** Corner radius of the camera box in percent of its width (0 = square). */
  cameraRadius: number;
}

export const LAYOUT_PRESETS: LayoutPreset[] = [
  { id: "screen-only", label: "Screen only", hint: "The screen fills the stage; the camera is hidden.", screen: { x: 0, y: 0, w: 100, h: 100 }, camera: null, cameraRadius: 0 },
  {
    id: "screen-focused",
    label: "Screen focused",
    hint: "The screen fills the stage with a small camera in a corner.",
    screen: { x: 0, y: 0, w: 100, h: 100 },
    camera: { x: 77, y: 73, w: 20, h: 20 },
    cameraRadius: 12,
  },
  {
    id: "balanced",
    label: "Balanced",
    hint: "Screen and camera side by side.",
    screen: { x: 2, y: 19, w: 62, h: 62 },
    camera: { x: 66, y: 34, w: 32, h: 32 },
    cameraRadius: 6,
  },
  {
    id: "camera-focused",
    label: "Camera focused",
    hint: "The camera fills the stage with the screen small in a corner.",
    screen: { x: 3, y: 3, w: 32, h: 32 },
    camera: { x: 0, y: 0, w: 100, h: 100 },
    cameraRadius: 0,
  },
  { id: "camera-only", label: "Camera only", hint: "Only the camera; the screen is hidden.", screen: null, camera: { x: 0, y: 0, w: 100, h: 100 }, cameraRadius: 0 },
];

export const LAYOUT_PRESET_IDS = LAYOUT_PRESETS.map((p) => p.id);

export function layoutPreset(id: LayoutPresetId): LayoutPreset {
  return LAYOUT_PRESETS.find((p) => p.id === id) ?? LAYOUT_PRESETS[1];
}

/** Mirrors a layout left to right, for an Arabic (right-to-left) lesson where the camera sits on the left. */
export function mirrorRect(r: StageRect | null): StageRect | null {
  return r ? { ...r, x: Math.round((100 - r.x - r.w) * 100) / 100 } : null;
}

/** The layout that suits a take: no camera means the screen alone, no screen means the camera alone. */
export function defaultLayoutFor(hasScreen: boolean, hasCamera: boolean): LayoutPresetId {
  if (hasScreen && hasCamera) return "screen-focused";
  return hasCamera ? "camera-only" : "screen-only";
}
