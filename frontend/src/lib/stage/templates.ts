/**
 * Stage templates: a starting stage for a new lesson. A template says which layers are on
 * the stage and where each one belongs (its zone): the portrait, the text box, the
 * subtitles and the companion drone. The studio draws the zones on the stage and warns
 * when a layer leaves its zone. "Blank" has no layers and no zones.
 */
import type { BlueprintPreset, BuiltinLayerId, ContentSourceType, StageLayerId, StageLayout, StageTone } from "@/types/blueprint";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { STAGE_LAYERS, applyStagePatch, captionPlacement, findAsset, isAssetLayer, resolveStageLayout, type Box } from "./layout";

/** A named area of the stage, in percent of its width and height. */
export interface TemplateZone {
  id: string;
  label: string;
  /** The layer that belongs here; a zone without one is a safe area kept clear for chrome. */
  layer?: BuiltinLayerId;
  box: Box;
}

export interface StageTemplate {
  id: string;
  name: string;
  description: string;
  /** Built-in layers on the stage; the rest start hidden. */
  layers: BuiltinLayerId[];
  /** The box the companion drone belongs to and presents. */
  droneLink?: BuiltinLayerId;
  /** The zones for a preset (safe areas follow the preset's own safe-area fields). */
  zones: (preset: BlueprintPreset) => TemplateZone[];
  /** The look of a full lesson frame: one tone for every part, and the presenter the preview shows. */
  frame?: { tone: StageTone; source: ContentSourceType };
  /** Where this template places layers differently from the reference preset. */
  placement?: Partial<Placement>;
  /** Set for a template the owner saved from a stage. */
  custom?: CustomTemplate;
}

/**
 * A template saved from a stage (File > Save as Template). It keeps the stage layout (which
 * layers show, imported background and logo, subtitle edge, drone link), where the built-in
 * layers sit, and the zones measured from them. Kept on this device with its files.
 */
export interface CustomTemplate {
  id: string;
  name: string;
  createdAt: string;
  stageLayout: StageLayout;
  placement: Placement;
  zones: TemplateZone[];
}

type Placement = {
  primaryChar: Record<string, unknown>;
  background: Record<string, unknown>;
  droneDesign: Record<string, unknown>;
  dialogueTheme: Record<string, unknown>;
};

export const LESSON_FRAME_ID = "lesson-frame";
export const BLANK_ID = "blank";

/** The zones of the approved lesson frame. */
function lessonZones(preset: BlueprintPreset, chromeBottom = 0): TemplateZone[] {
  const bg = preset.background;
  return [
    { id: "top-chrome", label: "Top chrome: badge and lockup", box: { left: 0, top: 0, right: 100, bottom: Math.max(chromeBottom, bg.topChromeSafePercent) } },
    { id: "portrait", label: "Portrait", layer: "presenter", box: { left: 46, top: bg.topChromeSafePercent, right: 84, bottom: 100 } },
    { id: "text-box", label: "Text box (API)", layer: "diagram", box: { left: 3, top: 24, right: 46, bottom: 74 } },
    { id: "drone", label: "Companion drone", layer: "drone", box: { left: 72, top: bg.topChromeSafePercent, right: 97, bottom: 50 } },
    {
      id: "subtitles",
      label: "Subtitles",
      layer: "captions",
      box: { left: 6, top: 100 - bg.captionSafeBottomPercent - 8, right: 94, bottom: 99 },
    },
  ];
}

/** One of the four approved lesson frames: a studio tone with the real or the cartoon presenter. */
function studioFrame(tone: StageTone, source: ContentSourceType): StageTemplate {
  const real = source === "human-supervised";
  return {
    id: `studio-${tone}-${real ? "real" : "cartoon"}`,
    name: `Studio ${tone}, ${real ? "real" : "cartoon"} presenter`,
    description: `The ${tone} studio with the ${tone} text box, the ${real ? "real presenter" : "cartoon AI avatar"} and the drone. Every part can be changed on its own.`,
    layers: [...STAGE_LAYERS],
    droneLink: "diagram",
    frame: { tone, source },
    placement: { droneDesign: { anchorXPercent: 86, anchorYPercent: 35, scalePercentOfFrame: 14 } },
    // The frames set the lockup and badge lower than the corners.
    zones: (preset) => lessonZones(preset, 15),
  };
}

