/**
 * The acting styles a character can speak in, one preset each (TALK_PRESETS). All but Natural work
 * as Egyptian 3D cartoons do: the character strikes a clear pose for each phrase, gets there in a
 * few frames, holds it while the mouth flaps, and says as much with its brows and half-shut eyes
 * as with its hands. The timings were measured on such a cartoon, and the other presets change
 * them: see docs/Cinematic-Animation.md#acting-styles.
 * Everything is a function of the time, the pose times and a seed.
 */
import type { MouthShape, SubtitleWord, TalkPose, TalkStyle } from "@/types/cinema";
import { clamp, smoothstep } from "./interpolate";
import { drift, randomAt } from "./random";

type GestureId = "open" | "point" | "side" | "head" | "chest" | "wait" | "count" | "together" | "fist" | "tilt" | "peer" | "finger" | "gather" | "burst" | "chin" | "droop" | "tell" | "still" | "lift";
const CARTOON_GESTURES: readonly GestureId[] = ["open", "point", "side", "head", "chest", "wait", "count"];

export type TalkGroup = "People" | "Cartoons" | "For fun";

export interface TalkPreset {
  label: string;
  group: TalkGroup;
  /** What it looks like, in a few words. */
  hint: string;
  gestures: readonly GestureId[];
  /** The gestures come in the order they are listed, so one can build up to the next. */
  inOrder?: boolean;
  /** A phrase gets a new pose no sooner than this, or sooner after a breath. */
  holdMs: number;
  afterPauseMs: number;
  /** With no words, a pose about this often. */
  slotMs: number;
  /** How long the whole move to a pose takes. */
  moveMs: number;
  /** The arms and hands start this much later than the head, so one move flows into the next. */
  trailMs?: number;
  /** How far a move goes back before it starts and past the pose before it settles. */
  spring: number;
  /** Size of the arms' poses, of the head and body moves, of the brows, and of the mouth. 1 is the cartoon's own. */
  arms: number;
  head: number;
  brows: number;
  mouth: number;
  /** How shut the eyelids are while a pose is held. */
  lids: number;
  /** Life in a held pose, and how much the head nods on a loud syllable. */
  drift: number;
  nod: number;
  /** A steady rock from side to side, in radians, once in this time. */
  rock?: { size: number; ms: number };
  smile?: number;
  /** The jaw only opens and shuts, as a puppet's. */
  jawOnly?: boolean;
  /** The picture changes only this often, as when a puppet is filmed frame by frame. */
  stepMs?: number;
  /** The mouth is one of a few drawings, swapped this often and never blended, as in a flat cartoon. */
  mouthStepMs?: number;
  /** How wide the eyes stay open, on top of the brows. */
  wideEyes?: number;
  /** Both hands make each gesture, but for one finger or one fist. */
  bothHands?: boolean;
}

const CARTOON: TalkPreset = { label: "Cartoon", group: "Cartoons", hint: "A snappy pose for each phrase", gestures: CARTOON_GESTURES, holdMs: 1000, afterPauseMs: 600, slotMs: 1400, moveMs: 360, spring: 1, arms: 1, head: 1, brows: 1, mouth: 1, lids: 0.3, drift: 1, nod: 1 };

