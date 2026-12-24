/**
 * The presenter speaking live: mouth shapes from the words (or from the loudness), blinks,
 * breathing, small head and eye moves, and moods. Everything is a function of the time and a
 * seed, and comes out as the named channels an animation script uses, so a rigged model, a kit
 * Cartoon picture and a flat picture all follow it with what they already do.
 */
import type { EmotionId, EmotionSettings } from "@/types/animationScript";
import type { AvatarState, AvatarTrackData, Mood, MoodSpan, MouthShape, SubtitleWord, VisemePoint } from "@/types/cinema";
import type { Viseme } from "@/types/avatarMotion";
import { visemesForWords } from "@/lib/avatars/arabicVisemes";
import { AUTO_EMOTIONS, withEmotions } from "@/lib/avatars/emotions";
import { SHARED_PRESETS, sharedActing } from "./talkShared";
import { CARTOON_SHAPES, JAW_SHAPES, TALK_PRESETS, cartoonActing, talkPreset, type TalkPreset } from "./talkStyles";
import { clamp, smoothstep } from "./interpolate";
import { drift, randomAt } from "./random";

const FROM_OCULUS: Record<Viseme, [MouthShape, number]> = {
  sil: ["rest", 1], aa: ["A", 1], E: ["E", 1], I: ["I", 1], O: ["O", 1], U: ["U", 1], PP: ["MBP", 1], FF: ["FV", 1],
  TH: ["TH", 1], DD: ["L", 0.8], nn: ["L", 0.7], kk: ["CH", 0.5], CH: ["CH", 1], SS: ["CH", 0.75], RR: ["WQ", 0.55],
};

/** Mouth shapes for timed words. A pause longer than a breath closes the mouth. */
export function visemesFromWords(words: SubtitleWord[]): VisemePoint[] {
  const keys = visemesForWords(words.map((w) => ({ word: w.text, startMs: w.startMs, durationMs: w.endMs - w.startMs, beat: 0 })), { lipStrength: 1 });
  const out: VisemePoint[] = [];
  let end = -Infinity;
  for (const k of keys) {
    if (k.startMs - end > 60 && out.length) out.push({ timeMs: end, shape: "rest", weight: 1 });
    const [shape, weight] = FROM_OCULUS[k.viseme];
    out.push({ timeMs: k.startMs, shape, weight: Math.round(weight * k.weight * 100) / 100 });
    end = k.startMs + k.durationMs;
  }
  if (out.length) out.push({ timeMs: end, shape: "rest", weight: 1 });
  return out;
}

/** The blend between two mouth shapes: 40 to 80 ms, shorter when the shapes are. */
const BLEND_MS = { min: 40, max: 80 };

function lastBefore(points: { timeMs: number }[], t: number): number {
  let lo = 0;
  let hi = points.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (points[m].timeMs <= t) lo = m + 1;
    else hi = m;
  }
  return lo - 1;
}

/** The mouth at a time: one shape, or two while one turns into the next. Weights add up to 1 with the rest shape. */
export function mouthAt(points: VisemePoint[], t: number): { shape: MouthShape; weight: number }[] {
  const at = (i: number): { shape: MouthShape; weight: number; timeMs: number } => points[i] ?? { shape: "rest", weight: 1, timeMs: i < 0 ? -Infinity : Infinity };
  const i = lastBefore(points, t);
  const mix = (a: number, b: number, edge: number) => {
    const gap = Math.min(edge - at(a).timeMs, at(b + 1).timeMs - edge);
    const half = clamp(gap * 0.6, BLEND_MS.min, BLEND_MS.max) / 2;
    return smoothstep(edge - half, edge + half, t);
  };
  let from = i;
  let to = i;
  let p = 0;
  if (i >= 0) {
    const k = mix(i - 1, i, points[i].timeMs);
    if (k < 1) [from, to, p] = [i - 1, i, k];
  }
  if (from === to && i + 1 < points.length) {
    const k = mix(i, i + 1, points[i + 1].timeMs);
    if (k > 0) [to, p] = [i + 1, k];
  }
  const out = [{ shape: at(from).shape, weight: at(from).weight * (1 - p) }];
  if (to !== from && p > 0) out.push({ shape: at(to).shape, weight: at(to).weight * p });
  return out.filter((m) => m.weight > 1e-4);
}

