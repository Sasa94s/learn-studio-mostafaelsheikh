/**
 * Stage layers: the boxes on the stage preview that the studio can select, drag, resize,
 * hide and reorder. Every move is written back to a preset field and clamped to that
 * field's range in shared/blueprint-schema.json, so dragging can never leave the brand's
 * safe framing. Positions with no domain field live in preset.stageLayout.
 */
import type { BlueprintPreset, StageAnimationStyle, StageLayerId, StageLayout } from "@/types/blueprint";
import { DomainKey, DomainTab, applyGuardrails, getField } from "@/lib/blueprint/schema";
import { DEFAULT_PRESETS } from "@/lib/defaults";

export const STAGE_LAYERS: StageLayerId[] = ["diagram", "presenter", "drone", "captions"];

export const LAYER_LABELS: Record<StageLayerId, string> = {
  diagram: "Diagram card",
  presenter: "Presenter",
  drone: "Companion drone",
  captions: "Captions",
};

export const ANIMATION_STYLES: { id: StageAnimationStyle; label: string; note: string }[] = [
  { id: "idle", label: "Idle (default)", note: "The layer's own calm loop: drone hover, presenter breathe, cards still." },
  { id: "none", label: "None", note: "Holds still. Same as the reduced-motion still frame." },
  { id: "float", label: "Float", note: "Slow up-and-down drift." },
  { id: "pulse", label: "Pulse", note: "Gentle scale pulse, for a concept cue." },
  { id: "fade-in", label: "Fade in", note: "Fades in once when the beat starts." },
  { id: "slide-in", label: "Slide in", note: "Rises into place once when the beat starts." },
];

export const STAGE_LAYOUT_LIMITS = {
  diagramTopPercent: { min: 14, max: 70 },
  captionBottomPercent: { min: 2, max: 40 },
  captionWidthPercent: { min: 40, max: 96 },
} as const;

type NumericLayoutKey = keyof typeof STAGE_LAYOUT_LIMITS;

/** The parameters behind each layer, for the inspector to highlight. */
export const LAYER_FIELDS: Record<StageLayerId, { domain: DomainKey; keys: string[] }[]> = {
  presenter: [
    { domain: "primaryChar", keys: ["subjectCenterXPercent", "eyeLineYPercent", "focalLengthMm", "shotType", "aspectRatio", "garmentColorHex", "portraitReferenceFile"] },
  ],
  drone: [
    { domain: "droneDesign", keys: ["anchorXPercent", "anchorYPercent", "scalePercentOfFrame", "activeLens", "minHeadClearancePercent", "shellHexLight", "shellHexDark"] },
  ],
  diagram: [
    { domain: "background", keys: ["diagramZoneXPercent", "diagramZoneWidthPercent"] },
    { domain: "dialogueTheme", keys: ["diagramCardRadiusPx", "monoFont"] },
  ],
  captions: [
    { domain: "dialogueTheme", keys: ["captionPosition", "captionBgOpacity", "captionFontSizePx", "maxCharsPerCaptionLine", "highlightTechTermsWithAccent"] },
    { domain: "background", keys: ["captionSafeBottomPercent"] },
  ],
};

export const DOMAIN_TAB: Record<DomainKey, DomainTab> = {
  primaryChar: "primary",
  secondaryChar: "secondary",
  background: "background",
  dialogueTheme: "dialogue",
  droneDesign: "drone",
};

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(n) ? n : min));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function sanitizeLayers(ids: unknown, fallback: StageLayerId[]): StageLayerId[] {
  if (!Array.isArray(ids)) return fallback;
  return ids.filter((id, i): id is StageLayerId => STAGE_LAYERS.includes(id as StageLayerId) && ids.indexOf(id) === i);
}

