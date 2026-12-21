/**
 * Defaults and clean-up for cursor effect settings. Every number is clamped to its range and
 * every colour is checked against the brand rule (no blue or purple neon in the Studio theme),
 * so settings from storage, an import or an old version can always be rendered.
 */
import type {
  ClickEffectKind,
  CursorEffects,
  CursorLook,
  CursorPin,
  HighlightKind,
  KeyLabelStyle,
  KeystrokePosition,
} from "./types";

/** The Studio theme's dark-mode accent (amber); effects use it unless the owner picks another. */
export const EFFECT_ACCENT = "#e4b15a";

/** Colours offered in the panel: the brand accent, the brand's ink and success colours, white and red. */
export const EFFECT_SWATCHES = ["#e4b15a", "#fffaf3", "#b7e0c8", "#ffb4a8", "#f2994a", "#ffffff"] as const;

export const CURSOR_LOOKS: { id: CursorLook; label: string }[] = [
  { id: "arrow", label: "Arrow" },
  { id: "pointer", label: "Hand pointer" },
  { id: "dot", label: "Dot" },
  { id: "hidden", label: "Hidden" },
];

export const HIGHLIGHT_KINDS: { id: HighlightKind; label: string; note: string }[] = [
  { id: "off", label: "Off", note: "No highlight." },
  { id: "halo", label: "Halo", note: "A soft coloured circle under the cursor." },
  { id: "spotlight", label: "Spotlight", note: "Dims everything except a circle around the cursor." },
  { id: "magnify", label: "Magnify", note: "A round lens that enlarges the screen under the cursor." },
];

export const CLICK_KINDS: { id: ClickEffectKind; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "ring", label: "Ring" },
  { id: "ripple", label: "Ripple (three rings)" },
  { id: "dot", label: "Dot that fades" },
];

export const KEYSTROKE_POSITIONS: { id: KeystrokePosition; label: string }[] = [
  { id: "bottom-center", label: "Bottom centre" },
  { id: "bottom-left", label: "Bottom left" },
  { id: "bottom-right", label: "Bottom right" },
  { id: "top-center", label: "Top centre" },
  { id: "near-cursor", label: "Next to the cursor" },
];

export const KEY_LABEL_STYLES: { id: KeyLabelStyle; label: string }[] = [
  { id: "mac", label: "Mac symbols (⌘ ⇧ ⌥)" },
  { id: "windows", label: "Windows words (Ctrl Shift Alt)" },
];

export const LIMITS = {
  scalePercent: { min: 50, max: 300 },
  smoothing: { min: 0, max: 100 },
  jitterPx: { min: 0, max: 20 },
  hideIdleAfterMs: { min: 0, max: 10000 },
  highlightRadiusPx: { min: 10, max: 400 },
  highlightOpacityPercent: { min: 0, max: 90 },
  magnifyPercent: { min: 120, max: 400 },
  clickRadiusPx: { min: 8, max: 160 },
  clickDurationMs: { min: 150, max: 2000 },
  joinWithinMs: { min: 100, max: 3000 },
  holdMs: { min: 300, max: 5000 },
  fontSizePx: { min: 12, max: 72 },
} as const;

export const DEFAULT_CURSOR_EFFECTS: CursorEffects = {
  version: 1,
  look: "arrow",
  scalePercent: 100,
  smoothing: 40,
  jitterPx: 3,
  straightenMoves: false,
  hideIdleAfterMs: 0,
  pins: [],
  highlight: { kind: "off", radiusPx: 48, opacityPercent: 35, magnifyPercent: 200, color: EFFECT_ACCENT },
  clicks: { kind: "ring", color: EFFECT_ACCENT, radiusPx: 36, durationMs: 500, leftOnly: false, sound: false },
  keystrokes: {
    enabled: true,
    position: "bottom-center",
    labelStyle: "mac",
    showTyping: true,
    joinWithinMs: 900,
    holdMs: 1200,
    fontSizePx: 28,
  },
};

function clamp(n: unknown, range: { min: number; max: number }, fallback: number): number {
  const v = typeof n === "number" && Number.isFinite(n) ? n : fallback;
  return Math.min(range.max, Math.max(range.min, v));
}