/** What each mouth shape does to the face (ARKit names). "Both" is the left and the right side. */
const SHAPES: Record<MouthShape, Record<string, number>> = {
  rest: {},
  A: { jawOpen: 0.58, mouthLowerDownBoth: 0.35, mouthUpperUpBoth: 0.15 },
  E: { jawOpen: 0.32, mouthStretchBoth: 0.35, mouthLowerDownBoth: 0.3, mouthUpperUpBoth: 0.15 },
  I: { jawOpen: 0.18, mouthStretchBoth: 0.55, mouthLowerDownBoth: 0.3, mouthUpperUpBoth: 0.2 },
  O: { jawOpen: 0.42, mouthFunnel: 0.7, mouthPucker: 0.3 },
  U: { jawOpen: 0.18, mouthPucker: 0.85, mouthFunnel: 0.35 },
  MBP: { mouthClose: 1, mouthPressBoth: 0.45 },
  FV: { jawOpen: 0.08, mouthRollLower: 0.55, mouthUpperUpBoth: 0.25 },
  L: { jawOpen: 0.24, tongueOut: 0.1, mouthLowerDownBoth: 0.2 },
  TH: { jawOpen: 0.2, tongueOut: 0.35, mouthLowerDownBoth: 0.2 },
  WQ: { jawOpen: 0.16, mouthPucker: 0.65, mouthFunnel: 0.25 },
  CH: { jawOpen: 0.15, mouthFunnel: 0.4, mouthStretchBoth: 0.15, mouthUpperUpBoth: 0.15 },
};

function add(out: Record<string, number>, name: string, v: number) {
  if (name.endsWith("Both")) for (const side of ["Left", "Right"]) add(out, `${name.slice(0, -4)}${side}`, v);
  else out[`face.${name}`] = clamp((out[`face.${name}`] ?? 0) + v, 0, 1);
}

/** One blink a slot, moved inside it, so the time between two blinks is 2.5 to 5.5 seconds. */
const BLINK_SLOT_MS = 4000;
const BLINK_JITTER_MS = 750;
export const BLINK_MS = 120;

export const blinkTime = (seed: number, n: number) => (n + 0.5) * BLINK_SLOT_MS + (randomAt(seed, n) * 2 - 1) * BLINK_JITTER_MS;

/** How shut the eyes are, 0 to 1: closed quickly, opened a little slower. */
export function blinkAt(seed: number, t: number): number {
  const n = Math.floor(t / BLINK_SLOT_MS);
  const since = t - blinkTime(seed, n);
  if (since < 0 || since > BLINK_MS) return 0;
  return since < 50 ? smoothstep(0, 50, since) : 1 - smoothstep(50, BLINK_MS, since);
}

/** Where the eyes look, -1 to 1: they hold, then jump in 40 ms, as eyes do. */
export function gazeAt(seed: number, t: number): { x: number; y: number } {
  const slot = 1400;
  const target = (n: number, k: number) => (randomAt(seed ^ 0x1f123bb5, n * 2 + k) * 2 - 1) * (randomAt(seed ^ 0x77a1, n) < 0.55 ? 0.15 : 0.6);
  const n = Math.floor(t / slot);
  const from = n * slot + randomAt(seed ^ 0x33, n) * slot * 0.6;
  const p = smoothstep(from, from + 40, t);
  return { x: target(n - 1, 0) * (1 - p) + target(n, 0) * p, y: (target(n - 1, 1) * (1 - p) + target(n, 1) * p) * 0.6 };
}

