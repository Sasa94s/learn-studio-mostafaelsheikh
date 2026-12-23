/**
 * Acting while speaking, in the styles of talkPresets.ts. As cartoons do, the character strikes a
 * pose for each phrase, gets there in a few frames, holds it, and says as much with its face as
 * with its hands. The timings were measured on cartoons and films: see
 * docs/Cinematic-Animation.md#acting-styles. Everything is a function of the time, the pose times
 * and a seed.
 */
import type { MouthShape, SubtitleWord, TalkPose, TalkStyle } from "@/types/cinema";
import { armChannels, handValues, mixHands, type HandPose, type HandValues } from "./arms";
import { clamp, smoothstep } from "./interpolate";
import { drift, randomAt } from "./random";
import { TALK_PRESETS, type Face, type Gesture, type HandMove, type TalkPreset } from "./talkPresets";

export { TALK_PRESETS, TALK_STYLES, type TalkGroup, type TalkPreset } from "./talkPresets";

const moveTime = (how: TalkPreset) => how.moveMs + (how.trailMs ?? 0) + (how.staggerMs ?? 0);
const PAUSE_MS = 220;
/** After this long without a word the hands come down. */
const REST_AFTER_MS = 650;

/** Two poses are never closer than this, so a move is over before the next begins. */
export const settledMs = (style: TalkStyle) => moveTime(TALK_PRESETS[style]) + 90;

