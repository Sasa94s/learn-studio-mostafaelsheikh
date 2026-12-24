/**
 * Private avatars on this device (IndexedDB), for the Mac app and demo mode. They are kept apart
 * from the shared avatars in localStorage, which is also too small for an archive of pictures.
 */
import type { AvatarProfile } from "@/types/avatar";

const DB_NAME = "learn-studio-private-avatars";
const STORE = "avatars";

export interface PrivateAvatarStore {
  list(): Promise<AvatarProfile[]>;
  /** Writes all of them or none. */
  put(avatars: AvatarProfile[]): Promise<void>;
  remove(id: string): Promise<void>;
}

/** For tests, where there is no IndexedDB. */
export function memoryPrivateAvatarStore(): PrivateAvatarStore {
  const all = new Map<string, AvatarProfile>();
  return {
    list: async () => [...all.values()].map((a) => structuredClone(a)),
    put: async (avatars) => avatars.forEach((a) => all.set(a.id, structuredClone(a))),
    remove: async (id) => void all.delete(id),
  };
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("The private avatars on this device could not be opened."));
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      // Wait for the whole transaction, so "saved" means it is on disk.
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("The private avatars on this device could not be changed."));
    });
  } finally {
    db.close();
  }
}

export function devicePrivateAvatarStore(): PrivateAvatarStore {
  if (typeof indexedDB === "undefined") return memoryPrivateAvatarStore();
  return {
    list: async () => (await run<AvatarProfile[]>("readonly", (s) => s.getAll() as IDBRequest<AvatarProfile[]>)) ?? [],
    put: async (avatars) => void (await run("readwrite", (s) => avatars.forEach((a) => s.put(a)))),
    remove: async (id) => void (await run("readwrite", (s) => s.delete(id))),
  };
}
