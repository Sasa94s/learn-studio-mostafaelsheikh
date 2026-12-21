/**
 * Annotations: callouts, arrows, lines, shapes, highlights, spotlights and blur or pixelate
 * boxes drawn over the stage at a time in a scene (Camtasia parity, PR C).
 *
 * This file is the payload and the drawing: cleaning, timing, geometry. Where annotations sit
 * on the timeline is in ./timeline.ts. Everything is pure, so the same lesson always draws the
 * same frame. Every stored value is clamped, so hand-edited data can never put an annotation
 * off the stage or give it a free color.
 */
import type {
  AnnotationColor,
  AnnotationPayload,
  AnnotationKind,
  CalloutStyle,
  CalloutTail,
  StageAnnotation,
} from "@/types/annotation";

export interface AnnotationKindDef {
  id: AnnotationKind;
  label: string;
  note: string;
  /** Arrows and lines are two points; the rest are boxes. */
  shape: "line" | "box";
  /** Can draw itself in with sketch motion. */
  sketchable: boolean;
}

export const ANNOTATION_KINDS: AnnotationKindDef[] = [
  { id: "callout", label: "Callout", note: "Text in a speech bubble, box or pill. Emoji stay one character.", shape: "box", sketchable: false },
  { id: "arrow", label: "Arrow", note: "Points at something on the stage.", shape: "line", sketchable: true },
  { id: "line", label: "Line", note: "A straight line, for underlining or connecting.", shape: "line", sketchable: true },
  { id: "rectangle", label: "Rectangle", note: "A box around an area.", shape: "box", sketchable: true },
  { id: "ellipse", label: "Ellipse", note: "A circle around an area.", shape: "box", sketchable: true },
  { id: "highlight", label: "Highlight", note: "A highlighter-pen mark over text.", shape: "box", sketchable: false },
  { id: "spotlight", label: "Spotlight", note: "Dims everything outside the box.", shape: "box", sketchable: false },
  { id: "blur", label: "Blur", note: "Blurs what is under the box, to hide private details.", shape: "box", sketchable: false },
  { id: "pixelate", label: "Pixelate", note: "Turns what is under the box into blocks, to hide private details.", shape: "box", sketchable: false },
];

export const ANNOTATION_KIND_IDS = ANNOTATION_KINDS.map((k) => k.id);

export function kindDef(kind: AnnotationKind): AnnotationKindDef {
  return ANNOTATION_KINDS.find((k) => k.id === kind) ?? ANNOTATION_KINDS[0];
}

export const ANNOTATION_COLORS: { id: AnnotationColor; label: string }[] = [
  { id: "accent", label: "Accent" },
  { id: "ink", label: "Ink" },
  { id: "surface", label: "Surface" },
  { id: "danger", label: "Danger" },
  { id: "ok", label: "OK" },
  { id: "edge", label: "Edge" },
  { id: "marker", label: "Marker yellow" },
];
const COLOR_IDS = ANNOTATION_COLORS.map((c) => c.id);

/** The brand's highlighter yellow (--org-highlight in globals.css); the same in both themes. */
export const MARKER_HEX = "#f8d65d";

export const CALLOUT_STYLES: { id: CalloutStyle; label: string }[] = [
  { id: "speech", label: "Speech bubble" },
  { id: "box", label: "Box" },
  { id: "pill", label: "Pill" },
  { id: "text", label: "Text only" },
];
const CALLOUT_STYLE_IDS = CALLOUT_STYLES.map((c) => c.id);
const TAILS: CalloutTail[] = ["bottom-left", "bottom-right", "top-left", "top-right"];

