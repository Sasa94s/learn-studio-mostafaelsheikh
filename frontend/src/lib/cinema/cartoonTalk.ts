/**
 * The "Cartoon" way of speaking, in the manner of Egyptian 3D cartoons: the character strikes a
 * clear pose for each phrase, gets there in a few frames, holds it while the mouth flaps, and
 * says as much with its brows and half-shut eyes as with its hands.
 * The timings were measured on such a cartoon: see docs/Cinematic-Animation.md#the-cartoon-way-of-speaking.
 * Everything is a function of the time, the pose times and a seed.
 */
import type { MouthShape, SubtitleWord, TalkPose } from "@/types/cinema";
import { clamp, smoothstep } from "./interpolate";
import { drift, randomAt } from "./random";

/** A phrase gets a new pose no sooner than this, or sooner after a breath. */
const HOLD_MS = { min: 1000, afterPause: 600 };
const PAUSE_MS = 220;
/** After this long without a word the hands come down. */
const REST_AFTER_MS = 650;

/** Two poses are never closer than this, so a move is over before the next begins. */
const SETTLED_MS = 450;
const restAt = (lastPoseMs: number, endMs: number) => Math.max(endMs + 200, lastPoseMs + HOLD_MS.afterPause);

/** A pose for each phrase of timed words, and a rest after the last word before a long pause. */
export function posesFromWords(words: SubtitleWord[]): TalkPose[] {
  const out: TalkPose[] = [];
  let last = -Infinity;
  let end = -Infinity;
  for (const w of [...words].sort((a, b) => a.startMs - b.startMs)) {
    const pause = w.startMs - end;
    if (pause > REST_AFTER_MS && out.length && w.startMs - restAt(last, end) >= SETTLED_MS) out.push({ timeMs: restAt(last, end), rest: true });
    if (pause > REST_AFTER_MS || w.startMs - last >= (pause > PAUSE_MS ? HOLD_MS.afterPause : HOLD_MS.min)) {
      out.push({ timeMs: w.startMs, rest: false });
      last = w.startMs;
    }
    end = Math.max(end, w.endMs);
  }
  if (out.length) out.push({ timeMs: restAt(last, end), rest: true });
  return out;
}

const SLOT_MS = 1400;
/** With no words, a pose about every 1.4 s. One that starts in silence is a rest. */
export function posesBySeed(seed: number, fromMs: number, toMs: number): TalkPose[] {
  const out: TalkPose[] = [];
  for (let n = 0; fromMs + n * SLOT_MS < toMs; n++) out.push({ timeMs: Math.round(fromMs + (n + randomAt(seed ^ 0x51, n) * 0.4) * SLOT_MS), rest: false });
  return out;
}

/** raise, forward, out, foreDown, foreForward, foreOut (see rigPose), then palm turn and wrist bend. */
type Arm = readonly [number, number, number, number, number, number, number, number];
const ARM = ["raise", "forward", "out", "foreDown", "foreForward", "foreOut"] as const;

const HANG: Arm = [0.3, 0.08, 0.27, 0.72, 0.62, -0.22, 0, 0];
const BELLY: Arm = [0.4, 0.05, 0.38, 0.12, 0.62, -0.62, -0.2, 0];

interface Gesture {
  /** The hand that speaks; `other` is the hand that rests or joins it. */
  hand: Arm;
  other: Arm;
  /** Curl of the index finger, then of the others. */
  fingers?: readonly [number, number];
  /** Nod (+ is down), turn toward the speaking hand, tilt. */
  head: readonly [number, number, number];
  lean: number;
  /** Brows: up, and down. One brow up is a doubt. */
  brows: { up?: number; down?: number; doubt?: number };
}

