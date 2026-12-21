/**
 * Asset packages (Camtasia parity, PR N): a `.lspkg` file carries library items (title
 * templates, images, audio, video) from one studio to another. It is a zip with a manifest and
 * the files named by their SHA-256; every file is checked against its hash on import. A package
 * never carries a project; whole projects travel as `.lstudio` files (lib/stage/projectFile.ts).
 */
import JSZip from "jszip";
import type { MediaItem } from "@/types/media";
import { assertSavableItem, normalizeItem } from "./bin";
import { extensionFor, sha256Hex } from "./localStore";

export const PACKAGE_FORMAT = "learn-studio-package";
export const PACKAGE_VERSION = 1;
export const PACKAGE_EXTENSION = ".lspkg";
/** A package is built in memory, so it stays well under what a browser tab can hold. */
export const MAX_PACKAGE_BYTES = 1024 ** 3;

export interface PackageManifest {
  format: typeof PACKAGE_FORMAT;
  version: number;
  name: string;
  createdAt: string;
  items: MediaItem[];
  files: { sha256: string; path: string; bytes: number; mime: string }[];
}

/** The library form of an item: no project, in the library, not a favourite of this studio. */
export function packagedItem(item: MediaItem): MediaItem {
  return normalizeItem({ ...item, projectId: null, inLibrary: true, favorite: false });
}

export async function buildPackage(
  name: string,
  items: MediaItem[],
  readFile: (item: MediaItem) => Promise<Blob | null>,
  now = new Date().toISOString()
): Promise<{ bytes: Uint8Array; manifest: PackageManifest; missing: string[] }> {
  const zip = new JSZip();
  const manifest: PackageManifest = { format: PACKAGE_FORMAT, version: PACKAGE_VERSION, name: name.trim() || "Learn Studio assets", createdAt: now, items: [], files: [] };
  const missing: string[] = [];
  let total = 0;
  for (const item of items) {
    if (item.kind !== "title") {
      const blob = await readFile(item);
      if (!blob || !item.sha256 || !item.mime) {
        missing.push(item.name);
        continue;
      }
      total += blob.size;
      if (total > MAX_PACKAGE_BYTES) throw new Error("The package would be larger than 1 GB. Pick fewer or smaller files.");
      const path = `files/${item.sha256}.${extensionFor(item.mime)}`;
      if (!manifest.files.some((f) => f.sha256 === item.sha256)) {
        zip.file(path, blob, { binary: true });
        manifest.files.push({ sha256: item.sha256, path, bytes: blob.size, mime: item.mime });
      }
    }
    manifest.items.push(packagedItem(item));
  }
  zip.file("manifest.json", `${JSON.stringify(manifest, null, 2)}\n`);
  const bytes = await zip.generateAsync({ type: "uint8array", compression: "STORE", platform: "UNIX" });
  return { bytes, manifest, missing };
}

export interface ReadPackage {
  manifest: PackageManifest;
  items: MediaItem[];
  files: { sha256: string; blob: Blob; mime: string; name: string }[];
  /** Items left out, with the reason. */
  rejected: { name: string; reason: string }[];
}

/** Opens a package, checks the manifest, every item and every file hash. */
export async function readPackage(data: Blob | ArrayBuffer | Uint8Array, now = new Date().toISOString()): Promise<ReadPackage> {
  const zip = await JSZip.loadAsync(data);
  const entry = zip.file("manifest.json");
  if (!entry) throw new Error("This is not a Learn Studio package (no manifest.json).");
  let manifest: PackageManifest;
  try {
    manifest = JSON.parse(await entry.async("string"));
  } catch {
    throw new Error("The package manifest is not valid JSON.");
  }
  if (manifest?.format !== PACKAGE_FORMAT || !Array.isArray(manifest.items) || !Array.isArray(manifest.files)) {
    throw new Error("This is not a Learn Studio package.");
  }
  if (manifest.version > PACKAGE_VERSION) throw new Error("This package was made by a newer Learn Studio. Update the app first.");

  const files: ReadPackage["files"] = [];
  const good = new Set<string>();
  const rejected: ReadPackage["rejected"] = [];
  for (const f of manifest.files) {
    const fileEntry = typeof f?.path === "string" && /^files\/[0-9a-f]{64}\.[a-z0-9]{2,5}$/.test(f.path) ? zip.file(f.path) : null;
    if (!fileEntry) continue;
    const buf = await fileEntry.async("arraybuffer");
    if ((await sha256Hex(buf)) !== f.sha256) {
      rejected.push({ name: f.path, reason: "The file does not match its SHA-256." });
      continue;
    }
    good.add(f.sha256);
    files.push({ sha256: f.sha256, blob: new Blob([buf], { type: f.mime }), mime: f.mime, name: f.path });
  }

  const items: MediaItem[] = [];
  for (const raw of manifest.items) {
    const name = typeof raw?.name === "string" ? raw.name : "Unnamed item";
    try {
      const item = assertSavableItem(packagedItem({ ...raw, createdAt: typeof raw.createdAt === "string" ? raw.createdAt : now }), now);
      if (item.kind !== "title" && !good.has(item.sha256!)) {
        rejected.push({ name, reason: "Its file is missing from the package." });
        continue;
      }
      items.push(item);
    } catch (err) {
      rejected.push({ name, reason: err instanceof Error ? err.message : "Not a valid item." });
    }
  }
  for (const f of files) {
    const item = items.find((i) => i.sha256 === f.sha256);
    if (item) f.name = item.name;
  }
  return { manifest, items, files: files.filter((f) => items.some((i) => i.sha256 === f.sha256)), rejected };
}

export function packageFileName(name: string): string {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, "-").replace(/^-+|-+$/g, "") || "assets";
  return `${slug}${PACKAGE_EXTENSION}`;
}