export const STAGE_TEMPLATES: StageTemplate[] = [
  {
    id: LESSON_FRAME_ID,
    name: "Lesson frame",
    description:
      "The approved lesson frame: presenter on the right, the API text box on the left with the companion drone that presents it, and subtitles at the bottom.",
    layers: [...STAGE_LAYERS],
    droneLink: "diagram",
    zones: (preset) => lessonZones(preset),
  },
  studioFrame("dark", "human-supervised"),
  studioFrame("light", "human-supervised"),
  studioFrame("dark", "ai-generated"),
  studioFrame("light", "ai-generated"),
  {
    id: BLANK_ID,
    name: "Blank",
    description: "An empty stage with no layers and no zones. Import images, SVGs and videos, or show built-in layers from the Layers panel.",
    layers: [],
    zones: () => [],
  },
];

export function customToTemplate(c: CustomTemplate): StageTemplate {
  return {
    id: c.id,
    name: c.name,
    description: `Saved ${c.createdAt.slice(0, 10)}. ${c.zones.length} zone${c.zones.length === 1 ? "" : "s"}.`,
    layers: STAGE_LAYERS.filter((l) => !c.stageLayout.hiddenLayers.includes(l)),
    droneLink: c.stageLayout.droneLink && !isAssetLayer(c.stageLayout.droneLink) ? c.stageLayout.droneLink : undefined,
    zones: () => c.zones,
    custom: c,
  };
}

/** Built-in templates, then the owner's own. */
export function allTemplates(custom: CustomTemplate[] = []): StageTemplate[] {
  return [...STAGE_TEMPLATES, ...custom.map(customToTemplate)];
}

export function findTemplate(id: string | undefined, custom: CustomTemplate[] = []): StageTemplate | undefined {
  return allTemplates(custom).find((t) => t.id === id);
}

/** The template a stage uses. Stages made before templates existed, or from a template not on this device, are the lesson frame. */
export function stageTemplate(layout: StageLayout, custom: CustomTemplate[] = []): StageTemplate {
  return findTemplate(layout.templateId, custom) ?? STAGE_TEMPLATES[0];
}

/** The reference preset with the template's own placement on top. */
function placementRef(template: StageTemplate): BlueprintPreset {
  const ref = JSON.parse(JSON.stringify(DEFAULT_PRESETS[0])) as BlueprintPreset;
  for (const [domain, values] of Object.entries(template.placement ?? {})) {
    Object.assign(ref[domain as keyof Placement], values);
  }
  return ref;
}

/** The fields that place the built-in layers, as the template's reference preset has them. */
const PLACEMENT = {
  primaryChar: ["subjectCenterXPercent", "eyeLineYPercent", "focalLengthMm", "shotType"],
  background: ["diagramZoneXPercent", "diagramZoneWidthPercent"],
  droneDesign: ["anchorXPercent", "anchorYPercent", "scalePercentOfFrame"],
  dialogueTheme: ["captionPosition"],
} as const;

/**
 * A new stage from a template: the template's layers go back to their zones, the others are
 * hidden, and imported items are taken off the stage. Every other preset setting (looks,
 * lighting, voices, typography) stays.
 */
export function applyTemplate(preset: BlueprintPreset, templateId: string, custom: CustomTemplate[] = []): BlueprintPreset {
  const template = findTemplate(templateId, custom) ?? STAGE_TEMPLATES[0];
  if (template.custom) return applyCustom(preset, template.custom);
  const ref = placementRef(template);
  const next = JSON.parse(JSON.stringify(preset)) as BlueprintPreset;
  for (const [domain, keys] of Object.entries(PLACEMENT) as [keyof typeof PLACEMENT, readonly string[]][]) {
    const target = next[domain] as unknown as Record<string, unknown>;
    const source = ref[domain] as unknown as Record<string, unknown>;
    for (const k of keys) target[k] = source[k];
  }
  next.stageLayout = undefined;
  const fresh = resolveStageLayout(next);
  return applyStagePatch(next, {
    stageLayout: {
      ...fresh,
      templateId: template.id,
      hiddenLayers: STAGE_LAYERS.filter((l) => !template.layers.includes(l)),
      droneLink: template.droneLink ?? null,
      assets: [],
      droneStyleId: preset.stageLayout?.droneStyleId,
      components: template.frame && { background: `studio-${template.frame.tone}`, box: template.frame.tone, chrome: template.frame.tone },
    },
  });
}

