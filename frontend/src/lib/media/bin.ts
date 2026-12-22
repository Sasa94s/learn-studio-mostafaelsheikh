/**
 * The media bin and the shared asset library (Camtasia parity, PR N).
 *
 * The bin lists a project's video, audio, image and title items; the library holds the items
 * marked for reuse in every project. This module is pure: it builds, checks, filters and sorts
 * the metadata records. The files stay on the user's device (lib/media/localStore.ts) and only
 * these records go to Firestore, so the rules and backend check the same limits.
 */
import type { MediaItem, MediaKind, MediaLicence, MediaOrigin } from "@/types/media";
import { licenceProblems } from "./licences";
import { TITLE_TEMPLATES, titleProblems } from "./titleTemplates";
import { mediaIdFor, type MediaRecord, type MediaSource } from "./localStore";

export const SHA256 = /^[0-9a-f]{64}$/;
export const TITLE_ID = /^title-[A-Za-z0-9_-]{1,60}$/;
export const MAX_NAME_CHARS = 160;
export const MAX_FOLDER_CHARS = 120;
export const MAX_TAGS = 12;
export const MAX_TAG_CHARS = 32;
/** A preview image stays small so the record fits easily in a Firestore document. */
export const MAX_THUMB_CHARS = 60_000;
/** Files the bin accepts. Anything else is refused at import. */
export const MEDIA_ACCEPT = "video/*,audio/*,image/png,image/jpeg,image/webp,image/gif";
/** The largest single file the bin takes (on the user's disk, not in the cloud). */
export const MAX_MEDIA_BYTES = 4 * 1024 ** 3;

export const KIND_LABELS: Record<MediaKind, string> = {
  video: "Video",
  audio: "Audio",
  image: "Image",
  title: "Title",
};

export const ORIGIN_LABELS: Record<MediaOrigin, string> = {
  upload: "Imported",
  recording: "Recording",
  "step-capture": "Step capture",
  "ai-image": "AI image",
  "sound-library": "Music & sound",
  "title-template": "Title",
};

/** The file kind for a mime type, or null when the bin does not take it. */
export function kindFromMime(mime: string): Exclude<MediaKind, "title"> | null {
  const m = mime.toLowerCase().split(";")[0].trim();
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";
  if (["image/png", "image/jpeg", "image/webp", "image/gif"].includes(m)) return "image";
  return null;
}

/** The device store's record for a saved file (lib/media/localStore.ts). */
export type StoredFile = Pick<MediaRecord, "sha256" | "bytes" | "mime" | "name"> &
  Partial<Pick<MediaRecord, "durationMs" | "width" | "height" | "source">>;

/** The device store's id for an item's file. */
export function fileIdFor(item: MediaItem): string | null {
  return item.sha256 ? mediaIdFor(item.sha256) : null;
}

/** The device store's source for a bin origin. */
export function storeSourceFor(origin: MediaOrigin): MediaSource {
  return origin === "recording" || origin === "step-capture" || origin === "ai-image" ? origin : "upload";
}

export interface NewItemOptions {
  projectId: string | null;
  origin?: MediaOrigin;
  name?: string;
  folder?: string;
  licence?: MediaLicence;
  aiGenerated?: boolean;
  thumbDataUrl?: string;
  now?: string;
}

/** A bin record for a file the device store has just saved. */
export function itemFromStoredFile(file: StoredFile, opts: NewItemOptions): MediaItem {
  const kind = kindFromMime(file.mime);
  if (!kind) throw new Error(`The media bin does not take ${file.mime || "this kind of"} files.`);
  const now = opts.now ?? new Date().toISOString();
  // Generated speech is an imported file to the bin, with the AI label always on.
  const origin = opts.origin ?? (file.source && file.source !== "ai-voice" ? file.source : "upload");
  return normalizeItem({
    id: file.sha256,
    kind,
    name: opts.name || file.name || `${KIND_LABELS[kind]} ${file.sha256.slice(0, 8)}`,
    origin,
    sha256: file.sha256,
    mime: file.mime,
    bytes: file.bytes,
    durationMs: file.durationMs ?? undefined,
    width: file.width ?? undefined,
    height: file.height ?? undefined,
    thumbDataUrl: opts.thumbDataUrl,
    projectId: opts.projectId,
    inLibrary: opts.projectId === null,
    favorite: false,
    folder: opts.folder ?? "",
    tags: [],
    licence: opts.licence ?? { kind: origin === "recording" || origin === "step-capture" ? "own" : "unknown" },
    aiGenerated: file.source === "ai-voice" || (opts.aiGenerated ?? origin === "ai-image"),
    createdAt: now,
    updatedAt: now,
  });
}

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** "a / b//c " -> "a/b/c": folder paths without empty parts or stray slashes. */
export function cleanFolder(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .split("/")
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("/")
    .slice(0, MAX_FOLDER_CHARS);
}

