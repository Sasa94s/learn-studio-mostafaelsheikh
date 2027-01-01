/**
 * The poses and feelings of a simple figure, and the move from one to the next. A pose is numbers
 * only (where the hips, feet and hands are), so two poses blend into every picture between them,
 * and a pose is the same picture for the same time. See docs/Simple-Figures.md.
 *
 * Lengths are in hundredths of an adult's height. Feet and hips are measured from the ground
 * between the feet (x to the figure's left hand side of the picture is negative, height upwards).
 * Hands are measured from the middle of the shoulders, x to the right and y downwards, and lean
 * with the body. Every pose is drawn facing right or the viewer; `mirrored` turns it around.
 */
import { backOut } from "@/lib/motion/easing";

export type Pt = readonly [x: number, y: number];
export type HandShape = "mitten" | "fist" | "point";
export type Support = "none" | "stool" | "desk";

export interface Pose {
  hip: Pt;
  /** Degrees from upright, to the right. */
  lean: number;
  /** The shoulders go up by this much, as in a shrug. */
  lift: number;
  /** Where the face looks, -1 (left) to 1 (right), its tilt in degrees, and how far it is bowed. */
  turn: number;
  tilt: number;
  nod: number;
  handL: Pt;
  handR: Pt;
  /** The side an elbow or a knee bends to, as a direction. */
  elbowL: Pt;
  elbowR: Pt;
  footL: Pt;
  footR: Pt;
  knees: Pt;
  /** Where the shoes point: 1 right, -1 left, 0 each to its own side. */
  toes: number;
  shapeL: HandShape;
  shapeR: HandShape;
  support: Support;
}

const STAND: Pose = {
  hip: [0, 47], lean: 0, lift: 0, turn: 0, tilt: 0, nod: 0,
  handL: [-8.2, 29.6], handR: [8.2, 29.6], elbowL: [-1, 0.5], elbowR: [1, 0.5],
  footL: [-4.6, 0], footR: [4.6, 0], knees: [1, -0.2], toes: 0,
  shapeL: "mitten", shapeR: "mitten", support: "none",
};
const pose = (over: Partial<Pose>): Pose => ({ ...STAND, ...over });
const wave = (ms: number, periodMs: number, shift = 0) => Math.sin((ms / periodMs + shift) * Math.PI * 2);

export interface PoseEntry {
  id: string;
  label: string;
  /** What the pose says, for whoever picks one for a sentence. */
  use: string;
  at: (ms: number) => Pose;
}