export const ANNOTATION_LIMITS = {
  /** Most annotations in one scene. */
  count: 200,
  /** Longest annotation, in ms (one hour). */
  maxMs: 3600_000,
  /** Smallest box side, in percent of the stage. */
  minSize: 2,
  stroke: { min: 0.1, max: 2 },
  opacity: { min: 0.1, max: 1 },
  fontSize: { min: 1, max: 8 },
  sketchMs: { min: 100, max: 5000 },
  fadeMs: { min: 0, max: 3000 },
  amount: { min: 0.2, max: 6 },
  dim: { min: 0.2, max: 0.9 },
  /** Callout text, in characters as people see them (an emoji is one). */
  textChars: 280,
  nameChars: 60,
} as const;

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  const v = typeof n === "number" && Number.isFinite(n) ? n : fallback;
  return Math.min(max, Math.max(min, v));
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

function pick<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

/**
 * Splits text into the characters people see (grapheme clusters), so an emoji such as 👍🏽 or
 * 👨‍💻 and an Arabic letter with its marks each count as one.
 */
export function graphemes(text: string): string[] {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter;
  if (Seg) return Array.from(new Seg(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment);
  return Array.from(text);
}

/** Cuts text to at most `max` visible characters without splitting an emoji. */
export function limitText(text: string, max: number): string {
  const g = graphemes(text);
  return g.length <= max ? text : g.slice(0, max).join("");
}

/** Strips control characters except new lines and tabs; keeps emoji joiners and variation selectors. */
function cleanText(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return limitText(v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ""), max);
}

const DEFAULTS: Record<AnnotationKind, Partial<AnnotationPayload>> = {
  callout: { w: 26, h: 14, color: "ink", fill: "surface", text: "ركّز هنا 👀", calloutStyle: "speech", calloutTail: "bottom-left", fontSize: 2.4 },
  arrow: { w: 14, h: 10, color: "accent", stroke: 0.6 },
  line: { w: 20, h: 0, color: "accent", stroke: 0.4 },
  rectangle: { w: 24, h: 16, color: "accent", stroke: 0.4 },
  ellipse: { w: 20, h: 18, color: "accent", stroke: 0.4 },
  highlight: { w: 24, h: 6, color: "marker", opacity: 0.45 },
  spotlight: { w: 30, h: 30, color: "ink", dim: 0.6 },
  blur: { w: 20, h: 12, color: "edge", amount: 1.2 },
  pixelate: { w: 20, h: 12, color: "edge", amount: 1.5 },
};

/** How long a new annotation stays on screen. */
export const DEFAULT_ANNOTATION_MS = 4000;

/** The payload of a new annotation of a kind, centred on the stage. */
export function defaultPayload(kind: AnnotationKind): AnnotationPayload {
  const d = DEFAULTS[kind];
  const w = d.w ?? 20;
  const h = d.h ?? 12;
  return sanitizeAnnotationPayload({
    ...d,
    kind,
    x: 50 - w / 2,
    y: 50 - h / 2,
    w,
    h,
    sketch: kindDef(kind).sketchable,
    sketchMs: 800,
    fadeMs: 250,
  })!;
}

/**
 * A payload with every value in range, or null when it cannot be used (unknown kind). Boxes
 * stay on the stage; both ends of a line stay on the stage. `durationMs` caps the fade and the
 * sketch so they fit in the clip.
 */
