/**
 * The presenter's emotions. An animation script made for a lesson says which emotion each phrase
 * has (`emotions`); how an emotion looks, how strong it is and which ones are allowed are decided
 * here when the script plays, so a changed setting shows at once and needs no new animation.
 * The avatar has a setting and a performance clip may have its own. See docs/Motion-Capture.md#emotions.
 */
import type { EmotionId, EmotionMoment, EmotionSettings } from "@/types/animationScript";

export const EMOTION_LABELS: Record<EmotionId, string> = {
  neutral: "Calm",
  warm: "Warm",
  happy: "Happy",
  excited: "Excited",
  surprised: "Surprised",
  curious: "Curious",
  thinking: "Thinking",
  serious: "Serious",
  confident: "Confident",
  doubtful: "Doubtful",
  concerned: "Sad or worried",
};
export const EMOTION_IDS = Object.keys(EMOTION_LABELS) as EmotionId[];
/** Calm is what is left when an emotion is off, so it has no level of its own. */
export const ADJUSTABLE_EMOTIONS = EMOTION_IDS.filter((e): e is Exclude<EmotionId, "neutral"> => e !== "neutral");
export const MAX_EMOTION_LEVEL = 1.5;
export const MAX_EMOTION_MOMENTS = 5000;

/** What an emotion adds to a frame. "Both" is the left and the right side; head and body are in radians. */
const LOOKS: Record<EmotionId, Record<string, number>> = {
  neutral: { mouthSmileBoth: 0.12, eyeSquintBoth: 0.1 },
  warm: { mouthSmileBoth: 0.4, cheekSquintBoth: 0.3, eyeSquintBoth: 0.15, browInnerUp: 0.15, "head.roll": 0.03 },
  happy: { mouthSmileBoth: 0.8, cheekSquintBoth: 0.8, eyeSquintBoth: 0.45, browOuterUpBoth: 0.3, "head.pitch": -0.04, "head.roll": 0.05 },
  excited: { mouthSmileBoth: 0.7, cheekSquintBoth: 0.4, eyeWideBoth: 0.4, browInnerUp: 0.55, browOuterUpBoth: 0.65, "head.pitch": -0.06 },
  surprised: { eyeWideBoth: 0.95, browInnerUp: 0.95, browOuterUpBoth: 0.85, mouthSmileBoth: 0.1, "head.pitch": -0.09 },
  curious: { browInnerUp: 0.4, browOuterUpLeft: 0.85, browDownRight: 0.3, eyeWideBoth: 0.2, mouthSmileBoth: 0.2, "head.roll": 0.12, "head.pitch": 0.03 },
  thinking: { browDownLeft: 0.45, browOuterUpRight: 0.55, eyeSquintBoth: 0.4, mouthLeft: 0.4, "head.roll": -0.09, "head.pitch": -0.05 },
  serious: { browDownBoth: 0.7, eyeSquintBoth: 0.3, "head.pitch": 0.06 },
  confident: { mouthSmileBoth: 0.5, cheekSquintBoth: 0.35, browOuterUpBoth: 0.3, eyeSquintBoth: 0.25, "head.pitch": -0.05 },
  doubtful: { browDownRight: 0.75, browOuterUpLeft: 0.8, mouthLeft: 0.45, eyeSquintRight: 0.5, "head.roll": 0.1 },
  // The only sad look: no other emotion pulls the corners of the mouth down.
  concerned: { browInnerUp: 0.95, browDownBoth: 0.15, mouthFrownBoth: 0.85, eyeSquintBoth: 0.15, "head.pitch": 0.04, "head.roll": -0.06 },
};

/** Which emotion plays when one is off: the first of these that is on, then calm. */
const NEAREST: Record<EmotionId, EmotionId[]> = {
  neutral: [],
  warm: [],
  happy: ["warm"],
  excited: ["happy", "warm"],
  surprised: ["curious", "warm"],
  curious: ["warm"],
  thinking: ["curious"],
  serious: [],
  confident: ["warm"],
  doubtful: ["thinking", "curious"],
  concerned: ["serious"],
};