/** A pose for each phrase of timed words, and a rest after the last word before a long pause. */
export function posesFromWords(words: SubtitleWord[], style: TalkStyle): TalkPose[] {
  const { holdMs, afterPauseMs } = TALK_PRESETS[style];
  const settled = settledMs(style);
  const restAt = () => Math.max(end + 200, last + afterPauseMs);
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
export function posesBySeed(seed: number, fromMs: number, toMs: number, style: TalkStyle): TalkPose[] {
  const slot = TALK_PRESETS[style].slotMs;
  const out: TalkPose[] = [];
  for (let n = 0; fromMs + n * slot < toMs; n++) out.push({ timeMs: Math.round(fromMs + (n + randomAt(seed ^ 0x51, n) * 0.4) * slot), rest: false });
  return out;
}

const sharesNothing = (a: number, b: number): boolean => (b === 0 ? a === 1 : sharesNothing(b, a % b));

/** Which of `count` gestures pose `n` is: all of them in turn, in an order of the seed, so none follows itself. */
export function gestureIndex(seed: number, n: number, count: number): number {
  const steps = Array.from({ length: count - 1 }, (_, i) => i + 1).filter((k) => sharesNothing(count, k));
  return (((seed >>> 0) % count) + n * steps[(seed >>> 5) % steps.length]) % count;
}

type Channels = Record<string, number>;

function gestureAt(how: TalkPreset, seed: number, n: number, rest: boolean): Gesture {
  if (rest || n < 0) return { hand: how.rest[0], head: [0.02, 0, 0] };
  const count = how.gestures.length;
  return how.gestures[how.inOrder ? n % count : gestureIndex(seed, n, count)];
}

const BOTH: [keyof Face, string][] = [
  ["outerBrows", "browOuterUp"], ["frown", "browDown"], ["wide", "eyeWide"], ["squint", "eyeSquint"], ["lids", "eyeBlink"], ["smile", "mouthSmile"], ["sad", "mouthFrown"], ["teeth", "mouthUpperUp"],
  ["lowerTeeth", "mouthLowerDown"], ["stretch", "mouthStretch"], ["press", "mouthPress"], ["sneer", "noseSneer"], ["cheeks", "cheekSquint"],
];
const ONE: [keyof Face, string][] = [["oneBrow", "browOuterUp"], ["smirk", "mouthSmile"]];
const WHOLE: [keyof Face, string][] = [["innerBrows", "browInnerUp"], ["pout", "mouthPucker"], ["puff", "cheekPuff"], ["jaw", "jawOpen"]];

/** A face as blend shapes. `right` is the side of the hand that speaks. */
function faceChannels(face: Face, right: boolean): Channels {
  const out: Channels = {};
  const put = (name: string, v: unknown) => typeof v === "number" && v > 0 && (out[`face.${name}`] = clamp((out[`face.${name}`] ?? 0) + v, 0, 1));
  const [near, far] = right ? ["Right", "Left"] : ["Left", "Right"];
  for (const [k, name] of BOTH) for (const side of ["Left", "Right"]) put(name + side, face[k]);
  for (const [k, name] of ONE) put(name + near, face[k]);
  for (const [k, name] of WHOLE) put(name, face[k]);
  put(`browDown${far}`, face.oneFrown);
  return out;
}

/** Where the eyes look, -1 to 1, toward the character's own left and up. */
type Look = { "look.side": number; "look.up": number };

interface Pose {
  body: Channels & Look;
  face: Channels;
  hands: Record<"L" | "R", HandValues>;
}

function heldMove(hand: HandValues, move: HandMove, second: boolean, seed: number, t: number, share: number): HandValues {
  const out = { ...hand };
  const size = move.size * share;
  const turn = (2 * Math.PI * t) / move.ms;
  // The other hand goes the opposite way where two hands would: rolling, weighing and pushing.
  const wave = Math.sin(turn + (second && (move.kind === "circle" || move.kind === "push") ? Math.PI : 0));
  if (move.kind === "chop") out.up -= Math.abs(Math.sin(turn / 2)) * size;
  else if (move.kind === "pump") out.up += (second ? -wave : wave) * size;
  else if (move.kind === "shake") out.out += wave * size;
  else if (move.kind === "push") out.front += wave * size;
  else if (move.kind === "wag") out.tilt += wave * size;
  else if (move.kind === "flap") out.bend += wave * size;
  else if (move.kind === "circle") {
    out.up += wave * size;
    out.front += Math.cos(turn + (second ? Math.PI : 0)) * size;
  } else {
    out.out += drift(seed ^ 0x3a, t / move.ms) * size;
    out.up += drift(seed ^ 0x5c, t / move.ms) * size;
  }
  return out;
}

/** The pose number `n` as it is at `t`, `since` its move began. */
function poseAt(how: TalkPreset, seed: number, n: number, rest: boolean, t: number, since: number): Pose {
  const g = gestureAt(how, seed, n, rest);
  const resting = rest || n < 0;
  const right = randomAt(seed ^ 0x6d, n) < (how.right ?? 0.6);
  const toward = right ? -1 : 1;
  const vary = (k: number) => (randomAt(seed ^ 0x2b, n * 4 + k) * 2 - 1) * (resting ? 0 : 1);
  const other: HandPose = g.other === "same" ? g.hand : (g.other ?? how.rest[1]);
  const share = g.move ? smoothstep(how.moveMs * 0.6, how.moveMs * 1.2, since) : 0;
  const [speaks, helps] = [g.hand, other].map((p, i) => {
    const hand = handValues(p);
    return g.move && (i === 0 || g.other) ? heldMove(hand, g.move, i === 1, seed ^ i, t, share) : hand;
  });
  const face = resting ? how.face : { ...how.face, ...g.face };
  const yaw = toward * g.head[1] + vary(1) * 0.05;
  return {
    body: {
      "head.pitch": g.head[0] + vary(0) * 0.03,
      "head.yaw": yaw,
      "head.roll": toward * g.head[2] + vary(2) * 0.03,
      "body.lean": g.lean ?? 0,
      "body.side": toward * -g.head[1] * 0.12 + vary(3) * 0.02,
      "body.twist": toward * g.head[1] * 0.3,
      // With nothing else to look at, the eyes stay on the viewer when the head turns.
      "look.side": face.look ? toward * face.look[0] : clamp(-yaw * 1.1, -0.8, 0.8),
      "look.up": face.look ? face.look[1] : 0,
    },
    face: faceChannels(face, right),
    hands: right ? { R: speaks, L: helps } : { L: speaks, R: helps },
  };
}

/** A move to a pose, 0 to 1: back a touch, over in under half its time, a touch too far, still. */
export function snap(p: number, spring = 1): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  if (p < 0.25) return -0.06 * spring * smoothstep(0, 0.25, p);
  if (p < 0.7) return -0.06 * spring + (1 + 0.13 * spring) * smoothstep(0.25, 0.7, p);
  return 1 + 0.07 * spring * (1 - smoothstep(0.7, 1, p));
}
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

/** How shut one blink is: down in a quarter of its time, a hold when it is long, and up again. */
const blink = (since: number, ms: number) => (since <= 0 || since >= ms ? 0 : smoothstep(0, Math.min(90, ms * 0.35), since) * (1 - smoothstep(ms - Math.min(160, ms * 0.5), ms, since)));

function blinksAt({ everyMs, shutMs, twice }: TalkPreset["blink"], seed: number, t: number): number {
  if (!everyMs) return 0;
  const n = Math.floor(t / everyMs);
  const since = t - (n + 0.25 + randomAt(seed ^ 0x71, n) * 0.4) * everyMs;
  return Math.max(blink(since, shutMs), twice ? blink(since - shutMs - 70, shutMs) : 0);
}