function pick<T extends string>(v: unknown, options: readonly { id: T }[], fallback: T): T {
  return options.some((o) => o.id === v) ? (v as T) : fallback;
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

/**
 * True for a saturated blue, indigo, violet or purple: the hues the Studio theme never uses as
 * a glow. Greys and pale tints pass.
 */
export function isBlueOrPurple(hex: string): boolean {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  const [r, g, b] = rgb.map((c) => c / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return false;
  const l = (max + min) / 2;
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return h >= 195 && h <= 300 && s >= 0.35 && l >= 0.2 && l <= 0.85;
}

/** A colour safe to draw: a valid hex that is not blue or purple, or the brand accent. */
export function safeEffectColor(color: unknown, fallback: string = EFFECT_ACCENT): string {
  if (typeof color !== "string") return fallback;
  const rgb = hexToRgb(color);
  if (!rgb || isBlueOrPurple(color)) return fallback;
  return "#" + rgb.map((c) => c.toString(16).padStart(2, "0")).join("");
}

function sanitizePins(pins: unknown): CursorPin[] {
  if (!Array.isArray(pins)) return [];
  return pins
    .filter((p): p is CursorPin => !!p && [p.t, p.x, p.y].every((n) => typeof n === "number" && Number.isFinite(n)))
    .map((p) => ({ t: Math.max(0, Math.round(p.t)), x: p.x, y: p.y }))
    .sort((a, b) => a.t - b.t);
}

/** Settings with every field present and in range. Unknown input gives the defaults. */
export function sanitizeCursorEffects(input: unknown): CursorEffects {
  const d = DEFAULT_CURSOR_EFFECTS;
  const v = (input && typeof input === "object" ? input : {}) as Partial<CursorEffects>;
  const h = (v.highlight ?? {}) as Partial<CursorEffects["highlight"]>;
  const c = (v.clicks ?? {}) as Partial<CursorEffects["clicks"]>;
  const k = (v.keystrokes ?? {}) as Partial<CursorEffects["keystrokes"]>;
  return {
    version: 1,
    look: pick(v.look, CURSOR_LOOKS, d.look),
    scalePercent: clamp(v.scalePercent, LIMITS.scalePercent, d.scalePercent),
    smoothing: clamp(v.smoothing, LIMITS.smoothing, d.smoothing),
    jitterPx: clamp(v.jitterPx, LIMITS.jitterPx, d.jitterPx),
    straightenMoves: typeof v.straightenMoves === "boolean" ? v.straightenMoves : d.straightenMoves,
    hideIdleAfterMs: clamp(v.hideIdleAfterMs, LIMITS.hideIdleAfterMs, d.hideIdleAfterMs),
    pins: sanitizePins(v.pins),
    highlight: {
      kind: pick(h.kind, HIGHLIGHT_KINDS, d.highlight.kind),
      radiusPx: clamp(h.radiusPx, LIMITS.highlightRadiusPx, d.highlight.radiusPx),
      opacityPercent: clamp(h.opacityPercent, LIMITS.highlightOpacityPercent, d.highlight.opacityPercent),
      magnifyPercent: clamp(h.magnifyPercent, LIMITS.magnifyPercent, d.highlight.magnifyPercent),
      color: safeEffectColor(h.color, d.highlight.color),
    },
    clicks: {
      kind: pick(c.kind, CLICK_KINDS, d.clicks.kind),
      color: safeEffectColor(c.color, d.clicks.color),
      radiusPx: clamp(c.radiusPx, LIMITS.clickRadiusPx, d.clicks.radiusPx),
      durationMs: clamp(c.durationMs, LIMITS.clickDurationMs, d.clicks.durationMs),
      leftOnly: typeof c.leftOnly === "boolean" ? c.leftOnly : d.clicks.leftOnly,
      sound: typeof c.sound === "boolean" ? c.sound : d.clicks.sound,
    },
    keystrokes: {
      enabled: typeof k.enabled === "boolean" ? k.enabled : d.keystrokes.enabled,
      position: pick(k.position, KEYSTROKE_POSITIONS, d.keystrokes.position),
      labelStyle: pick(k.labelStyle, KEY_LABEL_STYLES, d.keystrokes.labelStyle),
      showTyping: typeof k.showTyping === "boolean" ? k.showTyping : d.keystrokes.showTyping,
      joinWithinMs: clamp(k.joinWithinMs, LIMITS.joinWithinMs, d.keystrokes.joinWithinMs),
      holdMs: clamp(k.holdMs, LIMITS.holdMs, d.keystrokes.holdMs),
      fontSizePx: clamp(k.fontSizePx, LIMITS.fontSizePx, d.keystrokes.fontSizePx),
    },
  };
}