/** The pose library. A new pose is a new row; the tests find it by themselves. */
export const POSES: readonly PoseEntry[] = [
  { id: "stand", label: "Standing", use: "At rest, between two actions.", at: () => STAND },
  { id: "explain", label: "Explaining", use: "Says something with open hands.", at: (ms) => pose({ handL: [-15, 10 + wave(ms, 2300) * 0.9], handR: [16.5, 6.5 - wave(ms, 2300) * 0.9], elbowL: [-0.5, 1], elbowR: [0.5, 1], turn: 0.1 }) },
  { id: "point", label: "Pointing", use: "Shows something beside them.", at: () => pose({ handR: [28, 2], shapeR: "point", turn: 0.55, lean: 2 }) },
  { id: "present", label: "At the board", use: "Points up at a board or a chart behind them.", at: () => pose({ handR: [21, -17], shapeR: "point", elbowR: [1, 1], turn: 0.2, tilt: -3 }) },
  {
    id: "push", label: "Pushing", use: "Pushes something away, or holds it back.",
    at: (ms) => {
      const shove = wave(ms, 1100);
      return pose({ hip: [-3 + shove * 1.1, 43.5], lean: 19 + shove * 2, turn: 0.75, nod: 0.6, handL: [21, 4], handR: [23.5, 8], elbowL: [-0.3, 1], elbowR: [-0.3, 1], footL: [-18, 0], footR: [8, 0], toes: 1 });
    },
  },
  { id: "hold-head", label: "Holding the head", use: "Overwhelmed, or cannot stand a thought.", at: (ms) => pose({ lean: 4, tilt: 5 + wave(ms, 1700) * 2, nod: 1.6, handL: [-9, -17], handR: [10, -16.5], elbowL: [-1, 0.2], elbowR: [1, 0.2] }) },
  { id: "hands-on-chest", label: "Hands on the chest", use: "Speaks about themselves, or feels it.", at: () => pose({ tilt: -4, handL: [-2.6, 9.5], handR: [2.8, 11], elbowL: [-1, 1], elbowR: [1, 1] }) },
  { id: "sit", label: "Sitting", use: "Sits and listens, or waits.", at: () => pose({ hip: [-4, 26], lean: -2, turn: 0.45, handL: [6, 25], handR: [12.5, 26], elbowL: [-1, 0.5], elbowR: [-1, 0.5], footL: [9, 0], footR: [14, 0], knees: [1, -1], toes: 1, support: "stool" }) },
  { id: "at-desk", label: "At a desk", use: "A teacher or a researcher at work.", at: () => pose({ lean: 3, handL: [-12.5, 26], handR: [12.5, 26], support: "desk" }) },
  {
    id: "walk", label: "Walking", use: "Goes somewhere: move its place while it walks.",
    at: (ms) => {
      const a = (ms / 900) * Math.PI * 2;
      const foot = (p: number): Pt => [Math.cos(p) * 9, Math.max(0, Math.sin(p)) * 4.5];
      const hand = (p: number, x: number): Pt => [x + Math.cos(p) * 8.5, 28.6 - Math.abs(Math.cos(p)) * 1.8];
      return pose({ hip: [0, 45.2 + Math.cos(a * 2) * 0.7], lean: 4, turn: 0.75, footL: foot(a), footR: foot(a + Math.PI), handL: hand(a + Math.PI, -1), handR: hand(a, 2), elbowL: [-1, 0.4], elbowR: [-1, 0.4], toes: 1 });
    },
  },
  { id: "wave", label: "Waving", use: "Says hello or goodbye.", at: (ms) => pose({ handR: [17 + wave(ms, 520) * 3.6, -20], elbowR: [1, 1], tilt: -3 }) },
  { id: "think", label: "Thinking", use: "Wonders, or weighs two things.", at: () => pose({ handR: [5.6, -0.6], handL: [7, 13], elbowR: [0.4, 1], elbowL: [-1, 1], shapeR: "fist", turn: -0.25, tilt: 5, lean: -1 }) },
  { id: "cheer", label: "Cheering", use: "It worked.", at: (ms) => pose({ hip: [0, 47 - Math.abs(wave(ms, 900)) * 1.1], handL: [-16, -23.5], handR: [16, -23.5], shapeL: "fist", shapeR: "fist", tilt: -2 }) },
  { id: "shrug", label: "Shrugging", use: "Does not know, or does not mind.", at: () => pose({ lift: 1.6, tilt: 7, handL: [-19, 12], handR: [19, 12], elbowL: [-0.4, 1], elbowR: [0.4, 1] }) },
  { id: "slump", label: "Slumped", use: "Tired, sad or beaten.", at: (ms) => pose({ hip: [0, 45.2], lean: 9 + wave(ms, 3100) * 0.8, turn: 0.3, nod: 2.6, handL: [-5, 29], handR: [9.5, 29] }) },
];

export const poseById = (id: string): PoseEntry => POSES.find((p) => p.id === id) ?? POSES[0];

/** What the face shows, as numbers, so that one feeling turns into another. */
export interface Face {
  /** How open the eyes are: 1 as drawn, 0 shut, above 1 wide. */
  eyes: number;
  /** 1: the eyes are arcs, as in a laugh. */
  arcs: number;
  /** Where the eyes look inside the face, -1 to 1. */
  lookX: number;
  lookY: number;
  /** 0 to 1: how much the brows and the mouth show. */
  brows: number;
  /** The inner ends: below 0 raised (sad), above 0 lowered (angry). `skew` raises one brow. */
  browIn: number;
  browUp: number;
  skew: number;
  mouth: number;
  /** -1 a frown, 1 a smile. */
  curve: number;
  wide: number;
  open: number;
  /** 0 to 1: rings turn over the head. */
  dizzy: number;
}

const CALM: Face = { eyes: 1, arcs: 0, lookX: 0, lookY: 0, brows: 0, browIn: 0, browUp: 0, skew: 0, mouth: 0, curve: 0, wide: 1, open: 0, dizzy: 0 };
const face = (over: Partial<Face>): Face => ({ ...CALM, ...over });

