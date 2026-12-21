/**
 * Visual effects (Camtasia parity, PR I): an ordered stack of effects on a stage layer, and an
 * animated background for the stage wall. Effects are data in the preset, so the stage, the
 * kit export and, later, timeline clips (`clip.effects`) all draw them the same way.
 */
import type { StageLayerId } from "./blueprint";

export type EffectKind =
  | "color"
  | "filter"
  | "blur"
  | "colorize"
  | "shadow"
  | "border"
  | "corners"
  | "reflection"
  | "device-frame"
  | "background-removal";

interface EffectBase {
  /** Stable id within the stack, so the panel can reorder and edit one effect. */
  id: string;
  kind: EffectKind;
  /** Switched-off effects stay in the stack but are not drawn. */
  enabled: boolean;
}

/** Color adjustment. 100 is unchanged for the percentages. */
export interface ColorEffect extends EffectBase {
  kind: "color";
  brightness: number; // 0 - 200 %
  contrast: number; // 0 - 200 %
  saturation: number; // 0 - 200 %
  hueDeg: number; // -180 - 180
  /** Warm (+) or cool (-) shift. */
  temperature: number; // -100 - 100
}

export type FilterLook = "grayscale" | "sepia" | "vintage" | "warm" | "cool" | "noir" | "fade" | "vivid" | "invert";

/** A ready-made look, mixed in by `amount`. */
export interface FilterEffect extends EffectBase {
  kind: "filter";
  look: FilterLook;
  amount: number; // 0 - 1
}

export interface BlurEffect extends EffectBase {
  kind: "blur";
  radiusPx: number; // 0 - 24
}

/** Tints the layer toward one color, keeping its light and shade. */
export interface ColorizeEffect extends EffectBase {
  kind: "colorize";
  colorHex: string;
  amount: number; // 0 - 1
}

/** Follows the layer's shape (alpha), so cut-outs get a true silhouette shadow. */
export interface ShadowEffect extends EffectBase {
  kind: "shadow";
  offsetXPx: number; // -40 - 40
  offsetYPx: number; // -40 - 40
  blurPx: number; // 0 - 60
  colorHex: string;
  opacity: number; // 0 - 1
}

export interface BorderEffect extends EffectBase {
  kind: "border";
  widthPx: number; // 1 - 24
  colorHex: string;
}

export interface CornersEffect extends EffectBase {
  kind: "corners";
  /** Radius in percent of the layer's width and height. */
  radiusPercent: number; // 0 - 50
}

/** A mirror image under the layer that fades out. */
export interface ReflectionEffect extends EffectBase {
  kind: "reflection";
  opacity: number; // 0 - 0.8
  gapPx: number; // 0 - 40
}

export type DeviceKind = "laptop" | "monitor" | "tablet" | "phone" | "browser";

/** Draws a device around the layer. Frames are drawn in CSS, never from brand-kit/original. */
export interface DeviceFrameEffect extends EffectBase {
  kind: "device-frame";
  device: DeviceKind;
  /** "dark" or "light" body. */
  finish: "dark" | "light";
}

/**
 * Background removal for an image or camera layer. "chroma" keys out one color (green
 * screen); "ai" runs MediaPipe's selfie segmenter in the browser, free and offline after the
 * model has loaded once.
 */
export interface BackgroundRemovalEffect extends EffectBase {
  kind: "background-removal";
  mode: "chroma" | "ai";
  keyColorHex: string;
  /** How far from the key color still counts as background. */
  tolerance: number; // 0 - 1
  /** Width of the soft edge between kept and removed. */
  softness: number; // 0 - 1
  /** Pulls the key color out of edges that keep some of it (green fringe). */
  spillSuppression: number; // 0 - 1
}

export type Effect =
  | ColorEffect
  | FilterEffect
  | BlurEffect
  | ColorizeEffect
  | ShadowEffect
  | BorderEffect
  | CornersEffect
  | ReflectionEffect
  | DeviceFrameEffect
  | BackgroundRemovalEffect;

/** Effects in the order they apply, first to last. */
export type EffectStack = Effect[];

export type BackgroundMotion = "none" | "drift" | "aurora" | "waves" | "bokeh" | "grid";

/** An animated stage wall, drawn over the studio wall and under every layer. */
export interface AnimatedBackground {
  motion: BackgroundMotion;
  /** 0.25 is slow and calm; 2 is quick. */
  speed: number; // 0.25 - 2
  /** How strongly the motion shows over the wall. */
  intensity: number; // 0 - 1
  /** Color of the motion; missing means the theme's accent. */
  colorHex?: string;
}

export interface PresetEffects {
  layers?: Partial<Record<StageLayerId, EffectStack>>;
  background?: AnimatedBackground;
}
