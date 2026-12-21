/**
 * Component templates: one template per part of the stage (background, text box, lockup and
 * badge, presenter, drone), so each part changes on its own. The full lesson frames in
 * templates.ts are made of these. They come from the approved lesson frames; the studio
 * backgrounds are those frames with the presenter, the box, the drone and the texts taken out.
 */
import type { BlueprintPreset, ContentSourceType, RoleLensId, StageAsset, StageComponents, StageTone, StudioBackgroundId } from "@/types/blueprint";
import { addAssets, applyStagePatch, assetLayerId, removeAssets, resolveStageLayout, setAssetBackground } from "./layout";

export type ComponentSlot = "background" | "box" | "chrome" | "presenter" | "drone";

export const COMPONENT_SLOTS: { id: ComponentSlot; label: string }[] = [
  { id: "background", label: "Background" },
  { id: "box", label: "Text box" },
  { id: "chrome", label: "Lockup and badge" },
  { id: "presenter", label: "Presenter" },
  { id: "drone", label: "Drone" },
];

export const STUDIO_BACKGROUNDS: Record<StudioBackgroundId, string> = {
  "studio-dark": "/brand-kit/derived/backgrounds/studio-dark.webp",
  "studio-light": "/brand-kit/derived/backgrounds/studio-light.webp",
};

/** What a component template changes on the preset. */
type ComponentChange =
  | { slot: "background"; background?: StudioBackgroundId }
  | { slot: "box"; box?: StageTone }
  | { slot: "chrome"; chrome?: StageTone }
  | { slot: "drone"; droneStyleId: string; lens: RoleLensId }
  /** Which presenter the preview shows. Not stored: a template never grants the human-supervised badge. */
  | { slot: "presenter"; source: ContentSourceType };

export type ComponentTemplate = ComponentChange & { id: string; name: string; description: string };

export const COMPONENT_TEMPLATES: ComponentTemplate[] = [
  { id: "background-studio-dark", slot: "background", background: "studio-dark", name: "Studio, dark", description: "Dark stone wall, lit shelves, desk by the window." },
  { id: "background-studio-light", slot: "background", background: "studio-light", name: "Studio, light", description: "Warm light stone wall, oak shelves, desk by the window." },
  { id: "background-wall", slot: "background", name: "Brand wall", description: "The plain drawn wall. Follows the Light or Dark setting." },
  { id: "box-dark", slot: "box", box: "dark", name: "Dark box", description: "Dark card, light text, amber arrow." },
  { id: "box-light", slot: "box", box: "light", name: "Light box", description: "Light card, dark text, bronze arrow." },
  { id: "box-compact", slot: "box", name: "Compact box", description: "The small card. Follows the Light or Dark setting." },
  { id: "chrome-dark", slot: "chrome", chrome: "dark", name: "For dark backgrounds", description: "Light lockup and amber badge, inset like the lesson frames." },
  { id: "chrome-light", slot: "chrome", chrome: "light", name: "For light backgrounds", description: "Dark lockup and bronze badge, inset like the lesson frames." },
  { id: "chrome-corner", slot: "chrome", name: "Corners", description: "Lockup and badge close to the corners. Follows the Light or Dark setting." },
  { id: "presenter-real", slot: "presenter", source: "human-supervised", name: "Real", description: "The real presenter on stage." },
  { id: "presenter-cartoon", slot: "presenter", source: "ai-generated", name: "Cartoon", description: "The cartoon AI avatar on stage, with the AI-generated badge." },
  { id: "drone-hard-hat", slot: "drone", droneStyleId: "kit-drone-sphere", lens: "technical-lead", name: "Sphere, hard hat", description: "Technical Lead lens, as in the lesson frames." },
  { id: "drone-crown", slot: "drone", droneStyleId: "kit-drone-sphere", lens: "all", name: "Sphere, crown", description: "All roles lens." },
  { id: "drone-graduation-cap", slot: "drone", droneStyleId: "kit-drone-sphere", lens: "solution-architect", name: "Sphere, graduation cap", description: "Solution Architect lens." },
];

function withComponents(preset: BlueprintPreset, change: StageComponents): BlueprintPreset {
  return applyStagePatch(preset, { stageLayout: { components: { ...resolveStageLayout(preset).components, ...change } } });
}

