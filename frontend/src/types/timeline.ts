/**
 * The lesson video timeline: scenes, tracks, clips and markers.
 *
 * Times are whole milliseconds, from the start of the scene, so the same data always gives
 * the same frames. The model is open for the other studio features (annotations, recording,
 * cursor effects, visual effects, audio, captions, quizzes) without editing this file:
 *
 * - a new clip kind adds itself to `ClipPayloads` and `TrackKinds` with module augmentation
 *   in its own file, then calls `registerClipKind` from `@/lib/timeline/registry`;
 * - optional settings on every clip (such as `effects` or `cursorEffects`) are added to
 *   `ClipExtensions` the same way, and settings on every track to `TrackExtensions`;
 * - a new marker kind adds itself to `MarkerPayloads`.
 *
 * ```ts
 * declare module "@/types/timeline" {
 *   interface ClipPayloads { annotation: AnnotationPayload }
 *   interface TrackKinds { annotation: true }
 *   interface ClipExtensions { effects?: EffectStack }
 * }
 * ```
 */
import type { Skit } from "./skit";
import type { Story } from "./story";
import type { PageWalk } from "./pageWalk";
import type { LineVoice } from "@/lib/voice/lineVoice";
import type { StageAnimationStyle, StageLayerId } from "./blueprint";

/** A file kept on the user's own device (Mac app disk or browser OPFS), never in Firestore. */
export interface LocalMediaRef {
  mediaId: string;
  sha256: string;
  durationMs: number;
  mimeType: string;
  width?: number;
  height?: number;
}

export interface StageLayerClipPayload {
  layerId: StageLayerId;
  /** Missing means the layer's style from the preset's stage layout. */
  animation?: StageAnimationStyle;
}

export interface MediaClipPayload {
  media: LocalMediaRef;
  mediaType: "video" | "image";
}

export interface AudioClipPayload {
  media: LocalMediaRef;
  /** 0 to 2; 1 is the recorded level. */
  volume: number;
  fadeInMs: number;
  fadeOutMs: number;
}

export interface CaptionClipPayload {
  text: string;
  lang: "ar" | "en";
}

/** Timed data that is not audio or video, such as the recorded cursor track. */
export interface DataClipPayload {
  /** What the data is, with a version, for example "cursor-v1". */
  schema: string;
  /** The data itself is a local file. */
  media: LocalMediaRef;
}

/** Clip kinds and their payloads. Other modules add kinds with module augmentation. */
export interface ClipPayloads {
  "stage-layer": StageLayerClipPayload;
  media: MediaClipPayload;
  audio: AudioClipPayload;
  caption: CaptionClipPayload;
  data: DataClipPayload;
}

export type ClipKind = Extract<keyof ClipPayloads, string>;

/** Optional settings every clip may carry. Other modules add fields with module augmentation. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ClipExtensions {}

export interface ClipCommon {
  id: string;
  /** Where the clip starts on the timeline. */
  startMs: number;
  /** How long it plays on the timeline (after speed). */
  durationMs: number;
  /** Where in the source the clip starts (trimmed from the front). */
  sourceInMs: number;
  /** Playback speed, 0.1 to 10. Ignored when `freeze` is set. */
  speed: number;
  /** Holds the source frame at `sourceInMs` for the whole clip (freeze frame). */
  freeze?: boolean;
  label?: string;
  /** Clips that move and trim together. */
  groupId?: string;
}

export type Clip<K extends ClipKind = ClipKind> = K extends ClipKind
  ? ClipCommon & ClipExtensions & { kind: K; payload: ClipPayloads[K] }
  : never;

/** Track kinds. Other modules add kinds with module augmentation. */
export interface TrackKinds {
  "stage-layer": true;
  video: true;
  audio: true;
  caption: true;
  data: true;
}

export type TrackKind = Extract<keyof TrackKinds, string>;

/** Optional settings every track may carry. Other modules add fields with module augmentation. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TrackExtensions {}

export type Track = TrackExtensions & {
  id: string;
  kind: TrackKind;
  name: string;
  hidden: boolean;
  locked: boolean;
  muted: boolean;
  /** Sorted by start, never overlapping. */
  clips: Clip[];
};

export interface MarkerPayloads {
  marker: Record<string, never>;
  chapter: { title: string };
}

export type MarkerKind = Extract<keyof MarkerPayloads, string>;

export type Marker<K extends MarkerKind = MarkerKind> = K extends MarkerKind
  ? { id: string; timeMs: number; label: string; kind: K; payload: MarkerPayloads[K] }
  : never;

export type TransitionType = "cut" | "fade" | "slide-left" | "slide-right" | "slide-up" | "wipe" | "zoom" | "whip-pan" | "glitch";

export interface Transition {
  type: TransitionType;
  durationMs: number;
  /** "scene": the whole frame; "layers": only `layerIds`, the rest carries over unchanged. */
  scope: "scene" | "layers";
  layerIds?: StageLayerId[];
}

export interface Scene {
  id: string;
  title: string;
  /** The concept this scene explains, if any. */
  conceptId?: string;
  /** Missing means the lesson's preset. */
  presetId?: string;
  /** The scene's length; at least as long as its last clip. */
  durationMs: number;
  /** From back to front. */
  tracks: Track[];
  markers: Marker[];
  /** How this scene comes in from the previous one. */
  transitionIn?: Transition;
  /** Script lines said in another speaking style than the rest: segment id to the style's name. */
  lineStyles?: Record<string, string>;
  /** Script lines with voice settings of their own (lib/voice/lineVoice.ts), by segment id. */
  lineVoices?: Record<string, LineVoice>;
  /** How the author reads words with two readings (lib/voice/senses.ts): segment id, then the written word to whether its letter is held. */
  readings?: Record<string, Record<string, boolean>>;
  /** Script lines (segment ids) that were given speech, so speech that was deleted is not made again by itself. */
  voicedLines?: string[];
  /** The scene is acted: who is in it and what they say (types/skit.ts). */
  skit?: Skit;
  /** The scene is a picture story: a narrator, and a shot for every sentence (types/story.ts). */
  story?: Story;
  /** The scene walks through web pages step by step (types/pageWalk.ts). */
  walk?: PageWalk;
}

export interface LessonVideo {
  version: 1;
  scenes: Scene[];
}
