/**
 * The presenter speaking live: mouth shapes from the words (or from the loudness), blinks,
 * breathing, small head and eye moves, and moods. Everything is a function of the time and a
 * seed, and comes out as the named channels an animation script uses, so a rigged model, a kit
 * Cartoon picture and a flat picture all follow it with what they already do.
 */
import type { EmotionId, EmotionSettings } from "@/types/animationScript";
import type { AvatarState, AvatarTrackData, Mood, MoodSpan, MouthShape } from "@/types/cinema";
import { AUTO_EMOTIONS, withEmotions } from "@/lib/avatars/emotions";
import { movesAt, withinHead, type MovesNow } from "@/lib/voiceMotion/moves";
import { SHARED_PRESETS, sharedActing } from "./talkShared";
import { CARTOON_SHAPES, JAW_SHAPES, TALK_PRESETS, cartoonActing, softMoves, talkPreset, type TalkPreset } from "./talkStyles";
import { clamp, smoothstep } from "./interpolate";
import { MOUTH_SHAPES, drawnMouthAt, isContact, keepLetters, mouthAt } from "./lips";
import { drift, randomAt } from "./random";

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

/** How lively the usual presenter is; the motion model's movement is at its own size there. */
const USUAL_LIVE = 0.6;
/** How much of the model's gaze a style lets through, by how far its own eyes wander. */
const roams = (gaze: number) => Math.min(1, gaze * 3);
/** The motion model's head and torso, `size` times as large, on top of what is there. */
function turnBy(out: Record<string, number>, m: MovesNow, size: number): void {
  const parts = { head: m.head, body: m.body } as Record<string, Record<string, number>>;
  for (const [part, turns] of Object.entries(parts))
    for (const [name, v] of Object.entries(turns)) {
      const eased = part === "head" ? withinHead(name as keyof MovesNow["head"], v * size) : v * size;
      out[`${part}.${name}`] = (out[`${part}.${name}`] ?? 0) + eased;
    }
}

/** The same, with its brows and lids. */
function moveBy(out: Record<string, number>, m: MovesNow, size: number): void {
  turnBy(out, m, size);
  const face = (name: string, v: number) => v > 0 && add(out, name, v * size);
  face("browDownBoth", m.brow.down);
  face("browInnerUp", m.brow.inner);
  face("browOuterUpBoth", m.brow.outer);
  face("eyeSquintBoth", m.squint);
  face("cheekSquintBoth", m.squint * 0.6);
}

/** One part of a mouth shape, as this style's lips say it. */
function speak(out: Record<string, number>, name: string, v: number, lips: TalkPreset["lips"]): void {
  const size = name === "jawOpen" ? lips.jaw : /Stretch/.test(name) ? lips.spread : /Pucker|Funnel/.test(name) ? lips.round : /UpperUp|LowerDown/.test(name) ? lips.teeth : 1;
  if (!lips.crooked || !name.endsWith("Both")) return add(out, name, v * size);
  add(out, `${name.slice(0, -4)}Left`, v * size * (1 + lips.crooked));
  add(out, `${name.slice(0, -4)}Right`, v * size * (1 - lips.crooked));
}

