/**
 * Typography per text layer on the stage. A layer's style starts from the preset's dialogue
 * domain (Arabic, Latin and mono typefaces, caption size) and the overrides in
 * preset.typography are laid on top. The lockup and content-source badge keep brand colors.
 */
import type { CSSProperties } from "react";
import type { BlueprintPreset } from "@/types/blueprint";
import type { PresetTypography, TextLayerId, TextStyle } from "@/types/typography";
import { contrastRatio, isBluePurple } from "@/lib/blueprint/contrast";
import { BRAND_TOKENS } from "@/lib/bundle/compile";
import { safeFamilyName } from "./fonts";

export const TEXT_LAYERS: { id: TextLayerId; label: string; colorEditable: boolean }[] = [
  { id: "captions", label: "Captions", colorEditable: true },
  { id: "diagram", label: "Diagram card", colorEditable: true },
  { id: "lockup", label: "Lockup (Mostafa ElSheikh | Learn)", colorEditable: false },
  { id: "badge", label: "Content-source badge", colorEditable: false },
];

export const TEXT_LIMITS = {
  fontSizeScale: { min: 0.6, max: 2, step: 0.05 },
  lineHeight: { min: 1, max: 2.2, step: 0.05 },
  letterSpacingEm: { min: -0.05, max: 0.2, step: 0.01 },
} as const;

export const FONT_WEIGHTS = [400, 500, 600, 700, 800] as const;

/** Captions sit on a near-black box; body text needs 4.5:1 against what it sits on. */
export const MIN_TEXT_CONTRAST = 4.5;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/** Drops unknown or out-of-range values; brand-colored layers lose any color override. */
export function cleanTextStyle(layer: TextLayerId, raw: TextStyle | undefined): TextStyle {
  const s: TextStyle = {};
  if (!raw) return s;
  if (raw.fontFamily && safeFamilyName(raw.fontFamily)) s.fontFamily = safeFamilyName(raw.fontFamily);
  for (const key of Object.keys(TEXT_LIMITS) as (keyof typeof TEXT_LIMITS)[]) {
    const v = raw[key];
    if (typeof v === "number" && Number.isFinite(v)) {
      const lim = TEXT_LIMITS[key];
      s[key] = Math.round(clamp(v, lim.min, lim.max) * 100) / 100;
    }
  }
  if (raw.fontWeight && (FONT_WEIGHTS as readonly number[]).includes(raw.fontWeight)) s.fontWeight = raw.fontWeight;
  if (raw.align && ["start", "center", "end"].includes(raw.align)) s.align = raw.align;
  if (raw.direction && ["auto", "rtl", "ltr"].includes(raw.direction)) s.direction = raw.direction;
  const colorOk = TEXT_LAYERS.find((l) => l.id === layer)?.colorEditable;
  if (!colorOk) {
    // The lockup and badge keep their brand look: only typeface, size and weight change.
    const { fontFamily, fontSizeScale, fontWeight } = s;
    return Object.fromEntries(Object.entries({ fontFamily, fontSizeScale, fontWeight }).filter(([, v]) => v !== undefined)) as TextStyle;
  }
  if (raw.colorHex && /^#[0-9a-fA-F]{6}$/.test(raw.colorHex)) s.colorHex = raw.colorHex.toUpperCase();
  return s;
}

export function cleanTypography(raw: PresetTypography | undefined): PresetTypography {
  const out: PresetTypography = {};
  for (const { id } of TEXT_LAYERS) {
    const s = cleanTextStyle(id, raw?.[id]);
    if (Object.keys(s).length) out[id] = s;
  }
  return out;
}

/** Sets or clears one layer's overrides. Pass an empty style to reset the layer. */
export function setTextStyle(preset: BlueprintPreset, layer: TextLayerId, style: TextStyle): BlueprintPreset {
  const typography = cleanTypography({ ...(preset.typography ?? {}), [layer]: style });
  const next: BlueprintPreset = { ...preset, typography };
  if (!Object.keys(typography).length) delete next.typography;
  return next;
}

/** The background a layer's text sits on, for the contrast check. */
export function textBackground(layer: TextLayerId, theme: "light" | "dark"): string {
  if (layer === "captions") return "#0E0F0C"; // caption box: rgba(14, 15, 12, captionBgOpacity >= 0.7)
  return BRAND_TOKENS[theme].surface;
}

/** Warnings for a style: low contrast in either theme, or a blue/purple color. */
export function textStyleWarnings(layer: TextLayerId, style: TextStyle): string[] {
  const out: string[] = [];
  if (!style.colorHex) return out;
  if (isBluePurple(style.colorHex)) out.push("Blue or purple text is off-palette.");
  for (const theme of ["light", "dark"] as const) {
    if (layer === "captions" && theme === "light") continue;
    const ratio = contrastRatio(style.colorHex, textBackground(layer, theme));
    if (ratio !== null && ratio < MIN_TEXT_CONTRAST) {
      out.push(`Contrast ${ratio.toFixed(2)}:1 on the ${layer === "captions" ? "caption box" : `${theme} card`} is below ${MIN_TEXT_CONTRAST}:1.`);
    }
  }
  return out;
}

function quoteFamily(name: string): string {
  return `"${safeFamilyName(name)}"`;
}

/**
 * CSS for a text layer. `defaults` are the stage's own values for the layer: base size and
 * the font stack from the dialogue domain.
 */
export function textDirection(preset: BlueprintPreset, layer: TextLayerId): "auto" | "rtl" | "ltr" | undefined {
  return cleanTextStyle(layer, preset.typography?.[layer]).direction;
}

export function textLayerCss(
  preset: BlueprintPreset,
  layer: TextLayerId,
  defaults: { fontFamilies: string[]; baseSize: string }
): CSSProperties {
  const s = cleanTextStyle(layer, preset.typography?.[layer]);
  const families = s.fontFamily ? [s.fontFamily, ...defaults.fontFamilies] : defaults.fontFamilies;
  const css: CSSProperties = {
    fontFamily: [...families.map(quoteFamily), "system-ui", "sans-serif"].join(", "),
    fontSize: s.fontSizeScale ? `calc(${defaults.baseSize} * ${s.fontSizeScale})` : defaults.baseSize,
  };
  if (s.fontWeight) css.fontWeight = s.fontWeight;
  if (s.lineHeight) css.lineHeight = s.lineHeight;
  if (s.letterSpacingEm !== undefined) css.letterSpacing = `${s.letterSpacingEm}em`;
  if (s.align) css.textAlign = s.align;
  if (s.colorHex) css.color = s.colorHex;
  return css;
}

/** Font families a preset uses, so the studio can load them before drawing. */
export function usedFontFamilies(preset: BlueprintPreset): string[] {
  const t = cleanTypography(preset.typography);
  return [...new Set(Object.values(t).map((s) => s?.fontFamily).filter((f): f is string => Boolean(f)))];
}
