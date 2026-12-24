/**
 * The lips: which mouth shape says each letter, when it is there and what it does to the face.
 *
 * A letter shows only if its shape is its own and has time to form. So ب and م press the lips, ف
 * brings the lower lip to the teeth, and the letters of light air each have a mouth: open for ه
 * and ح, teeth together for س, lips forward for ش. The lips also get there a little before the
 * sound, as they do in life and in the cartoons studied (docs/Cartoon-Studies.md).
 */
import type { MouthShape, SubtitleWord, VisemePoint } from "@/types/cinema";
import { lipSoundsForWords, type LipSound } from "@/lib/avatars/arabicVisemes";
import { clamp, smoothstep } from "./interpolate";

const SAYS: Record<LipSound, [MouthShape, number]> = {
  sil: ["rest", 1], aa: ["A", 1], E: ["E", 1], I: ["I", 1], O: ["O", 1], U: ["U", 1], PP: ["MBP", 1], FF: ["FV", 1],
  TH: ["TH", 1], DD: ["N", 1], nn: ["N", 1], LL: ["L", 1], RR: ["K", 0.8], kk: ["K", 1], HH: ["H", 1], CH: ["CH", 1], SS: ["S", 1],
};

/** Shapes where the lips touch each other or the teeth. Nothing else on the face may open them. */
export const isContact = (shape: MouthShape): boolean => shape === "MBP" || shape === "FV";

/** The lips are ahead of the voice by this much. */
const LEAD_MS = 40;
/** A contact shape lasts at least this long, so that it is fully formed for a frame or two. */
export const CONTACT_MS = 100;
/** What a shape keeps when a contact beside it needs its time. */
const KEEP_MS = 40;
/** The small breath that lets go of a ب, a ت or a ك at the end of the speech. */
const RELEASE_MS = 70;
const STOPS = new Set<LipSound>(["PP", "DD", "kk"]);

/**
 * The letters of the words in time. A word said in parts has its letters laid over the parts only,
 * so none falls in the silence between them.
 */
function soundsOf(words: SubtitleWord[]): ReturnType<typeof lipSoundsForWords> {
  return words.flatMap((w) => {
    const gaps = w.gaps ?? [];
    const silent = gaps.reduce((ms, [from, to]) => ms + to - from, 0);
    const sounds = lipSoundsForWords([{ word: w.text, startMs: w.startMs, durationMs: w.endMs - w.startMs - silent }]);
    return gaps.reduce(
      (list, [from, to]) =>
        list.flatMap((s) => {
          const end = s.startMs + s.durationMs;
          if (s.startMs >= from) return [{ ...s, startMs: s.startMs + to - from }];
          if (end <= from + 1) return [s];
          // The silence comes in the middle of a letter: it is said on the side that has more of it.
          return [from - s.startMs >= end - from ? { ...s, durationMs: from - s.startMs } : { ...s, startMs: to, durationMs: end - from }];
        }),
      sounds,
    );
  });
}

