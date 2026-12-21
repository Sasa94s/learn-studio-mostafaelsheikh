/**
 * Visual effects on stage layers (Camtasia parity, PR I). A layer carries an ordered effect
 * stack in preset.effects.layers; this module cleans stacks, edits them and turns them into
 * CSS for the stage. It is pure so the same preset always draws the same way, in the studio,
 * in the Mac app and in a future timeline clip (`clip.effects` uses the same EffectStack).
 *
 * Effects fall into two groups, each applied in stack order:
 * - picture effects change the layer's pixels: color, filter, blur, colorize, background removal;
 * - edge effects change its outline: corners, border, device frame, shadow, reflection.
 * The picture is finished first, then framed, so a grayscale filter never greys the device.
 */
import type { CSSProperties } from "react";
import type { StageLayerId } from "@/types/blueprint";
import type {
  BackgroundRemovalEffect,
  DeviceFrameEffect,
  Effect,
  EffectKind,
  EffectStack,
  FilterLook,
  PresetEffects,
} from "@/types/effects";
import { isBluePurple } from "@/lib/blueprint/contrast";
import { cleanBackground } from "./backgrounds";

export const MAX_EFFECTS_PER_LAYER = 12;

export interface EffectKindDef {
  kind: EffectKind;
  label: string;
  group: "picture" | "edge";
  note: string;
  /** Layers this effect makes sense on. Missing means every layer. */
  layers?: StageLayerId[];
  /** Only one of this kind per stack. */
  single?: boolean;
}

export const EFFECT_KINDS: EffectKindDef[] = [
  { kind: "color", label: "Color adjust", group: "picture", note: "Brightness, contrast, saturation, hue and temperature." },
  { kind: "filter", label: "Filter", group: "picture", note: "A ready-made look: grayscale, sepia, vintage, noir and more." },
  { kind: "blur", label: "Blur", group: "picture", note: "Softens the whole layer." },
  { kind: "colorize", label: "Colorize", group: "picture", note: "Tints the layer toward one color, keeping light and shade." },
  {
    kind: "background-removal",
    label: "Remove background",
    group: "picture",
    note: "Green screen (chroma key) or AI selfie segmentation, in the browser.",
    layers: ["presenter"],
    single: true,
  },
  { kind: "corners", label: "Rounded corners", group: "edge", note: "Rounds and clips the layer's corners.", single: true },
  { kind: "border", label: "Border", group: "edge", note: "A solid outline around the layer.", single: true },
  { kind: "device-frame", label: "Device frame", group: "edge", note: "Shows the layer inside a laptop, monitor, tablet, phone or browser.", single: true },
  { kind: "shadow", label: "Drop shadow", group: "edge", note: "Follows the layer's shape, so cut-outs get a true silhouette shadow." },
  { kind: "reflection", label: "Reflection", group: "edge", note: "A fading mirror image under the layer (Chrome, Safari and the Mac app).", single: true },
];

export const FILTER_LOOKS: { id: FilterLook; label: string }[] = [
  { id: "grayscale", label: "Grayscale" },
  { id: "sepia", label: "Sepia" },
  { id: "vintage", label: "Vintage" },
  { id: "warm", label: "Warm" },
  { id: "cool", label: "Cool" },
  { id: "noir", label: "Noir" },
  { id: "fade", label: "Faded" },
  { id: "vivid", label: "Vivid" },
  { id: "invert", label: "Invert" },
];

export const DEVICE_KINDS = ["laptop", "monitor", "tablet", "phone", "browser"] as const;

interface NumberLimit {
  min: number;
  max: number;
  step: number;
}