export const FEELINGS: readonly { id: string; label: string; face: Face }[] = [
  { id: "calm", label: "Calm", face: CALM },
  { id: "happy", label: "Happy", face: face({ mouth: 1, curve: 1, wide: 1.15, open: 0.55, brows: 0.5, browUp: 0.5 }) },
  { id: "glad", label: "Pleased", face: face({ arcs: 1, mouth: 1, curve: 0.8 }) },
  { id: "sad", label: "Sad", face: face({ brows: 1, browIn: -1, mouth: 1, curve: -0.8, wide: 0.8, lookY: 0.5, eyes: 0.8 }) },
  { id: "worried", label: "Worried", face: face({ brows: 1, browIn: -0.7, browUp: 0.6, mouth: 1, curve: -0.25, wide: 0.6, eyes: 1.15 }) },
  { id: "angry", label: "Angry", face: face({ brows: 1, browIn: 1, browUp: -0.5, mouth: 1, curve: -0.45, wide: 0.9, eyes: 0.85 }) },
  { id: "surprised", label: "Surprised", face: face({ brows: 1, browUp: 1.4, eyes: 1.45, mouth: 1, wide: 0.42, open: 0.9 }) },
  { id: "thinking", label: "Thinking", face: face({ brows: 1, skew: 1, browUp: 0.3, lookX: 0.5, lookY: -0.7, mouth: 1, wide: 0.5, curve: 0.1 }) },
  { id: "proud", label: "Proud", face: face({ arcs: 1, brows: 1, browUp: 0.9, mouth: 1, curve: 1, wide: 1.1, open: 0.3 }) },
  { id: "dizzy", label: "Dizzy", face: face({ dizzy: 1, eyes: 0.7, brows: 1, browIn: -0.8, skew: 0.5, mouth: 1, curve: -0.2, wide: 0.7, lookY: 0.3 }) },
  { id: "tired", label: "Tired", face: face({ eyes: 0.32, brows: 1, browIn: -0.5, browUp: -0.6, mouth: 1, curve: -0.3, wide: 0.55, lookY: 0.6 }) },
];

export const feelingById = (id: string) => FEELINGS.find((f) => f.id === id) ?? FEELINGS[0];

const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const mixPt = (a: Pt, b: Pt, p: number): Pt => [lerp(a[0], b[0], p), lerp(a[1], b[1], p)];

/** The pose `p` of the way from one to another (0 to 1, a little over 1 while a hand overshoots). */
export function blendPose(a: Pose, b: Pose, p: number): Pose {
  if (p <= 0) return a;
  const body = Math.min(1, p);
  const late = body > 0.5;
  return {
    hip: mixPt(a.hip, b.hip, body), lean: lerp(a.lean, b.lean, body), lift: lerp(a.lift, b.lift, p),
    turn: lerp(a.turn, b.turn, body), tilt: lerp(a.tilt, b.tilt, p), nod: lerp(a.nod, b.nod, body),
    // A hand goes straight to its new place; the elbow finds its own way, so the arm keeps its length.
    handL: mixPt(a.handL, b.handL, p), handR: mixPt(a.handR, b.handR, p),
    elbowL: mixPt(a.elbowL, b.elbowL, body), elbowR: mixPt(a.elbowR, b.elbowR, body),
    footL: mixPt(a.footL, b.footL, body), footR: mixPt(a.footR, b.footR, body), knees: mixPt(a.knees, b.knees, body),
    toes: lerp(a.toes, b.toes, body),
    shapeL: late ? b.shapeL : a.shapeL, shapeR: late ? b.shapeR : a.shapeR, support: late ? b.support : a.support,
  };
}

export function blendFace(a: Face, b: Face, p: number): Face {
  const out = { ...a };
  for (const k of Object.keys(a) as (keyof Face)[]) out[k] = lerp(a[k], b[k], Math.min(1, Math.max(0, p)));
  return out;
}

export const MOVE_MS = 460;

/** How far a move has come `ms` after it began: the body eases, the hands arrive a little past and settle. */
export function moveProgress(ms: number, durationMs = MOVE_MS): { body: number; hands: number; dip: number } {
  const x = Math.min(1, Math.max(0, ms / Math.max(1, durationMs)));
  const body = x * x * (3 - 2 * x);
  return { body, hands: lerp(body, backOut(x), 0.45), dip: Math.sin(x * Math.PI) };
}
