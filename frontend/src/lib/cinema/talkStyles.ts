/**
 * Acting while speaking, in the styles of talkPresets.ts. As cartoons do, the character strikes a
 * pose for each phrase, gets there in a few frames, holds it, and says as much with its face as
 * with its hands. The timings were measured on cartoons and films: see
 * docs/Cinematic-Animation.md#acting-styles. Everything is a function of the time, the pose times
 * and a seed.
 */
import type { MouthShape, SubtitleWord, TalkPose, TalkStyle } from "@/types/cinema";
import { armChannels, handValues, mixHands, type HandPose, type HandValues } from "./arms";
import { clearHands, clearOfBody } from "./clearance";
import { MOUTH_SHAPES, isContact } from "./lips";
import { clamp, smoothstep } from "./interpolate";
import { drift, randomAt } from "./random";
import { TALK_PRESETS, type Face, type Gesture, type HandMove, type TalkPreset } from "./talkPresets";
import { SHARED_PRESETS } from "./talkShared";
import { gestureIndex, lastPose, seedPoses, settledTime, snap, wordPoses } from "./talkTiming";

export { gestureIndex, snap } from "./talkTiming";
export { TALK_PRESETS, TALK_STYLES, type TalkGroup, type TalkPreset } from "./talkPresets";

/** The preset a style plays: its own hands and face, or the version before them, where the styles share their gestures. */
export const talkPreset = (style: TalkStyle, shared?: boolean) => (shared ? SHARED_PRESETS : TALK_PRESETS)[style];
export const settledMs = (style: TalkStyle, shared?: boolean) => settledTime(talkPreset(style, shared));
export const posesFromWords = (words: SubtitleWord[], style: TalkStyle, shared?: boolean) => wordPoses(words, talkPreset(style, shared));
export const posesBySeed = (seed: number, fromMs: number, toMs: number, style: TalkStyle, shared?: boolean) => seedPoses(seed, fromMs, toMs, talkPreset(style, shared));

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
function poseAt(how: TalkPreset, seed: number, n: number, rest: boolean, right: boolean, t: number, since: number): Pose {
  const g = gestureAt(how, seed, n, rest);
  const resting = rest || n < 0;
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

/** How shut one blink is: down in a quarter of its time, a hold when it is long, and up again. */
const blink = (since: number, ms: number) => (since <= 0 || since >= ms ? 0 : smoothstep(0, Math.min(90, ms * 0.35), since) * (1 - smoothstep(ms - Math.min(160, ms * 0.5), ms, since)));

function blinksAt({ everyMs, shutMs, twice }: TalkPreset["blink"], seed: number, t: number): number {
  if (!everyMs) return 0;
  const n = Math.floor(t / everyMs);
  const since = t - (n + 0.25 + randomAt(seed ^ 0x71, n) * 0.4) * everyMs;
  return Math.max(blink(since, shutMs), twice ? blink(since - shutMs - 70, shutMs) : 0);
}

/** The head, body and face at `t`, and the two poses they are between. With `soft`, the head and body take all the time there is before the next pose. */
function headAndBody(how: TalkPreset, poses: TalkPose[], seed: number, t: number, live: number, loudAt: (t: number) => number, quiet: number, soft = false) {
  // It starts a little before the word.
  const lead = how.moveMs / 3;
  // A move begins before its word and must be over before the next one begins, so two poses are enough.
  const n = lastPose(poses, t + lead + 40);
  const sinceOf = (i: number) => (i < 0 ? 0 : t - (poses[i].timeMs - lead));
  const since = sinceOf(n);
  const rests = (i: number) => i < 0 || poses[i].rest || loudAt(poses[i].timeMs + 250) < quiet;
  // Which hand leads. At rest it is still the hand of the pose before, so folded hands do not trade places.
  const leads = (i: number): boolean => {
    while (i > 0 && rests(i)) i--;
    return (i >= 0 || how.right === 1) && randomAt(seed ^ 0x6d, i) < (how.right ?? 0.6);
  };
  const [ledRight, leadsRight] = [leads(n - 1), leads(n)];
  const from = poseAt(how, seed, n - 1, rests(n - 1), ledRight, t, sinceOf(n - 1));
  const to = poseAt(how, seed, n, rests(n), leadsRight, t, since);
  const moveMs = how.moveMs * (gestureAt(how, seed, n, rests(n)).time ?? 1);
  const at = (delayMs: number) => (n < 0 ? 1 : (since - delayMs) / moveMs);
  const share = clamp(live / 0.6, 0, 1);
  const more = live / 0.6;
  const out: Channels = {};

  // The head goes first and the body last.
  const softly = n < 0 ? 1 : smoothstep(-40, settledTime(how) - 40, since);
  const bodyShare = (name: string) => (soft ? softly : snap(at(name.startsWith("body.") ? 50 : -40), how.spring));
  for (const [name, a] of Object.entries(from.body)) out[name] = (a + (to.body[name] - a) * bodyShare(name)) * (name.startsWith("look.") ? share : more);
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
  return { out, from, to, at, n, since, ledRight, leadsRight, share, breathe, resting: rests(n) };
}

/** The move at `t`: where the hands want to be (`places`) and where they are clear (`clear`). */
function moveAt(how: TalkPreset, poses: TalkPose[], seed: number, t: number, live: number, loudAt: (t: number) => number, quiet: number) {
  const { out, from, to, at, n, since, ledRight, leadsRight, share, breathe, resting } = headAndBody(how, poses, seed, t, live, loudAt, quiet);
  // The other hand takes the lead during the move, not at once.
  const taken = smoothstep(0, 0.8, at(0));
  const places = {} as Record<"L" | "R", HandValues>;
  for (const [side, salt] of [["L", 0x1f], ["R", 0x2e]] as const) {
    const second = (side === "R") !== leadsRight;
    const p = at((how.trailMs ?? 0) + (second ? (how.staggerMs ?? 0) : 0));
    const hand = mixHands(from.hands[side], to.hands[side], snap(p, how.spring));
    // A hand that has far to go bows on the way, and one that stays does not.
    const far = Math.hypot(to.hands[side].out - from.hands[side].out, to.hands[side].up - from.hands[side].up, to.hands[side].front - from.hands[side].front);
    const bow = Math.sin(Math.PI * smoothstep(0.1, 0.9, p)) * Math.min(1, far);
    const still = mixHands(handValues(how.rest[(side === "R") !== ledRight ? 1 : 0]), handValues(how.rest[second ? 1 : 0]), taken);
    const place = mixHands(still, hand, share);
    place.out += bow * how.arc[0] * share + breathe(salt, 800, 0.02);
    place.up += bow * how.arc[1] * share + breathe(salt << 4, 650, 0.025);
    place.front += bow * how.arc[2] * share;
    places[side] = place;
  }
  const front = (ledRight ? -1 : 1) * (1 - taken) + (leadsRight ? -1 : 1) * taken;
  const turn = { pitch: out["head.pitch"], yaw: out["head.yaw"], roll: out["head.roll"] };
  const clear = clearHands(places, turn, front);
  return { out, places, clear, turn, n, since, resting };
}

/** The moments around now, in ms, and how much each says about how far the hands go to stay clear. */
const AROUND = [[-40, 0.25], [0, 0.5], [40, 0.25]] as const;
const CLEARED = ["out", "up", "front", "elbow"] as const;

/**
 * Head, body, arms, hands and face at `t`. `loudAt` is how loud the voice is around a time, and
 * `live` how much the character moves (0.6 is the full pose). `look.*` is where the eyes go.
 * `lids` is how shut the eyes are, when something else than the style decides the blinks.
 */
export function cartoonActing(poses: TalkPose[], seed: number, t: number, live: number, loudAt: (t: number) => number, quiet: number, style: TalkStyle = "cartoon", lids?: number): Channels {
  const how = TALK_PRESETS[style];
  const now = moveAt(how, poses, seed, t, live, loudAt, quiet);
  const { out, places, turn, n, since, resting } = now;
  let hands = now.clear;
  if (!how.stepMs) {
    // The way out of each other or of the body can change quickly. It is shared with the moments
    // around, so the hands travel there and never jump.
    hands = { L: { ...places.L }, R: { ...places.R } };
    for (const [ms, share] of AROUND) {
      const near = ms ? moveAt(how, poses, seed, t + ms, live, loudAt, quiet) : now;
      for (const side of ["L", "R"] as const) for (const k of CLEARED) hands[side][k] += (near.clear[side][k] - near.places[side][k]) * share;
    }
    hands = clearOfBody(hands, turn);
  }
  Object.assign(out, armChannels("L", hands.L), armChannels("R", hands.R));

  const { onPose = 0, onPoseMs = 0 } = how.blink;
  const turns = n >= 0 && !resting && randomAt(seed ^ 0x4c, n) < onPose;
  const shut = Math.max(lids ?? blinksAt(how.blink, seed, t), turns ? blink(since, onPoseMs) : 0);
  for (const side of ["Left", "Right"]) {
    out[`face.eyeBlink${side}`] = Math.max(out[`face.eyeBlink${side}`] ?? 0, shut);
    if (out[`face.eyeWide${side}`]) out[`face.eyeWide${side}`] *= 1 - shut;
  }
  return out;
}

/**
 * The head and body of `cartoonActing`, going to the same poses slowly. A picture's head slides and
 * tilts instead of turning in depth, so a quick move that suits a 3D model looks like a jerk on it.
 */
export function softMoves(poses: TalkPose[], seed: number, t: number, live: number, loudAt: (t: number) => number, quiet: number, style: TalkStyle): Channels {
  const { out } = headAndBody(TALK_PRESETS[style], poses, seed, t, live, loudAt, quiet, true);
  return Object.fromEntries(Object.entries(out).filter(([name]) => name.startsWith("head.") || name.startsWith("body.")));
}

/** Few, big mouth shapes: open, round or shut, with the upper teeth showing. Consonants nearly shut it. */
export const CARTOON_SHAPES: Record<MouthShape, Record<string, number>> = {
  ...MOUTH_SHAPES,
  A: { jawOpen: 0.78, mouthLowerDownBoth: 0.4, mouthUpperUpBoth: 0.35 },
  E: { jawOpen: 0.5, mouthStretchBoth: 0.3, mouthLowerDownBoth: 0.35, mouthUpperUpBoth: 0.35 },
  I: { jawOpen: 0.3, mouthStretchBoth: 0.5, mouthLowerDownBoth: 0.3, mouthUpperUpBoth: 0.35 },
  O: { jawOpen: 0.6, mouthFunnel: 0.75, mouthPucker: 0.45 },
  U: { jawOpen: 0.2, mouthPucker: 1 },
  K: { jawOpen: 0.32, mouthLowerDownBoth: 0.15, mouthUpperUpBoth: 0.2 },
  H: { jawOpen: 0.54, mouthFunnel: 0.12, mouthUpperUpBoth: 0.1 },
};

/**
 * The jaw alone, for a puppet: as far as each shape opens it, and a little more. The lips still
 * meet for ب and م, and the teeth for ف: without them those letters are not there at all.
 */
export const JAW_SHAPES = Object.fromEntries(Object.entries(CARTOON_SHAPES).map(([shape, v]) => [shape, isContact(shape as MouthShape) ? v : v.jawOpen ? { jawOpen: v.jawOpen * 1.1 } : {}])) as Record<MouthShape, Record<string, number>>;