/** The preset's stage layout with defaults filled in and every value in range. */
export function resolveStageLayout(preset: BlueprintPreset): StageLayout {
  const stored: Partial<StageLayout> = preset.stageLayout ?? {};
  const defaults: Record<NumericLayoutKey, number> = {
    // Where the approved lesson frames put the diagram card.
    diagramTopPercent: 36,
    // Same spot the preview used before captions could be dragged.
    captionBottomPercent: Math.max(2, preset.background.captionSafeBottomPercent - 12),
    captionWidthPercent: 82,
  };
  const out = {} as StageLayout;
  for (const key of Object.keys(STAGE_LAYOUT_LIMITS) as NumericLayoutKey[]) {
    const lim = STAGE_LAYOUT_LIMITS[key];
    const v = typeof stored[key] === "number" ? (stored[key] as number) : defaults[key];
    out[key] = round1(clamp(v, lim.min, lim.max));
  }
  const order = sanitizeLayers(stored.layerOrder, STAGE_LAYERS);
  out.layerOrder = [...order, ...STAGE_LAYERS.filter((id) => !order.includes(id))];
  out.hiddenLayers = sanitizeLayers(stored.hiddenLayers, []);
  out.animations = {};
  const ids = ANIMATION_STYLES.map((a) => a.id);
  for (const layer of STAGE_LAYERS) {
    const style = stored.animations?.[layer];
    if (style && style !== "idle" && ids.includes(style)) out.animations[layer] = style;
  }
  if (typeof stored.droneStyleId === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(stored.droneStyleId)) {
    out.droneStyleId = stored.droneStyleId;
  }
  return out;
}

/** Changes from one drag or edit, by domain. Numbers are clamped when applied. */
export interface StagePatch {
  primaryChar?: Record<string, number>;
  background?: Record<string, number>;
  droneDesign?: Record<string, number>;
  stageLayout?: Partial<StageLayout>;
}

function clampToField(domain: DomainKey, key: string, value: number): number {
  const f = getField(domain, key);
  if (!f || f.min === undefined || f.max === undefined) return value;
  const step = f.step ?? 1;
  const snapped = Math.round(clamp(value, f.min, f.max) / step) * step;
  return Number(snapped.toFixed(4));
}

/** Applies a patch, clamping every number to its schema range, then re-applies guardrails. */
export function applyStagePatch(preset: BlueprintPreset, patch: StagePatch): BlueprintPreset {
  const next = JSON.parse(JSON.stringify(preset)) as BlueprintPreset;
  for (const domain of ["primaryChar", "background", "droneDesign"] as const) {
    const values = patch[domain];
    if (!values) continue;
    const target = next[domain] as unknown as Record<string, unknown>;
    for (const [key, v] of Object.entries(values)) target[key] = clampToField(domain, key, v);
  }
  if (patch.stageLayout) {
    next.stageLayout = resolveStageLayout({ ...next, stageLayout: { ...resolveStageLayout(next), ...patch.stageLayout } });
  }
  return applyGuardrails(next, DEFAULT_PRESETS[0]).preset;
}

/** Presenter scale from lens and shot, the same rule the preview draws with. */
export function presenterZoom(preset: BlueprintPreset): number {
  const p = preset.primaryChar;
  return (p.focalLengthMm / 50) * (p.shotType === "chest-up-closeup" ? 1.25 : 1);
}

/** Presenter frame width in percent of the stage width. */
export function presenterWidthPercent(preset: BlueprintPreset): number {
  return 30 * presenterZoom(preset);
}

export type DragMode = "move" | "resize";

/**
 * The patch for dragging a layer by (dx, dy) percent of the stage, starting from `start`.
 * Pure, so the same drag always gives the same preset.
 */