/** Ranges of every number, by effect kind. Values outside are clamped when cleaned. */
export const EFFECT_LIMITS: { [K in EffectKind]: Record<string, NumberLimit> } = {
  color: {
    brightness: { min: 0, max: 200, step: 1 },
    contrast: { min: 0, max: 200, step: 1 },
    saturation: { min: 0, max: 200, step: 1 },
    hueDeg: { min: -180, max: 180, step: 1 },
    temperature: { min: -100, max: 100, step: 1 },
  },
  filter: { amount: { min: 0, max: 1, step: 0.05 } },
  blur: { radiusPx: { min: 0, max: 24, step: 0.5 } },
  colorize: { amount: { min: 0, max: 1, step: 0.05 } },
  shadow: {
    offsetXPx: { min: -40, max: 40, step: 1 },
    offsetYPx: { min: -40, max: 40, step: 1 },
    blurPx: { min: 0, max: 60, step: 1 },
    opacity: { min: 0, max: 1, step: 0.05 },
  },
  border: { widthPx: { min: 1, max: 24, step: 1 } },
  corners: { radiusPercent: { min: 0, max: 50, step: 1 } },
  reflection: { opacity: { min: 0, max: 0.8, step: 0.05 }, gapPx: { min: 0, max: 40, step: 1 } },
  "device-frame": {},
  "background-removal": {
    tolerance: { min: 0, max: 1, step: 0.01 },
    softness: { min: 0, max: 1, step: 0.01 },
    spillSuppression: { min: 0, max: 1, step: 0.05 },
  },
};

/** Colors drawn on stage when a chosen color is blue or purple and neon is not allowed. */
export const SAFE_COLORS = { shadow: "#000000", border: "#CFCAB8", colorize: "#E4B15A" } as const;

/** A new effect of a kind with its neutral starting values. */
export function defaultEffect(kind: EffectKind, id: string): Effect {
  const base = { id, enabled: true };
  switch (kind) {
    case "color":
      return { ...base, kind, brightness: 100, contrast: 100, saturation: 100, hueDeg: 0, temperature: 0 };
    case "filter":
      return { ...base, kind, look: "grayscale", amount: 1 };
    case "blur":
      return { ...base, kind, radiusPx: 4 };
    case "colorize":
      return { ...base, kind, colorHex: SAFE_COLORS.colorize, amount: 0.5 };
    case "shadow":
      return { ...base, kind, offsetXPx: 0, offsetYPx: 10, blurPx: 18, colorHex: "#000000", opacity: 0.35 };
    case "border":
      return { ...base, kind, widthPx: 3, colorHex: "#FBFBF7" };
    case "corners":
      return { ...base, kind, radiusPercent: 8 };
    case "reflection":
      return { ...base, kind, opacity: 0.25, gapPx: 4 };
    case "device-frame":
      return { ...base, kind, device: "laptop", finish: "dark" };
    case "background-removal":
      return { ...base, kind, mode: "chroma", keyColorHex: "#00B140", tolerance: 0.3, softness: 0.1, spillSuppression: 0.5 };
  }
}

function clamp(n: number, lim: NumberLimit): number {
  const v = Math.min(lim.max, Math.max(lim.min, n));
  return Number((Math.round(v / lim.step) * lim.step).toFixed(4));
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const ID = /^[A-Za-z0-9_-]{1,40}$/;

/** One effect with unknown keys dropped and every value in range, or null when it is not an effect. */
export function cleanEffect(raw: unknown): Effect | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const def = EFFECT_KINDS.find((k) => k.kind === r.kind);
  if (!def || typeof r.id !== "string" || !ID.test(r.id)) return null;
  const out = defaultEffect(def.kind, r.id) as unknown as Record<string, unknown>;
  out.enabled = r.enabled !== false;
  for (const [key, lim] of Object.entries(EFFECT_LIMITS[def.kind])) {
    const v = r[key];
    if (typeof v === "number" && Number.isFinite(v)) out[key] = clamp(v, lim);
  }
  for (const key of ["colorHex", "keyColorHex"]) {
    if (key in out && typeof r[key] === "string" && HEX.test(r[key] as string)) out[key] = (r[key] as string).toUpperCase();
  }
  if (def.kind === "filter" && FILTER_LOOKS.some((l) => l.id === r.look)) out.look = r.look;
  if (def.kind === "device-frame") {
    if ((DEVICE_KINDS as readonly unknown[]).includes(r.device)) out.device = r.device;
    if (r.finish === "light" || r.finish === "dark") out.finish = r.finish;
  }
  if (def.kind === "background-removal" && (r.mode === "chroma" || r.mode === "ai")) out.mode = r.mode;
  return out as unknown as Effect;
}

