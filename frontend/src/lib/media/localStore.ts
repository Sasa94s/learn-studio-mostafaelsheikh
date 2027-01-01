/**
 * The local media store: recordings, uploads and other large files stay on the user's own device
 * (decision 2026-12-21, see docs/Recording.md). In the browser they go to the Origin Private File
 * System (OPFS); in the Mac app the desktop bridge writes them to the app's data folder. Only the
 * metadata below, never the bytes, is meant for Firestore.
 *
 * Files are named by their SHA-256, so the same bytes are stored once: putMedia of a file that is
 * already there returns the existing record. Each file has a JSON sidecar with its record.
 */

import { getDesktopBridge, type DesktopMediaBridge } from "@/lib/desktop";
import { loadReaction } from "@/lib/reactions/library";
import { loadWalkSound } from "@/lib/walk/sounds";
import { Sha256 } from "./sha256";

export type MediaSource = "recording" | "upload" | "step-capture" | "ai-image" | "ai-voice";

export const MEDIA_SOURCES: MediaSource[] = ["recording", "upload", "step-capture", "ai-image", "ai-voice"];

export interface MediaRecord {
  /** Stable id, made from the hash: `med_` + the first 24 hex digits of the SHA-256. */
  id: string;
  sha256: string;
  bytes: number;
  mime: string;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  /** ISO time the file was first stored. */
  createdAt: string;
  /** The original file name, or a made-up one for a recording. */
  name: string;
  source: MediaSource;
}

export interface MediaMeta {
  name: string;
  source: MediaSource;
  /** Defaults to the blob's type. */
  mime?: string;
  durationMs?: number | null;
  width?: number | null;
  height?: number | null;
}

export interface StoredMedia {
  record: MediaRecord;
  blob: Blob;
}

export interface MediaStore {
  /** Where the bytes live: the browser's OPFS, the Mac app's disk, or memory (tests, fallback). */
  kind: "opfs" | "desktop" | "memory";
  putMedia(blob: Blob, meta: MediaMeta): Promise<MediaRecord>;
  getMedia(id: string): Promise<StoredMedia | null>;
  listMedia(): Promise<MediaRecord[]>;
  deleteMedia(id: string): Promise<boolean>;
}

/** Byte-level file access that a store is built on. Names are always `<sha256>.<ext>`. */
export interface FileBackend {
  kind: MediaStore["kind"];
  write(name: string, data: Blob): Promise<void>;
  read(name: string): Promise<Blob | null>;
  remove(name: string): Promise<void>;
  list(): Promise<string[]>;
}

const EXTENSIONS: Record<string, string> = {
  "video/webm": "webm",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "audio/webm": "weba",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/json": "json",
  // Social posts: documents and subtitles.
  "application/pdf": "pdf",
  "text/vtt": "vtt",
};

/** File extensions the store (and the Mac app's file handler) accepts. */
export const MEDIA_EXTENSIONS = [...new Set(Object.values(EXTENSIONS)), "bin"];

/** The extension for a MIME type, ignoring codec parameters (`video/webm;codecs=vp9`). */
export function extensionFor(mime: string): string {
  return EXTENSIONS[mime.split(";")[0].trim().toLowerCase()] ?? "bin";
}

export const MEDIA_FILE_PATTERN = /^[0-9a-f]{64}\.[a-z0-9]{2,5}$/;

export function mediaIdFor(sha256: string): string {
  return `med_${sha256.slice(0, 24)}`;
}

/** Files above this are hashed, written and read in pieces instead of being held in memory. */
export const BIG_FILE = 64 * 1024 * 1024;
const PIECE = 16 * 1024 * 1024;

