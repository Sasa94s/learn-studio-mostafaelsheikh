/**
 * What each acting style looks like: its own resting stance, its own gestures (where the hand
 * goes, how the palm and fingers are, how it moves while it is held), its own face and blinks.
 * No gesture is shared between two styles; talkStyles.test.ts measures that they stay apart.
 * What each cartoon taught is in docs/Cinematic-Animation.md#acting-styles.
 */
import type { TalkStyle } from "@/types/cinema";
import type { Dir, HandPose, HandShape } from "./arms";

export type TalkGroup = "People" | "Cartoons" | "For fun";

/** The face of a pose, 0 to 1 each. `one…` is on the side of the hand that speaks. */
export interface Face {
  innerBrows?: number;
  outerBrows?: number;
  oneBrow?: number;
  frown?: number;
  oneFrown?: number;
  wide?: number;
  squint?: number;
  lids?: number;
  smile?: number;
  smirk?: number;
  sad?: number;
  /** Upper and lower teeth. */
  teeth?: number;
  lowerTeeth?: number;
  stretch?: number;
  pout?: number;
  press?: number;
  sneer?: number;
  cheeks?: number;
  puff?: number;
  jaw?: number;
  /** Where the eyes look: toward the speaking hand, and up. Left out: they wander as in life. */
  look?: readonly [side: number, up: number];
}

/** What a held hand keeps doing. `size` is in upper arms, or radians for the wrist. */
export interface HandMove {
  kind: "chop" | "pump" | "shake" | "circle" | "wag" | "flap" | "tremble" | "push";
  size: number;
  ms: number;
}

export interface Gesture {
  /** The hand that speaks. */
  hand: HandPose;
  /** The other hand: the same mirrored, its own pose, or left out for the style's resting one. */
  other?: "same" | HandPose;
  move?: HandMove;
  /** Nod (+ is down), turn toward the speaking hand, tilt. */
  head: Dir;
  lean?: number;
  face?: Face;
  /** The part of the preset's time the move takes. Left out: all of it. */
  time?: number;
}

export interface TalkPreset {
  label: string;
  group: TalkGroup;
  /** What it looks like, in a few words. */
  hint: string;
  /** Where the hands stay when they say nothing: the speaking hand and the other. */
  rest: readonly [HandPose, HandPose];
  gestures: readonly Gesture[];
  /** The gestures come in the order they are listed, so one can build up to the next. */
  inOrder?: boolean;
  /** The face under every pose. A gesture's own face goes over it. */
  face: Face;
  /** Blinks: one about every `everyMs`, shut for `shutMs`, and one on this share of the poses for `onPoseMs`. */
  blink: { everyMs: number; shutMs: number; onPose?: number; onPoseMs?: number; twice?: boolean };
  /** How much the eyes wander on their own. */
  gaze: number;
  /** How far the words open the jaw, spread and round the lips, bare the teeth, and pull to one side. */
  lips: { jaw: number; spread: number; round: number; teeth: number; crooked?: number };
  /** How often the speaking hand is the right one. */
  right?: number;
  /** A phrase gets a new pose no sooner than this, or sooner after a breath. */
  holdMs: number;
  afterPauseMs: number;
  /** With no words, a pose about this often. */
  slotMs: number;
  /** How long the whole move to a pose takes. */
  moveMs: number;
  /** The hands start this much later than the head, and the other hand later again. */
  trailMs?: number;
  staggerMs?: number;
  /** How far a move goes back before it starts and past the pose before it settles. */
  spring: number;
  /** The way a hand bows on its way to a pose. */
  arc: Dir;
  /** Life in a held pose, and how much the head nods on a loud syllable. */
  drift: number;
  nod: number;
  /** The share of the poses' own head turns that gives way when the motion model moves the head. */
  yields?: number;
  /** A steady rock from side to side, in radians, once in this time. */
  rock?: { size: number; ms: number };
  /** The jaw only opens and shuts, as a puppet's. */
  jawOnly?: boolean;
  /** The picture changes only this often, as when a puppet is filmed frame by frame. */
  stepMs?: number;
  /** The mouth is one of a few drawings, swapped this often and never blended, as in a flat cartoon. */
  mouthStepMs?: number;
}

const UP: Dir = [0, 1, 0];
const DOWN: Dir = [0, -1, 0];
const FRONT: Dir = [0, 0, 1];
const BACK: Dir = [0, 0, -1];
const IN: Dir = [-1, 0, 0];
const UP_FRONT: Dir = [0, 0.8, 0.6];
const UP_IN: Dir = [-0.6, 0.8, 0];
const DOWN_FRONT: Dir = [0, -0.7, 0.7];
const IN_BACK: Dir = [-0.6, 0, -0.8];

const h = (out: number, up: number, front: number, palm: Dir, shape: HandShape, more: Partial<HandPose> = {}): HandPose => ({ at: [out, up, front], palm, shape, ...more });

/** A hand that means to touch the body, the head or the other hand. Every other pose stays clear of them. */
const on = (...pose: Parameters<typeof h>): HandPose => ({ ...h(...pose), touch: true });

const HANG = h(0.16, -1.8, 0.3, IN_BACK, "loose", { elbow: 0.4 });

const NEWS: TalkPreset = {
  label: "News presenter", group: "People", hint: "Hands together, eyes on the viewer, small firm gestures",
  rest: [h(-0.34, -1.06, 0.78, UP_IN, "soft"), h(-0.34, -1.12, 0.74, UP_IN, "soft")],
  gestures: [
    { hand: h(0.62, -0.62, 0.95, UP, "soft"), head: [-0.02, 0.1, 0.06], face: { outerBrows: 0.3 } },
    { hand: h(-0.12, -0.86, 1.1, IN, "flat"), other: "same", move: { kind: "chop", size: 0.07, ms: 620 }, head: [0.05, 0, 0], lean: 0.03, face: { frown: 0.2 } },
    { hand: on(-0.36, -0.82, 0.86, IN, "tips", { bend: 0.2 }), other: "same", head: [0.03, 0.04, 0.02], face: { innerBrows: 0.2 } },
    { hand: h(0.1, -0.7, 1.05, IN, "pinch"), move: { kind: "chop", size: 0.06, ms: 700 }, head: [0.03, -0.05, -0.03], face: { oneBrow: 0.25 } },
    { hand: h(0.24, -0.98, 1.05, UP, "soft"), other: "same", head: [0, 0.03, 0.03], face: { outerBrows: 0.2, smile: 0.2 } },
  ],
  face: { outerBrows: 0.08, smile: 0.12 }, blink: { everyMs: 3600, shutMs: 130 }, gaze: 0.12, lips: { jaw: 0.75, spread: 1, round: 0.8, teeth: 0.7 },
  holdMs: 2000, afterPauseMs: 1000, slotMs: 2400, moveMs: 520, spring: 0, arc: [0, 0.05, 0.1], drift: 0.5, nod: 1.2, yields: 0.7,
};