const MOOD_BLEND_MS = 450;
const MOOD_EMOTION: Record<Mood, EmotionId> = { neutral: "neutral", happy: "happy", focused: "thinking", surprised: "surprised", emphatic: "confident" };

/** Each mood's share at a time; one eases into the next, and they add up to at most 1. */
export function moodsAt(spans: MoodSpan[], t: number): { mood: Mood; weight: number }[] {
  const out: { mood: Mood; weight: number }[] = [];
  spans.forEach((s, i) => {
    const comes = i === 0 || spans[i - 1].endMs < s.startMs ? smoothstep(s.startMs, s.startMs + MOOD_BLEND_MS, t) : smoothstep(s.startMs - MOOD_BLEND_MS / 2, s.startMs + MOOD_BLEND_MS / 2, t);
    const next = spans[i + 1];
    const goes = next && next.startMs <= s.endMs ? smoothstep(next.startMs - MOOD_BLEND_MS / 2, next.startMs + MOOD_BLEND_MS / 2, t) : smoothstep(s.endMs - MOOD_BLEND_MS, s.endMs, t);
    const weight = comes * (1 - goes) * s.intensity;
    if (weight > 1e-3) out.push({ mood: s.mood, weight });
  });
  return out;
}

/** Half the time a hand listens over before it moves, in ms. */
const ARM_WINDOW_MS = 1500;
const ARM_STEP_MS = 100;
/** The forearm and the hand come this long after the upper arm, as in a real arm. */
const FOREARM_LATE_MS = 130;

/**
 * How strong the voice is, for the arms. A plain average still jumps from one frame to the next as
 * syllables enter and leave it, so a hand would seem to skip frames. Here each moment fades in and
 * out of the average, so the hand is seen travelling.
 */
function armEnergy(t: number, level: (t: number, windowMs: number) => number): number {
  let sum = 0;
  let all = 0;
  for (let d = -ARM_WINDOW_MS + ARM_STEP_MS; d < ARM_WINDOW_MS; d += ARM_STEP_MS) {
    const w = 1 + Math.cos((Math.PI * d) / ARM_WINDOW_MS);
    sum += w * level(t + d, ARM_STEP_MS * 0.8); // five even readings a step, none twice
    all += w;
  }
  return sum / all;
}

/**
 * Arms at rest by the body with the forearms bent, as a teacher stands. A model has to be told:
 * it is built with its arms spread. While the voice is strong, one hand or the other rises a little.
 */
function armsAt(seed: number, t: number, energyAt: (t: number) => number, live: number): Record<string, number> {
  const out: Record<string, number> = {};
  const now = energyAt(t);
  const before = energyAt(t - FOREARM_LATE_MS);
  for (const [side, salt] of [["L", 0x1f], ["R", 0x2e]] as const) {
    const liftAt = (at: number, energy: number) => clamp(0.5 + drift(seed ^ salt, at / 2600) * 0.8, 0, 1) * smoothstep(0.05, 0.5, energy) * live;
    const lift = liftAt(t, now);
    const late = liftAt(t - FOREARM_LATE_MS, before);
    const sway = drift(seed ^ (salt << 4), t / 3200) * 0.06 * live;
    Object.assign(out, {
      [`arm.${side}.raise`]: 0.3 + lift * 0.12,
      [`arm.${side}.forward`]: 0.08 + lift * 0.12,
      [`arm.${side}.out`]: 0.27,
      [`arm.${side}.foreDown`]: 0.72 - late * 0.8,
      [`arm.${side}.foreForward`]: 0.62 + late * 0.1,
      [`arm.${side}.foreOut`]: -0.22 + late * 0.3 + sway,
    });
  }
  return out;
}

