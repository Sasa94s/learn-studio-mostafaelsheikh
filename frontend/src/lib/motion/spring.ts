/**
 * A damped spring solved exactly: the value at a time comes from the formula, not from stepping,
 * so it never drifts and any frame can be drawn on its own.
 */
import type { SpringParams } from "@/types/cinema";

export const DEFAULT_SPRING: SpringParams = { stiffness: 170, damping: 18, mass: 1 };

export const SPRING_LIMITS = { stiffness: { min: 1, max: 2000 }, damping: { min: 0.1, max: 200 }, mass: { min: 0.1, max: 20 } } as const;

const within = (v: unknown, r: { min: number; max: number }, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, v)) : fallback;

export function cleanSpring(raw: unknown): SpringParams | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Partial<SpringParams>;
  return {
    stiffness: within(o.stiffness, SPRING_LIMITS.stiffness, DEFAULT_SPRING.stiffness),
    damping: within(o.damping, SPRING_LIMITS.damping, DEFAULT_SPRING.damping),
    mass: within(o.mass, SPRING_LIMITS.mass, DEFAULT_SPRING.mass),
  };
}

/** From 0 at rest towards 1, `ms` after it was let go. It may pass 1 before it settles. */
export function springValue(ms: number, p: SpringParams = DEFAULT_SPRING): number {
  if (ms <= 0) return 0;
  const t = ms / 1000;
  const w0 = Math.sqrt(p.stiffness / p.mass);
  const zeta = p.damping / (2 * Math.sqrt(p.stiffness * p.mass));
  if (Math.abs(zeta - 1) < 1e-4) return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
  }
  const root = w0 * Math.sqrt(zeta * zeta - 1);
  const r1 = -zeta * w0 + root;
  const r2 = -zeta * w0 - root;
  return 1 + (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r1 - r2);
}

/**
 * The spring between two keys `spanMs` apart. What is left of it at the second key is spread
 * over the whole move, so the value lands exactly on that key.
 */
export function springBetween(ms: number, spanMs: number, p: SpringParams = DEFAULT_SPRING): number {
  if (ms <= 0) return 0;
  if (ms >= spanMs) return 1;
  return springValue(ms, p) + (1 - springValue(spanMs, p)) * (ms / spanMs);
}
