/**
 * Adapter from a motion plan to TalkingHead (MIT, bundled from npm, no CDN), which plays the
 * Cartoon avatar as a rigged 3D model in the studio. TalkingHead has no Arabic lip-sync, so the
 * plan's visemes are passed in ready-made, and gestures, moods and looks are fired as timed
 * cues. See docs/Avatar-Motion.md.
 */
import type { GestureKey, LookTarget, MotionPlan, MotionStyleSettings, Viseme, WordTiming } from "@/types/avatarMotion";
import type { PersonaMood } from "@/types/persona";

/** TalkingHead's own moods. */
export type TalkingHeadMood = "neutral" | "happy" | "angry" | "sad" | "fear" | "disgust" | "love" | "sleep";

/** TalkingHead's built-in hand gestures and head moves. */
export type TalkingHeadGesture = "handup" | "index" | "ok" | "thumbup" | "thumbdown" | "side" | "shrug" | "yes" | "no";

export const MOOD_TO_TALKINGHEAD: Record<PersonaMood, TalkingHeadMood> = {
  neutral: "neutral",
  happy: "happy",
  excited: "happy",
  serious: "neutral",
  curious: "neutral",
  concerned: "sad",
};

/**
 * Our gestures in TalkingHead. `null` means no hand template: TalkingHead's own talking-hands
 * motion covers small beat gestures, and "thinking" is shown by looking away.
 */
export const GESTURE_TO_TALKINGHEAD: Record<GestureKey["gesture"], TalkingHeadGesture | null> = {
  idle: null,
  "point-at-target": "index",
  "count-on-fingers": "handup",
  "open-hands": "side",
  "emphasis-beat": "handup",
  thinking: null,
  "thumbs-up": "thumbup",
  shrug: "shrug",
  beat: null,
  nod: "yes",
};

export type TalkingHeadCue =
  | { kind: "mood"; atMs: number; mood: TalkingHeadMood }
  | { kind: "gesture"; atMs: number; gesture: TalkingHeadGesture; durationSec: number; mirror: boolean }
  | { kind: "look"; atMs: number; target: LookTarget; durationMs: number };

/** The arrays TalkingHead's `speakAudio` takes, plus our timed cues. */
export interface TalkingHeadSpeech {
  words: string[];
  wtimes: number[];
  wdurations: number[];
  visemes: Viseme[];
  vtimes: number[];
  vdurations: number[];
  cues: TalkingHeadCue[];
}

export function toTalkingHeadSpeech(plan: MotionPlan, ownWords: WordTiming[]): TalkingHeadSpeech {
  const cues: TalkingHeadCue[] = [];
  for (const m of plan.moods) cues.push({ kind: "mood", atMs: m.startMs, mood: MOOD_TO_TALKINGHEAD[m.mood] });
  for (const g of plan.gestures) {
    const th = GESTURE_TO_TALKINGHEAD[g.gesture];
    // TalkingHead's templates use the left hand; mirror them for the right.
    if (th) cues.push({ kind: "gesture", atMs: g.startMs, gesture: th, durationSec: g.durationMs / 1000, mirror: g.hand === "right" });
    if (g.gesture === "thinking") cues.push({ kind: "look", atMs: g.startMs, target: "away", durationMs: g.durationMs });
  }
  for (const l of plan.looks) cues.push({ kind: "look", atMs: l.startMs, target: l.target, durationMs: l.durationMs });
  cues.sort((a, b) => a.atMs - b.atMs);
  return {
    words: ownWords.map((w) => w.word),
    wtimes: ownWords.map((w) => w.startMs),
    wdurations: ownWords.map((w) => w.durationMs),
    visemes: plan.visemes.map((v) => v.viseme),
    vtimes: plan.visemes.map((v) => v.startMs),
    vdurations: plan.visemes.map((v) => v.durationMs),
    cues,
  };
}

/** TalkingHead constructor options that follow the motion style. */
export function talkingHeadOptions(style: MotionStyleSettings) {
  return {
    // No text-to-speech and no language modules: the studio brings audio and visemes.
    ttsEndpoint: "",
    lipsyncModules: [] as string[],
    cameraView: "upper" as const,
    avatarIdleEyeContact: Math.round(style.eyeContact * 50) / 100,
    avatarIdleHeadMove: style.idleEnergy,
    avatarSpeakingEyeContact: style.eyeContact,
    avatarSpeakingHeadMove: style.headMotion,
  };
}