const GESTURES: readonly Gesture[] = [
  // Both palms open: "that is how it is".
  { hand: [0.5, 0.2, 0.42, 0.12, 0.62, 0.62, 1.1, 0], other: [0.5, 0.2, 0.42, 0.12, 0.62, 0.62, 1.1, 0], head: [-0.08, 0.12, 0.18], lean: -0.03, brows: { up: 0.7 } },
  // A finger at you.
  { hand: [0.55, 0.32, 0.36, -0.5, 0.72, -0.05, -0.1, 0], other: BELLY, fingers: [0, 0.95], head: [0.17, -0.1, -0.1], lean: 0.09, brows: { down: 0.75 } },
  // One palm to the side: "and that one".
  { hand: [0.5, 0.2, 0.34, -0.22, 0.62, 0.56, 1.1, 0], other: BELLY, head: [0, 0.38, -0.13], lean: 0, brows: { doubt: 0.9 } },
  // Both hands up by the head: "oh no".
  { hand: [1.05, 0.3, 0.72, -0.9, 0.3, 0.12, 0.4, 0.2], other: [1.05, 0.3, 0.72, -0.9, 0.3, 0.12, 0.4, 0.2], head: [-0.22, -0.08, 0.12], lean: -0.07, brows: { up: 1 } },
  // A hand on the chest: "me?".
  { hand: [0.5, 0.2, 0.36, -0.22, 0.5, -0.8, -0.2, 0], other: HANG, head: [-0.08, -0.26, 0.2], lean: -0.03, brows: { up: 0.4, doubt: 0.5 } },
  // A flat palm forward and down: "wait, listen".
  { hand: [0.6, 0.42, 0.34, -0.12, 0.92, 0.1, -0.9, 0.35], other: BELLY, head: [0.15, 0.1, 0.09], lean: 0.08, brows: { down: 0.45, doubt: 0.3 } },
  // One hand counts it out near the shoulder, palm up.
  { hand: [0.65, 0.26, 0.46, -0.42, 0.6, 0.42, 0.8, 0.1], other: HANG, head: [-0.04, 0.26, 0.18], lean: 0.02, brows: { up: 0.55 } },
];
const REST: Gesture = { hand: HANG, other: HANG, head: [0.02, 0, 0], lean: 0, brows: {} };

/** Which gesture pose `n` is: all of them in turn, in an order of the seed, so none follows itself. */
export const gestureIndex = (seed: number, n: number) => (((seed >>> 0) % GESTURES.length) + n * (1 + ((seed >>> 5) % (GESTURES.length - 1)))) % GESTURES.length;

type Channels = Record<string, number>;

function poseChannels(seed: number, n: number, rest: boolean): Channels {
  const g = rest || n < 0 ? REST : GESTURES[gestureIndex(seed, n)];
  const right = randomAt(seed ^ 0x6d, n) < 0.6;
  const toward = right ? -1 : 1;
  const vary = (k: number) => (randomAt(seed ^ 0x2b, n * 4 + k) * 2 - 1) * (g === REST ? 0 : 1);
  const out: Channels = {
    "head.pitch": g.head[0] + vary(0) * 0.03,
    "head.yaw": toward * g.head[1] + vary(1) * 0.08,
    "head.roll": toward * g.head[2] + vary(2) * 0.04,
    "body.lean": g.lean,
    "body.side": toward * -g.head[1] * 0.12 + vary(3) * 0.03,
    "body.twist": toward * g.head[1] * 0.3,
    "brow.up": g.brows.up ?? 0,
    "brow.down": g.brows.down ?? 0,
    [`brow.doubt${right ? "Right" : "Left"}`]: g.brows.doubt ?? 0,
  };
  for (const [side, arm, speaks] of [[right ? "R" : "L", g.hand, true], [right ? "L" : "R", g.other, g.hand === g.other]] as const) {
    ARM.forEach((name, i) => (out[`arm.${side}.${name}`] = arm[i]));
    out[`hand.${side}.roll`] = arm[6];
    out[`hand.${side}.pitch`] = arm[7];
    const [index, others] = speaks && g.fingers ? g.fingers : [0.15, 0.22];
    for (const f of ["thumb", "index", "middle", "ring", "pinky"]) out[`hand.${side}.${f}.curl`] = f === "index" ? index : f === "thumb" ? others * 0.6 : others;
  }
  return out;
}

/** The whole move takes 360 ms and starts a little before the word: back a touch, over in 4 frames, a touch too far, still. */
const MOVE_MS = 360;
const LEAD_MS = 120;
export function snap(p: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  if (p < 0.25) return -0.06 * smoothstep(0, 0.25, p);
  if (p < 0.7) return -0.06 + 1.13 * smoothstep(0.25, 0.7, p);
  return 1.07 - 0.07 * smoothstep(0.7, 1, p);
}
/** The head goes first and the body last. */
const DELAY_MS = (name: string) => (name.startsWith("head.") || name.startsWith("brow.") ? -40 : name.startsWith("body.") ? 50 : 0);

function lastPose(poses: TalkPose[], t: number): number {
  let lo = 0;
  let hi = poses.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (poses[m].timeMs <= t) lo = m + 1;
    else hi = m;
  }
  return lo - 1;
}

const LID = 0.3;
const BLINK_MS = 280;

/**
 * Head, body, arms, hands, brows and eyelids at `t`. `loudAt` is how loud the voice is around a
 * time, and `live` how much the character moves (0.6 is the full pose).
 */