function applyCustom(preset: BlueprintPreset, c: CustomTemplate): BlueprintPreset {
  const next = JSON.parse(JSON.stringify(preset)) as BlueprintPreset;
  for (const domain of Object.keys(PLACEMENT) as (keyof typeof PLACEMENT)[]) {
    const target = next[domain] as unknown as Record<string, unknown>;
    for (const k of PLACEMENT[domain]) if (k in (c.placement[domain] ?? {})) target[k] = c.placement[domain][k];
  }
  next.stageLayout = undefined;
  return applyStagePatch(next, { stageLayout: { ...resolveStageLayout({ ...next, stageLayout: c.stageLayout }), templateId: c.id } });
}

/**
 * Zones measured from the stage: each visible built-in layer's box (in percent of the stage),
 * grown by a margin so small moves stay inside, plus the top chrome safe area.
 */
export function zonesFromBoxes(preset: BlueprintPreset, boxes: Partial<Record<BuiltinLayerId, Box>>, margin = 3): TemplateZone[] {
  const labels: Record<BuiltinLayerId, string> = { presenter: "Portrait", diagram: "Text box", captions: "Subtitles", drone: "Companion drone" };
  const clamp = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
  const zones: TemplateZone[] = [
    { id: "top-chrome", label: "Top chrome: badge and lockup", box: { left: 0, top: 0, right: 100, bottom: preset.background.topChromeSafePercent } },
  ];
  for (const layer of STAGE_LAYERS) {
    const b = boxes[layer];
    if (!b) continue;
    zones.push({
      id: layer === "presenter" ? "portrait" : layer === "diagram" ? "text-box" : layer === "captions" ? "subtitles" : "drone",
      label: labels[layer],
      layer,
      box: { left: clamp(b.left - margin), top: clamp(b.top - margin), right: clamp(b.right + margin), bottom: clamp(b.bottom + margin) },
    });
  }
  return zones;
}

/** A template from the stage as it is now. */
export function templateFromStage(preset: BlueprintPreset, name: string, zones: TemplateZone[], now = new Date()): CustomTemplate {
  const pick = (domain: keyof typeof PLACEMENT) =>
    Object.fromEntries(PLACEMENT[domain].map((k) => [k, (preset[domain] as unknown as Record<string, unknown>)[k]]));
  const id = `tpl-${now.getTime().toString(36)}`;
  return {
    id,
    name: name.trim().slice(0, 60) || "My template",
    createdAt: now.toISOString(),
    stageLayout: { ...resolveStageLayout(preset), templateId: id },
    placement: { primaryChar: pick("primaryChar"), background: pick("background"), droneDesign: pick("droneDesign"), dialogueTheme: pick("dialogueTheme") },
    zones,
  };
}

/** Saved templates from storage or a project file, with anything malformed left out. */
export function parseCustomTemplates(value: unknown): CustomTemplate[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (t): t is CustomTemplate =>
      Boolean(t) &&
      typeof t.id === "string" &&
      /^tpl-[a-z0-9]{1,20}$/.test(t.id) &&
      typeof t.name === "string" &&
      typeof t.createdAt === "string" &&
      Boolean(t.stageLayout) &&
      Boolean(t.placement) &&
      Array.isArray(t.zones)
  );
}

/**
 * The point that decides whether a layer is in its zone: the presenter's eye line, the
 * drone's anchor, the middle of the text box's top edge and the subtitles' middle.
 */