/**
 * Auto follows the emotion chosen from the words and keeps it right for teaching: sadness is off,
 * so a phrase about an error or a missing value looks serious. Custom starts from the same levels.
 */
export const TEACHING_LEVELS: Partial<Record<EmotionId, number>> = { concerned: 0 };
export const AUTO_EMOTIONS: EmotionSettings = { mode: "auto", strength: 1, levels: {} };

const level = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(MAX_EMOTION_LEVEL, Math.max(0, v)) : fallback;

/** Settings from a file or the store, with levels kept in range; null when there are none. */
export function sanitizeEmotionSettings(raw: unknown): EmotionSettings | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Partial<EmotionSettings>;
  if (o.mode !== "auto" && o.mode !== "custom") return null;
  const levels: EmotionSettings["levels"] = {};
  const given = o.levels && typeof o.levels === "object" ? o.levels : {};
  for (const e of ADJUSTABLE_EMOTIONS) {
    if (typeof given[e] === "number" && Number.isFinite(given[e])) levels[e] = level(given[e], 1);
  }
  return { mode: o.mode, strength: level(o.strength, 1), levels };
}

/** How strong an emotion is under the settings, before the overall strength. 0 means it never plays. */
export function emotionLevel(emotion: EmotionId, s: EmotionSettings): number {
  if (emotion === "neutral") return 1;
  return (s.mode === "custom" ? s.levels[emotion] : undefined) ?? TEACHING_LEVELS[emotion] ?? 1;
}

/** The emotion that plays for a wanted one: itself when it is on, otherwise the nearest that is. */
export function allowedEmotion(wanted: EmotionId, s: EmotionSettings): EmotionId {
  return [wanted, ...NEAREST[wanted]].find((e) => emotionLevel(e, s) > 0) ?? "neutral";
}

const smooth = (x: number) => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};
const FADE_MS = 400;

/** The frame with the emotion of that time added. The frame itself is not changed. */
export function withEmotions(
  frame: Record<string, number>,
  moments: EmotionMoment[] | undefined,
  t: number,
  settings: EmotionSettings = AUTO_EMOTIONS
): Record<string, number> {
  if (!moments?.length) return frame;
  const out = { ...frame };
  const add = (channel: string, v: number) => {
    const sum = (out[channel] ?? 0) + v;
    out[channel] = channel.startsWith("face.") ? Math.min(1, Math.max(0, sum)) : sum;
  };
  moments.forEach((m, i) => {
    const begin = i ? m.startMs : m.startMs - FADE_MS;
    if (t < begin - FADE_MS / 2 || t > m.endMs + FADE_MS / 2) return;
    const emotion = allowedEmotion(m.emotion, settings);
    const fade = smooth((t - begin) / FADE_MS + 0.5) * (1 - smooth((t - m.endMs) / FADE_MS + 0.5));
    // A new emotion arrives a little stronger, then settles.
    const same = i > 0 && allowedEmotion(moments[i - 1].emotion, settings) === emotion;
    const arriving = same ? 0 : smooth((t - begin) / FADE_MS + 0.5) * (1 - smooth((t - begin - 450) / 900));
    const k = fade * emotionLevel(emotion, settings) * settings.strength * (0.85 + 0.25 * arriving);
    for (const [name, v] of Object.entries(LOOKS[emotion])) {
      if (name.includes(".")) add(name, k * v);
      else if (name.endsWith("Both")) for (const side of ["Left", "Right"]) add(`face.${name.slice(0, -4)}${side}`, k * v);
      else add(`face.${name}`, k * v);
    }
  });
  return out;
}

/** Problems in a script's emotions, for the check of a script file. */
export function emotionMomentProblems(raw: unknown): string[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_EMOTION_MOMENTS) return [`The script's emotions must be a list of at most ${MAX_EMOTION_MOMENTS}.`];
  const bad = raw.some(
    (m, i) =>
      !m || !EMOTION_IDS.includes(m.emotion) || !Number.isFinite(m.startMs) || !Number.isFinite(m.endMs) || m.endMs < m.startMs || (i > 0 && m.startMs < raw[i - 1].startMs)
  );
  return bad ? ["The script has an emotion that is unknown or out of order."] : [];
}