/**
 * Head, body, arms, hands and face at `t`. `loudAt` is how loud the voice is around a time, and
 * `live` how much the character moves (0.6 is the full pose). `look.*` is where the eyes go.
 */
export function cartoonActing(poses: TalkPose[], seed: number, t: number, live: number, loudAt: (t: number) => number, quiet: number, style: TalkStyle = "cartoon"): Channels {
  const how = TALK_PRESETS[style];
  // It starts a little before the word.
  const lead = how.moveMs / 3;
  // A move begins before its word and must be over before the next one begins, so two poses are enough.
  const n = lastPose(poses, t + lead + 40);
  const sinceOf = (i: number) => (i < 0 ? 0 : t - (poses[i].timeMs - lead));
  const since = sinceOf(n);
  const rests = (i: number) => i < 0 || poses[i].rest || loudAt(poses[i].timeMs + 250) < quiet;
  const from = poseAt(how, seed, n - 1, rests(n - 1), t, sinceOf(n - 1));
  const to = poseAt(how, seed, n, rests(n), t, since);
  const moveMs = how.moveMs * (gestureAt(how, seed, n, rests(n)).time ?? 1);
  const at = (delayMs: number) => (n < 0 ? 1 : (since - delayMs) / moveMs);
  const share = clamp(live / 0.6, 0, 1);
  const more = live / 0.6;
  const out: Channels = {};

  // The head goes first and the body last.
  for (const [name, a] of Object.entries(from.body)) out[name] = (a + (to.body[name] - a) * snap(at(name.startsWith("body.") ? 50 : -40), how.spring)) * (name.startsWith("look.") ? share : more);
  const face = smoothstep(0.1, 0.75, at(-40));
  for (const name of new Set([...Object.keys(from.face), ...Object.keys(to.face)])) out[name] = ((from.face[name] ?? 0) * (1 - face) + (to.face[name] ?? 0) * face) * share;

  // A held pose is never frozen: it keeps drifting a little.
  const breathe = (salt: number, period: number, size: number) => drift(seed ^ salt, t / period) * size * more * how.drift;
  out["head.pitch"] += breathe(0xa1, 700, 0.025);
  out["head.yaw"] += breathe(0xb2, 900, 0.035);
  out["head.roll"] += breathe(0xc3, 1100, 0.025);
  out["body.side"] += breathe(0xd4, 1700, 0.015);
  if (how.rock) {
    const beat = Math.sin((2 * Math.PI * t) / how.rock.ms) * how.rock.size * more;
    out["body.side"] += beat;
    out["head.roll"] += beat * 0.8;
  }
  const speaksRight = n >= 0 && randomAt(seed ^ 0x6d, n) < (how.right ?? 0.6);
  for (const [side, salt] of [["L", 0x1f], ["R", 0x2e]] as const) {
    const second = (side === "R") !== speaksRight;
    const p = at((how.trailMs ?? 0) + (second ? (how.staggerMs ?? 0) : 0));
    const hand = mixHands(from.hands[side], to.hands[side], snap(p, how.spring));
    // A hand that has far to go bows on the way, and one that stays does not.
    const far = Math.hypot(to.hands[side].out - from.hands[side].out, to.hands[side].up - from.hands[side].up, to.hands[side].front - from.hands[side].front);
    const bow = Math.sin(Math.PI * smoothstep(0.1, 0.9, p)) * Math.min(1, far);
    const still = handValues(how.rest[second ? 1 : 0]);
    const place = mixHands(still, hand, share);
    place.out += bow * how.arc[0] * share + breathe(salt, 800, 0.02);
    place.up += bow * how.arc[1] * share + breathe(salt << 4, 650, 0.025);
    place.front += bow * how.arc[2] * share;
    Object.assign(out, armChannels(side, place));
  }

  const { onPose = 0, onPoseMs = 0 } = how.blink;
  const turns = n >= 0 && !rests(n) && randomAt(seed ^ 0x4c, n) < onPose;
  const shut = Math.max(blinksAt(how.blink, seed, t), turns ? blink(since, onPoseMs) : 0);
  for (const side of ["Left", "Right"]) {
    out[`face.eyeBlink${side}`] = Math.max(out[`face.eyeBlink${side}`] ?? 0, shut);
    if (out[`face.eyeWide${side}`]) out[`face.eyeWide${side}`] *= 1 - shut;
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

/** The jaw alone, for a puppet: as far as each shape opens it, and a little more. */
export const JAW_SHAPES = Object.fromEntries(Object.entries(CARTOON_SHAPES).map(([shape, v]) => [shape, v.jawOpen ? { jawOpen: v.jawOpen * 1.1 } : {}])) as Record<MouthShape, Record<string, number>>;
