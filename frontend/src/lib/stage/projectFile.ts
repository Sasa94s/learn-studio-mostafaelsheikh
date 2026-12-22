/**
 * The project file: one file that holds a project (its stage, its lesson with the timeline, the
 * templates it uses) and every file they need, so a project can be sent and opened again like a
 * design tool's document. It is a zip (as .xd and .sketch files are) with project.json, the
 * files imported onto the stage under assets/ and the timeline's recordings and media under
 * media/. Version 1 files held only a preset, its template and its assets; they still open.
 */
import JSZip from "jszip";
import type { BlueprintPreset } from "@/types/blueprint";
import type { Lesson } from "@/types/course";
import type { ProjectView, StudioProject } from "@/types/project";
import type { LocalMediaRef } from "@/types/timeline";
import { stripReview } from "@/lib/governance";
import { sanitizeMediaRef } from "@/lib/timeline/registry";
import { resolveStageLayout } from "./layout";
import { parseCustomTemplates, type CustomTemplate } from "./templates";

export const PROJECT_EXT = ".lstudio";
export const PROJECT_MIME = "application/vnd.learn-studio.project+zip";
export const PROJECT_FORMAT = "learn-studio-project";
export const PROJECT_VERSION = 2;
/** The zip is built in memory, so timeline media beyond this total is left out (and reported). */
export const MAX_PROJECT_MEDIA_BYTES = 1024 ** 3;

export interface ProjectManifest {
  format: typeof PROJECT_FORMAT;
  version: number;
  savedAt: string;
  /** Missing in version 1 files, like the lesson, theme, view and media. */
  name?: string;
  lesson?: Lesson;
  themeId?: string;
  view?: ProjectView;
  preset: BlueprintPreset;
  templates: CustomTemplate[];
  /** Imported files in the zip, by asset id. */
  assets: { id: string; name: string; mimeType: string; path: string }[];
  /** The timeline's files in the zip, by SHA-256. */
  media: { sha256: string; mimeType: string; path: string }[];
}

export interface ProjectFileContents {
  manifest: ProjectManifest;
  /** Stage files by asset id. */
  files: Map<string, Blob>;
  /** Timeline files by SHA-256. */
  media: Map<string, Blob>;
}

/** The project's name as a file name. Arabic letters stay; characters a disk refuses do not. */
export function projectFileName(name: string): string {
  const base = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/^[-.\s]+|[-.\s]+$/g, "") || "project";
  return `${base}${PROJECT_EXT}`;
}

/** Every local file the timeline points to, wherever a clip keeps its reference. */
export function timelineMedia(video: unknown): LocalMediaRef[] {
  const found = new Map<string, LocalMediaRef>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      const ref = sanitizeMediaRef(v);
      if (ref) found.set(ref.sha256, ref);
      Object.values(v).forEach(walk);
    }
  };
  walk(video);
  return [...found.values()];
}

/** The manifest for a project: only the templates and files it uses go in. */
export function projectManifest(
  project: Pick<StudioProject, "name" | "preset" | "lesson" | "themeId" | "view">,
  templates: CustomTemplate[],
  now = new Date()
): ProjectManifest {
  const { preset, name, lesson, themeId, view } = project;
  const layout = resolveStageLayout(preset);
  const used = templates.filter((t) => t.id === layout.templateId);
  const assets = new Map<string, { id: string; name: string; mimeType: string; path: string }>();
  for (const a of [...(layout.assets ?? []), ...used.flatMap((t) => t.stageLayout.assets ?? [])]) {
    assets.set(a.id, { id: a.id, name: a.name, mimeType: a.mimeType, path: `assets/${a.id}` });
  }
  return { format: PROJECT_FORMAT, version: PROJECT_VERSION, savedAt: now.toISOString(), name, lesson: stripReview(lesson), themeId, view, preset, templates: used, assets: [...assets.values()], media: timelineMedia(lesson.video).map((r) => ({ sha256: r.sha256, mimeType: r.mimeType, path: `media/${r.sha256}` })) };
}

export async function buildProjectFile(manifest: ProjectManifest, files: Map<string, Blob>, media: Map<string, Blob> = new Map()): Promise<Blob> {
  const zip = new JSZip();
  zip.file("project.json", `${JSON.stringify(manifest, null, 2)}\n`);
  for (const a of manifest.assets) {
    const f = files.get(a.id);
    if (f) zip.file(a.path, f);
  }
  for (const m of manifest.media) {
    const f = media.get(m.sha256);
    // Recordings are compressed already.
    if (f) zip.file(m.path, f, { compression: "STORE" });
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
  const media = Array.isArray(v.media)
    ? v.media.filter((m) => m && typeof m.sha256 === "string" && /^[0-9a-f]{64}$/.test(m.sha256) && typeof m.mimeType === "string" && m.path === `media/${m.sha256}`)
    : [];
  const view = v.view;
  return {
    format: PROJECT_FORMAT,
    version: v.version,
    savedAt: typeof v.savedAt === "string" ? v.savedAt : "",
    ...(typeof v.name === "string" ? { name: v.name } : {}),
    ...(v.lesson && typeof v.lesson === "object" ? { lesson: v.lesson } : {}),
    ...(typeof v.themeId === "string" ? { themeId: v.themeId } : {}),
    ...(view && (view.tone === "light" || view.tone === "dark") && (view.source === "ai-generated" || view.source === "human-supervised")
      ? { view: { tone: view.tone, source: view.source } }
      : {}),
    preset: v.preset,
    templates: parseCustomTemplates(v.templates),
    assets,
    media,
  };
}

export async function readProjectFile(file: Blob): Promise<ProjectFileContents> {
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
  const media = new Map<string, Blob>();
  for (const m of manifest.media) {
    const entry = zip.file(m.path);
    if (entry) media.set(m.sha256, new Blob([await entry.async("arraybuffer")], { type: m.mimeType }));
  }
  return { manifest, files, media };
}