/** One preset for each acting style. Natural does not strike poses, so only its name is used. */
export const TALK_PRESETS: Record<TalkStyle, TalkPreset> = {
  natural: { ...CARTOON, group: "People", label: "Natural", hint: "Small, smooth moves" },
  enthusiastic: { ...CARTOON, group: "People", label: "Enthusiastic", hint: "Fists, pointing and strong nods", gestures: ["fist", "point", "head", "fist", "open"], holdMs: 800, afterPauseMs: 480, slotMs: 1100, moveMs: 300, spring: 1.4, arms: 1.05, head: 1.2, mouth: 1.2, lids: 0.05, nod: 2.2, smile: 0.25 },
  emotional: { ...CARTOON, group: "People", label: "Emotional", hint: "Hand on the heart, a tilted head and a face that shows it all", gestures: ["chest", "head", "together", "open", "chest"], holdMs: 1500, afterPauseMs: 850, slotMs: 1800, moveMs: 620, spring: 0.5, head: 1.7, brows: 1.3, mouth: 1.1, lids: 0.3, drift: 1.6, nod: 1.2 },
  hands: { ...CARTOON, group: "People", label: "Talks with the hands", hint: "Both hands draw every phrase", gestures: ["open", "count", "wait", "side", "head", "point"], holdMs: 700, afterPauseMs: 460, slotMs: 950, moveMs: 330, spring: 1.1, arms: 1.08, brows: 0.8, lids: 0.1, drift: 2, bothHands: true },
  storyteller: { ...CARTOON, group: "People", label: "Storyteller", hint: "Slow, flowing hands and a gentle sway", gestures: ["open", "side", "chest", "head", "count"], holdMs: 1700, afterPauseMs: 950, slotMs: 2000, moveMs: 800, spring: 0.4, head: 1.25, lids: 0.22, drift: 1.8, nod: 0.6, rock: { size: 0.035, ms: 3400 }, smile: 0.2 },
  news: { ...CARTOON, group: "People", label: "News presenter", hint: "Hands together, eyes on the viewer, small firm gestures", gestures: ["together", "count", "together", "wait"], holdMs: 2200, afterPauseMs: 1000, slotMs: 2600, moveMs: 520, spring: 0, arms: 0.85, head: 0.4, brows: 0.45, mouth: 0.8, lids: 0.05, drift: 0.5, nod: 1.2 },
  explainer: { ...CARTOON, group: "People", label: "Explainer", hint: "One hand held out for the whole sentence while the head beats out the words", gestures: ["side", "finger", "count", "together"], holdMs: 2400, afterPauseMs: 1100, slotMs: 2600, moveMs: 330, spring: 0.6, head: 1.1, lids: 0.12, drift: 0.7, nod: 3 },
  chatty: { ...CARTOON, group: "People", label: "Warm and chatty", hint: "A big smile, one busy hand near the chest and a body that never stops", gestures: ["tell", "chest", "count", "tell", "side"], holdMs: 760, afterPauseMs: 520, slotMs: 950, moveMs: 420, spring: 0.9, head: 1.1, brows: 0.8, mouth: 1.15, lids: 0.05, drift: 2.2, nod: 1.6, rock: { size: 0.05, ms: 2100 }, smile: 0.5 },
  shy: { ...CARTOON, group: "People", label: "Shy and curious", hint: "Hands close to the face and chest, a tilted head and wide eyes", gestures: ["chin", "gather", "tilt", "chest", "peer"], holdMs: 1500, afterPauseMs: 800, slotMs: 1800, moveMs: 480, spring: 0.4, arms: 0.95, head: 1.35, mouth: 0.75, lids: 0, drift: 1.5, nod: 0.6, wideEyes: 0.35 },
  sad: { ...CARTOON, group: "People", label: "Heavy-hearted", hint: "Head down, heavy eyes and slow hands that give up", gestures: ["droop", "together", "droop", "chest"], holdMs: 2200, afterPauseMs: 1250, slotMs: 2600, moveMs: 950, spring: 0, arms: 0.85, head: 1, brows: 0.9, mouth: 0.75, lids: 0.6, drift: 0.8, nod: 0.5 },
  deadpan: { ...CARTOON, group: "People", label: "Deadpan", hint: "Almost still, with half-shut eyes and one small move at a time", gestures: ["still", "lift"], holdMs: 2000, afterPauseMs: 1100, slotMs: 2300, moveMs: 420, spring: 0, head: 0.8, brows: 0.7, mouth: 0.7, lids: 0.5, drift: 0.25, nod: 0.3 },
  cartoon: CARTOON,
  "cartoon-big": { ...CARTOON, label: "Cartoon, big", hint: "Wide arms, strong head turns, a wide mouth", holdMs: 1100, afterPauseMs: 650, slotMs: 1500, moveMs: 400, spring: 1.8, arms: 1.14, head: 1.55, mouth: 1.25, lids: 0.2 },
  "cartoon-calm": { ...CARTOON, label: "Cartoon, calm", hint: "Fewer, smaller and slower poses", holdMs: 2000, afterPauseMs: 1100, slotMs: 2400, moveMs: 600, spring: 0.3, arms: 0.7, head: 0.65, brows: 0.7, mouth: 0.8, lids: 0.35 },
  "cartoon-fast": { ...CARTOON, label: "Cartoon, fast", hint: "Quick poses, one after the other", holdMs: 620, afterPauseMs: 420, slotMs: 850, moveMs: 260, spring: 1.1, lids: 0.22 },
  wacky: { ...CARTOON, label: "Wacky TV cartoon", hint: "Jumps from pose to pose in a blink, with a finger up and a huge grin", gestures: ["finger", "head", "side", "burst", "point"], holdMs: 900, afterPauseMs: 460, slotMs: 1100, moveMs: 210, spring: 1.6, arms: 0.98, head: 1.9, mouth: 1.3, lids: 0, drift: 0.2, nod: 1.6, smile: 0.6, mouthStepMs: 80, wideEyes: 0.5 },
  "slow-burn": { ...CARTOON, label: "Slow burn", hint: "Holds it in with tight hands, then bursts wide open, then gathers itself again", gestures: ["gather", "burst", "together"], inOrder: true, holdMs: 1250, afterPauseMs: 900, slotMs: 1500, moveMs: 780, spring: 0.7, arms: 0.98, head: 1.15, brows: 1.3, mouth: 1.15, lids: 0.35, drift: 0.7, nod: 1.2 },
  film: { ...CARTOON, label: "Feature film", hint: "The head leads, the hands follow, and each move flows into the next", gestures: ["tell", "burst", "chest", "open", "side", "gather", "count"], holdMs: 880, afterPauseMs: 850, slotMs: 1400, moveMs: 620, trailMs: 120, spring: 0.9, arms: 0.98, head: 1.45, mouth: 1.1, lids: 0.15, drift: 2, nod: 0.9 },
  cutout: { ...CARTOON, label: "Cut-out cartoon", hint: "Still body, tilting head, wide eyes, and a mouth that jumps from one drawing to the next", gestures: ["tilt", "peer", "tilt", "wait", "peer"], holdMs: 1300, afterPauseMs: 700, slotMs: 1600, moveMs: 380, spring: 0.6, arms: 0.9, head: 1.1, brows: 0.7, mouth: 1.15, lids: 0, drift: 0.35, nod: 1.6, smile: 0.35, mouthStepMs: 80, wideEyes: 0.5 },
  retro: { ...CARTOON, group: "For fun", label: "Retro cartoon", hint: "Rocks to a beat all the time, with a big smile", gestures: ["open", "side", "head", "count"], holdMs: 960, afterPauseMs: 520, slotMs: 960, moveMs: 340, spring: 2, head: 1.2, mouth: 1.25, lids: 0, drift: 0.3, rock: { size: 0.11, ms: 960 }, smile: 0.45 },
  puppet: { ...CARTOON, group: "For fun", label: "Puppet", hint: "Only the jaw flaps, the head hops, and it moves in steps", gestures: ["side", "count", "together", "wait"], holdMs: 900, afterPauseMs: 500, slotMs: 1200, moveMs: 250, spring: 0.8, arms: 0.8, head: 1.5, brows: 0, mouth: 1.1, lids: 0, drift: 0.6, nod: 3, jawOnly: true, stepMs: 83 },
  robot: { ...CARTOON, group: "For fun", label: "Robot", hint: "Straight, exact moves with dead stops", gestures: ["count", "side", "wait", "point"], holdMs: 1100, afterPauseMs: 600, slotMs: 1300, moveMs: 320, spring: 0, arms: 0.95, head: 1.1, brows: 0, mouth: 0.6, lids: 0, drift: 0, nod: 0, jawOnly: true },
};
export const TALK_STYLES = Object.keys(TALK_PRESETS) as TalkStyle[];
const PAUSE_MS = 220;
/** After this long without a word the hands come down. */
const REST_AFTER_MS = 650;

