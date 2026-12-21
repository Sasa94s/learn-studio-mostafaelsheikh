/**
 * On-screen annotations drawn over the stage at a time in a scene: callouts, arrows, lines,
 * shapes, highlights, spotlights and blur or pixelate (redact) boxes.
 *
 * Each annotation is a clip of kind "annotation" on an "annotation" track of the lesson video
 * timeline (docs/Timeline.md). The clip holds the timing (startMs, durationMs, in whole
 * milliseconds from the scene start); the payload below holds the box and the style.
 */

export type AnnotationKind =
  | "callout"
  | "arrow"
  | "line"
  | "rectangle"
  | "ellipse"
  | "highlight"
  | "spotlight"
  | "blur"
  | "pixelate";

/** How a callout's text box is drawn. */
export type CalloutStyle = "speech" | "box" | "pill" | "text";

/** Which corner a speech callout's tail points from. */
export type CalloutTail = "bottom-left" | "bottom-right" | "top-left" | "top-right";

/**
 * Colors are brand token names, never free hex values, so an annotation can never bring blue
 * or purple neon onto the Studio stage. "marker" is the brand's highlighter yellow.
 */
export type AnnotationColor = "accent" | "ink" | "surface" | "danger" | "ok" | "edge" | "marker";

export interface AnnotationPayload {
  kind: AnnotationKind;
  /**
   * The box, in percent of the stage (left, top, width, height). For arrows and lines the line
   * runs from (x, y) to (x + w, y + h), so w and h may be negative.
   */
  x: number;
  y: number;
  w: number;
  h: number;
  color: AnnotationColor;
  /** Fill of shapes and callouts; missing means no fill (shapes) or the surface (callouts). */
  fill?: AnnotationColor;
  /** Stroke width in percent of the stage width, so it scales with the stage. */
  stroke: number;
  /** 0.1 - 1. */
  opacity: number;
  /** Fade in and out, in ms (0 for a cut). */
  fadeMs: number;
  /** Callout text. Emoji and other multi-code-point characters count as one character. */
  text?: string;
  calloutStyle?: CalloutStyle;
  calloutTail?: CalloutTail;
  /** Callout font size in percent of the stage width. */
  fontSize?: number;
  /** Sketch motion: the outline draws itself in, hand-drawn, over sketchMs. */
  sketch?: boolean;
  sketchMs?: number;
  /** Blur radius (blur) or block size (pixelate), in percent of the stage width. */
  amount?: number;
  /** Spotlight: how dark the rest of the stage gets, 0.2 - 0.9. */
  dim?: number;
}

/** An annotation clip read off the timeline, flattened for drawing and editing. */
export interface StageAnnotation extends AnnotationPayload {
  /** The clip id. */
  id: string;
  trackId: string;
  startMs: number;
  durationMs: number;
  /** The clip's label; empty uses the kind's label. */
  name: string;
}