export function cleanTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const out: string[] = [];
  for (const t of tags) {
    const tag = cleanText(t, MAX_TAG_CHARS).toLowerCase();
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out.slice(0, MAX_TAGS);
}

/** Tidies a record: trims text, drops unknown fields and keeps the AI label rule. */
export function normalizeItem(item: MediaItem): MediaItem {
  const out: MediaItem = {
    id: item.id,
    kind: item.kind,
    name: cleanText(item.name, MAX_NAME_CHARS),
    origin: item.origin,
    projectId: item.projectId ?? null,
    inLibrary: item.inLibrary === true,
    favorite: item.favorite === true,
    folder: cleanFolder(item.folder),
    tags: cleanTags(item.tags),
    licence: { kind: item.licence?.kind ?? "unknown" },
    aiGenerated: item.aiGenerated === true || item.origin === "ai-image",
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
  for (const k of ["author", "sourceUrl", "attribution"] as const) {
    const v = cleanText(item.licence?.[k], k === "sourceUrl" ? 2000 : 300);
    if (v) out.licence[k] = v;
  }
  if (item.kind !== "title") {
    out.sha256 = item.sha256;
    if (item.mime) out.mime = item.mime;
    for (const k of ["bytes", "durationMs", "width", "height"] as const) {
      const v = item[k];
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = Math.round(v);
    }
  } else if (item.title) {
    out.title = {
      templateId: item.title.templateId,
      heading: cleanText(item.title.heading, 200),
      direction: item.title.direction === "ltr" ? "ltr" : "rtl",
    };
    const sub = cleanText(item.title.subheading, 200);
    if (sub) out.title.subheading = sub;
  }
  if (item.thumbDataUrl) out.thumbDataUrl = item.thumbDataUrl;
  return out;
}

/** Reasons a record cannot be saved; empty when it is fine. */
export function validateItem(item: MediaItem): string[] {
  const problems: string[] = [];
  if (!item.name) problems.push("Give the item a name.");
  if (item.name.length > MAX_NAME_CHARS) problems.push(`Names are at most ${MAX_NAME_CHARS} characters.`);
  if (item.projectId === null && !item.inLibrary) problems.push("An item outside any project must be in the library.");
  if (item.projectId !== null && !/^[A-Za-z0-9_-]{1,80}$/.test(item.projectId)) problems.push("The project id is not valid.");
  if (item.folder.length > MAX_FOLDER_CHARS) problems.push("The folder path is too long.");
  if (item.tags.length > MAX_TAGS) problems.push(`At most ${MAX_TAGS} tags.`);
  if (item.thumbDataUrl && (item.thumbDataUrl.length > MAX_THUMB_CHARS || !/^data:image\/(webp|png|jpeg);base64,/.test(item.thumbDataUrl))) {
    problems.push("The preview image is too large or not an image.");
  }
  if (item.origin === "ai-image" && !item.aiGenerated) problems.push("AI images are always labelled مولّد بالذكاء الاصطناعي.");
  if (item.kind === "title") {
    if (!TITLE_ID.test(item.id)) problems.push("A title item needs a title- id.");
    if (item.origin !== "title-template") problems.push("Title items come from a title template.");
    if (!item.title) problems.push("A title item needs its text.");
    else problems.push(...titleProblems(item.title));
  } else {
    if (!item.sha256 || !SHA256.test(item.sha256) || item.id !== item.sha256) problems.push("A file item is keyed by its SHA-256.");
    if (!item.mime || kindFromMime(item.mime) !== item.kind) problems.push("The file type does not match the item kind.");
    if (typeof item.bytes !== "number" || item.bytes <= 0 || item.bytes > MAX_MEDIA_BYTES) problems.push("The file size is missing or too large.");
    if (item.origin === "title-template") problems.push("Only title items come from a title template.");
  }
  problems.push(...licenceProblems(item));
  return problems;
}

/** Normalizes and checks a record before it is saved; throws with the reasons. */
export function assertSavableItem(item: MediaItem, now = new Date().toISOString()): MediaItem {
  const clean = normalizeItem({ ...item, updatedAt: now });
  const problems = validateItem(clean);
  if (problems.length) throw new Error(problems.join(" "));
  return clean;
}

/** Applies the AI pipeline's rule: whatever it saves is AI-generated. */
export function applyMediaGovernance(item: MediaItem, role: string): MediaItem {
  return role === "ai_pipeline" ? { ...item, aiGenerated: true } : item;
}

export type BinScope = "project" | "library" | "favorites";
export type BinSort = "recent" | "name" | "size" | "duration";

export interface BinFilter {
  scope: BinScope;
  projectId: string | null;
  kind?: MediaKind | "all";
  /** Only items in this folder and its subfolders; undefined for all folders. */
  folder?: string;
  query?: string;
}

/** Whether an item belongs in the view: its project's bin, the library, or the favourites. */
export function inScope(item: MediaItem, scope: BinScope, projectId: string | null): boolean {
  if (scope === "library") return item.inLibrary;
  if (scope === "favorites") return item.favorite && (item.inLibrary || item.projectId === projectId);
  return projectId !== null && item.projectId === projectId;
}

function matchesQuery(item: MediaItem, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [item.name, item.folder, ...item.tags, KIND_LABELS[item.kind], ORIGIN_LABELS[item.origin], item.title?.heading ?? "", item.title?.subheading ?? "", item.licence.author ?? ""]
    .join(" ")
    .toLowerCase();
  return words.every((w) => hay.includes(w));
}

export function inFolder(item: MediaItem, folder: string): boolean {
  return folder === "" || item.folder === folder || item.folder.startsWith(`${folder}/`);
}

export function filterItems(items: MediaItem[], f: BinFilter): MediaItem[] {
  return items.filter(
    (it) =>
      inScope(it, f.scope, f.projectId) &&
      (!f.kind || f.kind === "all" || it.kind === f.kind) &&
      (f.folder === undefined || inFolder(it, f.folder)) &&
      matchesQuery(it, f.query ?? "")
  );
}

export function sortItems(items: MediaItem[], sort: BinSort): MediaItem[] {
  const byName = (a: MediaItem, b: MediaItem) => a.name.localeCompare(b.name, ["ar", "en"], { numeric: true, sensitivity: "base" });
  const list = [...items];
  switch (sort) {
    case "name":
      return list.sort(byName);
    case "size":
      return list.sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0) || byName(a, b));
    case "duration":
      return list.sort((a, b) => (b.durationMs ?? 0) - (a.durationMs ?? 0) || byName(a, b));
    default:
      return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || byName(a, b));
  }
}

