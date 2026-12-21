/** Easing curves for keyframes, behaviors, motion paths and the camera. Pure and deterministic. */
import type { MotionEasing } from "@/types/motion";

export const EASINGS: { id: MotionEasing; label: string }[] = [
  { id: "ease-in-out", label: "Ease in and out" },
  { id: "brand", label: "Brand (Role Lens curve)" },
  { id: "ease-out", label: "Ease out" },
  { id: "ease-in", label: "Ease in" },
  { id: "linear", label: "Linear" },
  { id: "hold", label: "Hold (jump at the next key)" },
];

const EASING_IDS = new Set(EASINGS.map((e) => e.id));

export function isEasing(v: unknown): v is MotionEasing {
  return typeof v === "string" && EASING_IDS.has(v as MotionEasing);
}

/** A CSS-style cubic-bezier(x1, y1, x2, y2), solved for y at progress x. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (s: number) => ((ax * s + bx) * s + cx) * s;
  const sampleY = (s: number) => ((ay * s + by) * s + cy) * s;
  const slopeX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    // Newton's method, then bisection if the slope is too flat.
    let s = x;
    for (let i = 0; i < 8; i++) {
      const err = sampleX(s) - x;
      if (Math.abs(err) < 1e-6) return sampleY(s);
      const d = slopeX(s);
      if (Math.abs(d) < 1e-6) break;
      s -= err / d;
    }
    let lo = 0;
    let hi = 1;
    s = x;
    for (let i = 0; i < 40; i++) {
      const v = sampleX(s);
      if (Math.abs(v - x) < 1e-6) break;
      if (v < x) lo = s;
      else hi = s;
      s = (lo + hi) / 2;
    }
    return sampleY(s);
  };
}

const CURVES: Record<Exclude<MotionEasing, "hold">, (x: number) => number> = {
  linear: (x) => x,
  "ease-in": cubicBezier(0.42, 0, 1, 1),
  "ease-out": cubicBezier(0, 0, 0.58, 1),
  "ease-in-out": cubicBezier(0.42, 0, 0.58, 1),
  // switchTransitionEasing of the drone domain, synced with roleLens.motion.ts.
  brand: cubicBezier(0.22, 1, 0.36, 1),
};

/** Eased progress for x in 0..1. "hold" stays at 0 until the next key. */
export function ease(easing: MotionEasing | undefined, x: number): number {
  const p = Math.min(1, Math.max(0, x));
  if (easing === "hold") return p >= 1 ? 1 : 0;
  return CURVES[easing ?? "ease-in-out"](p);
}

/** Overshoots a little before settling, for "pop" behaviors. */
export function backOut(x: number): number {
  const p = Math.min(1, Math.max(0, x));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
}
