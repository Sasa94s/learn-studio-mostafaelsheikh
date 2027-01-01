/**
 * The project manifest: a lesson video as one plain, versioned JSON value that a renderer can
 * draw at any time. It is compiled from the lesson's timeline (`lesson.video`) and never stored
 * next to it, so there is one source of truth; it can be written to a file and read back.
 * See docs/Cinematic-Animation.md.
 *
 * All times are whole milliseconds from the start of the lesson video.
 */
import type { PhraseParams } from "@/lib/cinema/labels/looks";
import type { ManifestSkit, SkitState } from "./skit";
import type { ManifestStory, StoryState } from "./story";
import type { ManifestWalk, WalkState } from "./pageWalk";
import type { StageAnimationStyle, StageLayerId } from "./blueprint";
import type { AnnotationPayload } from "./annotation";
import type { EmotionSettings, VisibleParts } from "./animationScript";
import type { EffectStack } from "./effects";
import type { TitleContent } from "./media";
import type { CameraClipPayload, LayerBehavior, LayerFrame, MotionPath } from "./motion";
import type { LocalMediaRef, TransitionType } from "./timeline";
import type { VoiceMotion } from "./voiceMotion";

export const MANIFEST_VERSION = 1;

export type ManifestTrackType = "video" | "audio" | "avatar" | "subtitle" | "vfx" | "overlay";

export interface SpringParams {
  stiffness: number;
  damping: number;
  mass: number;
}

export type BezierPoints = [number, number, number, number];

export type Interpolation = "linear" | "step" | "bezier" | "spring";

export interface KeyframePoint {
  timeMs: number;
  value: number;
  /** Overrides the track's interpolation towards the next point. */
  interpolation?: Interpolation;
  bezier?: BezierPoints;
  spring?: SpringParams;
}

export interface KeyframeTrack {
  /** Such as "transform.x" or "opacity". Times are from the clip's start. */
  propertyPath: string;
  interpolation: Interpolation;
  points: KeyframePoint[];
}

export type EffectParams = Record<string, number | string | boolean>;

/** Loudness (rms) or a part of the sound's range, 0 to 1. */
export type AudioBand = "rms" | "low" | "mid" | "high";

export interface EffectNode {
  id: string;
  type: string;
  enabled: boolean;
  startMs: number;
  endMs: number;
  params: EffectParams;
  seed: number;
  /** The sound moves the effect's strength: 0 not at all, 1 fully. */
  react?: { band: AudioBand; amount: number };
  /** A colour table (.cube) on the user's device, for the grade. */
  lut?: LocalMediaRef;
}

export interface ManifestTransform {
  /** Offset from the item's own place, in percent of the frame. */
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  /** 0 to 1 within the item's box. */
  anchorX: number;
  anchorY: number;
}

export type BlendMode = "normal" | "multiply" | "screen" | "overlay";

interface ClipBase {
  id: string;
  trackId: string;
  sceneId: string;
  assetId?: string;
  startMs: number;
  durationMs: number;
  inPointMs: number;
  outPointMs: number;
  opacity: number;
  transform: ManifestTransform;
  blendMode: BlendMode;
  keyframes: KeyframeTrack[];
  effects: EffectNode[];
}

export interface SubtitleWord {
  text: string;
  startMs: number;
  endMs: number;
  confidence?: number;
  /** Silences inside the word, when it is said in parts. */
  gaps?: [from: number, to: number][];
}

export interface SubtitleSegment {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  speakerId?: string;
  words: SubtitleWord[];
  stylePresetId: string;
  /** Centre of the subtitle, in percent of the frame. */
  positionOverride?: { x: number; y: number };
}

export type MouthShape = "rest" | "A" | "E" | "I" | "O" | "U" | "MBP" | "FV" | "L" | "TH" | "WQ" | "CH" | "S" | "K" | "H";

export interface VisemePoint {
  timeMs: number;
  shape: MouthShape;
  weight: number;
}

export type Mood = "neutral" | "happy" | "focused" | "surprised" | "emphatic";

export interface MoodSpan {
  startMs: number;
  endMs: number;
  mood: Mood;
  intensity: number;
}

export type PresenterFrame = "none" | "circle" | "rounded";

/** How a character acts while it speaks. natural: small, smooth moves. The others strike a pose for each phrase (TALK_PRESETS). */
export type TalkStyle = "natural" | "enthusiastic" | "emotional" | "hands" | "storyteller" | "news" | "slides" | "explainer" | "chatty" | "shy" | "sad" | "deadpan" | "cartoon" | "cartoon-big" | "cartoon-calm" | "cartoon-fast" | "wacky" | "slow-burn" | "film" | "cutout" | "retro" | "puppet" | "robot";

