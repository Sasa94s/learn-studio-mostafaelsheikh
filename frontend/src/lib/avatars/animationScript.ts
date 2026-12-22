/**
 * Animation scripts: turning what MediaPipe sees in a frame into rig-free channels, cleaning and
 * shrinking the channels, reading them back at any time, and keeping only the parts an avatar
 * shows. Pure code, so it is tested without a camera. See docs/Motion-Capture.md.
 */
import { emotionMomentProblems } from "./emotions";
import type { AnimationScript, BodyPart, ScriptTrack, VisibleParts } from "@/types/animationScript";

/** The 52 ARKit face blendshapes MediaPipe's face landmarker returns (its "_neutral" is skipped). */
export const ARKIT_BLENDSHAPES = [
  "browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft", "browOuterUpRight",
  "cheekPuff", "cheekSquintLeft", "cheekSquintRight",
  "eyeBlinkLeft", "eyeBlinkRight", "eyeLookDownLeft", "eyeLookDownRight", "eyeLookInLeft", "eyeLookInRight",
  "eyeLookOutLeft", "eyeLookOutRight", "eyeLookUpLeft", "eyeLookUpRight", "eyeSquintLeft", "eyeSquintRight",
  "eyeWideLeft", "eyeWideRight",
  "jawForward", "jawLeft", "jawOpen", "jawRight",
  "mouthClose", "mouthDimpleLeft", "mouthDimpleRight", "mouthFrownLeft", "mouthFrownRight", "mouthFunnel",
  "mouthLeft", "mouthLowerDownLeft", "mouthLowerDownRight", "mouthPressLeft", "mouthPressRight", "mouthPucker",
  "mouthRight", "mouthRollLower", "mouthRollUpper", "mouthShrugLower", "mouthShrugUpper", "mouthSmileLeft",
  "mouthSmileRight", "mouthStretchLeft", "mouthStretchRight", "mouthUpperUpLeft", "mouthUpperUpRight",
  "noseSneerLeft", "noseSneerRight",
] as const;

export const FINGERS = ["thumb", "index", "middle", "ring", "pinky"] as const;

export const VISIBLE_PARTS: Record<VisibleParts, BodyPart[]> = {
  face: ["face", "head"],
  "face-hands": ["face", "head", "hands", "arms"],
  "upper-body": ["face", "head", "hands", "arms", "torso"],
  "full-body": ["face", "head", "hands", "arms", "torso", "legs"],
};

export const VISIBLE_PARTS_LABELS: Record<VisibleParts, string> = {
  face: "Face only",
  "face-hands": "Face and hands",
  "upper-body": "Upper body",
  "full-body": "Full body",
};

export const VISIBLE_PARTS_IDS = Object.keys(VISIBLE_PARTS) as VisibleParts[];

/** The part a channel belongs to, from its first name segment. */
export function partOf(channel: string): BodyPart | null {
  const head = channel.split(".")[0];
  switch (head) {
    case "face":
      return "face";
    case "head":
      return "head";
    case "hand":
      return "hands";
    case "arm":
      return "arms";
    case "body":
      return "torso";
    case "leg":
      return "legs";
    default:
      return null;
  }
}

// ------------------------------------------------------------------ frame to channels

