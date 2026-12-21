/**
 * The project file: one file that holds a preset (its stage, looks and layout), the templates
 * it uses and every imported file, so a project can be saved, sent and opened again like a
 * design tool's document. It is a zip (as .xd and .sketch files are) with project.json and
 * the files under assets/.
 */
import JSZip from "jszip";
import type { BlueprintPreset } from "@/types/blueprint";
import { resolveStageLayout } from "./layout";
import { parseCustomTemplates, type CustomTemplate } from "./templates";

export const PROJECT_EXT = ".lstudio";
export const PROJECT_MIME = "application/vnd.learn-studio.project+zip";
export const PROJECT_FORMAT = "learn-studio-project";
export const PROJECT_VERSION = 1;

export interface ProjectManifest {
  format: typeof PROJECT_FORMAT;
  version: number;
  savedAt: string;
  preset: BlueprintPreset;
  templates: CustomTemplate[];
  /** Imported files in the zip, by asset id. */
  assets: { id: string; name: string; mimeType: string; path: string }[];
}

export interface Project {
  preset: BlueprintPreset;
  templates: CustomTemplate[];
  files: Map<string, Blob>;
}

export function projectFileName(preset: BlueprintPreset): string {
  const base = (preset.slug || preset.name || "project").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "project";
  return `${base}_v${preset.version}${PROJECT_EXT}`;
}

/** The manifest for a preset: only the templates and files its stage uses go in. */
export function projectManifest(preset: BlueprintPreset, templates: CustomTemplate[], now = new Date()): ProjectManifest {
  const layout = resolveStageLayout(preset);
  const used = templates.filter((t) => t.id === layout.templateId);
  const assets = new Map<string, { id: string; name: string; mimeType: string; path: string }>();
  for (const a of [...(layout.assets ?? []), ...used.flatMap((t) => t.stageLayout.assets ?? [])]) {
    assets.set(a.id, { id: a.id, name: a.name, mimeType: a.mimeType, path: `assets/${a.id}` });
  }
  return { format: PROJECT_FORMAT, version: PROJECT_VERSION, savedAt: now.toISOString(), preset, templates: used, assets: [...assets.values()] };
}

export async function buildProjectFile(manifest: ProjectManifest, files: Map<string, Blob>): Promise<Blob> {
  const zip = new JSZip();
  zip.file("project.json", `${JSON.stringify(manifest, null, 2)}\n`);
  for (const a of manifest.assets) {
    const f = files.get(a.id);
    if (f) zip.file(a.path, f);
  }
  return zip.generateAsync({ type: "blob", mimeType: PROJECT_MIME, compression: "DEFLATE" });
}

/** Checks project.json; the preset is checked again (guardrails) when it is saved. */
export function parseProjectManifest(value: unknown): ProjectManifest {
  const v = value as Partial<ProjectManifest> | null;
  if (!v || v.format !== PROJECT_FORMAT) throw new Error("This is not a Learn Studio project file.");
  if (typeof v.version !== "number" || v.version > PROJECT_VERSION) throw new Error("This project was saved by a newer Learn Studio. Update the app to open it.");
  if (!v.preset || typeof v.preset !== "object" || !v.preset.primaryChar || !v.preset.droneDesign) throw new Error("The project file has no preset.");
  const assets = Array.isArray(v.assets)
    ? v.assets.filter((a) => a && typeof a.id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(a.id) && a.path === `assets/${a.id}`)
    : [];
  return {
    format: PROJECT_FORMAT,
    version: v.version,
    savedAt: typeof v.savedAt === "string" ? v.savedAt : "",
    preset: v.preset,
    templates: parseCustomTemplates(v.templates),
    assets,
  };
}

export async function readProjectFile(file: Blob): Promise<Project> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new Error("The project file is damaged or is not a Learn Studio project.");
  }
  const json = zip.file("project.json");
  if (!json) throw new Error("This is not a Learn Studio project file.");
  let manifest: ProjectManifest;
  try {
    manifest = parseProjectManifest(JSON.parse(await json.async("string")));
  } catch (e) {
    throw e instanceof SyntaxError ? new Error("The project file's project.json is not valid.") : e;
  }
  const files = new Map<string, Blob>();
  for (const a of manifest.assets) {
    const entry = zip.file(a.path);
    if (entry) files.set(a.id, new Blob([await entry.async("arraybuffer")], { type: a.mimeType }));
  }
  return { preset: manifest.preset, templates: manifest.templates, files };
}
