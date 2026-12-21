/**
 * Fast import, the way design tools do it (Adobe XD, Photoshop, Illustrator, Pixelmator):
 * drop files on the canvas to place them where they land, paste an image, or use
 * File > Import (⌘⇧I). Images, SVGs and videos become stage items; fonts go to the font
 * library; a preset .json is imported as a preset.
 */
import type { BlueprintPreset, StageAssetKind } from "@/types/blueprint";
import { PROJECT_EXT } from "./projectFile";

export type ImportKind = StageAssetKind | "font" | "preset" | "project";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"];
export const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];

const EXT: Record<string, ImportKind> = {
  png: "image",
  jpg: "image",
  jpeg: "image",
  webp: "image",
  gif: "image",
  avif: "image",
  svg: "svg",
  mp4: "video",
  m4v: "video",
  webm: "video",
  mov: "video",
  woff2: "font",
  woff: "font",
  ttf: "font",
  otf: "font",
  json: "preset",
  [PROJECT_EXT.slice(1)]: "project",
};

/** Design files the browser cannot open; the message says how to bring them in. */
const DESIGN_FILES: Record<string, string> = {
  psd: "Photoshop",
  psb: "Photoshop",
  ai: "Illustrator",
  xd: "Adobe XD",
  pxd: "Pixelmator Pro",
  pxm: "Pixelmator",
  sketch: "Sketch",
  fig: "Figma",
  heic: "HEIC photo",
};

/** The file picker's accept list for File > Import. */
export const IMPORT_ACCEPT = [
  ...Object.keys(EXT).map((e) => `.${e}`),
  ...IMAGE_TYPES,
  "image/svg+xml",
  ...VIDEO_TYPES,
].join(",");

export const MAX_IMAGE_BYTES = 40 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 1024 * 1024 * 1024;

function ext(name: string): string {
  const m = /\.([A-Za-z0-9]+)$/.exec(name);
  return m ? m[1].toLowerCase() : "";
}

export interface ImportClass {
  kind: ImportKind | null;
  /** Why the file cannot be imported, when kind is null. */
  reason?: string;
}

export function classifyFile(name: string, type: string, size = 0): ImportClass {
  const e = ext(name);
  let kind: ImportKind | null = null;
  if (type === "image/svg+xml" || e === "svg") kind = "svg";
  else if (IMAGE_TYPES.includes(type)) kind = "image";
  else if (VIDEO_TYPES.includes(type)) kind = "video";
  else kind = EXT[e] ?? null;
  if (!kind) {
    const tool = DESIGN_FILES[e];
    return {
      kind: null,
      reason: tool
        ? `${name}: ${tool} files cannot be opened here. Export the layers as PNG or SVG (or the video as MP4) and import those.`
        : `${name}: this file type cannot be imported. Use PNG, JPEG, WebP, GIF, SVG, MP4, WebM, MOV, a font or a preset .json.`,
    };
  }
  if ((kind === "image" || kind === "svg") && size > MAX_IMAGE_BYTES) return { kind: null, reason: `${name}: images over 40 MB are too big.` };
  if (kind === "video" && size > MAX_VIDEO_BYTES) return { kind: null, reason: `${name}: videos over 1 GB are too big.` };
  return { kind };
}

/**
 * Width in percent of the stage so an item of this aspect (width / height) fits in half the
 * stage, as design tools place a large file: never larger than `share` of either side, and
 * never larger than the file's own size at the stage's video width.
 */
export function fitWidthPercent(aspect: number, frameRatio: number, share = 0.5, naturalWidthPx?: number, videoWidthPx = 1920): number {
  const byWidth = share * 100;
  const byHeight = share * 100 * (aspect / frameRatio);
  let w = Math.min(byWidth, byHeight);
  if (naturalWidthPx && naturalWidthPx > 0) w = Math.min(w, (naturalWidthPx / videoWidthPx) * 100);
  return Math.max(2, Math.round(w * 10) / 10);
}

/** Positions for several dropped files: the first at the drop point, the rest stepped down and right. */
export function cascade(count: number, at: { x: number; y: number }, step = 4): { x: number; y: number }[] {
  return Array.from({ length: count }, (_, i) => ({
    x: Math.min(95, Math.max(5, at.x + i * step)),
    y: Math.min(95, Math.max(5, at.y + i * step)),
  }));
}

/** A short random id for a stage asset. */
export function newAssetId(): string {
  const rand = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `a${Date.now().toString(36)}${rand}`;
}

/** Whether a drag carries files (not text or a layer being moved). */
export function dragHasFiles(types: readonly string[] | DOMStringList | undefined): boolean {
  if (!types) return false;
  return Array.from(types as ArrayLike<string>).includes("Files");
}

/**
 * A preset from an exported .json file, with a new id so it never overwrites the one it came
 * from. Storage fills missing fields and re-applies the guardrails when it is saved.
 */
export function parsePresetJson(text: string, fileName: string, now = new Date()): { preset: BlueprintPreset } | { error: string } {
  let parsed: BlueprintPreset;
  try {
    parsed = JSON.parse(text) as BlueprintPreset;
  } catch {
    return { error: `${fileName} is not valid JSON.` };
  }
  if (!parsed || typeof parsed !== "object" || !parsed.primaryChar || !parsed.droneDesign) {
    return { error: `${fileName} is not a blueprint preset.` };
  }
  return { preset: { ...parsed, id: `preset_imp_${now.getTime()}`, updatedAt: now.toISOString() } };
}