export function sanitizeAnnotationPayload(raw: unknown, durationMs: number = ANNOTATION_LIMITS.maxMs): AnnotationPayload | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const a = raw as Record<string, unknown>;
  if (!ANNOTATION_KIND_IDS.includes(a.kind as AnnotationKind)) return null;
  const kind = a.kind as AnnotationKind;
  const def = kindDef(kind);
  const L = ANNOTATION_LIMITS;
  const d = DEFAULTS[kind];

  let x: number, y: number, w: number, h: number;
  if (def.shape === "line") {
    x = clamp(a.x, 0, 100, 40);
    y = clamp(a.y, 0, 100, 45);
    w = clamp(a.w, -x, 100 - x, d.w ?? 10);
    h = clamp(a.h, -y, 100 - y, d.h ?? 0);
    // A line needs some length to be drawn and grabbed.
    if (Math.hypot(w, h) < L.minSize) w = x + L.minSize <= 100 ? L.minSize : -L.minSize;
  } else {
    w = clamp(a.w, L.minSize, 100, d.w ?? 20);
    h = clamp(a.h, L.minSize, 100, d.h ?? 12);
    x = clamp(a.x, 0, 100 - w, 50 - w / 2);
    y = clamp(a.y, 0, 100 - h, 50 - h / 2);
  }
  const out: AnnotationPayload = {
    kind,
    x: r2(x),
    y: r2(y),
    w: r2(w),
    h: r2(h),
    color: pick(a.color, COLOR_IDS, d.color ?? "accent"),
    stroke: r2(clamp(a.stroke, L.stroke.min, L.stroke.max, d.stroke ?? 0.4)),
    opacity: r2(clamp(a.opacity, L.opacity.min, L.opacity.max, d.opacity ?? 1)),
    fadeMs: Math.round(clamp(a.fadeMs, 0, Math.min(L.fadeMs.max, durationMs / 2), 250)),
  };
  if (a.fill !== undefined && COLOR_IDS.includes(a.fill as AnnotationColor)) out.fill = a.fill as AnnotationColor;
  if (kind === "callout") {
    out.text = cleanText(a.text ?? "", L.textChars);
    out.calloutStyle = pick(a.calloutStyle, CALLOUT_STYLE_IDS, "speech");
    out.calloutTail = pick(a.calloutTail, TAILS, "bottom-left");
    out.fontSize = r2(clamp(a.fontSize, L.fontSize.min, L.fontSize.max, d.fontSize ?? 2.4));
  }
  if (def.sketchable) {
    out.sketch = a.sketch === true;
    out.sketchMs = Math.round(clamp(a.sketchMs, L.sketchMs.min, Math.max(L.sketchMs.min, Math.min(L.sketchMs.max, durationMs)), 800));
  }
  if (kind === "blur" || kind === "pixelate") out.amount = r2(clamp(a.amount, L.amount.min, L.amount.max, d.amount ?? 1.2));
  if (kind === "spotlight") out.dim = r2(clamp(a.dim, L.dim.min, L.dim.max, d.dim ?? 0.6));
  return out;
}

/** Only the payload fields of a flattened annotation. */
export function payloadOf(a: AnnotationPayload): AnnotationPayload {
  const { kind, x, y, w, h, color, fill, stroke, opacity, fadeMs, text, calloutStyle, calloutTail, fontSize, sketch, sketchMs, amount, dim } = a;
  const out = { kind, x, y, w, h, color, fill, stroke, opacity, fadeMs, text, calloutStyle, calloutTail, fontSize, sketch, sketchMs, amount, dim };
  for (const k of Object.keys(out) as (keyof typeof out)[]) if (out[k] === undefined) delete out[k];
  return out as AnnotationPayload;
}

export function annotationEnd(a: Pick<StageAnnotation, "startMs" | "durationMs">): number {
  return a.startMs + a.durationMs;
}

export function isVisibleAt(a: Pick<StageAnnotation, "startMs" | "durationMs">, timeMs: number): boolean {
  return timeMs >= a.startMs && timeMs < a.startMs + a.durationMs;
}

/** Opacity at timeMs, with the fade in and out; 0 when it is off screen. */
export function opacityAt(a: StageAnnotation, timeMs: number): number {
  if (!isVisibleAt(a, timeMs)) return 0;
  const f = a.fadeMs;
  if (f <= 0) return a.opacity;
  const k = Math.min(1, (timeMs - a.startMs) / f, (a.startMs + a.durationMs - timeMs) / f);
  return r2(a.opacity * Math.max(0, k));
}

/** How much of a sketch-motion outline is drawn at timeMs, 0 - 1; 1 when it does not sketch. */
export function sketchProgress(a: StageAnnotation, timeMs: number): number {
  if (!a.sketch || !a.sketchMs) return 1;
  return Math.max(0, Math.min(1, (timeMs - a.startMs) / a.sketchMs));
}