export function cartoonActing(poses: TalkPose[], seed: number, t: number, live: number, loudAt: (t: number) => number, quiet: number): Channels {
  // A move begins before its word and must be over before the next one begins, so two poses are enough.
  const n = lastPose(poses, t + LEAD_MS + 40);
  const since = n < 0 ? 0 : t - (poses[n].timeMs - LEAD_MS);
  const rests = (i: number) => i < 0 || poses[i].rest || loudAt(poses[i].timeMs + 250) < quiet;
  const from = poseChannels(seed, n - 1, rests(n - 1));
  const to = poseChannels(seed, n, rests(n));
  const share = clamp(live / 0.6, 0, 1);
  const more = live / 0.6;
  const still = poseChannels(seed, -1, true);
  const out: Channels = {};
  const brow: Channels = {};
  for (const name of new Set([...Object.keys(from), ...Object.keys(to)])) {
    const a = from[name] ?? 0;
    const b = to[name] ?? 0;
    const v = n < 0 ? a : a + (b - a) * snap((since - DELAY_MS(name)) / MOVE_MS);
    if (name.startsWith("brow.")) brow[name] = clamp(v, 0, 1) * share;
    else if (name.startsWith("hand.") && name.endsWith("curl")) out[name] = clamp(v, 0, 1);
    else if (name.startsWith("arm.") || name.startsWith("hand.")) {
      const s = still[name] ?? 0;
      out[name] = s + (v - s) * share;
    } else out[name] = v * more;
  }
  // A held pose is never frozen: it keeps drifting a little.
  const breathe = (name: string, salt: number, period: number, size: number) => (out[name] += drift(seed ^ salt, t / period) * size * more);
  breathe("head.pitch", 0xa1, 700, 0.025);
  breathe("head.yaw", 0xb2, 900, 0.035);
  breathe("head.roll", 0xc3, 1100, 0.025);
  breathe("body.side", 0xd4, 1700, 0.015);
  for (const [side, salt] of [["L", 0x1f], ["R", 0x2e]] as const) {
    breathe(`arm.${side}.foreDown`, salt, 650, 0.05);
    breathe(`arm.${side}.foreOut`, salt << 4, 800, 0.05);
  }
  const face = (name: string, v: number) => v > 0 && (out[`face.${name}`] = clamp((out[`face.${name}`] ?? 0) + v, 0, 1));
  const [up, down] = [brow["brow.up"] ?? 0, brow["brow.down"] ?? 0];
  face("browInnerUp", up * 0.7);
  for (const side of ["Left", "Right"]) {
    const doubt = brow[`brow.doubt${side}`] ?? 0;
    const other = brow[`brow.doubt${side === "Left" ? "Right" : "Left"}`] ?? 0;
    face(`browOuterUp${side}`, up * 0.7 + doubt);
    face(`browDown${side}`, down + other * 0.6);
    // Heavy lids, that open wide with the brows and shut for a moment when the head turns.
    const turns = n >= 0 && randomAt(seed ^ 0x4c, n) < 0.55;
    const shut = turns ? smoothstep(0, 80, since) * (1 - smoothstep(BLINK_MS - 100, BLINK_MS, since)) : 0;
    face(`eyeBlink${side}`, Math.max(shut, LID * share * (1 - up)));
    face(`eyeWide${side}`, up * 0.35 * (1 - shut));
  }
  return out;
}

/** Few, big mouth shapes: open, round or shut, with the upper teeth showing. Consonants nearly shut it. */
export const CARTOON_SHAPES: Record<MouthShape, Record<string, number>> = {
  rest: {},
  A: { jawOpen: 0.78, mouthLowerDownBoth: 0.4, mouthUpperUpBoth: 0.35 },
  E: { jawOpen: 0.5, mouthStretchBoth: 0.3, mouthLowerDownBoth: 0.35, mouthUpperUpBoth: 0.35 },
  I: { jawOpen: 0.3, mouthStretchBoth: 0.5, mouthLowerDownBoth: 0.3, mouthUpperUpBoth: 0.35 },
  O: { jawOpen: 0.6, mouthFunnel: 0.8, mouthPucker: 0.3 },
  U: { jawOpen: 0.28, mouthPucker: 0.85, mouthFunnel: 0.45 },
  MBP: { mouthClose: 1, mouthPressBoth: 0.45 },
  FV: { jawOpen: 0.06, mouthRollLower: 0.5, mouthUpperUpBoth: 0.3 },
  L: { jawOpen: 0.12, mouthUpperUpBoth: 0.15 },
  TH: { jawOpen: 0.12, tongueOut: 0.2, mouthUpperUpBoth: 0.15 },
  WQ: { jawOpen: 0.14, mouthPucker: 0.55, mouthFunnel: 0.25 },
  CH: { jawOpen: 0.1, mouthFunnel: 0.25, mouthUpperUpBoth: 0.2 },
};