/** A style may make a letter bigger, but never so small that it is not seen. */
function letterLips(shape: MouthShape, lips: TalkPreset["lips"]): TalkPreset["lips"] {
  if (isContact(shape)) return { ...lips, jaw: 1, teeth: 1 };
  return { ...lips, round: Math.max(1, lips.round), ...(shape === "S" || shape === "CH" ? { teeth: Math.max(1, lips.teeth) } : {}) };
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
  const moves = data.motion && data.idleMotionIntensity > 0 ? movesAt(data.motion, t) : null;
  // Timed words say when there is speech, so only a voice without them is listened to.
  const heard = data.lipSyncMode === "viseme" ? () => 1 : (ms: number) => level(ms, 500);
  const acts = [data.poses ?? [], data.blinkSeed, t, data.idleMotionIntensity, heard, QUIET, style] as const;
  const channels = data.sharedMoves ? sharedActing(...acts) : cartoonActing(...acts, moves?.lids);
  const size = data.idleMotionIntensity / USUAL_LIVE;
  // The style's own turns make room for the model's.
  const giveWay = (out: Record<string, number>) => {
    for (const name of ["head.pitch", "head.yaw", "head.roll", "look.side"]) if (name in out) out[name] *= 1 - (TALK_PRESETS[style].yields ?? 0);
  };
  if (moves) {
    if (!data.sharedMoves) {
      const { gaze } = TALK_PRESETS[style];
      giveWay(channels);
      // A style whose eyes hardly wander keeps them on the viewer while the head turns.
      if ("look.side" in channels) channels["look.side"] -= moves.head.yaw * size * 1.1 * (1 - roams(gaze));
    }
    moveBy(channels, moves, size);
  }
  const loud = level(t, 60);
  channels["head.pitch"] += Math.max(0, loud - level(t, 500)) * 0.2 * how.nod * data.idleMotionIntensity;
  let mouth = natural.mouth;
  if (data.lipSyncMode === "amplitude" && mouth.length) {
    // The jaw flaps: wide open on a syllable and shut between two.
    const open = smoothstep(0.15, 0.6, loud);
    const all = mouth.reduce((s, m) => s + m.weight, 0);
    mouth = mouth.map((m) => ({ ...m, weight: (m.weight / all) * open })).filter((m) => m.weight > 1e-4);
  }
  if (how.stepMs && data.lipSyncMode === "viseme") mouth = drawnMouthAt(data.visemes, t, how.stepMs);
  if (how.mouthStepMs) {
    // One drawing at a time: the strongest shape of the step, whole or not at all.
    const from = Math.floor(t / how.mouthStepMs) * how.mouthStepMs;
    const open = data.lipSyncMode === "viseme" ? drawnMouthAt(data.visemes, from, how.mouthStepMs) : level(from, 60) > 0.3 ? [{ shape: from % (3 * how.mouthStepMs) ? ("A" as const) : ("E" as const), weight: 1 }] : [];
    const top = open.reduce<(typeof open)[number] | null>((a, b) => (a && a.weight >= b.weight ? a : b), null);
    mouth = top ? [{ ...top, weight: 1 }] : [];
  }
  const shapes = how.jawOnly ? JAW_SHAPES : CARTOON_SHAPES;
  if (data.sharedMoves) {
    for (const m of mouth) for (const [name, v] of Object.entries(shapes[m.shape])) add(channels, name, v * m.weight * (isContact(m.shape) ? 1 : SHARED_PRESETS[style].mouth));
    for (const [name, v] of Object.entries(natural.channels)) {
      if (name.startsWith("face.eyeLook")) channels[name] = v;
      else if (name.startsWith("face.eyeBlink")) channels[name] = Math.max(v, channels[name] ?? 0);
    }
  } else {
    const { lips, gaze } = TALK_PRESETS[style];
    for (const m of mouth) for (const [name, v] of Object.entries(shapes[m.shape])) speak(channels, name, v * m.weight, letterLips(m.shape, lips));
    // The eyes go where the pose looks, and wander as much as the style lets them.
    const wander = moves?.gaze ?? gazeAt(data.blinkSeed, t);
    const far = (moves ? roams(gaze) / USUAL_LIVE : gaze) * data.idleMotionIntensity;
    const side = clamp(channels["look.side"] + wander.x * far, -1, 1);
    const up = clamp(channels["look.up"] + wander.y * far, -1, 1);
    delete channels["look.side"];
    delete channels["look.up"];
    lookTo(channels, side, up);
  }
  keepLetters(channels, mouth);
  let soft: Record<string, number> | undefined;
  if (!data.sharedMoves && !how.stepMs) {
    const slow = softMoves(data.poses ?? [], data.blinkSeed, t, data.idleMotionIntensity, heard, QUIET, style);
    if (moves) {
      giveWay(slow);
      turnBy(slow, moves, size);
    }
    soft = { ...channels, ...slow };
    soft["head.pitch"] += Math.max(0, level(t, 250) - level(t, 700)) * 0.2 * how.nod * data.idleMotionIntensity;
  }
  return { ...natural, channels, ...(soft ? { soft } : {}), mouth, flat: how.stepMs ? naturalStateAt(clipId, data, at, level).channels : natural.channels };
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
  for (const m of mouth) for (const [name, v] of Object.entries(MOUTH_SHAPES[m.shape])) add(channels, name, v * m.weight);

  const live = data.idleMotionIntensity;
  const moves = data.motion && live > 0 ? movesAt(data.motion, t) : null;
  const blink = moves?.lids ?? blinkAt(data.blinkSeed, t);
  if (blink > 0) add(channels, "eyeBlinkBoth", blink);
  if (moves) {
    const size = live / USUAL_LIVE;
    moveBy(channels, moves, size);
    lookTo(channels, moves.gaze.x * size, moves.gaze.y * size);
  } else if (live > 0) {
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
export function channelsWithMood(state: Pick<AvatarState, "channels" | "moods"> & Partial<Pick<AvatarState, "mouth">>, settings: EmotionSettings = AUTO_EMOTIONS): Record<string, number> {
  let out = state.channels;
  for (const m of state.moods) {
    // A moment long enough that only its own strength counts, not its fades.
    const moment = { startMs: -10_000, endMs: 10_000, emotion: MOOD_EMOTION[m.mood] };
    out = withEmotions(out, [moment], 0, { ...settings, strength: (settings.strength * m.weight) / 0.85 });
  }
  if (out !== state.channels && state.mouth) keepLetters(out, state.mouth);
  return out;
}