/** Turns both eyes, -1 to 1: toward the character's own left, and up. */
function lookTo(out: Record<string, number>, x: number, y: number): void {
  const look = (name: string, v: number) => v > 0 && add(out, name, v);
  look("eyeLookOutLeft", x);
  look("eyeLookInRight", x);
  look("eyeLookInLeft", -x);
  look("eyeLookOutRight", -x);
  look("eyeLookUpBoth", y);
  look("eyeLookDownBoth", -y);
}

/** One part of a mouth shape, as this style's lips say it. */
function speak(out: Record<string, number>, name: string, v: number, lips: TalkPreset["lips"]): void {
  const size = name === "jawOpen" ? lips.jaw : /Stretch/.test(name) ? lips.spread : /Pucker|Funnel/.test(name) ? lips.round : /UpperUp|LowerDown/.test(name) ? lips.teeth : 1;
  if (!lips.crooked || !name.endsWith("Both")) return add(out, name, v * size);
  add(out, `${name.slice(0, -4)}Left`, v * size * (1 + lips.crooked));
  add(out, `${name.slice(0, -4)}Right`, v * size * (1 - lips.crooked));
}

/** Below this the voice is a breath, not speech. */
const QUIET = 0.06;

/**
 * What the presenter does at a time. `level` is how loud the voice is, 0 to 1, around a time in the
 * lesson. In any style but natural, `flat` keeps the natural moves for a picture that cannot pose.
 */
export function avatarStateAt(clipId: string, data: AvatarTrackData, at: number, level: (t: number, windowMs: number) => number): AvatarState {
  const style = data.talkStyle ?? "natural";
  if (style === "natural") return naturalStateAt(clipId, data, at, level);
  const how = talkPreset(style, data.sharedMoves);
  const t = how.stepMs ? Math.floor(at / how.stepMs) * how.stepMs : at;
  const natural = naturalStateAt(clipId, data, t, level);
  // Timed words say when there is speech, so only a voice without them is listened to.
  const heard = data.lipSyncMode === "viseme" ? () => 1 : (ms: number) => level(ms, 500);
  const channels = (data.sharedMoves ? sharedActing : cartoonActing)(data.poses ?? [], data.blinkSeed, t, data.idleMotionIntensity, heard, QUIET, style);
  const loud = level(t, 60);
  channels["head.pitch"] += Math.max(0, loud - level(t, 500)) * 0.2 * how.nod * data.idleMotionIntensity;
  let mouth = natural.mouth;
  if (data.lipSyncMode === "amplitude" && mouth.length) {
    // The jaw flaps: wide open on a syllable and shut between two.
    const open = smoothstep(0.15, 0.6, loud);
    const all = mouth.reduce((s, m) => s + m.weight, 0);
    mouth = mouth.map((m) => ({ ...m, weight: (m.weight / all) * open })).filter((m) => m.weight > 1e-4);
  }
  if (how.mouthStepMs) {
    // One drawing at a time: the strongest shape of the step, whole or not at all.
    const from = Math.floor(t / how.mouthStepMs) * how.mouthStepMs;
    const open = data.lipSyncMode === "viseme" ? mouthAt(data.visemes, from) : level(from, 60) > 0.3 ? [{ shape: from % (3 * how.mouthStepMs) ? ("A" as const) : ("E" as const), weight: 1 }] : [];
    const top = open.reduce<(typeof open)[number] | null>((a, b) => (a && a.weight >= b.weight ? a : b), null);
    mouth = top ? [{ ...top, weight: 1 }] : [];
  }
  const shapes = how.jawOnly ? JAW_SHAPES : CARTOON_SHAPES;
  if (data.sharedMoves) {
    for (const m of mouth) for (const [name, v] of Object.entries(shapes[m.shape])) add(channels, name, v * m.weight * SHARED_PRESETS[style].mouth);
    for (const [name, v] of Object.entries(natural.channels)) {
      if (name.startsWith("face.eyeLook")) channels[name] = v;
      else if (name.startsWith("face.eyeBlink")) channels[name] = Math.max(v, channels[name] ?? 0);
    }
  } else {
    const { lips, gaze } = TALK_PRESETS[style];
    for (const m of mouth) for (const [name, v] of Object.entries(shapes[m.shape])) speak(channels, name, v * m.weight, lips);
    // The eyes go where the pose looks, and wander as much as the style lets them.
    const wander = gazeAt(data.blinkSeed, t);
    const side = clamp(channels["look.side"] + wander.x * gaze * data.idleMotionIntensity, -1, 1);
    const up = clamp(channels["look.up"] + wander.y * gaze * data.idleMotionIntensity, -1, 1);
    delete channels["look.side"];
    delete channels["look.up"];
    lookTo(channels, side, up);
  }
  return { ...natural, channels, mouth, flat: how.stepMs ? naturalStateAt(clipId, data, at, level).channels : natural.channels };
}

