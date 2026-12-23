/** Keyframe tracks: sorted keys per property, sampled at any time with the key's easing. */
import type { Keyframe } from "@/types/motion";
import { easeKey } from "./easing";

/** Keys closer than this (one frame at 60 fps) are the same key. */
export const KEY_EPSILON_MS = 16;

export function sortKeys<T extends { tMs: number }>(keys: T[]): T[] {
  return [...keys].sort((a, b) => a.tMs - b.tMs);
}

/** The track's value at time tMs; before the first key and after the last the value holds. */
export function sampleTrack(keys: Keyframe[] | undefined, tMs: number, fallback: number): number {
  if (!keys || keys.length === 0) return fallback;
  if (tMs <= keys[0].tMs) return keys[0].value;
  const last = keys[keys.length - 1];
  if (tMs >= last.tMs) return last.value;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (tMs >= a.tMs && tMs < b.tMs) {
      const span = b.tMs - a.tMs;
      const p = span <= 0 ? 1 : easeKey(a, tMs - a.tMs, span);
      return a.value + (b.value - a.value) * p;
    }
  }
  return last.value;
}

/** Adds a key at its time, or replaces the key already there. */
export function upsertKey(keys: Keyframe[] | undefined, key: Keyframe): Keyframe[] {
  const rest = (keys ?? []).filter((k) => Math.abs(k.tMs - key.tMs) >= KEY_EPSILON_MS);
  return sortKeys([...rest, key]);
}

export function removeKeyAt(keys: Keyframe[] | undefined, tMs: number): Keyframe[] {
  return (keys ?? []).filter((k) => Math.abs(k.tMs - tMs) >= KEY_EPSILON_MS);
}

/**
 * Splits a track at tMs for a clip split: the left half keeps the keys before the cut, the
 * right half the keys after it, moved to its own start, and both get a key at the cut so the
 * motion looks the same as before the split.
 */
export function splitTrack(keys: Keyframe[] | undefined, tMs: number, fallback: number): [Keyframe[], Keyframe[]] {
  if (!keys || keys.length === 0) return [[], []];
  const at = sampleTrack(keys, tMs, fallback);
  const prev = [...keys].reverse().find((k) => k.tMs <= tMs);
  const { easing, bezier, spring } = prev ?? {};
  const how = { ...(easing ? { easing } : {}), ...(bezier ? { bezier } : {}), ...(spring ? { spring } : {}) };
  const left = keys.filter((k) => k.tMs < tMs - KEY_EPSILON_MS / 2);
  const right = keys.filter((k) => k.tMs > tMs + KEY_EPSILON_MS / 2).map((k) => ({ ...k, tMs: k.tMs - tMs }));
  const cut = (t: number): Keyframe => ({ tMs: t, value: at, ...how });
  return [[...left, cut(tMs)], [cut(0), ...right]];
}