/** Moves the whole box by (dx, dy) percent, keeping it on the stage at the same size. */
export function moveAnnotation<T extends AnnotationPayload>(a: T, dx: number, dy: number): T {
  if (kindDef(a.kind).shape === "line") {
    const minX = Math.max(0, -a.w);
    const maxX = Math.min(100, 100 - a.w);
    const minY = Math.max(0, -a.h);
    const maxY = Math.min(100, 100 - a.h);
    return { ...a, x: r2(clamp(a.x + dx, minX, maxX, a.x)), y: r2(clamp(a.y + dy, minY, maxY, a.y)) };
  }
  return { ...a, x: r2(clamp(a.x + dx, 0, 100 - a.w, a.x)), y: r2(clamp(a.y + dy, 0, 100 - a.h, a.y)) };
}

export type AnnotationHandle = "resize" | "start" | "end";

/**
 * Drags a handle by (dx, dy) percent from `a` as it was when the drag started. Boxes resize
 * from the bottom-right corner; a line's "start" or "end" handle moves that end.
 */
export function dragAnnotationHandle<T extends AnnotationPayload>(a: T, handle: AnnotationHandle, dx: number, dy: number): T {
  let next: Partial<AnnotationPayload>;
  if (kindDef(a.kind).shape === "line") {
    next = handle === "start" ? { x: a.x + dx, y: a.y + dy, w: a.w - dx, h: a.h - dy } : { w: a.w + dx, h: a.h + dy };
  } else {
    next = {
      w: clamp(a.w + dx, ANNOTATION_LIMITS.minSize, 100 - a.x, a.w),
      h: clamp(a.h + dy, ANNOTATION_LIMITS.minSize, 100 - a.y, a.h),
    };
  }
  const clean = sanitizeAnnotationPayload({ ...payloadOf(a), ...next });
  return clean ? { ...a, ...clean } : a;
}

/* ---------- Drawing geometry, in an SVG view box 100 wide and 100 / aspect high ---------- */

export interface Pt {
  x: number;
  y: number;
}

/** Stage percent to view-box units: x stays, y scales by the view-box height. */
export function toView(p: Pt, viewH: number): Pt {
  return { x: p.x, y: (p.y * viewH) / 100 };
}

/** The two arrowhead barbs for a line ending at `tip`, coming from `from`. */
export function arrowHead(from: Pt, tip: Pt, size: number): [Pt, Pt] {
  const ang = Math.atan2(tip.y - from.y, tip.x - from.x);
  const spread = Math.PI / 7;
  return [
    { x: r2(tip.x - size * Math.cos(ang - spread)), y: r2(tip.y - size * Math.sin(ang - spread)) },
    { x: r2(tip.x - size * Math.cos(ang + spread)), y: r2(tip.y - size * Math.sin(ang + spread)) },
  ];
}

/** A small seeded random generator, so a sketch looks the same every time it is drawn. */
function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), h | 1);
    h ^= h + Math.imul(h ^ (h >>> 7), h | 61);
    return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
  };
}

const f2 = (n: number) => r2(n).toString();

/**
 * The SVG path of an annotation's outline, in view-box units. With sketch on, the outline is
 * hand-drawn: slightly wobbly, with the end running a little past the start, from a seed made
 * of the annotation's id so it never changes between frames or exports.
 */
