/**
 * Motion styles: named sets of settings that shape how an avatar moves (blinks, breathing,
 * head motion, face, gestures, eye contact, lips). See docs/Avatar-Motion.md#motion-styles.
 */
import type { MotionPresetId, MotionStyle, MotionStyleSettings } from "@/types/avatarMotion";

export const MOTION_PRESET_IDS: MotionPresetId[] = ["calm-teacher", "lively-asker", "formal", "energetic"];

export const MOTION_PRESET_LABELS: Record<MotionPresetId | "custom", string> = {
  "calm-teacher": "هادي وبيشرح (Calm teacher)",
  "lively-asker": "فضولي وحيوي (Lively asker)",
  formal: "رسمي (Formal)",
  energetic: "حماسي (Energetic)",
  custom: "مخصص (Custom)",
};

export const MOTION_PRESETS: Record<MotionPresetId, MotionStyleSettings> = {
  "calm-teacher": {
    blinkPerMinute: 14,
    idleEnergy: 0.3,
    headMotion: 0.35,
    expressiveness: 0.45,
    gestureFrequency: 0.3,
    gestureSize: 0.4,
    dominantHand: "right",
    eyeContact: 0.75,
    lipStrength: 0.6,
    lipSmoothing: 0.5,
    smileBaseline: 0.15,
  },
  "lively-asker": {
    blinkPerMinute: 18,
    idleEnergy: 0.6,
    headMotion: 0.65,
    expressiveness: 0.8,
    gestureFrequency: 0.6,
    gestureSize: 0.65,
    dominantHand: "right",
    eyeContact: 0.6,
    lipStrength: 0.7,
    lipSmoothing: 0.4,
    smileBaseline: 0.3,
  },
  formal: {
    blinkPerMinute: 12,
    idleEnergy: 0.2,
    headMotion: 0.2,
    expressiveness: 0.3,
    gestureFrequency: 0.15,
    gestureSize: 0.3,
    dominantHand: "right",
    eyeContact: 0.85,
    lipStrength: 0.55,
    lipSmoothing: 0.6,
    smileBaseline: 0.05,
  },
  energetic: {
    blinkPerMinute: 20,
    idleEnergy: 0.8,
    headMotion: 0.8,
    expressiveness: 0.9,
    gestureFrequency: 0.8,
    gestureSize: 0.85,
    dominantHand: "right",
    eyeContact: 0.7,
    lipStrength: 0.8,
    lipSmoothing: 0.35,
    smileBaseline: 0.35,
  },
};

export const MOTION_LIMITS = {
  blinkPerMinute: { min: 6, max: 30 },
  maxPromptChars: 200,
} as const;

/** The 0 - 1 settings, in the order the editor shows them. */
export const MOTION_UNIT_FIELDS: { key: Exclude<keyof MotionStyleSettings, "blinkPerMinute" | "dominantHand">; label: string }[] = [
  { key: "idleEnergy", label: "Breathing and sway" },
  { key: "headMotion", label: "Head nods and turns" },
  { key: "expressiveness", label: "Face expressiveness" },
  { key: "gestureFrequency", label: "Extra gestures on stressed words" },
  { key: "gestureSize", label: "Gesture size" },
  { key: "eyeContact", label: "Eye contact with the camera" },
  { key: "lipStrength", label: "Mouth opening" },
  { key: "lipSmoothing", label: "Smoothing between mouth shapes" },
  { key: "smileBaseline", label: "Resting smile" },
];

/** Default style for an avatar kind: calm for the Real presenter, livelier for the Cartoon. */
export function defaultMotionStyle(real: boolean): MotionStyle {
  const preset: MotionPresetId = real ? "calm-teacher" : "lively-asker";
  return { preset, ...MOTION_PRESETS[preset] };
}

/** A style with the values of a preset. */
export function motionStyleFromPreset(preset: MotionPresetId): MotionStyle {
  return { preset, ...MOTION_PRESETS[preset] };
}

function unit(v: unknown, fallback: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;
}

/** Fills missing fields and clamps numbers. Unknown presets become "custom". */
export function normalizeMotionStyle(raw: Partial<MotionStyle> | undefined, real: boolean): MotionStyle {
  const d = defaultMotionStyle(real);
  if (!raw || typeof raw !== "object") return d;
  const presetOk = raw.preset === "custom" || MOTION_PRESET_IDS.includes(raw.preset as MotionPresetId);
  const base = presetOk && raw.preset !== "custom" ? MOTION_PRESETS[raw.preset as MotionPresetId] : d;
  const bpm = typeof raw.blinkPerMinute === "number" && Number.isFinite(raw.blinkPerMinute) ? raw.blinkPerMinute : base.blinkPerMinute;
  const out: MotionStyle = {
    preset: presetOk ? (raw.preset as MotionStyle["preset"]) : "custom",
    blinkPerMinute: Math.round(Math.min(MOTION_LIMITS.blinkPerMinute.max, Math.max(MOTION_LIMITS.blinkPerMinute.min, bpm))),
    dominantHand: raw.dominantHand === "left" ? "left" : raw.dominantHand === "right" ? "right" : base.dominantHand,
    idleEnergy: 0,
    headMotion: 0,
    expressiveness: 0,
    gestureFrequency: 0,
    gestureSize: 0,
    eyeContact: 0,
    lipStrength: 0,
    lipSmoothing: 0,
    smileBaseline: 0,
  };
  for (const { key } of MOTION_UNIT_FIELDS) out[key] = unit(raw[key], base[key]);
  if (typeof raw.prompt === "string" && raw.prompt.trim()) out.prompt = raw.prompt.trim();
  return out;
}

/** Changes one setting; the style becomes "custom" unless the values still match its preset. */
export function updateMotionStyle(style: MotionStyle, patch: Partial<MotionStyleSettings>): MotionStyle {
  const next: MotionStyle = { ...style, ...patch };
  next.preset = matchingPreset(next) ?? "custom";
  return next;
}

/** The preset whose values equal the style's, if any. */
export function matchingPreset(s: MotionStyleSettings): MotionPresetId | undefined {
  return MOTION_PRESET_IDS.find((id) => {
    const p = MOTION_PRESETS[id];
    return (Object.keys(p) as (keyof MotionStyleSettings)[]).every((k) => p[k] === s[k]);
  });
}

/** Problems that stop a style from being saved. */
export function validateMotionStyle(s: MotionStyle): string[] {
  const errors: string[] = [];
  if (s.preset !== "custom" && !MOTION_PRESET_IDS.includes(s.preset)) errors.push("Unknown motion style.");
  if (!(s.blinkPerMinute >= MOTION_LIMITS.blinkPerMinute.min && s.blinkPerMinute <= MOTION_LIMITS.blinkPerMinute.max)) {
    errors.push(`Blinks per minute must be ${MOTION_LIMITS.blinkPerMinute.min} to ${MOTION_LIMITS.blinkPerMinute.max}.`);
  }
  if (s.dominantHand !== "left" && s.dominantHand !== "right") errors.push("The main hand must be left or right.");
  if (s.prompt !== undefined && s.prompt.length > MOTION_LIMITS.maxPromptChars) {
    errors.push(`The movement note is at most ${MOTION_LIMITS.maxPromptChars} characters.`);
  }
  for (const { key, label } of MOTION_UNIT_FIELDS) {
    const v = s[key];
    if (!(typeof v === "number" && v >= 0 && v <= 1)) errors.push(`${label} must be 0 to 1.`);
  }
  return errors;
}
