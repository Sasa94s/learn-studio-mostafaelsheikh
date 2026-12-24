/** When an acting style strikes a pose, which gesture it is, and how the move to it goes. */
import type { SubtitleWord, TalkPose } from "@/types/cinema";
import { smoothstep } from "./interpolate";
import { randomAt } from "./random";

export interface PoseTiming {
  /** A phrase gets a new pose no sooner than this, or sooner after a breath. */
  holdMs: number;
  afterPauseMs: number;
  /** With no words, a pose about this often. */
  slotMs: number;
  /** How long the whole move takes, and how much later the arms, and then the second hand, start. */
  moveMs: number;
  trailMs?: number;
  staggerMs?: number;
}

const PAUSE_MS = 220;
/** After this long without a word the hands come down. */
const REST_AFTER_MS = 650;

/** Two poses are never closer than this, so a move is over before the next begins. */
export const settledTime = (how: PoseTiming) => how.moveMs + (how.trailMs ?? 0) + (how.staggerMs ?? 0) + 90;

/** A gesture is held this long after its last word: hands that drop at once start a move that the cut to the next speaker breaks off. */
const REST_HOLD_MS = 450;

/** A pose for each phrase of timed words, and a rest after the last word before a long pause. */
export function wordPoses(words: SubtitleWord[], how: PoseTiming): TalkPose[] {
  const { holdMs, afterPauseMs } = how;
  const settled = settledTime(how);
  const restAt = () => Math.max(end + REST_HOLD_MS, last + afterPauseMs);
  const out: TalkPose[] = [];
  let last = -Infinity;
  let end = -Infinity;
  for (const w of [...words].sort((a, b) => a.startMs - b.startMs)) {
    const pause = w.startMs - end;
    if (pause > REST_AFTER_MS && out.length && w.startMs - restAt() >= settled) out.push({ timeMs: restAt(), rest: true });
    if (w.startMs - last >= (pause > PAUSE_MS ? afterPauseMs : holdMs) || (pause > REST_AFTER_MS && w.startMs - last >= settled)) {
      out.push({ timeMs: w.startMs, rest: false });
      last = w.startMs;
    }
    end = Math.max(end, w.endMs);
  }
  if (out.length) out.push({ timeMs: restAt(), rest: true });
  return out;
}

/** With no words, a pose every slot or so. One that starts in silence is a rest. */
export function seedPoses(seed: number, fromMs: number, toMs: number, { slotMs }: PoseTiming): TalkPose[] {
  const out: TalkPose[] = [];
  for (let n = 0; fromMs + n * slotMs < toMs; n++) out.push({ timeMs: Math.round(fromMs + (n + randomAt(seed ^ 0x51, n) * 0.4) * slotMs), rest: false });
  return out;
}

const sharesNothing = (a: number, b: number): boolean => (b === 0 ? a === 1 : sharesNothing(b, a % b));

/** Which of `count` gestures pose `n` is: all of them in turn, in an order of the seed, so none follows itself. */
export function gestureIndex(seed: number, n: number, count: number): number {
  const steps = Array.from({ length: count - 1 }, (_, i) => i + 1).filter((k) => sharesNothing(count, k));
  return (((seed >>> 0) % count) + n * steps[(seed >>> 5) % steps.length]) % count;
}

/** A move to a pose, 0 to 1: back a touch, over in under half its time, a touch too far, still. */
export function snap(p: number, spring = 1): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  if (p < 0.25) return -0.06 * spring * smoothstep(0, 0.25, p);
  if (p < 0.7) return -0.06 * spring + (1 + 0.13 * spring) * smoothstep(0.25, 0.7, p);
  return 1 + 0.07 * spring * (1 - smoothstep(0.7, 1, p));
}

/** The last pose that began by `t`, or -1. */
export function lastPose(poses: TalkPose[], t: number): number {
  let lo = 0;
  let hi = poses.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (poses[m].timeMs <= t) lo = m + 1;
    else hi = m;
  }
  return lo - 1;
}
