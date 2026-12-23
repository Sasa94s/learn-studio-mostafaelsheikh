/**
 * Where a hand is, turned into the arm channels a model follows. A gesture says where the wrist
 * goes, which way the palm faces and what the fingers do; the elbow finds its own place.
 */

/** Away from the body, up, and toward the viewer. For a place it starts at the shoulder and 1 is the length of the upper arm; the middle of the body is at -0.57. */
export type Dir = readonly [out: number, up: number, front: number];

/** Curls of the thumb, index, middle, ring and little finger. */
export const HAND_SHAPES = {
  flat: [0, 0, 0, 0, 0],
  soft: [0.12, 0.12, 0.2, 0.26, 0.32],
  loose: [0.2, 0.3, 0.42, 0.5, 0.55],
  cup: [0.3, 0.38, 0.4, 0.4, 0.4],
  claw: [0.35, 0.55, 0.55, 0.55, 0.55],
  fist: [0.9, 1, 1, 1, 1],
  point: [0.7, 0, 0.95, 1, 1],
  gun: [0, 0, 0.95, 1, 1],
  thumb: [0, 1, 1, 1, 1],
  pinch: [0.75, 0.62, 0.3, 0.2, 0.12],
  tips: [0.7, 0.6, 0.6, 0.6, 0.6],
  two: [0.8, 0, 0, 1, 1],
  three: [0.8, 0, 0, 0, 1],
  horns: [0.8, 0, 1, 1, 0],
} as const;
export type HandShape = keyof typeof HAND_SHAPES;
const FINGERS = ["thumb", "index", "middle", "ring", "pinky"] as const;

export interface HandPose {
  at: Dir;
  /** Which way the palm faces. */
  palm: Dir;
  shape: HandShape;
  /** The wrist: back (+) or toward the palm (-), and toward the thumb (+). */
  bend?: number;
  tilt?: number;
  /** The elbow: 0 by the ribs, 1.5 level with the shoulder. */
  elbow?: number;
}

/** A hand pose as plain numbers, so two can be blended. The palm is a turn of the forearm, so a hand turns over the way an arm can. */
export type HandValues = Record<"out" | "up" | "front" | "roll" | "bend" | "tilt" | "elbow" | (typeof FINGERS)[number], number>;

export function mixHands(a: HandValues, b: HandValues, p: number): HandValues {
  const out = { ...a };
  for (const k of Object.keys(a) as (keyof HandValues)[]) out[k] = a[k] + (b[k] - a[k]) * p;
  return out;
}

type V = [number, number, number];
const dot = (a: Dir, b: Dir) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const plus = (a: Dir, b: Dir, k: number): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (a: Dir): V => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: Dir, b: Dir): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The forearm's length when the upper arm is 1. */
const FOREARM = 0.92;
const REACH = 1 + FOREARM - 0.03;

/** The upper arm and the forearm that reach a place, the elbow falling where it is told. */
function bones(at: Dir, elbow: number): { upper: V; fore: V } {
  const far = Math.min(REACH, Math.max(0.3, Math.hypot(...at)));
  const toward = unit(at);
  const along = (1 + far * far - FOREARM * FOREARM) / (2 * far);
  const away = Math.sqrt(Math.max(0, 1 - along * along));
  const pole: V = [Math.sin(elbow), -Math.cos(elbow), -0.3];
  const upper = plus([toward[0] * along, toward[1] * along, toward[2] * along], unit(plus(pole, toward, -dot(pole, toward))), away);
  return { upper, fore: unit(plus([toward[0] * far, toward[1] * far, toward[2] * far], upper, -1)) };
}

/** How far the hand turns about the forearm for its palm to face a way, with the same thumb and palm directions as rigPose's turnHand. */
function palmRoll(at: Dir, elbow: number, faces: Dir): number {
  const { upper, fore } = bones(at, elbow);
  const raw = plus([-upper[0], -upper[1], -upper[2]], [0, 0, 1], Math.max(0, dot(upper, fore)));
  const thumb = unit(plus(raw, fore, -dot(raw, fore)));
  return Math.atan2(dot(faces, thumb), dot(faces, cross(fore, thumb)));
}

export function handValues(p: HandPose): HandValues {
  const [thumb, index, middle, ring, pinky] = HAND_SHAPES[p.shape];
  const elbow = p.elbow ?? 0.35;
  return { out: p.at[0], up: p.at[1], front: p.at[2], roll: palmRoll(p.at, elbow, p.palm), bend: p.bend ?? 0, tilt: p.tilt ?? 0, elbow, thumb, index, middle, ring, pinky };
}

/** The arm and hand channels (see rigPose) that put one wrist where the pose says. */
export function armChannels(side: "L" | "R", h: HandValues): Record<string, number> {
  const { upper, fore } = bones([h.out, h.up, h.front], h.elbow);
  const out: Record<string, number> = {
    [`arm.${side}.raise`]: Math.acos(Math.min(1, Math.max(-1, -upper[1]))),
    [`arm.${side}.forward`]: upper[2],
    [`arm.${side}.out`]: upper[0],
    [`arm.${side}.foreDown`]: -fore[1],
    [`arm.${side}.foreForward`]: fore[2],
    [`arm.${side}.foreOut`]: fore[0],
    [`hand.${side}.roll`]: h.roll,
    [`hand.${side}.pitch`]: h.bend,
    [`hand.${side}.yaw`]: h.tilt,
  };
  for (const f of FINGERS) out[`hand.${side}.${f}.curl`] = Math.min(1, Math.max(0, h[f]));
  return out;
}