/** A moment an acting style strikes a new pose, or lets the hands down. */
export interface TalkPose {
  timeMs: number;
  rest: boolean;
}

export interface AvatarTrackData {
  /** The presenter on stage is chosen when the picture is drawn, so this names the role. */
  avatarId: string;
  audioClipId: string | null;
  /** Every voice clip heard while the presenter acts; the first is `audioClipId`. */
  audioClipIds: string[];
  lipSyncMode: "viseme" | "amplitude";
  visemes: VisemePoint[];
  /** Left out: natural. */
  talkStyle?: TalkStyle;
  /** The style plays the gestures all styles shared before each got its own hands and face. */
  sharedMoves?: boolean;
  /** The cartoon poses in order of time. */
  poses?: TalkPose[];
  expressions: MoodSpan[];
  blinkSeed: number;
  idleMotionIntensity: number;
  frame: PresenterFrame;
  groundShadow: boolean;
  /** The movement worked out from the voice by the motion model. Missing: the simple movement. */
  motion?: VoiceMotion;
}

/** An animation script the presenter plays (a performance clip). It wins over live acting. */
export interface PerformanceData {
  script: LocalMediaRef;
  visibleParts?: VisibleParts;
  emotions?: EmotionSettings;
}

export interface ChromaKey {
  keyColorHex: string;
  tolerance: number;
  softness: number;
  spillSuppression: number;
}

export interface MediaLook {
  frame: PresenterFrame;
  shadow: boolean;
  chroma?: ChromaKey;
}

export interface VideoClipData {
  mediaType: "video" | "image";
  /** Percent of the frame. */
  rect: { x: number; y: number; w: number; h: number };
  fit: "contain" | "cover";
  radiusPercent: number;
  look?: MediaLook;
}

export type OverlayData =
  | { kind: "stage-layer"; layerId: StageLayerId; animation?: StageAnimationStyle; effects: EffectStack; behavior?: LayerBehavior; path?: MotionPath }
  | { kind: "annotation"; annotation: AnnotationPayload }
  | { kind: "title"; title: TitleContent; enterMs: number; enterType?: string }
  | { kind: "phrase"; inMs: number; phrase: PhraseParams };

export type ManifestClip =
  | (ClipBase & { type: "video"; speed: number; video: VideoClipData })
  | (ClipBase & { type: "audio"; speed: number; volume: number; role: string })
  | (ClipBase & { type: "avatar"; speed: number; avatar?: AvatarTrackData; performance?: PerformanceData })
  | (ClipBase & { type: "subtitle"; segments: SubtitleSegment[] })
  | (ClipBase & { type: "overlay"; overlay: OverlayData })
  | (ClipBase & { type: "vfx"; camera?: CameraClipPayload });

export type ManifestClipOf<T extends ManifestClip["type"]> = Extract<ManifestClip, { type: T }>;

export interface ManifestTrack {
  id: string;
  type: ManifestTrackType;
  sceneId: string;
  label: string;
  muted: boolean;
  locked: boolean;
  hidden: boolean;
  /** Back to front. */
  order: number;
  clips: ManifestClip[];
  /** Subtitle tracks: how the words look. */
  subtitleStyle?: SubtitleStyle;
  direction?: "rtl" | "ltr";
}

/** The loudness of a sound file over time, so a frame can follow it. */
export interface AudioAnalysis {
  hopMs: number;
  rms: number[];
  low: number[];
  mid: number[];
  high: number[];
}

export interface ManifestAsset {
  id: string;
  kind: "video" | "image" | "audio" | "script" | "lut";
  media: LocalMediaRef;
  analysis?: AudioAnalysis;
}

export interface ManifestScene {
  id: string;
  title: string;
  startMs: number;
  durationMs: number;
  /** How the scene comes in; it overlaps the end of the scene before it. */
  transition?: { type: TransitionType; durationMs: number; scope: "scene" | "layers"; layerIds: StageLayerId[]; seed: number };
  /** The people who act it, and their lines in time. */
  skit?: ManifestSkit;
  /** The shots of a picture story, in time. */
  story?: ManifestStory;
  /** The pages it walks through, and its steps in time. */
  walk?: ManifestWalk;
}

export interface ProjectManifest {
  schemaVersion: number;
  id: string;
  fps: number;
  width: number;
  height: number;
  durationMs: number;
  backgroundColor: string;
  scenes: ManifestScene[];
  tracks: ManifestTrack[];
  assets: ManifestAsset[];
}

// ------------------------------------------------------------------ subtitles