/** Two poses are never closer than this, so a move is over before the next begins. */
export const settledMs = (style: TalkStyle) => TALK_PRESETS[style].moveMs + (TALK_PRESETS[style].trailMs ?? 0) + 90;

/** A pose for each phrase of timed words, and a rest after the last word before a long pause. */
export function posesFromWords(words: SubtitleWord[], style: TalkStyle = "cartoon"): TalkPose[] {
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
export function posesBySeed(seed: number, fromMs: number, toMs: number, style: TalkStyle = "cartoon"): TalkPose[] {
  const slot = TALK_PRESETS[style].slotMs;
  const out: TalkPose[] = [];
  for (let n = 0; fromMs + n * slot < toMs; n++) out.push({ timeMs: Math.round(fromMs + (n + randomAt(seed ^ 0x51, n) * 0.4) * slot), rest: false });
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
  /** The part of the preset's time the move takes. Left out: all of it. */
  time?: number;
}

const GESTURES: Record<GestureId, Gesture> = {
  // Both palms open: "that is how it is".
  open: { hand: [0.46, 0.22, 0.34, -0.1, 0.7, 0.44, 1.1, 0], other: [0.46, 0.22, 0.34, -0.1, 0.7, 0.44, 1.1, 0], head: [-0.08, 0.12, 0.18], lean: -0.03, brows: { up: 0.7 } },
  // A finger at you.
  point: { hand: [0.55, 0.32, 0.36, -0.5, 0.72, -0.05, -0.1, 0], other: BELLY, fingers: [0, 0.95], head: [0.17, -0.1, -0.1], lean: 0.09, brows: { down: 0.75 } },
  // One palm to the side: "and that one".
  side: { hand: [0.5, 0.2, 0.34, -0.22, 0.62, 0.56, 1.1, 0], other: BELLY, head: [0, 0.38, -0.13], lean: 0, brows: { doubt: 0.9 } },
  // Both hands up by the head: "oh no".
  head: { hand: [1.05, 0.3, 0.72, -0.9, 0.3, 0.12, 0.4, 0.2], other: [1.05, 0.3, 0.72, -0.9, 0.3, 0.12, 0.4, 0.2], head: [-0.22, -0.08, 0.12], lean: -0.07, brows: { up: 1 } },
  // A hand on the chest: "me?".
  chest: { hand: [0.5, 0.2, 0.36, -0.22, 0.5, -0.8, -0.2, 0], other: HANG, head: [-0.08, -0.26, 0.2], lean: -0.03, brows: { up: 0.4, doubt: 0.5 } },
  // A flat palm forward and down: "wait, listen".
  wait: { hand: [0.6, 0.42, 0.34, -0.12, 0.92, 0.1, -0.9, 0.35], other: BELLY, head: [0.15, 0.1, 0.09], lean: 0.08, brows: { down: 0.45, doubt: 0.3 } },
  // One hand counts it out near the shoulder, palm up.
  count: { hand: [0.65, 0.26, 0.46, -0.42, 0.6, 0.42, 0.8, 0.1], other: HANG, head: [-0.04, 0.26, 0.18], lean: 0.02, brows: { up: 0.55 } },
  // Hands together in front.
  together: { hand: BELLY, other: BELLY, head: [0.02, 0.06, 0.03], lean: 0.02, brows: { up: 0.3 } },
  // The head falls to one side and the arms hang.
  tilt: { hand: HANG, other: HANG, head: [-0.03, 0.2, 0.3], lean: 0, brows: { up: 0.6 } },
  // The head comes forward to look closer.
  peer: { hand: HANG, other: HANG, head: [0.1, -0.22, -0.16], lean: 0.07, brows: { doubt: 0.8 } },
  // A fist by the shoulder: "you can do it".
  fist: { hand: [0.6, 0.3, 0.42, -0.62, 0.62, 0.02, 0.1, 0], other: BELLY, fingers: [1, 1], head: [0.08, 0.08, -0.1], lean: 0.08, brows: { down: 0.35, up: 0.25 } },
  // One finger up: "one thing".
  finger: { hand: [0.72, 0.3, 0.46, -0.85, 0.42, 0.1, 0.3, 0], other: BELLY, fingers: [0, 0.95], head: [-0.06, 0.14, 0.16], lean: 0.02, brows: { up: 0.8 } },
  // Both hands drawn in to the chest, head low: holding it in.
  gather: { hand: [0.45, 0.32, 0.36, -0.42, 0.6, -0.6, 0.2, 0], other: [0.45, 0.32, 0.36, -0.42, 0.6, -0.6, 0.2, 0], fingers: [0.5, 0.6], head: [0.16, 0.06, 0.06], lean: 0.04, brows: { down: 0.6 } },
  // Both arms thrown wide, faster than any other move.
  burst: { hand: [0.58, 0.24, 0.38, -0.34, 0.5, 0.36, 1.1, 0], other: [0.58, 0.24, 0.38, -0.34, 0.5, 0.36, 1.1, 0], fingers: [0, 0], head: [-0.16, 0.05, 0.08], lean: -0.04, brows: { up: 1 }, time: 0.45 },
  // A hand by the chin.
  chin: { hand: [0.5, 0.46, 0.3, -0.72, 0.55, -0.42, 0.1, 0], other: BELLY, fingers: [0.35, 0.6], head: [0.05, 0.18, 0.2], lean: 0.02, brows: { up: 0.6 } },
  // Head and arms hang.
  droop: { hand: HANG, other: HANG, head: [0.42, 0.18, 0.16], lean: 0.1, brows: { up: 0.35 } },
  // One hand tells it, close to the chest.
  tell: { hand: [0.55, 0.36, 0.38, -0.3, 0.78, -0.08, 0.7, 0], other: BELLY, head: [0.04, 0.16, -0.14], lean: 0.05, brows: { up: 0.45 } },
  // Nothing but the eyes.
  still: { hand: HANG, other: HANG, head: [0.03, 0.06, 0.02], lean: 0, brows: {} },
  // One hand opens a little, low down.
  lift: { hand: [0.34, 0.14, 0.3, 0.3, 0.68, 0.2, 1, 0], other: HANG, head: [0.02, 0.22, -0.05], lean: 0, brows: { doubt: 0.6 } },
};
const REST: Gesture = { hand: HANG, other: HANG, head: [0.02, 0, 0], lean: 0, brows: {} };

const sharesNothing = (a: number, b: number): boolean => (b === 0 ? a === 1 : sharesNothing(b, a % b));

/** Which of `count` gestures pose `n` is: all of them in turn, in an order of the seed, so none follows itself. */
export function gestureIndex(seed: number, n: number, count = CARTOON_GESTURES.length): number {
  const steps = Array.from({ length: count - 1 }, (_, i) => i + 1).filter((k) => sharesNothing(count, k));
  return (((seed >>> 0) % count) + n * steps[(seed >>> 5) % steps.length]) % count;
}

type Channels = Record<string, number>;

function gestureAt(how: TalkPreset, seed: number, n: number, rest: boolean): Gesture {
  if (rest || n < 0) return REST;
  const count = how.gestures.length;
  return GESTURES[how.gestures[how.inOrder ? n % count : gestureIndex(seed, n, count)]];
}

function poseChannels(how: TalkPreset, seed: number, n: number, rest: boolean): Channels {
  const g = gestureAt(how, seed, n, rest);
  const other = how.bothHands && !g.fingers && g !== REST ? g.hand : g.other;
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
  for (const [side, arm, speaks] of [[right ? "R" : "L", g.hand, true], [right ? "L" : "R", other, other === g.hand]] as const) {
    ARM.forEach((name, i) => (out[`arm.${side}.${name}`] = arm[i]));
    out[`hand.${side}.roll`] = arm[6];
    out[`hand.${side}.pitch`] = arm[7];
    const [index, others] = speaks && g.fingers ? g.fingers : [0.15, 0.22];
    for (const f of ["thumb", "index", "middle", "ring", "pinky"]) out[`hand.${side}.${f}.curl`] = f === "index" ? index : f === "thumb" ? others * 0.6 : others;
  }
  return out;
}

/** A move to a pose, 0 to 1: back a touch, over in under half its time, a touch too far, still. */
export function snap(p: number, spring = 1): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  if (p < 0.25) return -0.06 * spring * smoothstep(0, 0.25, p);
  if (p < 0.7) return -0.06 * spring + (1 + 0.13 * spring) * smoothstep(0.25, 0.7, p);
  return 1 + 0.07 * spring * (1 - smoothstep(0.7, 1, p));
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

const BLINK_MS = 280;

/**
 * Head, body, arms, hands, brows and eyelids at `t`. `loudAt` is how loud the voice is around a
 * time, and `live` how much the character moves (0.6 is the full pose).
 */
export function cartoonActing(poses: TalkPose[], seed: number, t: number, live: number, loudAt: (t: number) => number, quiet: number, style: TalkStyle = "cartoon"): Channels {
  const how = TALK_PRESETS[style];
  // It starts a little before the word.
  const lead = how.moveMs / 3;
  // A move begins before its word and must be over before the next one begins, so two poses are enough.
  const n = lastPose(poses, t + lead + 40);
  const since = n < 0 ? 0 : t - (poses[n].timeMs - lead);
  const rests = (i: number) => i < 0 || poses[i].rest || loudAt(poses[i].timeMs + 250) < quiet;
  const from = poseChannels(how, seed, n - 1, rests(n - 1));
  const to = poseChannels(how, seed, n, rests(n));
  const moveMs = how.moveMs * (gestureAt(how, seed, n, rests(n)).time ?? 1);
  const trail = (name: string) => (name.startsWith("arm.") || name.startsWith("hand.") ? (how.trailMs ?? 0) : 0);
  const share = clamp(live / 0.6, 0, 1);
  const more = (live / 0.6) * how.head;
  const still = poseChannels(how, seed, -1, true);
  const out: Channels = {};
  const brow: Channels = {};
  for (const name of new Set([...Object.keys(from), ...Object.keys(to)])) {
    const a = from[name] ?? 0;
    const b = to[name] ?? 0;
    const v = n < 0 ? a : a + (b - a) * snap((since - DELAY_MS(name) - trail(name)) / moveMs, how.spring);
    if (name.startsWith("brow.")) brow[name] = clamp(v, 0, 1) * share * how.brows;
    else if (name.startsWith("hand.") && name.endsWith("curl")) out[name] = clamp(v, 0, 1);
    else if (name.startsWith("arm.") || name.startsWith("hand.")) {
      const s = still[name] ?? 0;
      out[name] = s + (v - s) * share * how.arms;
    } else out[name] = v * more;
  }
  // A held pose is never frozen: it keeps drifting a little.
  const breathe = (name: string, salt: number, period: number, size: number) => (out[name] += drift(seed ^ salt, t / period) * size * (live / 0.6) * how.drift);
  breathe("head.pitch", 0xa1, 700, 0.025);
  breathe("head.yaw", 0xb2, 900, 0.035);
  breathe("head.roll", 0xc3, 1100, 0.025);
  breathe("body.side", 0xd4, 1700, 0.015);
  if (how.rock) {
    const beat = Math.sin((2 * Math.PI * t) / how.rock.ms) * how.rock.size * (live / 0.6);
    out["body.side"] += beat;
    out["head.roll"] += beat * 0.8;
  }
  for (const [side, salt] of [["L", 0x1f], ["R", 0x2e]] as const) {
    breathe(`arm.${side}.foreDown`, salt, 650, 0.05);
    breathe(`arm.${side}.foreOut`, salt << 4, 800, 0.05);
  }
  const face = (name: string, v: number) => v > 0 && (out[`face.${name}`] = clamp((out[`face.${name}`] ?? 0) + v, 0, 1));
  const [up, down] = [brow["brow.up"] ?? 0, brow["brow.down"] ?? 0];
  if (how.smile) for (const side of ["Left", "Right"]) face(`mouthSmile${side}`, how.smile * share);
  face("browInnerUp", up * 0.7);
  for (const side of ["Left", "Right"]) {
    const doubt = brow[`brow.doubt${side}`] ?? 0;
    const other = brow[`brow.doubt${side === "Left" ? "Right" : "Left"}`] ?? 0;
    face(`browOuterUp${side}`, up * 0.7 + doubt);
    face(`browDown${side}`, down + other * 0.6);
    // Heavy lids, that open wide with the brows and shut for a moment when the head turns.
    const turns = n >= 0 && randomAt(seed ^ 0x4c, n) < 0.55;
    const shut = turns ? smoothstep(0, 80, since) * (1 - smoothstep(BLINK_MS - 100, BLINK_MS, since)) : 0;
    face(`eyeBlink${side}`, Math.max(shut, how.lids * share * (1 - up)));
    face(`eyeWide${side}`, (up * 0.35 + (how.wideEyes ?? 0) * share) * (1 - shut));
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
