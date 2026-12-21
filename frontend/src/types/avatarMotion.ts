/**
 * Avatar motion: motion styles and the motion plan the planner makes from a performance track.
 * See docs/Avatar-Motion.md.
 */
import type { PersonaGesture, PersonaMood, PointTarget } from "./persona";

/** Built-in motion styles. "custom" means the owner changed a value after picking one. */
export type MotionPresetId = "calm-teacher" | "lively-asker" | "formal" | "energetic";

/** Settings that shape how an avatar moves. Every number is 0 - 1 unless noted. */
export interface MotionStyleSettings {
  /** Average blinks per minute, 6 - 30. */
  blinkPerMinute: number;
  /** Breathing and body sway. */
  idleEnergy: number;
  /** Nods and head turns while speaking. */
  headMotion: number;
  /** How strongly moods show on the face. */
  expressiveness: number;
  /** Extra beat gestures on stressed words. */
  gestureFrequency: number;
  /** Small, near the body (0) to wide (1). */
  gestureSize: number;
  dominantHand: "left" | "right";
  /** Share of time looking at the camera. */
  eyeContact: number;
  /** How wide the mouth opens. */
  lipStrength: number;
  /** Smoothing between mouth shapes. */
  lipSmoothing: number;
  /** Resting smile. */
  smileBaseline: number;
}

/** A persona's motion style: the preset it started from plus its values. */
export interface MotionStyle extends MotionStyleSettings {
  preset: MotionPresetId | "custom";
  /** Optional words for the script LLM, for example "uses the hands a lot when counting". */
  prompt?: string;
}

/** Oculus viseme ids, the set TalkingHead and most rigged avatars use. */
export type Viseme =
  | "sil"
  | "PP"
  | "FF"
  | "TH"
  | "DD"
  | "kk"
  | "CH"
  | "SS"
  | "nn"
  | "RR"
  | "aa"
  | "E"
  | "I"
  | "O"
  | "U";

/** A word with its time in the audio, in ms from the start of the track. */
export interface WordTiming {
  word: string;
  startMs: number;
  durationMs: number;
  /** Index of the beat the word belongs to. */
  beat: number;
}

export interface VisemeKey {
  viseme: Viseme;
  startMs: number;
  durationMs: number;
  /** 0 - 1, from lipStrength; lips-closed shapes are always strong. */
  weight: number;
}

export interface BlinkKey {
  startMs: number;
  durationMs: number;
}

export interface MoodKey {
  mood: PersonaMood;
  startMs: number;
  /** 0 - 1, from expressiveness. */
  intensity: number;
}

/** Gestures the planner adds on its own, on top of the beat's gesture. */
export type AutoGesture = "beat" | "nod";

export interface GestureKey {
  gesture: PersonaGesture | AutoGesture;
  startMs: number;
  durationMs: number;
  hand: "left" | "right";
  /** 0 - 1, from gestureSize. */
  size: number;
  pointAt?: PointTarget;
  /** True when the performance track asked for it; false for planner-added gestures. */
  fromTrack: boolean;
}

export type LookTarget = "camera" | "other-avatar" | "away" | PointTarget;

export interface LookKey {
  target: LookTarget;
  startMs: number;
  durationMs: number;
}

/** Keyframes for each motion layer, for one speaker over the whole track. */
export interface MotionPlan {
  speaker: "primary" | "secondary";
  durationMs: number;
  seed: number;
  style: MotionStyleSettings;
  visemes: VisemeKey[];
  blinks: BlinkKey[];
  moods: MoodKey[];
  gestures: GestureKey[];
  looks: LookKey[];
  /** Breathing period and amplitude, from idleEnergy. */
  breath: { periodMs: number; amplitude: number };
}