export function layerAnchor(preset: BlueprintPreset, layer: StageLayerId): { x: number; y: number } | null {
  const layout = resolveStageLayout(preset);
  if (isAssetLayer(layer)) {
    const a = findAsset(layout, layer);
    return a ? { x: a.xPercent, y: a.yPercent } : null;
  }
  const bg = preset.background;
  if (layer === "presenter") return { x: preset.primaryChar.subjectCenterXPercent, y: preset.primaryChar.eyeLineYPercent };
  if (layer === "drone") return { x: preset.droneDesign.anchorXPercent, y: preset.droneDesign.anchorYPercent };
  if (layer === "diagram") return { x: bg.diagramZoneXPercent + bg.diagramZoneWidthPercent / 2, y: layout.diagramTopPercent + 4 };
  const c = captionPlacement(preset);
  if (c.edge === "left") return { x: c.inset + c.width / 2, y: c.along };
  if (c.edge === "right") return { x: 100 - c.inset - c.width / 2, y: c.along };
  return { x: c.along, y: c.edge === "top" ? c.inset + 3 : 100 - c.inset - 3 };
}

/**
 * Where the drone flies to present a box: just above the box's top-right corner, in
 * percent of the stage.
 */
export function presentPoint(preset: BlueprintPreset, layer: StageLayerId): { x: number; y: number } | null {
  const layout = resolveStageLayout(preset);
  const bg = preset.background;
  if (layer === "diagram") return { x: bg.diagramZoneXPercent + bg.diagramZoneWidthPercent, y: layout.diagramTopPercent - 2 };
  if (layer === "captions") {
    const at = layerAnchor(preset, "captions")!;
    return { x: at.x, y: Math.max(4, at.y - 12) };
  }
  if (isAssetLayer(layer)) {
    const a = findAsset(layout, layer);
    if (!a) return null;
    const ratio = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 }[preset.primaryChar.aspectRatio] ?? 16 / 9;
    const halfH = ((a.widthPercent / a.aspect) * ratio) / 2;
    return { x: a.xPercent + a.widthPercent / 2, y: a.yPercent - halfH - 2 };
  }
  return null;
}

function inside(p: { x: number; y: number }, b: Box): boolean {
  return p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom;
}

export interface ZoneCheck {
  zone: TemplateZone;
  /** False when the zone's layer has been moved out of it. */
  ok: boolean;
}

/** The template's zones with whether each visible layer is still in its zone. */
export function zoneChecks(preset: BlueprintPreset, custom: CustomTemplate[] = []): ZoneCheck[] {
  const layout = resolveStageLayout(preset);
  return stageTemplate(layout, custom)
    .zones(preset)
    .map((zone) => {
      if (!zone.layer || layout.hiddenLayers.includes(zone.layer)) return { zone, ok: true };
      const at = layerAnchor(preset, zone.layer);
      return { zone, ok: !at || inside(at, zone.box) };
    });
}

/** Puts a layer back in its template zone, the way the template places it. */
export function fitToZone(preset: BlueprintPreset, layer: BuiltinLayerId): BlueprintPreset {
  const ref = placementRef(stageTemplate(resolveStageLayout(preset)));
  if (layer === "presenter") {
    const p = ref.primaryChar;
    return applyStagePatch(preset, {
      primaryChar: { subjectCenterXPercent: p.subjectCenterXPercent, eyeLineYPercent: p.eyeLineYPercent, focalLengthMm: p.focalLengthMm },
    });
  }
  if (layer === "drone") {
    const d = ref.droneDesign;
    return applyStagePatch(preset, { droneDesign: { anchorXPercent: d.anchorXPercent, anchorYPercent: d.anchorYPercent } });
  }
  const fresh = resolveStageLayout({ ...preset, stageLayout: undefined });
  if (layer === "diagram") {
    const bg = ref.background;
    return applyStagePatch(preset, {
      background: { diagramZoneXPercent: bg.diagramZoneXPercent, diagramZoneWidthPercent: bg.diagramZoneWidthPercent },
      stageLayout: { diagramTopPercent: fresh.diagramTopPercent },
    });
  }
  return applyStagePatch(preset, {
    stageLayout: {
      captionBottomPercent: fresh.captionBottomPercent,
      captionWidthPercent: fresh.captionWidthPercent,
      captionEdge: undefined,
      captionAlongPercent: undefined,
    },
  });
}