/** One preset for each acting style. Natural does not strike poses, so only its name is used. */
export const TALK_PRESETS: Record<TalkStyle, TalkPreset> = {
  natural: { ...NEWS, label: "Natural", hint: "Small, smooth moves" },
  news: NEWS,
  // Measured on Mostafa's own online session: docs/Recording-Studies.md. The hands are a proposal, because no recording shows them.
  slides: {
    label: "At the slides", group: "People", hint: "Calm head, turns to the slide for a new point, back to the viewer to close it",
    rest: [h(-0.28, -1.3, 0.72, IN_BACK, "soft"), h(0.1, -1.72, 0.32, IN_BACK, "loose", { elbow: 0.3 })],
    gestures: [
      { hand: h(1.3, -0.42, 0.62, UP_FRONT, "soft"), head: [0, 0.34, 0.03], lean: -0.02, face: { oneBrow: 0.4, squint: 0.25, look: [0.75, 0] } },
      { hand: h(0.3, -0.92, 0.88, UP, "cup"), head: [0.03, -0.03, 0.02], lean: 0.03, face: { oneBrow: 0.35, smile: 0.35, squint: 0.1 } },
      { hand: h(1.52, -0.12, 0.6, DOWN_FRONT, "point"), move: { kind: "pump", size: 0.05, ms: 1500 }, head: [-0.04, 0.38, 0.02], lean: -0.02, face: { squint: 0.4, frown: 0.15, look: [0.8, 0.15] } },
      { hand: h(0.34, -0.72, 0.8, UP_IN, "soft"), other: h(0.3, -1.02, 0.78, UP_IN, "soft"), head: [0.05, 0, -0.02], lean: 0.03, face: { innerBrows: 0.45, smile: 0.25, squint: 0.1 } },
    ],
    inOrder: true,
    face: { squint: 0.18, lids: 0.16, smile: 0.1 }, blink: { everyMs: 3500, shutMs: 160 }, gaze: 0.1, lips: { jaw: 0.75, spread: 0.9, round: 1, teeth: 0.7 },
    holdMs: 2800, afterPauseMs: 1500, slotMs: 3200, moveMs: 820, spring: 0, arc: [0.08, 0.05, 0.12], drift: 0.35, nod: 0.6, right: 1,
  },
  enthusiastic: {
    label: "Enthusiastic", group: "People", hint: "Fists up high, thumbs up, beaming face",
    rest: [h(0.2, -0.95, 0.85, IN, "fist"), h(0.2, -0.95, 0.85, IN, "fist")],
    gestures: [
      { hand: h(0.5, 0.42, 0.5, IN, "fist"), move: { kind: "pump", size: 0.16, ms: 430 }, head: [-0.06, 0.12, 0.1], lean: 0.06, face: { smile: 0.8, cheeks: 0.6, outerBrows: 0.6 } },
      { hand: h(0.75, 1.25, 0.35, FRONT, "flat"), other: "same", head: [-0.2, 0, 0.05], lean: -0.06, face: { smile: 0.9, wide: 0.5, innerBrows: 0.6, outerBrows: 0.7, jaw: 0.15 } },
      { hand: h(0.05, -0.2, 1.55, IN, "gun"), other: h(0.05, -0.55, 1.4, IN, "gun"), head: [0.1, 0.08, -0.12], lean: 0.12, face: { oneBrow: 0.7, smile: 0.6 } },
      { hand: h(0.3, -0.12, 1.2, IN, "thumb"), head: [0.06, 0.1, 0.16], lean: 0.05, face: { smile: 0.85, squint: 0.4, cheeks: 0.7 } },
      { hand: h(0.28, -0.15, 0.6, BACK, "fist"), other: "same", move: { kind: "tremble", size: 0.05, ms: 90 }, head: [0.12, 0, 0], lean: 0.08, face: { frown: 0.55, smile: 0.5, teeth: 0.4, squint: 0.3 } },
    ],
    face: { smile: 0.45, cheeks: 0.35, outerBrows: 0.35, wide: 0.2 }, blink: { everyMs: 2600, shutMs: 100 }, gaze: 0.4, lips: { jaw: 1.2, spread: 1.4, round: 0.8, teeth: 1.3 },
    holdMs: 850, afterPauseMs: 480, slotMs: 1150, moveMs: 300, spring: 1.5, arc: [0.1, -0.25, 0.1], drift: 1, nod: 2.2,
  },
  emotional: {
    label: "Emotional", group: "People", hint: "Hands on the heart, reaching out, brows that plead",
    rest: [h(-0.5, -0.98, 0.62, IN_BACK, "soft"), h(-0.42, -1.12, 0.66, IN_BACK, "soft")],
    gestures: [
      { hand: on(-0.52, -0.42, 0.5, BACK, "soft"), other: on(-0.42, -0.6, 0.55, BACK, "soft"), head: [0.12, 0.05, 0.26], lean: 0.02, face: { innerBrows: 0.9, lids: 0.95, smile: 0.2 } },
      { hand: h(0.05, -0.5, 1.6, UP, "soft"), other: "same", head: [-0.1, 0, 0.14], lean: 0.12, face: { innerBrows: 1, wide: 0.3, sad: 0.35 } },
      { hand: on(-0.1, 1.02, 0.42, BACK, "soft", { elbow: 1 }), head: [0.2, -0.14, -0.2], lean: 0.05, face: { innerBrows: 0.7, frown: 0.5, lids: 0.7, squint: 0.4, sad: 0.4 } },
      { hand: on(-0.46, -0.36, 0.52, BACK, "fist"), head: [0.02, 0.22, 0.2], face: { innerBrows: 0.8, smile: 0.45, squint: 0.35, look: [0.4, 0.5] } },
      { hand: h(0.45, 0.05, 0.8, UP_FRONT, "cup"), move: { kind: "tremble", size: 0.025, ms: 140 }, head: [-0.16, 0.24, 0.12], lean: -0.03, face: { innerBrows: 1, look: [0.6, 0.6], jaw: 0.08 } },
    ],
    face: { innerBrows: 0.55, sad: 0.12, squint: 0.12 }, blink: { everyMs: 3000, shutMs: 260, onPose: 0.4, onPoseMs: 520 }, gaze: 0.35, lips: { jaw: 1.05, spread: 0.8, round: 1.15, teeth: 0.8 },
    holdMs: 1500, afterPauseMs: 900, slotMs: 1900, moveMs: 700, spring: 0.4, staggerMs: 60, arc: [0.12, 0.05, 0.2], drift: 1.6, nod: 1.2,
  },
  hands: {
    label: "Talks with the hands", group: "People", hint: "Both hands roll, weigh, stack and measure every idea",
    rest: [h(0.12, -0.75, 1, UP_IN, "soft"), h(0.12, -0.8, 0.95, UP_IN, "soft")],
    gestures: [
      { hand: h(-0.3, -0.45, 0.95, BACK, "soft"), other: "same", move: { kind: "circle", size: 0.16, ms: 640 }, head: [0.02, 0.08, 0.05], face: { outerBrows: 0.35, look: [0, -0.4] } },
      { hand: h(0.55, -0.25, 0.85, UP, "cup"), other: h(0.55, -0.95, 0.85, UP, "cup"), move: { kind: "pump", size: 0.12, ms: 900 }, head: [0, 0.14, 0.2], face: { oneBrow: 0.6, press: 0.2, look: [0.7, 0] } },
      { hand: h(-0.4, -0.35, 1.1, DOWN, "flat"), other: h(-0.4, -0.9, 1, UP, "flat"), move: { kind: "chop", size: 0.1, ms: 520 }, head: [0.12, 0, 0.02], lean: 0.05, face: { frown: 0.4, look: [0, -0.6] } },
      { hand: h(0.62, 0, 0.85, IN, "flat"), other: "same", head: [-0.04, 0, 0.06], face: { outerBrows: 0.7, wide: 0.35 } },
      { hand: h(-0.18, -0.12, 1.15, IN, "pinch"), other: h(-0.18, -0.42, 1.1, IN, "pinch"), head: [0.08, 0.1, 0.1], lean: 0.04, face: { squint: 0.55, frown: 0.25, pout: 0.2, look: [0.1, -0.2] } },
      { hand: h(-0.2, -0.65, 1.35, BACK, "soft"), other: h(-0.45, -0.65, 0.8, FRONT, "soft"), move: { kind: "push", size: 0.14, ms: 760 }, head: [0.02, 0.16, 0], face: { innerBrows: 0.3 } },
    ],
    face: { frown: 0.22, squint: 0.18, pout: 0.2 }, blink: { everyMs: 2800, shutMs: 120 }, gaze: 0.5, lips: { jaw: 1, spread: 1, round: 1, teeth: 0.8 },
    holdMs: 760, afterPauseMs: 500, slotMs: 1000, moveMs: 340, spring: 1, staggerMs: 50, arc: [0.18, 0.12, 0], drift: 1.6, nod: 1,
  },
  storyteller: {
    label: "Storyteller", group: "People", hint: "Paints the scene in the air, whispers secrets, sways",
    rest: [h(0.02, -0.72, 1.12, UP, "cup"), h(0.5, -1.4, 0.72, IN, "loose")],
    gestures: [
      { hand: h(1.15, 0.3, 0.85, DOWN_FRONT, "soft"), move: { kind: "shake", size: 0.14, ms: 2400 }, head: [-0.1, 0.42, 0.08], face: { outerBrows: 0.5, look: [0.9, 0.3] } },
      { hand: h(-0.28, 0.5, 0.62, IN, "flat", { bend: 0.1 }), head: [0.12, -0.2, 0.14], lean: 0.12, face: { squint: 0.6, frown: 0.35, pout: 0.25, look: [-0.7, 0] } },
      { hand: h(-0.3, -0.62, 1, UP, "cup"), other: "same", head: [0.2, 0, 0.08], lean: 0.06, face: { innerBrows: 0.5, smile: 0.4, look: [0, -0.7] } },
      { hand: h(-0.08, 0.98, 0.55, DOWN, "flat", { elbow: 1.2 }), head: [-0.05, -0.38, -0.06], lean: 0.05, face: { squint: 0.7, look: [-0.8, 0.1] } },
      { hand: h(0.6, 0.55, 0.75, FRONT, "soft"), move: { kind: "flap", size: 0.35, ms: 420 }, head: [-0.14, 0.2, 0.14], face: { wide: 0.6, innerBrows: 0.8, outerBrows: 0.6, jaw: 0.12, look: [0.5, 0.7] } },
    ],
    face: { smile: 0.25, squint: 0.2, oneBrow: 0.2 }, blink: { everyMs: 3800, shutMs: 240 }, gaze: 0.5, lips: { jaw: 0.95, spread: 0.7, round: 1.35, teeth: 0.6 },
    holdMs: 1800, afterPauseMs: 1050, slotMs: 2100, moveMs: 900, spring: 0.2, arc: [0.3, 0.3, 0.15], drift: 1.8, nod: 0.5, rock: { size: 0.045, ms: 3600 },
  },
  explainer: {
    label: "Explainer", group: "People", hint: "Raised finger, points on the other palm, one brow up, head beats out the words",
    rest: [h(-0.42, -1, 0.66, BACK, "soft"), h(-0.6, -0.92, 0.6, BACK, "soft")],
    gestures: [
      { hand: h(0.42, 0.28, 0.6, FRONT, "point"), move: { kind: "wag", size: 0.16, ms: 620 }, head: [-0.1, 0.1, 0.1], lean: -0.03, face: { oneBrow: 0.9, lids: 0.25 } },
      { hand: h(-0.36, -0.5, 1, DOWN, "point"), other: h(-0.42, -0.86, 1, UP, "flat"), move: { kind: "chop", size: 0.09, ms: 560 }, head: [0.14, 0.06, 0], lean: 0.05, face: { frown: 0.3, press: 0.15, look: [0, -0.7] } },
      { hand: h(0.88, -0.42, 0.72, UP, "flat", { bend: 0.25 }), head: [-0.12, 0.26, -0.1], lean: -0.04, face: { oneBrow: 0.7, lids: 0.35, smirk: 0.4, look: [0.5, 0] } },
      { hand: h(0.8, 0.5, 0.95, DOWN_FRONT, "pinch"), move: { kind: "circle", size: 0.13, ms: 900 }, head: [-0.05, 0.3, 0.04], face: { outerBrows: 0.3, look: [0.8, 0.4] } },
      { hand: h(0.3, 0.1, 0.8, BACK, "three"), head: [-0.06, 0.05, 0.06], face: { oneBrow: 0.6 } },
    ],
    face: { oneBrow: 0.45, lids: 0.18, smirk: 0.15 }, blink: { everyMs: 3400, shutMs: 200 }, gaze: 0.25, lips: { jaw: 1, spread: 1.2, round: 0.7, teeth: 1.1 },
    holdMs: 2200, afterPauseMs: 1100, slotMs: 2500, moveMs: 330, spring: 0.6, arc: [0.05, 0.15, 0.1], drift: 0.7, nod: 3, right: 0.85,
  },
  chatty: {
    label: "Warm and chatty", group: "People", hint: "A wide toothy smile, loose wrists, a hand on the belly, never still",
    rest: [h(-0.05, -0.95, 0.75, UP_IN, "loose"), h(-0.5, -1.2, 0.56, BACK, "soft")],
    gestures: [
      { hand: h(0.4, -0.38, 0.72, FRONT, "loose", { bend: -0.5 }), move: { kind: "flap", size: 0.4, ms: 480 }, head: [0.02, 0.18, 0.14], lean: 0.05, face: { smile: 0.75, cheeks: 0.6 } },
      { hand: h(-0.4, -0.72, 0.58, BACK, "thumb"), head: [-0.08, -0.12, 0.12], lean: -0.05, face: { innerBrows: 0.6, smile: 0.7 } },
      { hand: h(0.62, 0.42, 0.55, FRONT, "soft"), move: { kind: "shake", size: 0.13, ms: 420 }, head: [-0.04, 0.12, 0.2], face: { smile: 0.95, squint: 0.5, cheeks: 0.8 } },
      { hand: on(-0.46, -1.08, 0.58, BACK, "soft"), move: { kind: "pump", size: 0.05, ms: 260 }, head: [-0.2, 0, 0.1], lean: -0.08, face: { smile: 1, squint: 0.7, lids: 0.5, cheeks: 1, jaw: 0.25 } },
      { hand: h(0.3, -0.66, 0.95, UP, "loose"), other: h(0.22, -0.85, 0.9, UP, "loose"), move: { kind: "pump", size: 0.09, ms: 700 }, head: [0.06, 0.16, -0.16], lean: 0.06, face: { innerBrows: 0.45, smile: 0.6 } },
    ],
    face: { smile: 0.6, cheeks: 0.45, innerBrows: 0.3, teeth: 0.25 }, blink: { everyMs: 3000, shutMs: 300, onPose: 0.3, onPoseMs: 420 }, gaze: 0.6, lips: { jaw: 1.1, spread: 1.7, round: 0.4, teeth: 1.6 },
    holdMs: 780, afterPauseMs: 560, slotMs: 1000, moveMs: 420, spring: 0.9, arc: [0.12, 0.18, 0.1], drift: 2.2, nod: 1.6, rock: { size: 0.06, ms: 2100 },
  },
  shy: {
    label: "Shy and curious", group: "People", hint: "Fiddling fingers, a hand at the mouth, looks away and back",
    rest: [on(-0.42, -0.86, 0.6, IN_BACK, "tips"), on(-0.42, -0.94, 0.58, IN_BACK, "tips")],
    gestures: [
      { hand: on(-0.4, -0.72, 0.62, IN_BACK, "tips"), other: on(-0.42, -0.84, 0.6, UP_IN, "loose"), move: { kind: "flap", size: 0.16, ms: 380 }, head: [0.16, 0.2, 0.18], face: { innerBrows: 0.7, press: 0.35, look: [0.7, -0.6] } },
      { hand: on(-0.34, -0.06, 0.62, UP_IN, "loose"), head: [0.1, -0.22, 0.24], face: { innerBrows: 0.6, wide: 0.4, pout: 0.2, look: [-0.8, 0.1] } },
      { hand: on(-0.98, -0.78, 0.52, BACK, "soft"), other: on(0.1, -1.7, 0.3, IN_BACK, "loose"), head: [0.12, -0.3, -0.16], lean: 0.03, face: { oneBrow: 0.5, smirk: 0.35, look: [-0.6, -0.5] } },
      { hand: h(0.05, -0.4, 0.72, FRONT, "soft"), move: { kind: "wag", size: 0.22, ms: 380 }, head: [0.08, 0.1, 0.22], face: { smile: 0.45, innerBrows: 0.8 } },
      { hand: h(0.3, 0.55, 0.1, FRONT, "cup", { elbow: 0.8 }), head: [-0.02, 0.34, 0.2], lean: 0.08, face: { wide: 0.7, outerBrows: 0.7, look: [0.9, 0.2] } },
    ],
    face: { innerBrows: 0.5, wide: 0.12, press: 0.4, smirk: 0.15 }, blink: { everyMs: 2200, shutMs: 110, twice: true }, gaze: 1, lips: { jaw: 0.6, spread: 0.5, round: 1.2, teeth: 0.4 },
    holdMs: 1400, afterPauseMs: 820, slotMs: 1700, moveMs: 460, spring: 0.3, arc: [-0.05, 0, 0.05], drift: 1.5, nod: 0.6,
  },
  sad: {
    label: "Heavy-hearted", group: "People", hint: "Eyes shut on long words, brows that peak, hands that give up",
    rest: [HANG, h(0.12, -1.8, 0.22, IN_BACK, "loose")],
    gestures: [
      { hand: h(0.14, -1.78, 0.34, IN_BACK, "loose"), head: [0.42, 0.14, 0.14], lean: 0.11, face: { lids: 1, innerBrows: 1, sad: 1 } },
      { hand: h(0.3, -1.28, 0.98, UP, "loose", { bend: -0.3 }), other: "same", head: [0.14, 0.1, 0.22], lean: 0.05, face: { innerBrows: 1, sad: 1, lids: 0.3 } },
      { hand: on(0.02, 0.3, 0.42, IN, "soft", { elbow: 0.1 }), head: [0.36, -0.1, -0.08], lean: 0.1, face: { lids: 1, frown: 0.4, sad: 1 } },
      { hand: on(-0.5, -1.18, 0.6, IN_BACK, "fist"), other: on(-0.42, -1.26, 0.62, BACK, "soft"), head: [0.26, -0.24, -0.16], lean: 0.06, face: { innerBrows: 0.8, sad: 0.9, lids: 0.6, look: [-0.7, -0.6] } },
    ],
    face: { innerBrows: 0.8, sad: 0.85, lids: 0.45, lowerTeeth: 0.1 }, blink: { everyMs: 4600, shutMs: 700 }, gaze: 0.2, lips: { jaw: 0.8, spread: 0.4, round: 1, teeth: 0.2 },
    holdMs: 2100, afterPauseMs: 1250, slotMs: 2500, moveMs: 1000, spring: 0, arc: [0, -0.15, 0], drift: 0.8, nod: 0.5,
  },
  deadpan: {
    label: "Deadpan", group: "People", hint: "Folded arms, half-shut eyes, a long blink before every line",
    rest: [on(-0.86, -0.56, 0.72, BACK, "soft"), on(-0.8, -1.02, 0.66, BACK, "soft")],
    gestures: [
      { hand: on(-0.86, -0.56, 0.72, BACK, "soft"), other: on(-0.8, -1.02, 0.66, BACK, "soft"), head: [0.03, 0.02, 0], face: { lids: 0.55 } },
      { hand: on(0.12, -0.62, 1.05, UP, "soft"), other: on(-0.8, -1.02, 0.66, BACK, "soft"), head: [0.02, 0.2, 0], face: { oneBrow: 0.8, lids: 0.5 } },
      { hand: on(-0.86, -0.56, 0.72, BACK, "soft"), other: on(-0.8, -1.02, 0.66, BACK, "soft"), head: [-0.02, 0.44, 0], face: { lids: 0.6, press: 0.4, look: [0.8, 0] } },
      { hand: on(-0.86, -0.56, 0.72, BACK, "soft"), other: on(-0.8, -1.02, 0.66, BACK, "soft"), head: [0.08, 0, 0.06], face: { lids: 0, wide: 0.45, stretch: 0.25 } },
    ],
    face: { lids: 0.5, stretch: 0.18, press: 0.1, sad: 0.4 }, blink: { everyMs: 5200, shutMs: 340, onPose: 1, onPoseMs: 330 }, gaze: 0.1, lips: { jaw: 0.6, spread: 1.4, round: 0.3, teeth: 0.9 },
    holdMs: 1900, afterPauseMs: 1100, slotMs: 2200, moveMs: 420, spring: 0, arc: [0, 0, 0.1], drift: 0.2, nod: 0.3,
  },
  cartoon: {
    label: "Cartoon", group: "Cartoons", hint: "A snappy pose for each phrase, heavy eyelids, thick brows",
    rest: [HANG, h(-0.42, -1.16, 0.62, BACK, "soft")],
    gestures: [
      { hand: h(0.72, -0.5, 0.85, UP_FRONT, "flat"), other: "same", head: [-0.08, 0.12, 0.18], lean: -0.03, face: { outerBrows: 0.6, innerBrows: 0.5 } },
      { hand: h(0.18, -0.02, 1.35, DOWN, "point"), head: [0.17, -0.1, -0.1], lean: 0.1, face: { frown: 0.8, lids: 0.35 } },
      { hand: h(0.92, -0.28, 0.6, UP, "soft"), head: [0, 0.38, -0.13], face: { oneBrow: 0.95, oneFrown: 0.5, lids: 0.4 } },
      { hand: on(0.42, 0.78, 0.3, IN, "soft"), other: "same", head: [-0.22, -0.08, 0.12], lean: -0.07, face: { innerBrows: 1, wide: 0.5, lids: 0 } },
      { hand: on(-0.5, -0.5, 0.52, BACK, "soft"), head: [-0.08, -0.26, 0.2], lean: -0.03, face: { oneBrow: 0.7, innerBrows: 0.3 } },
      { hand: h(0.2, -0.25, 1.3, FRONT, "flat", { bend: 0.6 }), head: [0.15, 0.1, 0.09], lean: 0.08, face: { frown: 0.5, lids: 0.45 } },
    ],
    face: { lids: 0.3, teeth: 0.12 }, blink: { everyMs: 3600, shutMs: 140, onPose: 0.55, onPoseMs: 280 }, gaze: 0.5, lips: { jaw: 1, spread: 1, round: 1, teeth: 1 },
    holdMs: 1000, afterPauseMs: 600, slotMs: 1400, moveMs: 360, spring: 1, arc: [0, 0, 0.1], drift: 1, nod: 1,
  },
  "cartoon-big": {
    label: "Cartoon, big", group: "Cartoons", hint: "Arms thrown wide and high, hands on the hips, a huge mouth",
    rest: [on(0.36, -1.2, 0.2, IN_BACK, "fist", { elbow: 1.35 }), on(0.26, -1.2, 0.2, IN_BACK, "fist", { elbow: 1.35 })],
    gestures: [
      { hand: h(1.55, 0.35, 0.5, UP_FRONT, "flat"), other: "same", head: [-0.2, 0.1, 0.2], lean: -0.1, face: { outerBrows: 1, innerBrows: 0.6, wide: 0.7 } },
      { hand: h(0.5, 1.72, 0.3, FRONT, "point"), other: on(0.36, -1.2, 0.2, IN_BACK, "fist", { elbow: 1.35 }), head: [-0.3, 0.2, 0.16], lean: -0.06, face: { frown: 0.9, smile: 0.4, look: [0.4, 0.8] } },
      { hand: h(0.35, 0.1, 1.55, FRONT, "flat", { bend: 0.5 }), other: "same", head: [0.2, 0, -0.1], lean: 0.16, face: { frown: 0.8, wide: 0.6, stretch: 0.3 } },
      { hand: h(1.05, 0.72, 0.1, IN, "fist", { elbow: 1.5 }), other: "same", head: [-0.08, 0.34, 0.1], face: { frown: 0.5, smile: 0.6, puff: 0.3, squint: 0.3 } },
      { hand: h(-0.75, -0.3, 0.75, BACK, "flat"), other: h(1.4, 0.2, 0.6, UP, "flat"), head: [0.05, -0.45, -0.2], lean: 0.05, face: { oneBrow: 1, oneFrown: 0.8, smirk: 0.5 } },
    ],
    face: { outerBrows: 0.3, wide: 0.25, lids: 0.05 }, blink: { everyMs: 3000, shutMs: 160, onPose: 0.4, onPoseMs: 220 }, gaze: 0.5, lips: { jaw: 1.4, spread: 1.1, round: 1.4, teeth: 1.2 },
    holdMs: 1150, afterPauseMs: 700, slotMs: 1600, moveMs: 420, spring: 1.9, arc: [0.2, 0.2, 0.1], drift: 1, nod: 1.2,
  },
  "cartoon-calm": {
    label: "Cartoon, calm", group: "Cartoons", hint: "One arm loose by the side, low pats and slow shrugs, sleepy eyes",
    rest: [h(0.2, -1.78, 0.25, IN_BACK, "loose"), on(0.12, -1.58, 0.06, IN, "loose", { elbow: 0.9 })],
    gestures: [
      { hand: h(0.22, -1.02, 1.12, DOWN, "flat"), move: { kind: "chop", size: 0.06, ms: 1100 }, head: [0.08, 0.05, 0.04], face: { lids: 0.55, smile: 0.25 } },
      { hand: h(0.55, -1.12, 0.8, UP, "loose"), head: [0.02, 0.16, 0.12], lean: -0.02, face: { innerBrows: 0.4, press: 0.35, lids: 0.35 } },
      { hand: on(-0.32, -0.12, 0.62, IN_BACK, "point"), head: [0.06, -0.12, 0.14], face: { oneBrow: 0.4, lids: 0.45, look: [0.5, 0.6] } },
      { hand: h(0, -1.15, 1.02, IN, "two"), head: [0.04, -0.14, -0.05], face: { lids: 0.4, smirk: 0.35 } },
    ],
    face: { lids: 0.42, smile: 0.35, oneBrow: 0.15 }, blink: { everyMs: 4200, shutMs: 460 }, gaze: 0.3, lips: { jaw: 0.7, spread: 0.9, round: 0.9, teeth: 0.6 },
    holdMs: 2000, afterPauseMs: 1100, slotMs: 2400, moveMs: 650, spring: 0.2, arc: [0.05, 0.05, 0.05], drift: 0.9, nod: 0.6, right: 0.9,
  },
  "cartoon-fast": {
    label: "Cartoon, fast", group: "Cartoons", hint: "Chops, finger counts and wagging fingers, a tight busy face",
    rest: [h(0.05, -0.7, 0.85, IN, "flat"), h(-0.1, -0.88, 0.85, IN, "flat")],
    gestures: [
      { hand: h(0.05, -0.3, 1.2, IN, "flat"), other: h(-0.15, -0.95, 0.8, IN, "flat"), move: { kind: "chop", size: 0.2, ms: 300 }, head: [0.12, 0.05, 0], lean: 0.08, face: { frown: 0.6, squint: 0.4 } },
      { hand: h(0.32, 0.2, 0.75, FRONT, "two"), head: [-0.02, 0.12, 0.08], face: { outerBrows: 0.7, press: 0.2 } },
      { hand: h(0.36, 0.05, 1.1, FRONT, "point"), move: { kind: "wag", size: 0.4, ms: 260 }, head: [0.08, -0.12, -0.14], lean: 0.06, face: { frown: 0.7, pout: 0.3 } },
      { hand: h(0.75, -0.72, 0.95, DOWN, "flat"), other: "same", move: { kind: "flap", size: 0.3, ms: 240 }, head: [-0.04, 0.2, 0.1], face: { oneBrow: 0.8, stretch: 0.35 } },
      { hand: h(-0.3, -0.18, 1, BACK, "horns"), head: [0.04, -0.22, 0.05], face: { innerBrows: 0.6, wide: 0.4 } },
    ],
    face: { frown: 0.25, squint: 0.22, stretch: 0.12 }, blink: { everyMs: 1700, shutMs: 80 }, gaze: 0.9, lips: { jaw: 0.85, spread: 1.5, round: 0.6, teeth: 1.2 },
    holdMs: 620, afterPauseMs: 420, slotMs: 850, moveMs: 240, spring: 1.1, arc: [0, 0.1, 0.05], drift: 1.2, nod: 1.4,
  },
  wacky: {
    label: "Wacky TV cartoon", group: "Cartoons", hint: "Eyes shut, a jump to a new extreme, then a hold: clenched grins, a smug half-shut look, a plea with open palms",
    rest: [h(0.42, -1.5, 0.2, DOWN, "flat", { bend: 0.9 }), h(0.42, -1.5, 0.2, DOWN, "flat", { bend: 0.9 })],
    gestures: [
      { hand: h(0.12, 1.86, 0.15, FRONT, "point"), head: [-0.14, 0.2, 0.34], face: { smile: 1, teeth: 0.7, lowerTeeth: 0.7, lids: 1, outerBrows: 0.8 } },
      { hand: on(0.02, 0.36, 0.36, IN, "flat", { elbow: 0.35 }), other: "same", head: [-0.12, 0, -0.26], lean: -0.05, face: { wide: 1, innerBrows: 1, outerBrows: 1, jaw: 0.4, smile: 0 } },
      { hand: h(1.75, 0.12, 0.15, DOWN, "flat"), other: "same", head: [0, 0.1, 0.4], face: { smile: 1, teeth: 0.8, lowerTeeth: 0.8, wide: 0.9 } },
      { hand: h(1.45, 0.4, 0.7, FRONT, "point"), head: [0.05, -0.2, -0.3], face: { smile: 0, frown: 1, lids: 0.35, sneer: 0.4, teeth: 0.6, lowerTeeth: 0.5, wide: 0 } },
      { hand: h(0.62, 0.25, 0.4, FRONT, "flat"), other: "same", move: { kind: "wag", size: 0.35, ms: 160 }, head: [0.12, 0, 0.2], face: { smile: 0.9, wide: 1, teeth: 0.8, lowerTeeth: 0.6, oneBrow: 0.8 } },
      { hand: h(1.15, -0.72, 0.6, UP, "flat"), other: "same", head: [-0.06, 0.1, 0.16], face: { smile: 0, innerBrows: 1, wide: 0.9, stretch: 0.2, teeth: 0.55, lowerTeeth: 0.4 } },
      { hand: h(0.8, -1.2, 0.6, DOWN, "flat"), other: "same", head: [-0.16, 0.26, 0.22], face: { smile: 1, smirk: 0.5, lids: 0.5, wide: 0, teeth: 0.7, lowerTeeth: 0.4, oneBrow: 0.6 } },
    ],
    face: { smile: 0.75, teeth: 0.5, lowerTeeth: 0.45, wide: 0.6, outerBrows: 0.4 }, blink: { everyMs: 2400, shutMs: 70, onPose: 0.7, onPoseMs: 150 }, gaze: 0.3, lips: { jaw: 1.4, spread: 1.4, round: 1.2, teeth: 1.6 },
    holdMs: 1150, afterPauseMs: 500, slotMs: 1350, moveMs: 240, spring: 1.6, arc: [0.35, -0.1, 0.5], drift: 0.2, nod: 1.6, mouthStepMs: 80,
  },
  "slow-burn": {
    label: "Slow burn", group: "Cartoons", hint: "Tight claws and narrow eyes, then a burst with a glare, then a forced smile",
    rest: [h(-0.36, -0.62, 0.68, IN_BACK, "claw"), h(-0.36, -0.7, 0.66, IN_BACK, "claw")],
    gestures: [
      { hand: on(0.12, 0.8, 0.28, IN, "claw", { elbow: 0.75 }), other: "same", head: [0.2, 0.04, 0.03], lean: 0.04, face: { lids: 0.75, frown: 0.7, press: 0.6 } },
      { hand: h(1.35, -0.1, 0.8, UP_FRONT, "claw"), other: "same", move: { kind: "tremble", size: 0.05, ms: 80 }, head: [0.12, 0, 0.04], lean: 0.18, time: 0.45, face: { wide: 1, squint: 0, lids: 0, frown: 1, sneer: 0.8, teeth: 0.7, lowerTeeth: 0.6 } },
      { hand: on(-0.26, -0.36, 0.74, IN, "tips", { bend: 0.2 }), other: "same", head: [0.02, 0.16, 0.12], face: { smile: 0.6, frown: 0.4, squint: 0.5, lids: 0.3 } },
      { hand: h(0.34, 0.1, 0.72, BACK, "claw"), other: h(-0.36, -0.7, 0.66, IN_BACK, "claw"), move: { kind: "tremble", size: 0.03, ms: 100 }, head: [0.1, -0.12, -0.08], lean: 0.04, face: { oneBrow: 0.8, oneFrown: 0.7, sneer: 0.4, lids: 0.35 } },
      { hand: h(1.1, 0.95, 0.5, FRONT, "claw"), other: "same", move: { kind: "tremble", size: 0.05, ms: 80 }, head: [-0.14, 0, -0.06], lean: 0.02, time: 0.45, face: { wide: 1, squint: 0, lids: 0, frown: 1, sneer: 0.6, teeth: 0.8, jaw: 0.3 } },
    ],
    inOrder: true,
    face: { frown: 0.45, squint: 0.45, lids: 0.25, press: 0.2, sad: 0.35 }, blink: { everyMs: 5000, shutMs: 240 }, gaze: 0.15, lips: { jaw: 0.95, spread: 1, round: 0.8, teeth: 1.5, crooked: 0.35 },
    holdMs: 1250, afterPauseMs: 900, slotMs: 1500, moveMs: 780, spring: 0.6, arc: [0, -0.1, 0.1], drift: 0.6, nod: 1.2,
  },
  film: {
    label: "Feature film", group: "Cartoons", hint: "The head leads, hands follow in wide curves, a lopsided mouth, eyes that shut on a hard word",
    rest: [h(0.22, -1.35, 0.75, IN_BACK, "soft"), h(0.1, -1.6, 0.4, IN_BACK, "loose")],
    gestures: [
      { hand: h(1.05, -0.62, 1, UP, "soft", { bend: 0.2 }), other: h(-0.3, -0.75, 0.75, BACK, "soft"), head: [0.06, 0.34, -0.2], lean: 0.04, face: { oneBrow: 0.8, smirk: 0.5, look: [0.4, 0] } },
      { hand: h(0.85, 0.85, 0.55, UP_FRONT, "soft", { bend: 0.3 }), other: h(0.7, -0.9, 0.8, UP, "soft"), head: [-0.24, 0.24, 0.24], lean: -0.08, face: { innerBrows: 0.8, lids: 1, smile: 0.35 } },
      { hand: on(-0.62, -0.52, 0.62, BACK, "soft"), other: h(0.8, -1, 0.7, UP_FRONT, "soft"), head: [0.1, -0.36, -0.22], lean: 0.02, face: { innerBrows: 0.7, sad: 0.3, look: [-0.3, 0.3] } },
      { hand: h(0.55, -0.1, 1.3, IN, "soft", { bend: -0.4 }), head: [0.14, 0.12, 0.2], lean: 0.12, face: { oneBrow: 0.9, oneFrown: 0.4, smirk: 0.7 } },
      { hand: on(0.2, 1.05, 0.2, BACK, "loose", { elbow: 1.1 }), other: h(0.3, -1.2, 0.8, UP, "loose"), head: [0.16, -0.2, 0.26], face: { innerBrows: 0.9, stretch: 0.3, squint: 0.3 } },
    ],
    face: { oneBrow: 0.2, smirk: 0.2 }, blink: { everyMs: 3200, shutMs: 180, onPose: 0.6, onPoseMs: 350 }, gaze: 0.8, lips: { jaw: 1.15, spread: 0.9, round: 1.2, teeth: 0.9, crooked: 0.6 },
    holdMs: 950, afterPauseMs: 920, slotMs: 1500, moveMs: 620, trailMs: 120, staggerMs: 70, spring: 0.9, arc: [0.35, 0.25, 0.1], drift: 2, nod: 0.9,
  },
  cutout: {
    label: "Cut-out cartoon", group: "Cartoons", hint: "Flat arms that swing like paper, tilting head, wide eyes, a mouth that swaps drawings",
    rest: [h(0.36, -1.76, 0.05, BACK, "flat"), h(0.36, -1.76, 0.05, BACK, "flat")],
    gestures: [
      { hand: h(0.36, -1.76, 0.05, BACK, "flat"), head: [-0.03, 0.2, 0.33], face: { innerBrows: 0.4 } },
      { hand: h(1.2, -0.95, 0.05, BACK, "flat", { elbow: 0.7 }), head: [0, 0.1, -0.3], face: { outerBrows: 0.6, smile: 0.5 } },
      { hand: h(0.36, -1.76, 0.05, BACK, "flat"), head: [0.1, -0.24, -0.2], lean: 0.08, face: { oneBrow: 0.9, look: [-0.5, 0] } },
      { hand: h(0.95, 0.78, 0.05, FRONT, "flat", { elbow: 1.3 }), head: [-0.04, 0.08, 0.24], face: { wide: 1, outerBrows: 0.9 } },
      { hand: on(0.1, -1.2, 0.05, IN, "flat", { elbow: 1.3 }), other: "same", head: [0.04, 0, -0.24], face: { frown: 0.6, smile: 0.1 } },
    ],
    face: { wide: 0.55, smile: 0.35 }, blink: { everyMs: 2600, shutMs: 80 }, gaze: 0.2, lips: { jaw: 1.15, spread: 1.1, round: 1.3, teeth: 0.8 },
    holdMs: 1300, afterPauseMs: 700, slotMs: 1600, moveMs: 380, spring: 0.7, arc: [0, 0, 0], drift: 0.3, nod: 1.6, mouthStepMs: 80,
  },
  retro: {
    label: "Retro cartoon", group: "For fun", hint: "Rubber arms that conduct the beat, thumbs in the braces, a big round smile",
    rest: [on(-0.12, -0.55, 0.42, BACK, "thumb", { elbow: 1.2 }), on(-0.12, -0.55, 0.42, BACK, "thumb", { elbow: 1.2 })],
    gestures: [
      { hand: h(0.62, 0.12, 0.8, DOWN_FRONT, "pinch"), other: "same", move: { kind: "circle", size: 0.24, ms: 960 }, head: [-0.08, 0.1, 0.16], face: { smile: 0.9, lids: 0.9, outerBrows: 0.5 } },
      { hand: on(0.06, 1.36, 0.3, DOWN, "pinch", { elbow: 1.3 }), move: { kind: "pump", size: 0.12, ms: 480 }, head: [0.1, 0.14, 0.24], face: { smile: 0.8, lids: 0.1, oneBrow: 0.7 } },
      { hand: h(1.28, -0.5, 0.3, DOWN, "soft", { bend: 0.4, elbow: 1.2 }), other: h(1.28, 0.3, 0.3, UP, "soft", { elbow: 1.2 }), move: { kind: "pump", size: 0.2, ms: 960 }, head: [0, 0.2, -0.24], face: { smile: 1, wide: 0.6 } },
      { hand: on(-0.12, -0.55, 0.42, BACK, "thumb", { elbow: 1.2 }), other: "same", head: [-0.12, 0.24, 0.12], lean: -0.08, face: { smile: 0.8, puff: 0.4, lids: 0.6 } },
    ],
    face: { smile: 0.7, cheeks: 0.7, outerBrows: 0.4, wide: 0.25 }, blink: { everyMs: 1920, shutMs: 180 }, gaze: 0.3, lips: { jaw: 1.2, spread: 0.8, round: 1.7, teeth: 0.5 },
    holdMs: 960, afterPauseMs: 520, slotMs: 1100, moveMs: 340, spring: 2, arc: [0.25, 0.1, 0], drift: 0.3, nod: 1, rock: { size: 0.11, ms: 960 },
  },
  puppet: {
    label: "Puppet", group: "For fun", hint: "Mitten hands on sticks, a face that never changes, only the jaw flaps, in steps",
    rest: [h(0.02, -0.98, 0.72, DOWN, "cup"), h(0.02, -0.98, 0.72, DOWN, "cup")],
    gestures: [
      { hand: h(0.78, 0.62, 0.45, FRONT, "cup"), other: "same", move: { kind: "shake", size: 0.12, ms: 332 }, head: [-0.2, 0, 0.16] },
      { hand: on(-0.2, -0.55, 0.98, IN, "cup"), other: "same", move: { kind: "shake", size: 0.12, ms: 332 }, head: [0.14, 0, -0.12], lean: 0.1 },
      { hand: h(0.7, -0.35, 0.8, DOWN, "cup"), other: h(0.02, -0.98, 0.72, DOWN, "cup"), move: { kind: "chop", size: 0.16, ms: 415 }, head: [0, 0.55, 0.1] },
      { hand: on(0.12, 1.12, 0.22, DOWN, "cup", { elbow: 1.2 }), other: "same", head: [0.24, 0, 0.12], lean: 0.12 },
    ],
    face: { wide: 0.3, smile: 0.2, look: [0, 0] }, blink: { everyMs: 0, shutMs: 0 }, gaze: 0, lips: { jaw: 1.1, spread: 0, round: 0, teeth: 0 },
    holdMs: 900, afterPauseMs: 500, slotMs: 1200, moveMs: 250, spring: 0.8, arc: [0, 0.1, 0], drift: 0.6, nod: 3, jawOnly: true, stepMs: 83,
  },
  robot: {
    label: "Robot", group: "For fun", hint: "Right angles, one joint after the other, a blank face that clicks",
    rest: [h(0.12, -1, 0.92, IN, "flat", { elbow: 0.05 }), h(0.12, -1, 0.92, IN, "flat", { elbow: 0.05 })],
    gestures: [
      { hand: h(1, 0.92, 0, FRONT, "flat", { elbow: 1.57 }), other: h(1, -0.92, 0, BACK, "flat", { elbow: 1.57 }), head: [0, 0.5, 0], face: { oneBrow: 0.9 } },
      { hand: h(0.12, -0.05, 1.85, DOWN, "flat"), other: "same", head: [0, 0, 0], face: { wide: 0.6 } },
      { hand: h(1, 0, 0.92, UP, "flat", { elbow: 1.57 }), other: h(0.12, -1, 0.92, IN, "flat", { elbow: 0.05 }), head: [0, 0.8, 0], face: { frown: 0.6 } },
      { hand: h(0.12, -1, 0.92, DOWN, "flat", { elbow: 0.05 }), other: h(0.42, 0.1, 0.5, FRONT, "flat", { elbow: 0.3 }), head: [0.2, -0.4, 0.3], face: { lids: 0.5 } },
    ],
    face: { wide: 0.12, press: 0.35, look: [0, 0] }, blink: { everyMs: 2200, shutMs: 100 }, gaze: 0, lips: { jaw: 0.6, spread: 0, round: 0, teeth: 0 },
    holdMs: 1100, afterPauseMs: 620, slotMs: 1400, moveMs: 320, staggerMs: 160, spring: 0, arc: [0, 0, 0], drift: 0, nod: 0, jawOnly: true,
  },
};
export const TALK_STYLES = Object.keys(TALK_PRESETS) as TalkStyle[];
