/**
 * Stage layers: the boxes on the stage preview that the studio can select, drag, resize,
 * hide and reorder. Every move is written back to a preset field and clamped to that
 * field's range in shared/blueprint-schema.json, so dragging can never leave the brand's
 * safe framing. Positions with no domain field live in preset.stageLayout.
 */
import type {
  AssetLayerId,
  BlueprintPreset,
  BuiltinLayerId,
  CaptionEdge,
  StageAnimationStyle,
  StageAsset,
  StageAssetKind,
  StageComponents,
  StageLayerId,
  StageLayout,
} from "@/types/blueprint";
import { DomainKey, DomainTab, applyGuardrails, getField } from "@/lib/blueprint/schema";
import { DEFAULT_PRESETS } from "@/lib/defaults";

export const STAGE_LAYERS: BuiltinLayerId[] = ["diagram", "presenter", "drone", "captions"];

export const LAYER_LABELS: Record<BuiltinLayerId, string> = {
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
  {
    id: "drone-presents",
    label: "Drone presents",
    note: "The companion drone flies to the box's place and opens it there, then flies back. For text boxes and imported items.",
  },
];

/** The styles a layer can use: the drone and the presenter cannot present themselves. */
export function animationStylesFor(layer: StageLayerId) {
  return layer === "drone" || layer === "presenter" ? ANIMATION_STYLES.filter((a) => a.id !== "drone-presents") : ANIMATION_STYLES;
}

// ---- Imported assets ----

export const MAX_STAGE_ASSETS = 40;
export const ASSET_LIMITS = {
  xPercent: { min: -20, max: 120 },
  yPercent: { min: -20, max: 120 },
  widthPercent: { min: 2, max: 200 },
} as const;
const ASSET_KINDS: StageAssetKind[] = ["image", "svg", "video"];

export function isAssetLayer(id: string | null | undefined): id is AssetLayerId {
  return typeof id === "string" && id.startsWith("asset:");
}

export function assetLayerId(assetId: string): AssetLayerId {
  return `asset:${assetId}`;
}

export function assetIdOf(layer: AssetLayerId): string {
  return layer.slice("asset:".length);
}

export function findAsset(layout: StageLayout, layer: StageLayerId): StageAsset | undefined {
  return isAssetLayer(layer) ? layout.assets?.find((a) => a.id === assetIdOf(layer)) : undefined;
}

/** The label of any layer: the built-in name, or an imported file's name. */
export function layerLabel(layout: StageLayout, layer: StageLayerId): string {
  if (!isAssetLayer(layer)) return LAYER_LABELS[layer];
  return findAsset(layout, layer)?.name ?? "Imported item";
}

function cleanAsset(a: unknown): StageAsset | null {
  if (!a || typeof a !== "object") return null;
  const v = a as Partial<StageAsset>;
  if (typeof v.id !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(v.id)) return null;
  if (!ASSET_KINDS.includes(v.kind as StageAssetKind)) return null;
  const num = (n: unknown, lim: { min: number; max: number }, fallback: number) =>
    round1(clamp(typeof n === "number" ? n : fallback, lim.min, lim.max));
  const aspect = typeof v.aspect === "number" && v.aspect > 0.02 && v.aspect < 50 ? Number(v.aspect.toFixed(4)) : 1;
  return {
    id: v.id,
    kind: v.kind as StageAssetKind,
    name: typeof v.name === "string" && v.name.trim() ? v.name.slice(0, 120) : "Imported item",
    mimeType: typeof v.mimeType === "string" ? v.mimeType.slice(0, 80) : "",
    xPercent: num(v.xPercent, ASSET_LIMITS.xPercent, 50),
    yPercent: num(v.yPercent, ASSET_LIMITS.yPercent, 50),
    widthPercent: num(v.widthPercent, ASSET_LIMITS.widthPercent, 30),
    aspect,
    ...(v.role === "background" ? { role: "background" as const } : {}),
  };
}