/** Every folder path in use, parents included, sorted, for the folder list. */
export function folderTree(items: MediaItem[]): string[] {
  const set = new Set<string>();
  for (const it of items) {
    const parts = it.folder.split("/").filter(Boolean);
    for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join("/"));
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

/** Upserts a record, keyed by id (the same file imported twice is one item). */
export function upsertItem(items: MediaItem[], item: MediaItem): MediaItem[] {
  return [item, ...items.filter((i) => i.id !== item.id)];
}

/**
 * The same file imported into a second project: it becomes a library item, so both projects
 * use one copy on disk. Returns the updated record.
 */
export function shareAcrossProjects(existing: MediaItem, projectId: string | null): MediaItem {
  if (existing.projectId === projectId || existing.inLibrary) return existing;
  return { ...existing, inLibrary: true };
}

/** Records that still point at a file, for the device store's clean-up of unused files. */
export function referencedHashes(items: MediaItem[]): Set<string> {
  return new Set(items.filter((i) => i.sha256).map((i) => i.sha256!));
}

export function formatBytes(bytes: number | undefined): string {
  if (!bytes) return "";
  const units = ["B", "KB", "MB", "GB"];
  let n = bytes;
  let u = 0;
  while (n >= 1024 && u < units.length - 1) {
    n /= 1024;
    u++;
  }
  return `${n >= 10 || u === 0 ? Math.round(n) : n.toFixed(1)} ${units[u]}`;
}

export function formatDuration(ms: number | undefined): string {
  if (!ms) return "";
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function newTitleId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return `title-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** A title item from one of the title templates. */
export function titleItem(
  templateId: string,
  heading: string,
  opts: { projectId: string | null; subheading?: string; direction?: "rtl" | "ltr"; name?: string; now?: string; id?: string }
): MediaItem {
  const tpl = TITLE_TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) throw new Error("Unknown title template.");
  const now = opts.now ?? new Date().toISOString();
  return normalizeItem({
    id: opts.id ?? newTitleId(),
    kind: "title",
    name: opts.name ?? `${tpl.label}: ${heading}`,
    origin: "title-template",
    title: { templateId, heading, subheading: opts.subheading, direction: opts.direction ?? "rtl" },
    projectId: opts.projectId,
    inLibrary: opts.projectId === null,
    favorite: false,
    folder: "Titles",
    tags: [tpl.kind],
    licence: { kind: "own" },
    aiGenerated: false,
    createdAt: now,
    updatedAt: now,
  });
}
