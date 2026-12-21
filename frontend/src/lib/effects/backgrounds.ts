/**
 * Animated stage backgrounds (Camtasia's dynamic and motion backgrounds). Drawn in CSS over
 * the studio wall and under every layer, with the theme's accent as the default color, so
 * they need no video files and stay deterministic. Reduced motion shows the first frame.
 */
import type { CSSProperties } from "react";
import type { AnimatedBackground, BackgroundMotion } from "@/types/effects";
import { isBluePurple } from "@/lib/blueprint/contrast";

export const BACKGROUND_MOTIONS: { id: BackgroundMotion; label: string; note: string; periodSec: number }[] = [
  { id: "none", label: "None", note: "The studio wall only.", periodSec: 0 },
  { id: "drift", label: "Soft drift", note: "Two soft glows that drift slowly across the wall.", periodSec: 24 },
  { id: "aurora", label: "Aurora", note: "Blurred bands of color that sway.", periodSec: 18 },
  { id: "waves", label: "Waves", note: "Diagonal light bands that slide by.", periodSec: 14 },
  { id: "bokeh", label: "Bokeh", note: "Out-of-focus lights that float up.", periodSec: 20 },
  { id: "grid", label: "Grid", note: "A fine grid that scrolls, for technical topics.", periodSec: 16 },
];

export const BACKGROUND_LIMITS = {
  speed: { min: 0.25, max: 2, step: 0.05 },
  intensity: { min: 0, max: 1, step: 0.05 },
} as const;

function clampStep(v: unknown, lim: { min: number; max: number; step: number }, fallback: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  const c = Math.min(lim.max, Math.max(lim.min, n));
  return Number((Math.round(c / lim.step) * lim.step).toFixed(4));
}

/** A cleaned background, or undefined for none (so presets without one stay unchanged). */
export function cleanBackground(raw: unknown): AnimatedBackground | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const motion = BACKGROUND_MOTIONS.find((m) => m.id === r.motion)?.id;
  if (!motion || motion === "none") return undefined;
  const out: AnimatedBackground = {
    motion,
    speed: clampStep(r.speed, BACKGROUND_LIMITS.speed, 1),
    intensity: clampStep(r.intensity, BACKGROUND_LIMITS.intensity, 0.5),
  };
  if (typeof r.colorHex === "string" && /^#[0-9a-fA-F]{6}$/.test(r.colorHex)) out.colorHex = r.colorHex.toUpperCase();
  return out;
}

export function defaultBackground(motion: BackgroundMotion): AnimatedBackground | undefined {
  return cleanBackground({ motion, speed: 1, intensity: 0.5 });
}

function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.round(alpha * 1000) / 1000})`;
}

/** The background's color on stage: blue or purple falls back to the accent unless neon is allowed. */
export function backgroundColor(bg: AnimatedBackground, accent: string, allowNeon: boolean): string {
  const c = bg.colorHex ?? accent;
  return !allowNeon && isBluePurple(c) ? accent : c;
}

export function backgroundWarnings(bg: AnimatedBackground | undefined, allowNeon: boolean): string[] {
  if (!bg?.colorHex || allowNeon || !isBluePurple(bg.colorHex)) return [];
  return ["Background: blue or purple is off-palette in this theme, so the stage draws the accent instead."];
}

export interface BackgroundLayer {
  className: string;
  style: CSSProperties;
}

/** The CSS layers for a background, back to front. Empty for none. */
export function backgroundLayers(bg: AnimatedBackground | undefined, opts: { accent: string; allowNeon: boolean }): BackgroundLayer[] {
  if (!bg) return [];
  const def = BACKGROUND_MOTIONS.find((m) => m.id === bg.motion)!;
  const color = backgroundColor(bg, opts.accent, opts.allowNeon);
  const a = bg.intensity;
  const period = `${Math.round((def.periodSec / bg.speed) * 10) / 10}s`;
  const vars = { "--fx-bg-period": period } as CSSProperties;
  switch (bg.motion) {
    case "drift":
      return [
        {
          className: "fx-bg fx-bg-drift",
          style: {
            ...vars,
            inset: "-25%",
            background: `radial-gradient(circle at 30% 40%, ${rgba(color, 0.55 * a)}, transparent 38%), radial-gradient(circle at 72% 65%, ${rgba(color, 0.4 * a)}, transparent 42%)`,
          },
        },
      ];
    case "aurora":
      return [
        {
          className: "fx-bg fx-bg-aurora",
          style: {
            ...vars,
            inset: "-20%",
            filter: "blur(28px)",
            background: `linear-gradient(115deg, transparent 20%, ${rgba(color, 0.5 * a)} 38%, transparent 52%, ${rgba(color, 0.32 * a)} 70%, transparent 85%)`,
          },
        },
      ];
    case "waves":
      return [
        {
          className: "fx-bg fx-bg-waves",
          style: {
            ...vars,
            inset: 0,
            backgroundImage: `repeating-linear-gradient(135deg, ${rgba(color, 0.18 * a)} 0 6%, transparent 6% 14%)`,
            backgroundSize: "200% 200%",
          },
        },
      ];
    case "bokeh": {
      const spots = [
        [12, 70, 9],
        [28, 30, 6],
        [46, 80, 11],
        [63, 42, 7],
        [80, 72, 10],
        [90, 25, 5],
      ];
      return [
        {
          className: "fx-bg fx-bg-bokeh",
          style: {
            ...vars,
            inset: "-10% 0",
            filter: "blur(3px)",
            background: spots
              .map(([x, y, r], i) => `radial-gradient(circle at ${x}% ${y}%, ${rgba(color, (0.35 + (i % 3) * 0.1) * a)} 0 ${r * 0.6}%, transparent ${r}%)`)
              .join(", "),
          },
        },
      ];
    }
    case "grid":
      return [
        {
          className: "fx-bg fx-bg-grid",
          style: {
            ...vars,
            inset: 0,
            backgroundImage: `linear-gradient(${rgba(color, 0.22 * a)} 1px, transparent 1px), linear-gradient(90deg, ${rgba(color, 0.22 * a)} 1px, transparent 1px)`,
            backgroundSize: "6% 10.6%",
            maskImage: "radial-gradient(ellipse at center, black 40%, transparent 85%)",
          },
        },
      ];
    default:
      return [];
  }
}