/** Backgrounds picked from the gallery leave the stage; one the user imported and placed is only hidden. */
function clearBackgroundItems(preset: BlueprintPreset, keepId?: string): BlueprintPreset {
  const layout = resolveStageLayout(preset);
  const others = (layout.assets ?? []).filter((a) => a.role === "background" && a.id !== keepId);
  if (!others.length) return preset;
  const next = removeAssets(preset, others.filter((a) => a.id.startsWith(BACKGROUND_ID_PREFIX)).map((a) => assetLayerId(a.id)));
  const hide = others.filter((a) => !a.id.startsWith(BACKGROUND_ID_PREFIX)).map((a) => assetLayerId(a.id));
  return applyStagePatch(next, { stageLayout: { hiddenLayers: [...new Set([...resolveStageLayout(next).hiddenLayers, ...hide])] } });
}

/** Changes one part of the stage and leaves the rest. Presenter templates change only the preview, not the preset. */
export function applyComponentTemplate(preset: BlueprintPreset, t: ComponentTemplate): BlueprintPreset {
  switch (t.slot) {
    case "background":
      return withComponents(clearBackgroundItems(preset), { background: t.background });
    case "box":
      return withComponents(preset, { box: t.box });
    case "chrome":
      return withComponents(preset, { chrome: t.chrome });
    case "drone": {
      const next = applyStagePatch(preset, { stageLayout: { droneStyleId: t.droneStyleId } });
      return { ...next, droneDesign: { ...next.droneDesign, activeLens: t.lens } };
    }
    case "presenter":
      return preset;
  }
}

/** The background item on show, when one covers the stage. */
export function backgroundItem(preset: BlueprintPreset): StageAsset | undefined {
  const layout = resolveStageLayout(preset);
  return layout.assets?.find((a) => a.role === "background" && !layout.hiddenLayers.includes(assetLayerId(a.id)));
}

export function isComponentActive(preset: BlueprintPreset, t: ComponentTemplate, source: ContentSourceType, droneStyleId: string): boolean {
  const c = resolveStageLayout(preset).components ?? {};
  switch (t.slot) {
    case "background":
      return !backgroundItem(preset) && c.background === t.background;
    case "box":
      return c.box === t.box;
    case "chrome":
      return c.chrome === t.chrome;
    case "drone":
      return droneStyleId === t.droneStyleId && preset.droneDesign.activeLens === t.lens;
    case "presenter":
      return source === t.source;
  }
}

/**
 * The preset with its light or dark parts all in one tone, for the Light/Dark switch and the
 * export's light and dark treatments. Parts that already follow the theme are left alone.
 */
export function withTone(preset: BlueprintPreset, tone: StageTone): BlueprintPreset {
  const c = resolveStageLayout(preset).components;
  if (!c) return preset;
  return withComponents(preset, {
    ...(c.background ? { background: `studio-${tone}` as const } : {}),
    ...(c.box ? { box: tone } : {}),
    ...(c.chrome ? { chrome: tone } : {}),
  });
}

// ---- Your own backgrounds ----

export const BACKGROUND_ID_PREFIX = "bg-";
export const MAX_OWN_BACKGROUNDS = 60;

/** A background the user added. The file is in this device's asset library under `id`. */
export interface OwnBackground {
  id: string;
  name: string;
  kind: StageAsset["kind"];
  mimeType: string;
  aspect: number;
}

export function parseOwnBackgrounds(value: unknown): OwnBackground[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (b): b is OwnBackground =>
        Boolean(b) &&
        typeof b.id === "string" &&
        /^[A-Za-z0-9_-]{1,80}$/.test(b.id) &&
        typeof b.name === "string" &&
        ["image", "svg", "video"].includes(b.kind) &&
        typeof b.mimeType === "string" &&
        typeof b.aspect === "number"
    )
    .slice(0, MAX_OWN_BACKGROUNDS);
}

/** Puts one of the user's backgrounds behind every layer, in place of the background there now. */
export function applyOwnBackground(preset: BlueprintPreset, b: OwnBackground): BlueprintPreset {
  const layer = assetLayerId(b.id);
  let next = clearBackgroundItems(preset, b.id);
  if (!resolveStageLayout(next).assets?.some((a) => a.id === b.id)) {
    next = addAssets(next, [{ ...b, xPercent: 50, yPercent: 50, widthPercent: 100 }]);
  }
  next = setAssetBackground(next, layer, true);
  return applyStagePatch(next, { stageLayout: { hiddenLayers: resolveStageLayout(next).hiddenLayers.filter((l) => l !== layer) } });
}
