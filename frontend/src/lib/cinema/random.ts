/**
 * Seeded randomness for drawing. Every value is a pure function of a seed and a position, so
 * a frame is the same however the playhead got there. Nothing here keeps state.
 */

/** A 32-bit seed from text such as a clip id (FNV-1a). */
export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The n-th random number of a seed, 0 up to 1. `n` may be any whole number. */
export function randomAt(seed: number, n: number): number {
  let h = (seed ^ Math.imul(n | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise along a line, -1 to 1 (gradient noise): continuous, with no visible steps. */
export function noise1(seed: number, x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const g0 = randomAt(seed, i) * 2 - 1;
  const g1 = randomAt(seed, i + 1) * 2 - 1;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return 2 * (g0 * f * (1 - u) + g1 * (f - 1) * u);
}

/** Two octaves of noise: a slow sway with a little life on top. */
export function drift(seed: number, x: number): number {
  return noise1(seed, x) * 0.75 + noise1(seed ^ 0x5bd1e995, x * 2.3) * 0.25;
}