export type Vec3 = { x: number; y: number; z: number };
export type Frame = Record<string, number>;

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const scale = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const len = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
const mid = (a: Vec3, b: Vec3): Vec3 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: Vec3): Vec3 => {
  const l = len(a) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
/** Angle between two vectors, 0 - PI. */
export function angle(a: Vec3, b: Vec3): number {
  const d = dot(a, b) / ((len(a) || 1) * (len(b) || 1));
  return Math.acos(Math.max(-1, Math.min(1, d)));
}

/** Face blendshape scores to `face.*` channels. */
export function faceChannels(categories: { categoryName: string; score: number }[]): Frame {
  const out: Frame = {};
  const known = new Set<string>(ARKIT_BLENDSHAPES);
  for (const c of categories) if (known.has(c.categoryName)) out[`face.${c.categoryName}`] = c.score;
  return out;
}

/**
 * Head turn from MediaPipe's facial transformation matrix (4x4, column-major), in radians:
 * pitch (nod, + down), yaw (turn, + to the person's left), roll (tilt).
 */
export function headChannels(m: ArrayLike<number>): Frame {
  // Rotation part, row r column c at m[c * 4 + r].
  const r = (row: number, col: number) => m[col * 4 + row];
  const pitch = Math.asin(Math.max(-1, Math.min(1, -r(1, 2))));
  const yaw = Math.atan2(r(0, 2), r(2, 2));
  const roll = Math.atan2(r(1, 0), r(1, 1));
  return { "head.pitch": pitch, "head.yaw": yaw, "head.roll": roll };
}

/** MediaPipe pose landmark indices. */
const P = { lShoulder: 11, rShoulder: 12, lElbow: 13, rElbow: 14, lWrist: 15, rWrist: 16, lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28 };

/**
 * Arms, torso and legs from pose world landmarks (metres, y down, hips at the origin), as angles
 * in a body frame, so they do not depend on where the camera stands:
 * - `arm.L.raise`: 0 hanging down, PI straight up; `arm.L.forward`: -1 back to 1 forward;
 *   `arm.L.out`: -1 across the body to 1 out to the side; `arm.L.elbow`: elbow bend, 0 straight;
 *   `arm.L.foreDown`, `arm.L.foreForward`, `arm.L.foreOut`: the forearm's direction;
 * - `body.lean` forward (+) or back, `body.side` tilt to the person's left (+), `body.twist`
 *   shoulders against hips;
 * - `leg.L.raise` and `leg.L.knee`.
 * L and R are the person's own left and right. Landmarks with low visibility are skipped.
 */
export function poseChannels(world: (Vec3 & { visibility?: number })[], minVisibility = 0.5): Frame {
  const out: Frame = {};
  const ok = (i: number) => world[i] && (world[i].visibility ?? 1) >= minVisibility;
  if (!ok(P.lShoulder) || !ok(P.rShoulder) || !world[P.lHip] || !world[P.rHip]) return out;
  const sh = mid(world[P.lShoulder], world[P.rShoulder]);
  const hip = mid(world[P.lHip], world[P.rHip]);
  const down = norm(sub(hip, sh));
  // The person's left in the body frame, and forward (toward the camera, out of the chest).
  const left = norm(sub(world[P.lShoulder], world[P.rShoulder]));
  const forward = norm(cross(down, left));

  // Torso against gravity (y is down in MediaPipe's world landmarks), in the hips' frame.
  const hipLeft = norm(sub(world[P.lHip], world[P.rHip]));
  const hipForward = norm(cross({ x: 0, y: 1, z: 0 }, hipLeft));
  const up = norm(sub(sh, hip));
  const asin = (x: number) => Math.asin(Math.max(-1, Math.min(1, x)));
  out["body.lean"] = asin(dot(up, hipForward));
  out["body.side"] = asin(dot(up, hipLeft));
  const twistSign = Math.sign(dot(cross(hipLeft, left), down)) || 1;
  out["body.twist"] = angle({ x: hipLeft.x, y: 0, z: hipLeft.z }, { x: left.x, y: 0, z: left.z }) * twistSign;

  for (const [side, s, e, w] of [
    ["L", P.lShoulder, P.lElbow, P.lWrist],
    ["R", P.rShoulder, P.rElbow, P.rWrist],
  ] as const) {
    if (!ok(e)) continue;
    const upper = sub(world[e], world[s]);
    // Away from the body: the person's left for the left arm, their right for the right arm.
    const outward = side === "L" ? left : scale(left, -1);
    out[`arm.${side}.raise`] = angle(upper, down);
    out[`arm.${side}.forward`] = dot(norm(upper), forward);
    out[`arm.${side}.out`] = dot(norm(upper), outward);
    if (ok(w)) {
      const fore = norm(sub(world[w], world[e]));
      out[`arm.${side}.elbow`] = Math.PI - angle(sub(world[s], world[e]), sub(world[w], world[e]));
      // The forearm's direction in the body frame, so a rig can aim it (the bend alone leaves its plane open).
      out[`arm.${side}.foreDown`] = dot(fore, down);
      out[`arm.${side}.foreForward`] = dot(fore, forward);
      out[`arm.${side}.foreOut`] = dot(fore, outward);
    }
  }
  for (const [side, h, k, a] of [
    ["L", P.lHip, P.lKnee, P.lAnkle],
    ["R", P.rHip, P.rKnee, P.rAnkle],
  ] as const) {
    if (!ok(k)) continue;
    out[`leg.${side}.raise`] = angle(sub(world[k], world[h]), down);
    if (ok(a)) out[`leg.${side}.knee`] = Math.PI - angle(sub(world[h], world[k]), sub(world[a], world[k]));
  }
  return out;
}

/** Hand landmark indices of each finger: base, then the three joints to the tip. */
const FINGER_JOINTS: Record<(typeof FINGERS)[number], [number, number, number, number]> = {
  thumb: [1, 2, 3, 4],
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
};

/**
 * One hand's finger curls (0 open - 1 fist), spread, and the fist amount, from its 21 landmarks.
 * `side` is the person's own hand.
 */
export function handChannels(lm: Vec3[], side: "L" | "R"): Frame {
  const out: Frame = {};
  if (lm.length < 21) return out;
  const wrist = lm[0];
  let fist = 0;
  for (const f of FINGERS) {
    const [a, b, c, d] = FINGER_JOINTS[f];
    const base = f === "thumb" ? lm[a] : wrist;
    const bends = [
      angle(sub(lm[a], base), sub(lm[b], lm[a])),
      angle(sub(lm[b], lm[a]), sub(lm[c], lm[b])),
      angle(sub(lm[c], lm[b]), sub(lm[d], lm[c])),
    ];
    const max = f === "thumb" ? 1.6 : 2.6;
    const curl = Math.min(1, (bends[0] + bends[1] + bends[2]) / max);
    out[`hand.${side}.${f}.curl`] = curl;
    if (f !== "thumb") fist += curl / 4;
  }
  out[`hand.${side}.spread`] = Math.min(1, angle(sub(lm[8], lm[5]), sub(lm[20], lm[17])) / 1.2);
  out[`hand.${side}.fist`] = fist;
  return out;
}

/**
 * MediaPipe names hands as if the picture were mirrored. Takes are recorded unmirrored, so its
 * "Left" is the person's right hand there.
 */
export function personSide(label: string, mirrored: boolean): "L" | "R" {
  const isLeft = label.toLowerCase().startsWith("l");
  return isLeft !== mirrored ? "R" : "L";
}

// ------------------------------------------------------------------ cleaning and shrinking

/** Smooths a channel's samples with a centred moving average of `radius` frames each side. */
export function smooth(values: number[], radius: number): number[] {
  if (radius <= 0) return values.slice();
  return values.map((_, i) => {
    let s = 0;
    let n = 0;
    for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) {
      if (Number.isFinite(values[j])) {
        s += values[j];
        n++;
      }
    }
    return n ? s / n : values[i];
  });
}

