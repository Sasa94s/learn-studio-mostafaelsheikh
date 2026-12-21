/**
 * This device's asset library: the files imported onto the stage (images, SVGs, videos),
 * kept in IndexedDB so presets only carry a reference. Nothing is uploaded: there is no paid
 * storage, and a preset opened on another device shows a placeholder for a file it lacks.
 */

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

export async function putAssetFile(id: string, file: Blob): Promise<void> {
  memory.set(id, file);
  try {
    await run("readwrite", (s) => s.put(file, id));
  } catch {
    // The copy in memory still shows it for this session.
  }
}

export async function getAssetFile(id: string): Promise<Blob | undefined> {
  if (memory.has(id)) return memory.get(id);
  try {
    const blob = await run<Blob>("readonly", (s) => s.get(id) as IDBRequest<Blob>);
    if (blob) memory.set(id, blob);
    return blob;
  } catch {
    return undefined;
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
