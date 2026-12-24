/**
 * Reference voice clips: short recordings the owner adds next to a private avatar, to listen to and
 * note how the lines are delivered. They hold other people's voices, so they stay on this device in
 * a database of their own. The media bin, the voice library, the voice engine and voice training
 * never read it, and none of them may: a clip is for listening only. See docs/Private-Avatars.md.
 */
import { isPrivateAvatarId } from "./privateId";

const DB_NAME = "learn-studio-reference-clips";
const STORE = "clips";

export const MAX_CLIP_SECONDS = 120;
export const MAX_CLIP_BYTES = 50 * 1024 * 1024;
export const MAX_NOTES = 2000;

export interface ReferenceClip {
  id: string;
  /** The private avatar it belongs to. */
  avatarId: string;
  name: string;
  /** What to notice: pace, pauses, energy, where the voice rises. */
  notes: string;
  /** Null when the file does not say how long it is. */
  seconds: number | null;
  addedAt: string;
  blob: Blob;
}

export interface ReferenceClipStore {
  list(): Promise<ReferenceClip[]>;
  put(clip: ReferenceClip): Promise<void>;
  remove(ids: string[]): Promise<void>;
}

/** Problems that stop a clip from being kept. */
export function validateClip(c: ReferenceClip): string[] {
  const problems: string[] = [];
  if (!isPrivateAvatarId(c.avatarId)) problems.push("A reference clip belongs to a private avatar.");
  if (!/^(audio|video)\//.test(c.blob.type)) problems.push("Choose an audio or video file.");
  if (!c.blob.size) problems.push("The file is empty.");
  if (c.blob.size > MAX_CLIP_BYTES) problems.push(`The file is larger than ${MAX_CLIP_BYTES / 1024 / 1024} MB. Cut a shorter clip.`);
  if (c.seconds !== null && c.seconds > MAX_CLIP_SECONDS) problems.push(`The clip is longer than ${MAX_CLIP_SECONDS / 60} minutes. Cut a shorter one.`);
  if (!c.name.trim()) problems.push("Give the clip a name.");
  if (c.notes.length > MAX_NOTES) problems.push(`Keep the notes under ${MAX_NOTES} characters.`);
  return problems;
}

export function newClip(avatarId: string, file: File, seconds: number | null, now = new Date().toISOString()): ReferenceClip {
  return { id: crypto.randomUUID(), avatarId, name: file.name.replace(/\.[^.]+$/, "") || "Clip", notes: "", seconds, addedAt: now, blob: file };
}

export async function saveClip(store: ReferenceClipStore, clip: ReferenceClip): Promise<void> {
  const problems = validateClip(clip);
  if (problems.length) throw new Error(problems.join(" "));
  await store.put(clip);
}

/** One avatar's clips, in the order they were added. */
export async function clipsOf(store: ReferenceClipStore, avatarId: string): Promise<ReferenceClip[]> {
  return (await store.list()).filter((c) => c.avatarId === avatarId).sort((a, b) => a.addedAt.localeCompare(b.addedAt));
}

export async function deleteClipsOf(store: ReferenceClipStore, avatarId: string): Promise<void> {
  const ids = (await clipsOf(store, avatarId)).map((c) => c.id);
  if (ids.length) await store.remove(ids);
}

/** For tests, where there is no IndexedDB. */
export function memoryClipStore(): ReferenceClipStore {
  const all = new Map<string, ReferenceClip>();
  return {
    list: async () => [...all.values()],
    put: async (c) => void all.set(c.id, { ...c }),
    remove: async (ids) => ids.forEach((id) => all.delete(id)),
  };
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("The reference clips on this device could not be opened."));
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("The reference clips on this device could not be changed."));
    });
  } finally {
    db.close();
  }
}

export function deviceClipStore(): ReferenceClipStore {
  return {
    list: async () => (await run<ReferenceClip[]>("readonly", (s) => s.getAll() as IDBRequest<ReferenceClip[]>)) ?? [],
    put: async (c) => void (await run("readwrite", (s) => void s.put(c))),
    remove: async (ids) => void (await run("readwrite", (s) => ids.forEach((id) => s.delete(id)))),
  };
}
