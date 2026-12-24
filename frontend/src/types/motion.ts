/**
 * Motion over time (PR H): keyframes per layer property, behaviors with in, during and out
 * phases, motion paths drawn on the stage, and zoom-and-pan camera clips (made by hand or by
 * SmartFocus from a cursor track). It lives on the lesson video timeline (docs/Timeline.md):
 * a stage-layer clip carries its `motion`, and the camera is a track of `camera` clips.
 * Times are whole milliseconds from the start of the clip, so motion moves with its clip.
 */
import type { StageLayerId } from "./blueprint";
import type { BezierPoints, SpringParams } from "./cinema";

/**
 * Easing towards the next key. "brand" is the Role Lens curve, cubic-bezier(0.22, 1, 0.36, 1).
 * "spring" overshoots a little and settles; "bezier" follows the key's own curve.
 */
export type MotionEasing = "linear" | "ease-in" | "ease-out" | "ease-in-out" | "brand" | "hold" | "spring" | "bezier";

/**
 * Animatable properties of a layer, on top of its stage position:
 * x and y move it in percent of the stage width and height, scale multiplies its size,
 * rotate turns it in degrees, opacity fades it (0 to 1).
 */
export type MotionProperty = "x" | "y" | "scale" | "rotate" | "opacity";

export interface Keyframe {
  tMs: number;
  value: number;
  /** Easing towards the next key. Missing means "ease-in-out". */
  easing?: MotionEasing;
  /** The curve of a "bezier" key, as in CSS: x1, y1, x2, y2. */
  bezier?: BezierPoints;
  /** How a "spring" key moves; missing means the studio's default spring. */
  spring?: SpringParams;
}

/** Ready-made animations for the start, middle and end of a clip, like Camtasia's behaviors. */
export type BehaviorIn = "none" | "fade-in" | "slide-in" | "pop-in" | "fly-in";
export type BehaviorDuring = "none" | "float" | "pulse" | "sway";
export type BehaviorOut = "none" | "fade-out" | "slide-out" | "pop-out" | "fly-out";

export interface LayerBehavior {
  in: BehaviorIn;
  during: BehaviorDuring;
  out: BehaviorOut;
  /** Length of the in and out phases. */
  inMs: number;
  outMs: number;
}

/** A curved path the layer follows, as offsets from its stage position in percent of the stage. */
export interface MotionPath {
  /** Two or more points; the curve passes through each one (Catmull-Rom). */
  points: { x: number; y: number }[];
  startMs: number;
  endMs: number;
  easing: MotionEasing;
  /** Turn the layer to face along the path. */
  orient: boolean;
  /** The template it came from, if any, such as "drone-deliver". */
  templateId?: string;
}

/** The motion a stage-layer clip carries (ClipExtensions.motion). */
export interface ClipMotion {
  tracks: Partial<Record<MotionProperty, Keyframe[]>>;
  behavior?: LayerBehavior;
  path?: MotionPath;
}

/**
 * One zoom-and-pan animation: the camera eases from where it was to look at (x, y) with the
 * zoom over `inMs`, holds, then eases back to the whole stage over `outMs`. An `outMs` of 0
 * holds until the next camera clip, which then pans straight from here.
 */
export interface CameraClipPayload {
  /** Where the camera looks, in percent of the stage. */
  x: number;
  y: number;
  /** 1 shows the whole stage; 2 shows a quarter of it. */
  zoom: number;
  inMs: number;
  outMs: number;
  easing: MotionEasing;
  /** "smartfocus" for clips SmartFocus made; making them again replaces only those. */
  source: "manual" | "smartfocus";
  /** In an acted scene: the zoom goes to a person of the cast, wherever they stand. */
  focus?: CameraFocus;
}

export interface CameraFocus {
  /** The person the camera goes to (a cast member's id). */
  on: string;
  /** Those who turn their heads to that person first, which leads the viewer's eye there. */
  lookers: string[];
}

/** A layer's motion at one moment, applied on top of its stage position. */
export interface LayerFrame {
  x: number;
  y: number;
  scale: number;
  rotate: number;
  opacity: number;
}

export interface CameraView {
  x: number;
  y: number;
  zoom: number;
}

/** Everything the stage needs to draw one moment of a scene. */
export interface MotionFrame {
  tMs: number;
  layers: Partial<Record<StageLayerId, LayerFrame>>;
  camera: CameraView;
}

/**
 * One event of a recorded cursor track, as the recording feature's toCursorEvents gives it:
 * seconds from the clip start, position in percent of the recorded frame.
 */
export interface CursorEvent {
  t: number;
  x: number;
  y: number;
  kind: "move" | "click" | "key";
}
