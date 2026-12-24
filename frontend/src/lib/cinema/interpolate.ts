/** Keyframe maths for the manifest: step, linear, CSS cubic-bezier and a damped spring solved exactly. */
import type { BezierPoints, Interpolation, KeyframeTrack, SpringParams, StyleCurve } from "@/types/cinema";
import { cubicBezier, ease } from "@/lib/motion/easing";
import { DEFAULT_SPRING, springBetween, springValue } from "@/lib/motion/spring";

export { DEFAULT_SPRING, springBetween, springValue };

export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

export function smoothstep(from: number, to: number, x: number): number {
  if (to <= from) return x < from ? 0 : 1;
  const p = clamp((x - from) / (to - from), 0, 1);
  return p * p * (3 - 2 * p);
}

const DEFAULT_BEZIER: BezierPoints = [0.42, 0, 0.58, 1];

/** The track's value at `timeMs` from the clip's start; it holds before the first and after the last point. */
export function sampleKeyframes(track: KeyframeTrack, timeMs: number, fallback = 0): number {
  const pts = track.points;
  if (!pts.length) return fallback;
  if (timeMs <= pts[0].timeMs) return pts[0].value;
  const last = pts[pts.length - 1];
  if (timeMs >= last.timeMs) return last.value;
  let i = 0;
  while (timeMs >= pts[i + 1].timeMs) i++;
  const a = pts[i];
  const b = pts[i + 1];
  const span = b.timeMs - a.timeMs;
  const how: Interpolation = a.interpolation ?? track.interpolation;
  if (how === "step") return a.value;
  const x = (timeMs - a.timeMs) / span;
  if (how === "linear") return lerp(a.value, b.value, x);
  if (how === "spring") return lerp(a.value, b.value, springBetween(timeMs - a.timeMs, span, a.spring));
  return lerp(a.value, b.value, cubicBezier(...(a.bezier ?? DEFAULT_BEZIER))(x));
}

/** Progress of a subtitle's move, `ms` after it began. A spring runs past 1 and settles. */
export function curveAt(curve: StyleCurve, ms: number, durationMs: number): number {
  if (ms <= 0) return 0;
  if (durationMs <= 0) return 1;
  if (curve === "spring") return springBetween(Math.min(ms, durationMs * 3), durationMs * 3, KINETIC_SPRING);
  return ease(curve, ms / durationMs);
}

/** Quick with one small overshoot, for words that pop. */
export const KINETIC_SPRING: SpringParams = { stiffness: 420, damping: 22, mass: 1 };