function cleanComponents(value: unknown): StageComponents | undefined {
  if (!value || typeof value !== "object") return undefined;
  const v = value as StageComponents;
  const out: StageComponents = {};
  if (v.background === "studio-dark" || v.background === "studio-light") out.background = v.background;
  if (v.box === "light" || v.box === "dark") out.box = v.box;
  if (v.chrome === "light" || v.chrome === "dark") out.chrome = v.chrome;
  return Object.keys(out).length ? out : undefined;
}

export const STAGE_LAYOUT_LIMITS = {
  diagramTopPercent: { min: 14, max: 70 },
  captionBottomPercent: { min: 2, max: 24 },
  captionWidthPercent: { min: 40, max: 96 },
} as const;

type NumericLayoutKey = keyof typeof STAGE_LAYOUT_LIMITS;

/** The parameters behind each layer, for the inspector to highlight. */
export const LAYER_FIELDS: Record<BuiltinLayerId, { domain: DomainKey; keys: string[] }[]> = {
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

/** The parameters behind a layer; imported items have none in the 5 domains. */
export function layerFields(layer: StageLayerId): { domain: DomainKey; keys: string[] }[] {
  return isAssetLayer(layer) ? [] : LAYER_FIELDS[layer];
}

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

function sanitizeLayers(ids: unknown, fallback: StageLayerId[], known: StageLayerId[] = STAGE_LAYERS): StageLayerId[] {
  if (!Array.isArray(ids)) return fallback;
  return ids.filter((id, i): id is StageLayerId => known.includes(id as StageLayerId) && ids.indexOf(id) === i);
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
  const assets: StageAsset[] = [];
  for (const raw of Array.isArray(stored.assets) ? stored.assets : []) {
    const a = cleanAsset(raw);
    if (a && !assets.some((x) => x.id === a.id) && assets.length < MAX_STAGE_ASSETS) assets.push(a);
  }
  const known: StageLayerId[] = [...STAGE_LAYERS, ...assets.map((a) => assetLayerId(a.id))];
  const order = sanitizeLayers(stored.layerOrder, STAGE_LAYERS, known);
  // Layers missing from the stored order go in front, the way a newly imported item does.
  out.layerOrder = [...order, ...known.filter((id) => !order.includes(id))];
  out.hiddenLayers = sanitizeLayers(stored.hiddenLayers, [], known);
  out.animations = {};
  for (const layer of known) {
    const style = stored.animations?.[layer];
    if (style && style !== "idle" && animationStylesFor(layer).some((a) => a.id === style)) out.animations[layer] = style;
  }
  if (assets.length) out.assets = assets;
  if (stored.showLockup === false) out.showLockup = false;
  const components = cleanComponents(stored.components);
  if (components) out.components = components;
  if (typeof stored.templateId === "string" && /^[a-z0-9-]{1,40}$/.test(stored.templateId)) out.templateId = stored.templateId;
  // Stages from the Lesson frame (and stages made before templates) link the drone to the text box.
  const link = stored.droneLink === undefined && (!out.templateId || out.templateId === "lesson-frame") ? "diagram" : stored.droneLink;
  if (link && link !== "drone" && link !== "presenter" && known.includes(link)) out.droneLink = link;
  else if (stored.droneLink === null || (stored.droneLink === undefined && link === undefined && out.templateId)) out.droneLink = null;
  // Subtitles sit on one edge and move along it; they never reach the stage's centre.
  const edge: CaptionEdge = CAPTION_EDGES.includes(stored.captionEdge as CaptionEdge) ? (stored.captionEdge as CaptionEdge) : "bottom";
  const side = edge === "left" || edge === "right";
  if (edge !== "bottom") out.captionEdge = edge;
  if (side) {
    out.captionWidthPercent = round1(clamp(typeof stored.captionWidthPercent === "number" ? stored.captionWidthPercent : 30, 20, 40));
    out.captionBottomPercent = round1(clamp(out.captionBottomPercent, 2, 8));
  } else if (edge === "top") {
    out.captionBottomPercent = round1(clamp(out.captionBottomPercent, preset.background.topChromeSafePercent, 24));
  }
  const half = out.captionWidthPercent / 2;
  const alongDefault = side ? 50 : preset.dialogueTheme.captionPosition === "bottom-left" ? 4 + half : 50;
  const along = typeof stored.captionAlongPercent === "number" ? stored.captionAlongPercent : alongDefault;
  const alongClamped = round1(side ? clamp(along, 18, 82) : clamp(along, half, 100 - half));
  if (typeof stored.captionAlongPercent === "number" || side) out.captionAlongPercent = alongClamped;
  if (typeof stored.droneStyleId === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(stored.droneStyleId)) {
    out.droneStyleId = stored.droneStyleId;
  }
  return out;
}

export const CAPTION_EDGES: CaptionEdge[] = ["bottom", "top", "left", "right"];

export interface CaptionPlacement {
  edge: CaptionEdge;
  /** Distance from the edge, in percent of the stage. */
  inset: number;
  /** Centre along the edge, in percent. */
  along: number;
  width: number;
}

/** Where the subtitles sit: their edge, distance from it, centre along it and width. */
export function captionPlacement(preset: BlueprintPreset): CaptionPlacement {
  const layout = resolveStageLayout(preset);
  const edge = layout.captionEdge ?? "bottom";
  const half = layout.captionWidthPercent / 2;
  const along =
    layout.captionAlongPercent ?? (edge === "bottom" && preset.dialogueTheme.captionPosition === "bottom-left" ? 4 + half : 50);
  return { edge, inset: layout.captionBottomPercent, along, width: layout.captionWidthPercent };
}

/** The edge nearest a point on the stage, in percent. */
export function nearestEdge(x: number, y: number): CaptionEdge {
  const d: [CaptionEdge, number][] = [
    ["bottom", 100 - y],
    ["top", y],
    ["left", x],
    ["right", 100 - x],
  ];
  return d.reduce((a, b) => (b[1] < a[1] ? b : a))[0];
}

/** Changes from one drag or edit, by domain. Numbers are clamped when applied. */
export interface StagePatch {
  primaryChar?: Record<string, number>;
  background?: Record<string, number>;
  droneDesign?: Record<string, number>;
  stageLayout?: Partial<StageLayout>;
  /** Moves and resizes of imported items, by asset id. */
  assets?: Record<string, Partial<Pick<StageAsset, "xPercent" | "yPercent" | "widthPercent">>>;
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
  if (patch.assets) {
    const layout = resolveStageLayout(next);
    const assets = (layout.assets ?? []).map((a) => ({ ...a, ...patch.assets![a.id] }));
    next.stageLayout = resolveStageLayout({ ...next, stageLayout: { ...layout, assets } });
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
  const own = ownDragPatch(layer, mode, start, dx, dy);
  // The companion drone belongs to its linked box: moving the box carries the drone along.
  const layout = resolveStageLayout(start);
  if (mode === "move" && layout.droneLink === layer) {
    const d = start.droneDesign;
    return mergePatches([own, { droneDesign: { anchorXPercent: d.anchorXPercent + dx, anchorYPercent: d.anchorYPercent + dy } }]);
  }
  return own;
}

function ownDragPatch(layer: StageLayerId, mode: DragMode, start: BlueprintPreset, dx: number, dy: number): StagePatch {
  const layout = resolveStageLayout(start);
  if (isAssetLayer(layer)) {
    const a = findAsset(layout, layer);
    if (!a || a.role === "background") return {};
    // Items are placed by their centre, so the corner handle grows them on both sides.
    if (mode === "resize") return { assets: { [a.id]: { widthPercent: a.widthPercent + 2 * dx } } };
    return { assets: { [a.id]: { xPercent: a.xPercent + dx, yPercent: a.yPercent + dy } } };
  }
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
  // Subtitles slide along their edge only. Dragging them near another edge moves them there.
  const c = captionPlacement(start);
  if (mode === "resize") {
    const grow = c.edge === "left" ? dx : c.edge === "right" ? -dx : 2 * dx;
    return { stageLayout: { captionWidthPercent: c.width + grow } };
  }
  const side = (e: CaptionEdge) => e === "left" || e === "right";
  const at = side(c.edge)
    ? { x: c.edge === "left" ? c.inset : 100 - c.inset, y: c.along }
    : { x: c.along, y: c.edge === "top" ? c.inset : 100 - c.inset };
  const x = at.x + dx;
  const y = at.y + dy;
  const edge = nearestEdge(x, y);
  if (edge === c.edge) return { stageLayout: { captionAlongPercent: side(edge) ? y : x } };
  return {
    stageLayout: {
      captionEdge: edge,
      captionAlongPercent: side(edge) ? y : x,
      captionBottomPercent: side(edge) ? 4 : edge === "top" ? start.background.topChromeSafePercent + 2 : 4,
      captionWidthPercent: side(edge) ? 30 : layout.captionWidthPercent < 40 ? 82 : layout.captionWidthPercent,
    },
  };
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
    if (p.assets) {
      out.assets = { ...out.assets };
      for (const [id, v] of Object.entries(p.assets)) out.assets[id] = { ...out.assets[id], ...v };
    }
  }
  return out;
}

/** Moving several selected layers together by (dx, dy) percent of the stage. */
export function groupDragPatch(layers: StageLayerId[], start: BlueprintPreset, dx: number, dy: number): StagePatch {
  return mergePatches(layers.map((l) => dragPatch(l, "move", start, dx, dy)));
}

/** Adds imported items in front of every layer, selected-ready. */
export function addAssets(preset: BlueprintPreset, assets: StageAsset[]): BlueprintPreset {
  const layout = resolveStageLayout(preset);
  const ids = assets.map((a) => assetLayerId(a.id));
  return applyStagePatch(preset, {
    stageLayout: {
      assets: [...(layout.assets ?? []), ...assets],
      layerOrder: [...layout.layerOrder.filter((l) => !ids.includes(l as AssetLayerId)), ...ids],
    },
  });
}

/** Deletes imported items from the stage (the files stay in this device's asset library). */
export function removeAssets(preset: BlueprintPreset, layers: StageLayerId[]): BlueprintPreset {
  const layout = resolveStageLayout(preset);
  const gone = new Set(layers.filter(isAssetLayer).map(assetIdOf));
  if (!gone.size) return preset;
  const keep = (l: StageLayerId) => !(isAssetLayer(l) && gone.has(assetIdOf(l)));
  const animations = Object.fromEntries(Object.entries(layout.animations).filter(([l]) => keep(l as StageLayerId)));
  return applyStagePatch(preset, {
    stageLayout: {
      assets: (layout.assets ?? []).filter((a) => !gone.has(a.id)),
      layerOrder: layout.layerOrder.filter(keep),
      hiddenLayers: layout.hiddenLayers.filter(keep),
      animations,
      droneLink: layout.droneLink && keep(layout.droneLink) ? layout.droneLink : null,
    },
  });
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

/** Makes an imported item the stage background (sent to the back) or a normal item again. */
export function setAssetBackground(preset: BlueprintPreset, layer: StageLayerId, on: boolean): BlueprintPreset {
  const layout = resolveStageLayout(preset);
  const a = findAsset(layout, layer);
  if (!a) return preset;
  const assets = (layout.assets ?? []).map((x) => (x.id === a.id ? { ...x, role: on ? ("background" as const) : undefined } : x));
  return applyStagePatch(preset, {
    stageLayout: { assets, layerOrder: on ? moveLayersToEdge(layout.layerOrder, [layer], -1) : layout.layerOrder },
  });
}
