import JSZip from "jszip";
import type { BlueprintPreset } from "@/types/blueprint";
import type { Lesson } from "@/types/course";
import { assertPublishable } from "@/lib/avatars/privateAvatars";
import {
  BundleAssets,
  BundleOptions,
  ZIP_ENTRY_DATE,
  buildManifest,
  compileBundleFiles,
  droneFileName,
  roleLensFileName,
} from "@/lib/bundle/compile";

export { buildSrt as buildSrtFromSegments, buildVtt as buildVttFromSegments } from "@/lib/bundle/compile";

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (HTTP ${res.status}). The kit needs every brand asset.`);
  return res.text();
}

export async function loadBundleAssets(preset: BlueprintPreset, base = "/brand-kit"): Promise<BundleAssets> {
  const lens = preset.droneDesign.activeLens;
  const [roleLensSvg, droneSvg, wordmarkLightSvg, wordmarkDarkSvg, tokensCss] = await Promise.all([
    fetchText(`${base}/original/logos/${roleLensFileName(lens)}`),
    fetchText(`${base}/derived/drone/${droneFileName(lens)}`),
    fetchText(`${base}/derived/wordmark-compact-light.svg`),
    fetchText(`${base}/derived/wordmark-compact-dark.svg`),
    fetchText(`${base}/original/theme-colors.css`),
  ]);
  return { roleLensSvg, droneSvg, wordmarkLightSvg, wordmarkDarkSvg, tokensCss };
}

/** Builds the kit as zip bytes. Same preset, lesson, assets and options always give the same bytes. */
export async function buildVideoGeneratorZip(
  preset: BlueprintPreset,
  lesson: Lesson | null,
  assets: BundleAssets,
  options: BundleOptions = {}
): Promise<{ bytes: Uint8Array; files: Record<string, string>; manifest: Record<string, unknown> }> {
  const files = compileBundleFiles(preset, lesson, assets, options);
  const manifest = await buildManifest(files, preset, lesson);
  const zip = new JSZip();
  const entryOptions = { date: ZIP_ENTRY_DATE, createFolders: false };
  zip.file("manifest.json", `${JSON.stringify(manifest, null, 2)}\n`, entryOptions);
  for (const path of Object.keys(files)) zip.file(path, files[path], entryOptions);
  const bytes = await zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
    platform: "UNIX",
  });
  return { bytes, files, manifest };
}

export function bundleFileName(preset: BlueprintPreset, lesson: Lesson | null, options: BundleOptions = {}): string {
  const suffix = options.treatments ? "_treatments" : "";
  return `${preset.slug}_${lesson ? lesson.slug : "kit"}_v${preset.version}${suffix}.zip`;
}

function downloadBytes(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes as BlobPart], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function exportVideoGeneratorBundle(
  preset: BlueprintPreset,
  lesson?: Lesson | null,
  options: BundleOptions = {}
): Promise<{ filename: string; fileCount: number }> {
  assertPublishable(preset);
  const assets = await loadBundleAssets(preset);
  const { bytes, files } = await buildVideoGeneratorZip(preset, lesson ?? null, assets, options);
  const filename = bundleFileName(preset, lesson ?? null, options);
  downloadBytes(bytes, filename);
  return { filename, fileCount: Object.keys(files).length + 1 };
}