/** Mouth shapes for timed words. A pause longer than a breath closes the mouth. */
export function visemesFromWords(words: SubtitleWord[]): VisemePoint[] {
  const sounds = soundsOf(words);
  const keys: { shape: MouthShape; weight: number; from: number; to: number }[] = [];
  const push = (shape: MouthShape, weight: number, from: number, to: number) => {
    const last = keys[keys.length - 1];
    // A doubled letter is one shape, held longer.
    if (last && last.shape === shape && last.weight === weight && from - last.to < 1) last.to = to;
    else keys.push({ shape, weight, from, to });
  };
  sounds.forEach((s, i) => {
    const from = Math.max(0, s.startMs - LEAD_MS);
    const said = Math.max(from, s.startMs + s.durationMs - LEAD_MS);
    const next = sounds[i + 1];
    const nextFrom = next ? Math.max(0, next.startMs - LEAD_MS) : Infinity;
    const pause = nextFrom - said > 60;
    // Rounding, and words that touch: the shape stays until the next one.
    const to = pause ? said : nextFrom;
    push(...SAYS[s.sound], from, to);
    if (!pause) return;
    let end = to;
    if (STOPS.has(s.sound) && nextFrom - to > RELEASE_MS * 2) push("E", 0.35, to, (end = to + RELEASE_MS));
    push("rest", 1, end, nextFrom);
  });
  // Contacts take the time they miss from the shapes beside them.
  keys.forEach((k, i) => {
    if (!isContact(k.shape)) return;
    const room = (n: number) => {
      const other = keys[n];
      return other && !isContact(other.shape) ? Math.max(0, other.to - other.from - KEEP_MS) : 0;
    };
    const missing = () => CONTACT_MS - (k.to - k.from);
    const before = Math.min(room(i - 1), Math.max(0, missing() / 2));
    if (before > 0) keys[i - 1].to = k.from -= before;
    const after = Math.min(room(i + 1), Math.max(0, missing()));
    if (after > 0) keys[i + 1].from = k.to += after;
    const more = Math.min(room(i - 1), Math.max(0, missing()));
    if (more > 0) keys[i - 1].to = k.from -= more;
    if (i === 0 && missing() > 0) k.from = Math.max(0, k.from - missing());
  });
  return keys.map((k) => ({ timeMs: Math.round(k.from), shape: k.shape, weight: k.weight }));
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

type Said = { shape: MouthShape; weight: number };

/** The mouth at a time: one shape, or two while one turns into the next. Weights add up to 1 with the rest shape. */
export function mouthAt(points: VisemePoint[], t: number): Said[] {
  const at = (i: number): Said & { timeMs: number } => points[i] ?? { shape: "rest", weight: 1, timeMs: i < 0 ? -Infinity : Infinity };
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

/**
 * The mouth of a picture that is held for `stepMs`: the contact whose middle falls in the step, or
 * else the shape that fills most of it. Taking the shape at the step's start would never draw a
 * letter that begins and ends between two steps.
 */
export function drawnMouthAt(points: VisemePoint[], from: number, stepMs: number): Said[] {
  const to = from + stepMs;
  let best: Said = { shape: "rest", weight: 1 };
  let most = 0;
  for (let i = Math.max(0, lastBefore(points, from)); i < points.length && points[i].timeMs < to; i++) {
    const { shape, timeMs } = points[i];
    const end = points[i + 1]?.timeMs ?? Infinity;
    const middle = (timeMs + end) / 2;
    if (isContact(shape) && middle >= from && middle < to) return [{ shape, weight: 1 }];
    const share = (Math.min(end, to) - Math.max(timeMs, from)) * (shape === "rest" ? 0.6 : 1);
    if (share > most) [best, most] = [{ shape, weight: 1 }, share];
  }
  return [best];
}

/** What each mouth shape does to the face (ARKit names, and `tongueUp`). "Both" is the left and the right side. */
export const MOUTH_SHAPES: Record<MouthShape, Record<string, number>> = {
  rest: {},
  A: { jawOpen: 0.58, mouthLowerDownBoth: 0.35, mouthUpperUpBoth: 0.15 },
  E: { jawOpen: 0.32, mouthStretchBoth: 0.35, mouthLowerDownBoth: 0.3, mouthUpperUpBoth: 0.15 },
  I: { jawOpen: 0.18, mouthStretchBoth: 0.55, mouthLowerDownBoth: 0.3, mouthUpperUpBoth: 0.2 },
  O: { jawOpen: 0.42, mouthFunnel: 0.75, mouthPucker: 0.35 },
  U: { jawOpen: 0.14, mouthPucker: 0.95 },
  MBP: { mouthClose: 1, mouthPressBoth: 0.9 },
  FV: { jawOpen: 0.12, mouthRollLower: 1, mouthUpperUpBoth: 0.75 },
  L: { jawOpen: 0.3, tongueUp: 1, mouthLowerDownBoth: 0.2, mouthUpperUpBoth: 0.15 },
  N: { jawOpen: 0.2, tongueUp: 0.75, mouthLowerDownBoth: 0.15, mouthUpperUpBoth: 0.15 },
  TH: { jawOpen: 0.24, tongueOut: 0.45, tongueUp: 0.5, mouthUpperUpBoth: 0.25 },
  WQ: { jawOpen: 0.12, mouthPucker: 0.7 },
  CH: { mouthPucker: 0.45, mouthFunnel: 0.1, mouthUpperUpBoth: 0.75, mouthLowerDownBoth: 0.7 },
  S: { mouthStretchBoth: 0.4, mouthUpperUpBoth: 0.6, mouthLowerDownBoth: 0.75 },
  K: { jawOpen: 0.24, mouthLowerDownBoth: 0.15, mouthUpperUpBoth: 0.1 },
  H: { jawOpen: 0.42, mouthFunnel: 0.1 },
};

/** What would part the lips while they touch: a pose's or a mood's bared teeth, round lips and open jaw. */
const PARTS = ["mouthUpperUpLeft", "mouthUpperUpRight", "mouthLowerDownLeft", "mouthLowerDownRight", "mouthFunnel", "jawOpen"];

/** A smile and round lips pull against each other: a smiling "oo" is still round. */
const SPREADS = ["mouthSmileLeft", "mouthSmileRight", "mouthStretchLeft", "mouthStretchRight", "mouthDimpleLeft", "mouthDimpleRight"];
const ROUND: Partial<Record<MouthShape, number>> = { U: 0.85, WQ: 0.7, O: 0.6, CH: 0.8 };

/** The tongue is quicker than the jaw: it is down before the next vowel has opened the mouth, so it is not seen in a letter it does not make. */
export const shapeShare = (name: string, weight: number): number => (name.startsWith("tongue") ? smoothstep(0.4, 1, weight) : weight);

/** Keeps the letters made by the lips as they are, whatever else the face is doing. Changes `channels`. */
export function keepLetters(channels: Record<string, number>, mouth: Said[]): void {
  const round = mouth.reduce((s, m) => s + (ROUND[m.shape] ?? 0) * m.weight, 0);
  if (round > 0) for (const name of SPREADS) if (channels[`face.${name}`]) channels[`face.${name}`] *= 1 - Math.min(1, round);
  for (const shape of ["MBP", "FV"] as const) {
    const share = mouth.reduce((s, m) => (m.shape === shape ? s + m.weight : s), 0);
    if (share < 0.5) continue;
    const hold = smoothstep(0.5, 1, share);
    for (const name of PARTS) {
      const now = channels[`face.${name}`];
      if (now === undefined) continue;
      const most = MOUTH_SHAPES[shape][name.replace(/Left$|Right$/, "Both")] ?? 0;
      if (now > most) channels[`face.${name}`] = now + (most - now) * hold;
    }
  }
}