export function effectKind(kind: EffectKind): EffectKindDef {
  return EFFECT_KINDS.find((k) => k.kind === kind)!;
}

/** Whether a kind of effect can go on a layer. */
export function effectAllowedOn(kind: EffectKind, layer: StageLayerId): boolean {
  const def = effectKind(kind);
  return !def.layers || def.layers.includes(layer);
}

/** A stack with bad entries, duplicate ids, extra single-kind effects and wrong-layer effects removed. */
export function cleanStack(raw: unknown, layer?: StageLayerId): EffectStack {
  if (!Array.isArray(raw)) return [];
  const out: EffectStack = [];
  const ids = new Set<string>();
  for (const item of raw) {
    const e = cleanEffect(item);
    if (!e || ids.has(e.id)) continue;
    if (layer && !effectAllowedOn(e.kind, layer)) continue;
    if (effectKind(e.kind).single && out.some((x) => x.kind === e.kind)) continue;
    ids.add(e.id);
    out.push(e);
    if (out.length >= MAX_EFFECTS_PER_LAYER) break;
  }
  return out;
}

const BUILTIN_LAYERS: StageLayerId[] = ["diagram", "presenter", "drone", "captions"];

/** Built-in layers and imported assets (`asset:<id>`) can carry effects. */
export function isEffectLayer(id: string): id is StageLayerId {
  return (BUILTIN_LAYERS as string[]).includes(id) || /^asset:[A-Za-z0-9_-]{1,80}$/.test(id);
}

function layerIds(effects: PresetEffects | undefined): StageLayerId[] {
  return Object.keys(effects?.layers ?? {}).filter(isEffectLayer);
}

export function cleanEffects(raw: PresetEffects | undefined): PresetEffects {
  const out: PresetEffects = {};
  const layers: PresetEffects["layers"] = {};
  for (const layer of layerIds(raw)) {
    const stack = cleanStack(raw?.layers?.[layer], layer);
    if (stack.length) layers[layer] = stack;
  }
  if (Object.keys(layers).length) out.layers = layers;
  const bg = cleanBackground(raw?.background);
  if (bg) out.background = bg;
  return out;
}

/** The layer's stack, cleaned. */
export function layerEffects(preset: { effects?: PresetEffects }, layer: StageLayerId): EffectStack {
  return cleanStack(preset.effects?.layers?.[layer], layer);
}

/** Writes one layer's stack back into the preset; an empty stack removes the layer's entry. */
export function setLayerEffects<P extends { effects?: PresetEffects }>(preset: P, layer: StageLayerId, stack: EffectStack): P {
  const effects = cleanEffects({ ...preset.effects, layers: { ...preset.effects?.layers, [layer]: stack } });
  const next: P = { ...preset, effects };
  if (!Object.keys(effects).length) delete next.effects;
  return next;
}

/** The next free id for a kind in a stack ("shadow-1", "shadow-2", ...). */
export function nextEffectId(stack: EffectStack, kind: EffectKind): string {
  let n = 1;
  while (stack.some((e) => e.id === `${kind}-${n}`)) n += 1;
  return `${kind}-${n}`;
}

/** Adds an effect at the end, or returns the stack unchanged when the kind is not allowed. */
export function addEffect(stack: EffectStack, kind: EffectKind, layer: StageLayerId): EffectStack {
  if (!effectAllowedOn(kind, layer) || stack.length >= MAX_EFFECTS_PER_LAYER) return stack;
  if (effectKind(kind).single && stack.some((e) => e.kind === kind)) return stack;
  return [...stack, defaultEffect(kind, nextEffectId(stack, kind))];
}

export function updateEffect(stack: EffectStack, id: string, patch: Partial<Effect>): EffectStack {
  return stack.map((e) => (e.id === id ? (cleanEffect({ ...e, ...patch, id, kind: e.kind }) ?? e) : e));
}

export function removeEffect(stack: EffectStack, id: string): EffectStack {
  return stack.filter((e) => e.id !== id);
}

