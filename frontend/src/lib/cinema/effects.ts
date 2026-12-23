/**
 * The cinematic effects a "vfx" clip can hold: camera moves, the picture's look, teaching
 * graphics and particles. Each kind says what it needs, so the panel, the check of stored data
 * and the drawing all read the same list. Colours are brand token names, never free values.
 */
import type { AudioBand, CinemaColor, EffectParams } from "@/types/cinema";

export type VfxGroup = "camera" | "look" | "graphics" | "particles";

export type VfxType =
  | "ken-burns"
  | "punch-in"
  | "handheld"
  | "grade"
  | "vignette"
  | "grain"
  | "bloom"
  | "depth-blur"
  | "lower-third"
  | "progress"
  | "spotlight"
  | "callout"
  | "code-card"
  | "confetti"
  | "dust"
  | "sparkles";

interface NumberParam {
  kind: "number";
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
}
interface TextParam {
  kind: "text";
  label: string;
  max: number;
  value: string;
  lines?: number;
}
interface ChoiceParam {
  kind: "choice";
  label: string;
  options: readonly { id: string; label: string }[];
  value: string;
}
export type VfxParam = NumberParam | TextParam | ChoiceParam;

export interface VfxDef {
  id: VfxType;
  group: VfxGroup;
  label: string;
  note: string;
  defaultMs: number;
  /** Fade in and out of the effect's strength. */
  fadeMs: number;
  /** Whether the sound can move its strength. */
  reacts: boolean;
  params: Record<string, VfxParam>;
}

const num = (label: string, value: number, min: number, max: number, step = 1): NumberParam => ({ kind: "number", label, value, min, max, step });
const text = (label: string, value: string, max: number, lines?: number): TextParam => ({ kind: "text", label, value, max, ...(lines ? { lines } : {}) });

const COLORS: readonly { id: CinemaColor; label: string }[] = [
  { id: "accent", label: "Accent" },
  { id: "marker", label: "Marker yellow" },
  { id: "ok", label: "OK green" },
  { id: "danger", label: "Red" },
  { id: "ink", label: "Ink" },
  { id: "surface", label: "Surface" },
];
const color = (value: CinemaColor): ChoiceParam => ({ kind: "choice", label: "Color", options: COLORS, value });

const PARTICLES = (count: number, size: number, speed: number) => ({
  count: num("How many", count, 1, 400),
  size: num("Size", size, 0.1, 4, 0.1),
  speed: num("Speed", speed, 0.1, 3, 0.1),
});