/** Brand token names and plain black or white; never a free colour, so no neon can come in. */
export type CinemaColor = "accent" | "ink" | "surface" | "danger" | "ok" | "marker" | "white" | "black" | "none";

/** The colors a frame around something can take. */
export type FrameColor = Extract<CinemaColor, "accent" | "ok" | "marker" | "danger">;

export type WordMotion = "none" | "fill" | "pop" | "type" | "box";
export type StyleCurve = "linear" | "ease-out" | "ease-in-out" | "brand" | "spring";

export interface SubtitleStyle {
  presetId: string;
  /** Empty uses the preset's caption font. */
  fontFamily: string;
  fontWeight: number;
  /** Times the preset's caption size. */
  sizeScale: number;
  textColor: CinemaColor;
  activeColor: CinemaColor;
  /** Words still to come. */
  upcomingOpacity: number;
  /** In em. */
  strokeWidth: number;
  strokeColor: CinemaColor;
  shadow: number;
  pillColor: CinemaColor;
  pillOpacity: number;
  motion: WordMotion;
  curve: StyleCurve;
  /** How long a word's move takes. */
  moveMs: number;
}

// ------------------------------------------------------------------ what is drawn at one moment

export interface SubtitleWordState {
  text: string;
  state: "past" | "active" | "upcoming";
  /** 0 to 1 through the word. */
  progress: number;
  /** 0 to 1: how lit the word is. */
  highlight: number;
  scale: number;
  /** In em; negative is up. */
  dy: number;
  opacity: number;
  /** 0 to 1: how much of the word's letters show (typewriter). */
  reveal: number;
}

export interface SubtitleState {
  clipId: string;
  segmentId: string;
  text: string;
  words: SubtitleWordState[];
  style: SubtitleStyle;
  direction: "rtl" | "ltr";
  positionOverride?: { x: number; y: number };
  opacity: number;
}

export interface AvatarState {
  clipId: string;
  /** Named channels, as in an animation script (types/animationScript.ts), before the mood. */
  channels: Record<string, number>;
  /** The natural moves, when `channels` speak the cartoon way: for a picture that cannot pose. */
  flat?: Record<string, number>;
  /** `channels` with a slower head and body, for a drawn picture that poses (an avatar made in the designer). */
  soft?: Record<string, number>;
  moods: { mood: Mood; weight: number }[];
  mouth: { shape: MouthShape; weight: number }[];
  frame: PresenterFrame;
  groundShadow: boolean;
}

export interface LayerState extends LayerFrame {
  clipId: string;
  /** From the clip's start. */
  localMs: number;
  animation?: StageAnimationStyle;
  effects: EffectStack;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  /** Degrees. */
  rotate: number;
}

export interface MediaState {
  clipId: string;
  assetId: string;
  sourceMs: number;
  opacity: number;
  blendMode: BlendMode;
  video: VideoClipData;
}

export interface EffectState {
  id: string;
  type: string;
  localMs: number;
  durationMs: number;
  /** 0 to 1 through the effect. */
  progress: number;
  params: EffectParams;
  seed: number;
  /** 0 to 1 and a little over: the fade in and out times what the sound does. */
  strength: number;
  lutAssetId?: string;
}

export interface SceneState {
  sceneId: string;
  localMs: number;
  layers: Partial<Record<StageLayerId, LayerState>>;
  media: MediaState[];
  annotations: { clipId: string; startMs: number; durationMs: number; annotation: AnnotationPayload }[];
  titles: { clipId: string; localMs: number; title: TitleContent; enterMs: number; enterType?: string }[];
  /** Key phrases (lib/cinema/labels): `inMs` is when the phrase's word is said, from the start of its clip. */
  phrases: { clipId: string; localMs: number; inMs: number; phrase: PhraseParams }[];
  camera: CameraState;
  subtitles: SubtitleState[];
  avatar: AvatarState | null;
  performance: { clipId: string; assetId: string; scriptMs: number; visibleParts?: VisibleParts; emotions?: EmotionSettings } | null;
  effects: EffectState[];
  /** What the people of an acted scene do; their looks are in the manifest's scene. */
  skit: { of: ManifestSkit; state: SkitState } | null;
  /** The shot a picture story shows. */
  story: { of: ManifestStory; state: StoryState } | null;
  /** What the window of a page walkthrough shows. */
  walk: { of: ManifestWalk; state: WalkState } | null;
}

export interface RenderGraph {
  timeMs: number;
  /** One scene, or two while one gives way to the next (the outgoing scene first). */
  scenes: SceneState[];
  transition: { type: TransitionType; progress: number; seed: number; scope: "scene" | "layers"; layerIds: StageLayerId[] } | null;
}