export async function sha256Hex(data: Blob | ArrayBuffer, bigFile = BIG_FILE): Promise<string> {
  if (data instanceof Blob && data.size > bigFile) {
    const hash = new Sha256();
    for (let at = 0; at < data.size; at += PIECE) hash.update(new Uint8Array(await data.slice(at, at + PIECE).arrayBuffer()));
    return hash.hex();
  }
  const buf = data instanceof ArrayBuffer ? data : await data.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sidecarName(sha: string): string {
  return `${sha}.meta.json`;
}

const SIDECAR = /^([0-9a-f]{64})\.meta\.json$/;

function nullableNumber(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
}

/** Validates a sidecar's record; anything malformed is dropped rather than trusted. */
export function parseMediaRecord(raw: unknown): MediaRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(r.sha256)) return null;
  if (typeof r.bytes !== "number" || !Number.isFinite(r.bytes) || r.bytes < 0) return null;
  if (typeof r.mime !== "string" || typeof r.name !== "string" || typeof r.createdAt !== "string") return null;
  if (!MEDIA_SOURCES.includes(r.source as MediaSource)) return null;
  return {
    id: mediaIdFor(r.sha256),
    sha256: r.sha256,
    bytes: r.bytes,
    mime: r.mime,
    durationMs: nullableNumber(r.durationMs),
    width: nullableNumber(r.width),
    height: nullableNumber(r.height),
    createdAt: r.createdAt,
    name: r.name,
    source: r.source as MediaSource,
  };
}

export function createMediaStore(backend: FileBackend, now: () => Date = () => new Date()): MediaStore {
  async function readRecord(sha: string): Promise<MediaRecord | null> {
    const blob = await backend.read(sidecarName(sha));
    if (!blob) return null;
    try {
      return parseMediaRecord(JSON.parse(await blob.text()));
    } catch {
      return null;
    }
  }

  async function shaForId(id: string): Promise<string | null> {
    if (!/^med_[0-9a-f]{24}$/.test(id)) return null;
    const prefix = id.slice(4);
    const names = await backend.list();
    for (const name of names) {
      const m = SIDECAR.exec(name);
      if (m && m[1].startsWith(prefix)) return m[1];
    }
    return null;
  }

  return {
    kind: backend.kind,
    async putMedia(blob, meta) {
      if (!MEDIA_SOURCES.includes(meta.source)) throw new Error(`Unknown media source: ${String(meta.source)}`);
      const sha = await sha256Hex(blob);
      const existing = await readRecord(sha);
      if (existing) return existing;
      const mime = (meta.mime || blob.type || "application/octet-stream").split(";")[0].trim();
      const record: MediaRecord = {
        id: mediaIdFor(sha),
        sha256: sha,
        bytes: blob.size,
        mime,
        durationMs: nullableNumber(meta.durationMs),
        width: nullableNumber(meta.width),
        height: nullableNumber(meta.height),
        createdAt: now().toISOString(),
        name: meta.name.trim() || `media.${extensionFor(mime)}`,
        source: meta.source,
      };
      await backend.write(`${sha}.${extensionFor(mime)}`, blob);
      // The sidecar goes last: a file without one is an unfinished write and is not listed.
      await backend.write(sidecarName(sha), new Blob([JSON.stringify(record)], { type: "application/json" }));
      return record;
    },
    async getMedia(id) {
      const sha = await shaForId(id);
      if (!sha) return null;
      const record = await readRecord(sha);
      if (!record) return null;
      const blob = await backend.read(`${sha}.${extensionFor(record.mime)}`);
      return blob ? { record, blob: blob.type ? blob : new Blob([blob], { type: record.mime }) } : null;
    },
    async listMedia() {
      const names = await backend.list();
      const records: MediaRecord[] = [];
      for (const name of names) {
        const m = SIDECAR.exec(name);
        if (!m) continue;
        const record = await readRecord(m[1]);
        if (record) records.push(record);
      }
      return records.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    },
    async deleteMedia(id) {
      const sha = await shaForId(id);
      if (!sha) return false;
      const record = await readRecord(sha);
      await backend.remove(sidecarName(sha));
      if (record) await backend.remove(`${sha}.${extensionFor(record.mime)}`);
      return true;
    },
  };
}

/** Keeps files in memory. For tests, and for browsers without OPFS (nothing survives a reload). */
export function memoryBackend(): FileBackend {
  const files = new Map<string, Blob>();
  return {
    kind: "memory",
    async write(name, data) {
      files.set(name, data);
    },
    async read(name) {
      return files.get(name) ?? null;
    },
    async remove(name) {
      files.delete(name);
    },
    async list() {
      return [...files.keys()];
    },
  };
}

