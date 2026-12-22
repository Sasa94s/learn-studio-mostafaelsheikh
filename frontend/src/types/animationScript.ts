/**
 * Animation script: the motion read from a video of a person (face, head, hands, arms, torso,
 * legs), stored as named channels that any avatar can play. A channel is a rig-free number such
 * as `face.jawOpen` or `arm.L.raise`, so the same script drives a 3D rig, a 2D figure or only the
 * parts an avatar shows. See docs/Motion-Capture.md.
 */

/** Groups of channels. An avatar plays only the groups it shows. */
export type BodyPart = "face" | "head" | "hands" | "arms" | "torso" | "legs";

/** What an avatar shows of its body, from the smallest to the whole figure. */
export type VisibleParts = "face" | "face-hands" | "upper-body" | "full-body";

/** Keyframes of one channel: times in ms from the start, and values at those times. */
export interface ScriptTrack {
  t: number[];
  v: number[];
}

export type EmotionId =
  | "neutral" | "warm" | "happy" | "excited" | "surprised" | "curious"
  | "thinking" | "serious" | "confident" | "doubtful" | "concerned";

/** The emotion of one phrase. How it looks is decided when the script plays (lib/avatars/emotions.ts). */
export interface EmotionMoment {
  startMs: number;
  endMs: number;
  emotion: EmotionId;
}

export interface EmotionSettings {
  /** auto: the emotions chosen from the words, kept right for teaching. custom: a level for each. */
  mode: "auto" | "custom";
  /** Overall strength, 0 - 1.5. */
  strength: number;
  /** 0 (never) - 1.5 for each emotion, used in custom. A missing one has its auto level. */
  levels: Partial<Record<EmotionId, number>>;
}

export interface AnimationScriptSource {
  /** generated: written for a lesson by the Hybrid Agent OS connector. */
  kind: "camera-take" | "video-file" | "generated";
  /** Take or file name. */
  name: string;
  takeId?: string;
  mediaId?: string;
  sha256?: string;
  width?: number;
  height?: number;
}

export interface AnimationScript {
  version: 1;
  schema: "anim-v1";
  id: string;
  name: string;
  createdAt: string;
  durationMs: number;
  /** Frames a second the video was read at. */
  sampleFps: number;
  source: AnimationScriptSource;
  /** Share of frames (0 - 1) where the face, at least one hand, and the body were found. */
  coverage: { face: number; hands: number; body: number };
  channels: Record<string, ScriptTrack>;
  /** Emotions of a generated script, in time order. They are added to the channels when it plays. */
  emotions?: EmotionMoment[];
  /** What was read aloud, when the take was recorded with the script reader. */
  spokenText?: string;
}
