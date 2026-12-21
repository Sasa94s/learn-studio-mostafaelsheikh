/**
 * Behaviors: ready-made in, during and out animations, like Camtasia's behaviors. They reuse the
 * studio's animation styles (fade in, slide in, float, pulse) and add pop, fly and sway. A
 * behavior is computed, not baked into keyframes, so changing the scene length keeps it right.
 */
import type { BehaviorDuring, BehaviorIn, BehaviorOut, LayerBehavior, LayerFrame } from "@/types/motion";
import { backOut, ease } from "./easing";

export const BEHAVIOR_IN: { id: BehaviorIn; label: string }[] = [
  { id: "none", label: "None" },
  { id: "fade-in", label: "Fade in" },
  { id: "slide-in", label: "Slide in" },
  { id: "pop-in", label: "Pop in" },
  { id: "fly-in", label: "Fly in" },
];

export const BEHAVIOR_DURING: { id: BehaviorDuring; label: string }[] = [
  { id: "none", label: "None" },
  { id: "float", label: "Float" },
  { id: "pulse", label: "Pulse" },
  { id: "sway", label: "Sway" },
];

export const BEHAVIOR_OUT: { id: BehaviorOut; label: string }[] = [
  { id: "none", label: "None" },
  { id: "fade-out", label: "Fade out" },
  { id: "slide-out", label: "Slide out" },
  { id: "pop-out", label: "Pop out" },
  { id: "fly-out", label: "Fly out" },
];

export const DEFAULT_BEHAVIOR: LayerBehavior = { in: "fade-in", during: "none", out: "none", inMs: 600, outMs: 600 };

/** How far fly behaviors travel, in percent of the stage width. */
const FLY_PERCENT = 40;
/** How far slide behaviors travel, in percent of the stage height (same as stage-anim-slide-in). */
const SLIDE_PERCENT = 6;

/** Applies the behavior to a frame at time tMs of a clip durationMs long. */
export function applyBehavior(frame: LayerFrame, b: LayerBehavior | undefined, tMs: number, durationMs: number): LayerFrame {
  if (!b) return frame;
  const out = { ...frame };
  const t = tMs / 1000;
  const inP = b.inMs > 0 ? Math.min(1, Math.max(0, tMs / b.inMs)) : 1;
  const e = ease("brand", inP);
  switch (b.in) {
    case "fade-in":
      out.opacity *= ease("ease-out", inP);
      break;
    case "slide-in":
      out.y += (1 - e) * SLIDE_PERCENT;
      out.opacity *= ease("ease-out", inP);
      break;
    case "pop-in":
      out.scale *= Math.max(0, backOut(inP));
      out.opacity *= Math.min(1, inP * 2);
      break;
    case "fly-in":
      out.x += (1 - e) * FLY_PERCENT;
      break;
  }
  switch (b.during) {
    case "float":
      out.y += Math.sin((2 * Math.PI * t) / 5) * 1.2;
      break;
    case "pulse":
      out.scale *= 1 + 0.04 * ((1 - Math.cos((2 * Math.PI * t) / 2.4)) / 2);
      break;
    case "sway":
      out.rotate += 3 * Math.sin((2 * Math.PI * t) / 4);
      break;
  }
  const outP = b.outMs > 0 ? Math.min(1, Math.max(0, (durationMs - tMs) / b.outMs)) : 1;
  const q = 1 - ease("ease-in", 1 - outP);
  switch (b.out) {
    case "fade-out":
      out.opacity *= q;
      break;
    case "slide-out":
      out.y += (1 - q) * SLIDE_PERCENT;
      out.opacity *= q;
      break;
    case "pop-out":
      out.scale *= q;
      out.opacity *= q;
      break;
    case "fly-out":
      out.x -= (1 - q) * FLY_PERCENT;
      break;
  }
  return out;
}