interface OpfsWritable {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
}
interface OpfsFileHandle {
  getFile(): Promise<File>;
  createWritable?(): Promise<OpfsWritable>;
}
interface OpfsDirHandle {
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<OpfsDirHandle>;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<OpfsFileHandle>;
  removeEntry(name: string): Promise<void>;
  keys(): AsyncIterableIterator<string>;
}

/** The browser's Origin Private File System, folder `media/`. */
export function opfsBackend(root: () => Promise<unknown>): FileBackend {
  let dir: Promise<OpfsDirHandle> | null = null;
  const media = () => (dir ??= root().then((r) => (r as OpfsDirHandle).getDirectoryHandle("media", { create: true })));
  return {
    kind: "opfs",
    async write(name, data) {
      const handle = await (await media()).getFileHandle(name, { create: true });
      if (!handle.createWritable) throw new Error("This browser cannot write files to its private storage. Use the Mac app or a current Chrome, Edge or Safari.");
      const w = await handle.createWritable();
      await w.write(data);
      await w.close();
    },
    async read(name) {
      try {
        return await (await (await media()).getFileHandle(name)).getFile();
      } catch {
        return null;
      }
    },
    async remove(name) {
      try {
        await (await media()).removeEntry(name);
      } catch {
        // Already gone.
      }
    },
    async list() {
      const names: string[] = [];
      for await (const name of (await media()).keys()) names.push(name);
      return names;
    },
  };
}

/** The Mac app's data folder (`Media/` under the app's userData), through the desktop bridge. */
export function desktopBackend(bridge: DesktopMediaBridge): FileBackend {
  return {
    kind: "desktop",
    async write(name, data) {
      if (!bridge.parts || data.size <= BIG_FILE) return bridge.write(name, await data.arrayBuffer());
      const part = `${name.slice(0, 64)}.part`;
      await bridge.parts.remove(part);
      for (let at = 0; at < data.size; at += PIECE) await bridge.parts.write(part, at, await data.slice(at, at + PIECE).arrayBuffer());
      await bridge.parts.keep(part, name);
    },
    async read(name) {
      const size = bridge.parts ? await bridge.parts.mediaSize(name) : null;
      if (bridge.parts && size !== null && size > BIG_FILE) {
        const pieces: Blob[] = [];
        for (let at = 0; at < size; at += PIECE) pieces.push(new Blob([await bridge.parts.readMedia(name, at, Math.min(size, at + PIECE))]));
        return new Blob(pieces);
      }
      const buf = await bridge.read(name);
      return buf ? new Blob([buf]) : null;
    },
    async remove(name) {
      await bridge.remove(name);
    },
    async list() {
      return bridge.list();
    },
  };
}

/**
 * Also finds the sounds that come with the studio (lib/reactions, lib/walk/sounds.ts), which are in no store:
 * a project that uses one plays on any device.
 */
export function withReactions(store: MediaStore): MediaStore {
  return {
    ...store,
    async getMedia(id) {
      const own = await store.getMedia(id);
      if (own) return own;
      const got = (await loadReaction(id)) ?? (await loadWalkSound(id));
      if (!got) return null;
      const { sound, blob } = got;
      return { blob, record: { id, sha256: sound.sha256, bytes: blob.size, mime: blob.type, durationMs: sound.durationMs, width: null, height: null, createdAt: "2026-12-24T00:00:00.000Z", name: sound.file, source: "upload" } };
    },
  };
}

let shared: MediaStore | null = null;

/** The store for this device: the Mac app's disk, else OPFS, else memory. */
export function getMediaStore(): MediaStore {
  if (shared) return shared;
  const media = getDesktopBridge()?.media;
  if (media) {
    shared = withReactions(createMediaStore(desktopBackend(media)));
  } else if (typeof navigator !== "undefined" && navigator.storage && typeof navigator.storage.getDirectory === "function") {
    // Ask the browser not to evict recordings when the disk is low; it may say no.
    void navigator.storage.persist?.().catch(() => false);
    shared = withReactions(createMediaStore(opfsBackend(() => navigator.storage.getDirectory())));
  } else {
    shared = withReactions(createMediaStore(memoryBackend()));
  }
  return shared;
}

/** Only for tests. */
export function resetMediaStoreForTests(): void {
  shared = null;
}