export function dragPatch(layer: StageLayerId, mode: DragMode, start: BlueprintPreset, dx: number, dy: number): StagePatch {
  const layout = resolveStageLayout(start);
  if (layer === "presenter") {
    const p = start.primaryChar;
    if (mode === "resize") {
      const w = presenterWidthPercent(start);
      return { primaryChar: { focalLengthMm: (p.focalLengthMm * (w + dx)) / w } };
    }
    return { primaryChar: { subjectCenterXPercent: p.subjectCenterXPercent + dx, eyeLineYPercent: p.eyeLineYPercent + dy } };
  }
  if (layer === "drone") {
    const d = start.droneDesign;
    if (mode === "resize") return { droneDesign: { scalePercentOfFrame: d.scalePercentOfFrame + dx } };
    return { droneDesign: { anchorXPercent: d.anchorXPercent + dx, anchorYPercent: d.anchorYPercent + dy } };
  }
  if (layer === "diagram") {
    const bg = start.background;
    if (mode === "resize") return { background: { diagramZoneWidthPercent: bg.diagramZoneWidthPercent + dx } };
    return {
      background: { diagramZoneXPercent: bg.diagramZoneXPercent + dx },
      stageLayout: { diagramTopPercent: layout.diagramTopPercent + dy },
    };
  }
  // Captions grow from their anchor: centered captions grow on both sides.
  const centered = start.dialogueTheme.captionPosition === "bottom-center";
  if (mode === "resize") return { stageLayout: { captionWidthPercent: layout.captionWidthPercent + (centered ? 2 * dx : dx) } };
  return { stageLayout: { captionBottomPercent: layout.captionBottomPercent - dy } };
}

export function layerAnimation(layout: StageLayout, layer: StageLayerId): StageAnimationStyle {
  return layout.animations[layer] ?? "idle";
}

/** Moves a layer one step toward the front (+1) or back (-1). */
export function moveLayer(order: StageLayerId[], id: StageLayerId, dir: 1 | -1): StageLayerId[] {
  const i = order.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return order;
  const next = [...order];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Moves layers to the front (+1) or the back (-1), keeping their order among themselves. */
export function moveLayersToEdge(order: StageLayerId[], ids: StageLayerId[], dir: 1 | -1): StageLayerId[] {
  const moving = order.filter((l) => ids.includes(l));
  const rest = order.filter((l) => !ids.includes(l));
  return dir > 0 ? [...rest, ...moving] : [...moving, ...rest];
}

/** Merges patches from several layers into one, so a group move is one edit. */
export function mergePatches(patches: StagePatch[]): StagePatch {
  const out: StagePatch = {};
  for (const p of patches) {
    for (const domain of ["primaryChar", "background", "droneDesign"] as const) {
      if (p[domain]) out[domain] = { ...out[domain], ...p[domain] };
    }
    if (p.stageLayout) out.stageLayout = { ...out.stageLayout, ...p.stageLayout };
  }
  return out;
}

/** Moving several selected layers together by (dx, dy) percent of the stage. */
export function groupDragPatch(layers: StageLayerId[], start: BlueprintPreset, dx: number, dy: number): StagePatch {
  return mergePatches(layers.map((l) => dragPatch(l, "move", start, dx, dy)));
}

/** Adds a layer to the selection, or takes it out when it is already in (Shift or Cmd click). */
export function toggleSelection(selection: StageLayerId[], layer: StageLayerId): StageLayerId[] {
  return selection.includes(layer) ? selection.filter((l) => l !== layer) : [...selection, layer];
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A box from two corner points, in either drag direction. */
export function boxFromPoints(a: { x: number; y: number }, b: { x: number; y: number }): Box {
  return { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) };
}

/**
 * The layers a selection window touches, in stage order. Like most design tools, a layer is
 * selected when the window overlaps any part of it. Layers with no size (hidden) are skipped.
 */
export function layersInBox(boxes: Partial<Record<StageLayerId, Box>>, marquee: Box, order: StageLayerId[] = STAGE_LAYERS): StageLayerId[] {
  return order.filter((l) => {
    const b = boxes[l];
    if (!b || b.right - b.left <= 0 || b.bottom - b.top <= 0) return false;
    return b.left < marquee.right && b.right > marquee.left && b.top < marquee.bottom && b.bottom > marquee.top;
  });
}