export function outlinePath(a: AnnotationPayload & { id: string }, viewH: number): string {
  const rnd = seeded(a.id);
  const wob = (amp: number) => (a.sketch ? (rnd() - 0.5) * 2 * amp : 0);
  const p0 = toView({ x: a.x, y: a.y }, viewH);
  if (kindDef(a.kind).shape === "line") {
    const p1 = toView({ x: a.x + a.w, y: a.y + a.h }, viewH);
    if (!a.sketch) return `M${f2(p0.x)} ${f2(p0.y)} L${f2(p1.x)} ${f2(p1.y)}`;
    const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const mid = { x: (p0.x + p1.x) / 2 - ((p1.y - p0.y) / len) * wob(len * 0.06), y: (p0.y + p1.y) / 2 + ((p1.x - p0.x) / len) * wob(len * 0.06) };
    return `M${f2(p0.x)} ${f2(p0.y)} Q${f2(mid.x)} ${f2(mid.y)} ${f2(p1.x)} ${f2(p1.y)}`;
  }
  const w = a.w;
  const h = (a.h * viewH) / 100;
  if (a.kind === "ellipse") {
    const cx = p0.x + w / 2;
    const cy = p0.y + h / 2;
    const steps = 48;
    // A sketch circle runs about 1.1 turns, so its end overlaps the start like a pen stroke.
    const turns = a.sketch ? 1.1 : 1;
    const pts: string[] = [];
    const startAng = a.sketch ? -Math.PI * 0.6 : 0;
    for (let i = 0; i <= steps; i++) {
      const t = startAng + (i / steps) * turns * Math.PI * 2;
      const k = 1 + wob(0.03);
      pts.push(`${f2(cx + (w / 2) * k * Math.cos(t))} ${f2(cy + (h / 2) * k * Math.sin(t))}`);
    }
    return `M${pts[0]} L${pts.slice(1).join(" L")}${a.sketch ? "" : " Z"}`;
  }
  const corners: Pt[] = [
    { x: p0.x, y: p0.y },
    { x: p0.x + w, y: p0.y },
    { x: p0.x + w, y: p0.y + h },
    { x: p0.x, y: p0.y + h },
  ];
  if (!a.sketch) return `M${corners.map((c) => `${f2(c.x)} ${f2(c.y)}`).join(" L")} Z`;
  const amp = Math.min(w, h) * 0.04;
  const pts = [...corners, { x: corners[0].x + w * 0.08, y: corners[0].y }].map((c) => `${f2(c.x + wob(amp))} ${f2(c.y + wob(amp))}`);
  return `M${pts.join(" L")}`;
}

/** The arrowhead path for an arrow, in view-box units; empty for other kinds. */
export function arrowHeadPath(a: AnnotationPayload, viewH: number): string {
  if (a.kind !== "arrow") return "";
  const from = toView({ x: a.x, y: a.y }, viewH);
  const tip = toView({ x: a.x + a.w, y: a.y + a.h }, viewH);
  const size = Math.max(1.5, a.stroke * 4);
  const [b1, b2] = arrowHead(from, tip, size);
  return `M${f2(b1.x)} ${f2(b1.y)} L${f2(tip.x)} ${f2(tip.y)} L${f2(b2.x)} ${f2(b2.y)}`;
}

/** The box an annotation covers, in stage percent, for selection windows and hit tests. */
export function annotationBox(a: AnnotationPayload): { left: number; top: number; right: number; bottom: number } {
  return {
    left: Math.min(a.x, a.x + a.w),
    top: Math.min(a.y, a.y + a.h),
    right: Math.max(a.x, a.x + a.w),
    bottom: Math.max(a.y, a.y + a.h),
  };
}

/** Display name: the author's name, or the kind and a short text for callouts. */
export function annotationLabel(a: StageAnnotation): string {
  if (a.name) return a.name;
  const base = kindDef(a.kind).label;
  if (a.kind === "callout" && a.text) {
    const g = graphemes(a.text.replace(/\s+/g, " ").trim());
    return `${base}: ${g.slice(0, 18).join("")}${g.length > 18 ? "…" : ""}`;
  }
  return base;
}

/** Milliseconds as m:ss.s for the panel. */
export function formatTime(ms: number): string {
  const t = Math.max(0, ms) / 1000;
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? "0" : ""}${s.toFixed(1)}`;
}
