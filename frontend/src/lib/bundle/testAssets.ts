import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { BlueprintPreset } from "@/types/blueprint";
import type { BundleAssets } from "./compile";
import { droneFileName, roleLensFileName } from "./compile";

/** Reads brand assets from public/brand-kit for tests (the browser fetches the same files). */
export function readAssetsFromDisk(preset: BlueprintPreset): BundleAssets {
  const base = join(__dirname, "../../../public/brand-kit");
  const read = (p: string) => readFileSync(join(base, p), "utf8");
  const lens = preset.droneDesign.activeLens;
  return {
    roleLensSvg: read(`original/logos/${roleLensFileName(lens)}`),
    droneSvg: read(`derived/drone/${droneFileName(lens)}`),
    wordmarkLightSvg: read("derived/wordmark-compact-light.svg"),
    wordmarkDarkSvg: read("derived/wordmark-compact-dark.svg"),
    tokensCss: read("original/theme-colors.css"),
  };
}