/**
 * Keeps only the keyframes needed to draw the channel within `tolerance` by straight lines
 * between them (Ramer-Douglas-Peucker).
 */
export function reduceKeyframes(t: number[], v: number[], tolerance: number): ScriptTrack {
  if (t.length <= 2) return { t: t.slice(), v: v.slice() };
  const keep = new Uint8Array(t.length);
  keep[0] = 1;
  keep[t.length - 1] = 1;
  const stack: [number, number][] = [[0, t.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let worst = -1;
    let worstErr = tolerance;
    for (let i = a + 1; i < b; i++) {
      const p = (t[i] - t[a]) / (t[b] - t[a] || 1);
      const err = Math.abs(v[i] - (v[a] + (v[b] - v[a]) * p));
      if (err > worstErr) {
        worstErr = err;
        worst = i;
      }
    }
    if (worst > 0) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  const out: ScriptTrack = { t: [], v: [] };
  for (let i = 0; i < t.length; i++) {
    if (keep[i]) {
      out.t.push(Math.round(t[i]));
      out.v.push(Math.round(v[i] * 1000) / 1000);
    }
  }
  return out;
}

/** Tolerance per part: angles in radians, blendshapes and curls 0 - 1. */
const TOLERANCE: Record<BodyPart, number> = { face: 0.03, head: 0.015, hands: 0.05, arms: 0.03, torso: 0.015, legs: 0.03 };

/**
 * Builds the script's channels from per-frame samples. A channel missing in a frame (the part was
 * not seen) is filled from its neighbours; a channel seen in under a fifth of the frames is
 * dropped as noise.
 */
export function buildChannels(times: number[], frames: Frame[], opts: { smoothRadius?: number } = {}): Record<string, ScriptTrack> {
  const names = new Set<string>();
  for (const f of frames) for (const k of Object.keys(f)) names.add(k);
  const out: Record<string, ScriptTrack> = {};
  for (const name of [...names].sort()) {
    const part = partOf(name);
    if (!part) continue;
    const raw = frames.map((f) => f[name]);
    const seen = raw.filter((x) => Number.isFinite(x)).length;
    if (seen < Math.max(2, frames.length * 0.2)) continue;
    // Fill gaps: hold the last seen value, and the first seen one before it.
    let last = raw.find((x) => Number.isFinite(x))!;
    const filled = raw.map((x) => (Number.isFinite(x) ? (last = x) : last));
    const r = opts.smoothRadius ?? (part === "face" ? 1 : 2);
    out[name] = reduceKeyframes(times, smooth(filled, r), TOLERANCE[part]);
  }
  return out;
}

// ------------------------------------------------------------------ reading a script

/** A channel's value at a time, by straight lines between keyframes. */
export function valueAt(track: ScriptTrack, t: number): number {
  const { t: ts, v } = track;
  if (!ts.length) return 0;
  if (t <= ts[0]) return v[0];
  if (t >= ts[ts.length - 1]) return v[v.length - 1];
  let lo = 0;
  let hi = ts.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (ts[m] <= t) lo = m;
    else hi = m;
  }
  const p = (t - ts[lo]) / (ts[hi] - ts[lo] || 1);
  return v[lo] + (v[hi] - v[lo]) * p;
}

/** Every channel's value at a time. */
export function sampleScript(script: Pick<AnimationScript, "channels">, t: number): Frame {
  const out: Frame = {};
  for (const [k, track] of Object.entries(script.channels)) out[k] = valueAt(track, t);
  return out;
}

/** The script with only the channels an avatar shows, and what was left out. */
export function forVisibleParts(script: AnimationScript, visible: VisibleParts): { script: AnimationScript; kept: number; dropped: number } {
  const parts = new Set(VISIBLE_PARTS[visible]);
  const channels: Record<string, ScriptTrack> = {};
  let dropped = 0;
  for (const [k, track] of Object.entries(script.channels)) {
    const part = partOf(k);
    if (part && parts.has(part)) channels[k] = track;
    else dropped++;
  }
  return { script: { ...script, channels }, kept: Object.keys(channels).length, dropped };
}

/** Number of keyframes in a script, for showing its size. */
export function keyframeCount(script: Pick<AnimationScript, "channels">): number {
  return Object.values(script.channels).reduce((s, c) => s + c.t.length, 0);
}

// ------------------------------------------------------------------ checks

export const MAX_SCRIPT_MS = 30 * 60 * 1000;
export const MAX_SCRIPT_CHANNELS = 160;
const CHANNEL = /^(face|head|hand|arm|body|leg)\.[A-Za-z0-9.]{1,40}$/;

/** Reads a script from JSON (a file or the store). Throws a readable error if it is not one. */
export function parseAnimationScript(raw: unknown): AnimationScript {
  const s = raw as AnimationScript;
  if (!s || typeof s !== "object" || s.schema !== "anim-v1" || s.version !== 1) throw new Error("This is not an animation script (anim-v1).");
  const errors = validateAnimationScript(s);
  if (errors.length) throw new Error(errors[0]);
  return s;
}

export function validateAnimationScript(s: AnimationScript): string[] {
  const errors: string[] = [];
  if (typeof s.id !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(s.id)) errors.push("The script id is not valid.");
  if (typeof s.name !== "string" || !s.name.trim() || s.name.length > 160) errors.push("The script needs a name of at most 160 characters.");
  if (!(s.durationMs > 0 && s.durationMs <= MAX_SCRIPT_MS)) errors.push("A script lasts at most 30 minutes.");
  if (!(s.sampleFps > 0 && s.sampleFps <= 60)) errors.push("The sample rate must be 1 to 60 frames a second.");
  errors.push(...emotionMomentProblems(s.emotions));
  const entries = Object.entries(s.channels ?? {});
  if (entries.length > MAX_SCRIPT_CHANNELS) errors.push(`At most ${MAX_SCRIPT_CHANNELS} channels.`);
  for (const [k, track] of entries) {
    if (!CHANNEL.test(k)) {
      errors.push(`Unknown channel "${k}".`);
      break;
    }
    if (!Array.isArray(track.t) || !Array.isArray(track.v) || track.t.length !== track.v.length || !track.t.length) {
      errors.push(`Channel "${k}" needs as many values as times.`);
      break;
    }
    if (track.t.some((x, i) => !Number.isFinite(x) || (i > 0 && x < track.t[i - 1])) || track.v.some((x) => !Number.isFinite(x))) {
      errors.push(`Channel "${k}" has times out of order or values that are not numbers.`);
      break;
    }
  }
  return errors;
}

export function newScriptId(): string {
  const rnd = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
  return `anim_${rnd}`;
}
