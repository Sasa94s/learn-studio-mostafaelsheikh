/**
 * This device's stage assets: the files imported onto the stage (images, SVGs, videos). Presets
 * carry only an asset id; the bytes go to the local media store (lib/media/localStore.ts: the
 * Mac app's disk or the browser's OPFS), keyed by SHA-256 like the media bin, and an index here
 * maps each asset id to its hash. Files saved by older builds in IndexedDB are moved over the
 * first time they are read. Nothing is uploaded, and a preset opened on another device shows a
 * placeholder for a file it lacks.
 */
import { getMediaStore, mediaIdFor } from "@/lib/media/localStore";

const DB_NAME = "learn-studio-assets";
const STORE = "files";

/** Kept in memory when IndexedDB is not there (tests, private windows that block it). */
const memory = new Map<string, Blob>();
const urls = new Map<string, string>();

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        if (!db) return resolve(undefined);
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("Asset library error"));
        tx.oncomplete = () => db.close();
      })
  );
}

/** Asset id to the SHA-256 of its file in the local media store. */
export const ASSET_INDEX_KEY = "learn-studio.asset-index.v1";

function readIndex(): Record<string, string> {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = JSON.parse(localStorage.getItem(ASSET_INDEX_KEY) ?? "{}");
    return raw && typeof raw === "object" ? (raw as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function indexAsset(id: string, sha256: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(ASSET_INDEX_KEY, JSON.stringify({ ...readIndex(), [id]: sha256 }));
  } catch {
    // Without the index the file is still in memory for this session.
  }
}

/** Stores the file on this device and returns its SHA-256 (undefined if only memory took it). */
export async function putAssetFile(id: string, file: Blob): Promise<string | undefined> {
  memory.set(id, file);
  try {
    const name = typeof File !== "undefined" && file instanceof File && file.name ? file.name : id;
    const record = await getMediaStore().putMedia(file, { name, source: "upload" });
    indexAsset(id, record.sha256);
    return record.sha256;
  } catch {
    // The copy in memory still shows it for this session.
    return undefined;
  }
}

/** The SHA-256 of an asset's file, when this device has stored it. */
export function assetSha256(id: string): string | undefined {
  const sha = readIndex()[id];
  return typeof sha === "string" && /^[0-9a-f]{64}$/.test(sha) ? sha : undefined;
}

export async function getAssetFile(id: string): Promise<Blob | undefined> {
  if (memory.has(id)) return memory.get(id);
  const sha = assetSha256(id);
  try {
    if (sha) {
      const stored = await getMediaStore().getMedia(mediaIdFor(sha));
      if (stored) {
        memory.set(id, stored.blob);
        return stored.blob;
      }
    }
    // An older build kept it in IndexedDB: move it to the media store.
    const legacy = await run<Blob>("readonly", (s) => s.get(id) as IDBRequest<Blob>);
    if (!legacy) return undefined;
    memory.set(id, legacy);
    await putAssetFile(id, legacy);
    return legacy;
  } catch {
    return memory.get(id);
  }
}

/** An object URL for the file, made once and reused. Undefined when this device lacks it. */
export async function assetUrl(id: string): Promise<string | undefined> {
  const cached = urls.get(id);
  if (cached) return cached;
  const blob = await getAssetFile(id);
  if (!blob) return undefined;
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return url;
}