/** Moves an effect one step earlier (-1) or later (+1) in the stack. */
export function moveEffect(stack: EffectStack, id: string, dir: 1 | -1): EffectStack {
  const i = stack.findIndex((e) => e.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= stack.length) return stack;
  const next = [...stack];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Colors an effect draws with (the key color is removed, not drawn, so it is not one). */
function drawnColors(e: Effect): string[] {
  if (e.kind === "shadow" || e.kind === "border" || e.kind === "colorize") return [e.colorHex];
  return [];
}

/** Warnings for a stack: blue or purple colors where neon is not allowed, and effects that do nothing. */
export function effectWarnings(stack: EffectStack, allowNeon: boolean): string[] {
  const out: string[] = [];
  for (const e of stack) {
    if (!allowNeon && drawnColors(e).some(isBluePurple)) {
      out.push(`${effectKind(e.kind).label}: blue or purple is off-palette in this theme, so the stage draws a brand color instead.`);
    }
  }
  return out;
}

function hexToRgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Number(alpha.toFixed(3))})`;
}

/** The color drawn on stage: a blue or purple pick falls back to a brand color unless neon is allowed. */
export function drawnColor(e: Effect & { colorHex: string }, allowNeon: boolean): string {
  if (allowNeon || !isBluePurple(e.colorHex)) return e.colorHex;
  return SAFE_COLORS[e.kind as keyof typeof SAFE_COLORS] ?? "#000000";
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** CSS filter functions for one look at an amount (0 - 1). */
export function lookFilter(look: FilterLook, a: number): string {
  switch (look) {
    case "grayscale":
      return `grayscale(${r2(a)})`;
    case "sepia":
      return `sepia(${r2(a)})`;
    case "vintage":
      return `sepia(${r2(0.5 * a)}) contrast(${r2(1 - 0.1 * a)}) brightness(${r2(1 + 0.05 * a)}) saturate(${r2(1 - 0.2 * a)})`;
    case "warm":
      return `sepia(${r2(0.25 * a)}) saturate(${r2(1 + 0.2 * a)}) hue-rotate(${r2(-8 * a)}deg)`;
    case "cool":
      return `saturate(${r2(1 - 0.1 * a)}) hue-rotate(${r2(12 * a)}deg) brightness(${r2(1 + 0.02 * a)})`;
    case "noir":
      return `grayscale(${r2(a)}) contrast(${r2(1 + 0.4 * a)}) brightness(${r2(1 - 0.1 * a)})`;
    case "fade":
      return `contrast(${r2(1 - 0.25 * a)}) brightness(${r2(1 + 0.08 * a)}) saturate(${r2(1 - 0.3 * a)})`;
    case "vivid":
      return `saturate(${r2(1 + 0.6 * a)}) contrast(${r2(1 + 0.1 * a)})`;
    case "invert":
      return `invert(${r2(a)})`;
  }
}

/**
 * An SVG color matrix the stage defines once per effect and points to with `url(#id)`:
 * temperature (scale red up and blue down, or the reverse) and colorize (luminance to tint).
 */
export interface SvgColorMatrix {
  id: string;
  values: string;
}

/** Temperature -100..100 as a color matrix, or null at 0. */
export function temperatureMatrix(temperature: number): string | null {
  if (!temperature) return null;
  const t = temperature / 100;
  const rows = [
    [1 + 0.18 * t, 0, 0, 0, 0],
    [0, 1 + 0.04 * t, 0, 0, 0],
    [0, 0, 1 - 0.18 * t, 0, 0],
    [0, 0, 0, 1, 0],
  ];
  return rows.map((row) => row.map((v) => r2(v * 1000) / 1000).join(" ")).join("  ");
}

/** Colorize as a color matrix: mixes each pixel toward `hex` scaled by its luminance. */
export function colorizeMatrix(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255);
  const lum = [0.2126, 0.7152, 0.0722];
  const a = amount;
  const rows = rgb.map((c, i) => {
    const row = lum.map((l, j) => (1 - a) * (i === j ? 1 : 0) + a * c * l);
    return [...row, 0, 0];
  });
  rows.push([0, 0, 0, 1, 0]);
  return rows.map((row) => row.map((v) => Math.round(v * 1000) / 1000).join(" ")).join("  ");
}