export const VFX: VfxDef[] = [
  {
    id: "ken-burns", group: "camera", label: "Slow move (Ken Burns)", note: "A slow zoom and pan from one place to another", defaultMs: 6000, fadeMs: 0, reacts: false,
    params: {
      fromX: num("From X", 50, 0, 100), fromY: num("From Y", 50, 0, 100), fromZoom: num("From zoom", 1, 1, 4, 0.05),
      toX: num("To X", 60, 0, 100), toY: num("To Y", 42, 0, 100), toZoom: num("To zoom", 1.25, 1, 4, 0.05),
    },
  },
  {
    id: "punch-in", group: "camera", label: "Punch-in", note: "A quick zoom on a key word, then back", defaultMs: 1600, fadeMs: 0, reacts: false,
    params: { x: num("Look at X", 50, 0, 100), y: num("Look at Y", 40, 0, 100), zoom: num("Zoom", 1.3, 1.05, 3, 0.05) },
  },
  {
    id: "handheld", group: "camera", label: "Handheld", note: "A gentle sway, as if a person holds the camera", defaultMs: 8000, fadeMs: 500, reacts: false,
    params: { amount: num("Amount", 0.4, 0.05, 1, 0.05), speed: num("Speed", 0.5, 0.1, 2, 0.1) },
  },
  {
    id: "grade", group: "look", label: "Color grade", note: "Brightness, contrast, saturation, warmth and a .cube look", defaultMs: 8000, fadeMs: 0, reacts: false,
    params: {
      brightness: num("Brightness %", 100, 40, 160), contrast: num("Contrast %", 108, 40, 180), saturation: num("Saturation %", 108, 0, 200),
      temperature: num("Warmth", 12, -100, 100), lutAmount: num("Look strength %", 100, 0, 100),
    },
  },
  {
    id: "vignette", group: "look", label: "Vignette", note: "Darker edges that lead the eye to the middle", defaultMs: 8000, fadeMs: 400, reacts: true,
    params: { amount: num("Amount", 0.45, 0.05, 0.95, 0.05), radius: num("Clear area %", 45, 10, 90) },
  },
  {
    id: "grain", group: "look", label: "Film grain", note: "A fine moving grain", defaultMs: 8000, fadeMs: 0, reacts: false,
    params: { amount: num("Amount", 0.12, 0.02, 0.5, 0.01), size: num("Grain size", 1.5, 1, 4, 0.5) },
  },
  {
    id: "bloom", group: "look", label: "Glow (bloom)", note: "Bright parts glow softly", defaultMs: 6000, fadeMs: 400, reacts: true,
    params: { amount: num("Amount", 0.35, 0.05, 1, 0.05), radius: num("Spread", 1.6, 0.2, 5, 0.1) },
  },
  {
    id: "depth-blur", group: "look", label: "Background blur", note: "Blurs the set behind the presenter and the boxes", defaultMs: 6000, fadeMs: 500, reacts: false,
    params: { radius: num("Blur", 0.8, 0.1, 3, 0.1) },
  },
  {
    id: "lower-third", group: "graphics", label: "Lower third", note: "A name or a term and its meaning, slides in and out", defaultMs: 4500, fadeMs: 0, reacts: false,
    params: {
      heading: text("Title", "Idempotency Key", 60), subheading: text("Second line", "نفس الطلب مرتين، نتيجة واحدة", 90),
      side: { kind: "choice", label: "Side", options: [{ id: "left", label: "Left" }, { id: "right", label: "Right" }], value: "left" }, color: color("accent"),
    },
  },
  {
    id: "progress", group: "graphics", label: "Step progress", note: "Steps along the top; the current one fills with time", defaultMs: 8000, fadeMs: 300, reacts: false,
    params: { steps: num("Steps", 4, 1, 12), current: num("Current step", 2, 1, 12), label: text("Label", "", 40), color: color("accent") },
  },
  {
    id: "spotlight", group: "graphics", label: "Spotlight", note: "Dims all but a round area", defaultMs: 3500, fadeMs: 350, reacts: true,
    params: { x: num("X", 50, 0, 100), y: num("Y", 45, 0, 100), radius: num("Radius", 18, 3, 60), dim: num("Dim", 0.62, 0.1, 0.95, 0.05) },
  },
  {
    id: "callout", group: "graphics", label: "Callout", note: "A box or an arrow that draws itself at a point", defaultMs: 3500, fadeMs: 250, reacts: false,
    params: {
      shape: { kind: "choice", label: "Shape", options: [{ id: "box", label: "Box" }, { id: "arrow", label: "Arrow" }], value: "box" },
      x: num("X", 55, 0, 100), y: num("Y", 30, 0, 100), w: num("Width", 28, 2, 100), h: num("Height", 16, 2, 100), text: text("Text", "ركّز هنا", 80), color: color("accent"),
    },
  },
  {
    id: "code-card", group: "graphics", label: "Code or formula card", note: "Writes code or a formula letter by letter", defaultMs: 6000, fadeMs: 250, reacts: false,
    params: {
      code: text("Code", "if (seen.has(key)) {\n  return seen.get(key);\n}", 800, 6), title: text("Title", "", 60),
      x: num("X", 6, 0, 90), y: num("Y", 18, 0, 90), w: num("Width", 46, 15, 95), revealPercent: num("Written by %", 60, 0, 100),
    },
  },
  { id: "confetti", group: "particles", label: "Confetti", note: "A burst in brand colors for a win", defaultMs: 3500, fadeMs: 400, reacts: false, params: PARTICLES(120, 1, 1) },
  { id: "dust", group: "particles", label: "Dust in the light", note: "Slow specks in the air", defaultMs: 10_000, fadeMs: 800, reacts: true, params: PARTICLES(60, 0.4, 0.4) },
  { id: "sparkles", group: "particles", label: "Sparkles", note: "Small stars that twinkle", defaultMs: 4000, fadeMs: 400, reacts: true, params: PARTICLES(40, 0.9, 0.6) },
];

export const VFX_GROUPS: { id: VfxGroup; label: string }[] = [
  { id: "camera", label: "Camera" },
  { id: "look", label: "Picture look" },
  { id: "graphics", label: "Teaching graphics" },
  { id: "particles", label: "Particles" },
];

export const AUDIO_BANDS: { id: AudioBand; label: string }[] = [
  { id: "rms", label: "Loudness" },
  { id: "low", label: "Low sounds" },
  { id: "mid", label: "Voice range" },
  { id: "high", label: "High sounds" },
];

const BY_ID = new Map(VFX.map((v) => [v.id as string, v]));

export const vfxDef = (type: string): VfxDef | undefined => BY_ID.get(type);

/** The effect's values with each one in its range; a missing or wrong value gets the default. */
export function cleanVfxParams(type: VfxType, raw: unknown): EffectParams {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out: EffectParams = {};
  for (const [key, p] of Object.entries(vfxDef(type)!.params)) {
    const v = o[key];
    if (p.kind === "number") out[key] = typeof v === "number" && Number.isFinite(v) ? Math.min(p.max, Math.max(p.min, v)) : p.value;
    else if (p.kind === "text") out[key] = typeof v === "string" ? Array.from(v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")).slice(0, p.max).join("") : p.value;
    else out[key] = p.options.some((c) => c.id === v) ? (v as string) : p.value;
  }
  return out;
}