function naturalStateAt(clipId: string, data: AvatarTrackData, t: number, level: (t: number, windowMs: number) => number): AvatarState {
  const channels: Record<string, number> = {};
  const loud = level(t, 60);
  const energy = level(t, 500);
  let mouth = mouthAt(data.visemes, t);
  if (data.lipSyncMode === "amplitude") {
    // No words: the jaw follows the voice, a little rounder on some syllables than others.
    const open = smoothstep(0.08, 0.85, loud);
    const round = 0.5 + 0.5 * drift(data.blinkSeed ^ 0x9d, t / 170);
    mouth = open > 0.01 ? [{ shape: "A", weight: open * (1 - 0.6 * round) }, { shape: "O", weight: open * 0.6 * round }] : [];
  }
  for (const m of mouth) for (const [name, v] of Object.entries(SHAPES[m.shape])) add(channels, name, v * m.weight);

  const live = data.idleMotionIntensity;
  const blink = blinkAt(data.blinkSeed, t);
  if (blink > 0) add(channels, "eyeBlinkBoth", blink);
  if (live > 0) {
    const gaze = gazeAt(data.blinkSeed, t);
    lookTo(channels, gaze.x * live, gaze.y * live);
    if (energy > 0.4) add(channels, "browInnerUp", (energy - 0.4) * 0.5 * live);
    const seed = data.blinkSeed;
    // Nods come with the stress of the voice; the rest is a slow, quiet sway.
    const stress = Math.max(0, loud - energy);
    channels["head.pitch"] = (drift(seed ^ 0xa1, t / 1900) * 0.05 + stress * 0.12) * live;
    channels["head.yaw"] = drift(seed ^ 0xb2, t / 2600) * (0.1 + 0.1 * energy) * live;
    channels["head.roll"] = drift(seed ^ 0xc3, t / 3100) * 0.06 * live;
    const breath = Math.sin((2 * Math.PI * t) / 3900);
    channels["body.lean"] = (breath * 0.035 + energy * 0.05) * live;
    channels["body.side"] = drift(seed ^ 0xd4, t / 4200) * 0.03 * live;
    channels["body.twist"] = drift(seed ^ 0xe5, t / 5200) * 0.05 * live;
  }
  Object.assign(channels, armsAt(data.blinkSeed, t, (at) => armEnergy(at, level), live));
  return { clipId, channels, moods: moodsAt(data.expressions, t), mouth, frame: data.frame, groundShadow: data.groundShadow };
}

/** The channels with the mood on the face, by the avatar's own emotion settings. */
export function channelsWithMood(state: Pick<AvatarState, "channels" | "moods">, settings: EmotionSettings = AUTO_EMOTIONS): Record<string, number> {
  let out = state.channels;
  for (const m of state.moods) {
    // A moment long enough that only its own strength counts, not its fades.
    const moment = { startMs: -10_000, endMs: 10_000, emotion: MOOD_EMOTION[m.mood] };
    out = withEmotions(out, [moment], 0, { ...settings, strength: (settings.strength * m.weight) / 0.85 });
  }
  return out;
}