export interface LayerEffectsCss {
  /** CSS for the picture: filter functions in stack order. */
  picture: CSSProperties;
  /** CSS for the frame around the picture: corners, border, shadow and reflection. */
  edge: CSSProperties;
  /** SVG color matrices the picture filter points to. */
  matrices: SvgColorMatrix[];
  /** The device to draw around the picture, if any. */
  frame: DeviceFrameEffect | null;
  /** Background removal, which the stage runs on the layer's image source. */
  removal: BackgroundRemovalEffect | null;
  /** True when the stack draws anything at all. */
  active: boolean;
}

/**
 * CSS for a layer's stack. `scope` makes the SVG filter ids unique per stage (several stages
 * can be on one page, such as the canvas and the version compare panel).
 */
export function layerEffectsCss(stack: EffectStack, opts: { allowNeon: boolean; scope: string }): LayerEffectsCss {
  const picture: string[] = [];
  const edgeFilter: string[] = [];
  const edge: CSSProperties = {};
  const matrices: SvgColorMatrix[] = [];
  let frame: DeviceFrameEffect | null = null;
  let removal: BackgroundRemovalEffect | null = null;
  const on = stack.filter((e) => e.enabled);
  for (const e of on) {
    switch (e.kind) {
      case "color": {
        if (e.brightness !== 100) picture.push(`brightness(${r2(e.brightness / 100)})`);
        if (e.contrast !== 100) picture.push(`contrast(${r2(e.contrast / 100)})`);
        if (e.saturation !== 100) picture.push(`saturate(${r2(e.saturation / 100)})`);
        if (e.hueDeg) picture.push(`hue-rotate(${e.hueDeg}deg)`);
        const m = temperatureMatrix(e.temperature);
        if (m) {
          const id = `fx-${opts.scope}-${e.id}`;
          matrices.push({ id, values: m });
          picture.push(`url(#${id})`);
        }
        break;
      }
      case "filter":
        if (e.amount > 0) picture.push(lookFilter(e.look, e.amount));
        break;
      case "blur":
        if (e.radiusPx > 0) picture.push(`blur(${e.radiusPx}px)`);
        break;
      case "colorize": {
        if (e.amount <= 0) break;
        const id = `fx-${opts.scope}-${e.id}`;
        matrices.push({ id, values: colorizeMatrix(drawnColor(e, opts.allowNeon), e.amount) });
        picture.push(`url(#${id})`);
        break;
      }
      case "background-removal":
        removal = e;
        break;
      case "corners":
        if (e.radiusPercent > 0) {
          edge.borderRadius = `${e.radiusPercent}%`;
          edge.overflow = "hidden";
        }
        break;
      case "border":
        edge.border = `${e.widthPx}px solid ${drawnColor(e, opts.allowNeon)}`;
        edge.boxSizing = "border-box";
        break;
      case "device-frame":
        frame = e;
        break;
      case "shadow":
        if (e.opacity > 0) {
          edgeFilter.push(`drop-shadow(${e.offsetXPx}px ${e.offsetYPx}px ${e.blurPx}px ${hexToRgba(drawnColor(e, opts.allowNeon), e.opacity)})`);
        }
        break;
      case "reflection":
        if (e.opacity > 0) {
          (edge as Record<string, string>).WebkitBoxReflect =
            `below ${e.gapPx}px linear-gradient(to bottom, transparent ${Math.round((1 - e.opacity) * 100)}%, rgba(0, 0, 0, ${r2(e.opacity + 0.2)}))`;
        }
        break;
    }
  }
  return {
    picture: picture.length ? { filter: picture.join(" ") } : {},
    edge: edgeFilter.length ? { ...edge, filter: edgeFilter.join(" ") } : edge,
    matrices,
    frame,
    removal,
    active: on.length > 0,
  };
}

/** How many effects are switched on for each layer, for badges in the Layers panel. */
export function effectCounts(preset: { effects?: PresetEffects }): Partial<Record<StageLayerId, number>> {
  const out: Partial<Record<StageLayerId, number>> = {};
  for (const layer of layerIds(preset.effects)) {
    const n = layerEffects(preset, layer).filter((e) => e.enabled).length;
    if (n) out[layer] = n;
  }
  return out;
}
