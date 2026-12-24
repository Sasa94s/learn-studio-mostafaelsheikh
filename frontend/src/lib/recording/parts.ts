/**
 * Files that are still being written: a take's sources while it records. Each piece reaches the
 * disk as it comes, so a long take does not fill the memory and a crash costs a second or two, not the take.
 * In the browser a worker writes to the private file storage (only a worker can append there and
 * know the bytes are on the disk); in the Mac app the main process writes to `Media/Recording/`.
 */
import { getDesktopBridge, type DesktopPartsBridge } from "@/lib/desktop";
import { getMediaStore } from "@/lib/media/localStore";
import type { PartsReply, PartsRequest } from "./parts.worker";

export interface PartFile {
  name: string;
  bytes: number;
}

export interface PartStore {
  /** False when the pieces are only in memory (no file storage), so nothing survives a crash. */
  durable: boolean;
  append(name: string, data: Blob): Promise<void>;
  writeAt(name: string, position: number, data: Uint8Array<ArrayBuffer>): Promise<void>;
  /** Writes a small file whole. */
  put(name: string, text: string): Promise<void>;
  /** The file so far. In the browser and the Mac app its bytes stay on the disk. */
  read(name: string, mime: string): Promise<Blob | null>;
  remove(name: string): Promise<void>;
  list(): Promise<PartFile[]>;
  /** Bytes this device can still take, or null when it does not say. */
  free(): Promise<number | null>;
}

export function memoryParts(): PartStore {
  const files = new Map<string, Blob>();
  return {
    durable: false,
    async append(name, data) {
      files.set(name, new Blob([files.get(name) ?? "", data]));
    },
    async writeAt(name, position, data) {
      const old = files.get(name) ?? new Blob();
      const gap = position > old.size ? [new Uint8Array(position - old.size)] : [];
      files.set(name, new Blob([old.slice(0, position), ...gap, data, old.slice(position + data.length)]));
    },
    async put(name, text) {
      files.set(name, new Blob([text]));
    },
    async read(name, mime) {
      const f = files.get(name);
      return f ? new Blob([f], { type: mime }) : null;
    },
    async remove(name) {
      files.delete(name);
    },
    async list() {
      return [...files].map(([name, f]) => ({ name, bytes: f.size }));
    },
    async free() {
      return null;
    },
  };
}

const FOLDER = "recording";

type Asked = PartsRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

function opfsParts(): PartStore {
  let worker: Worker | null = null;
  let next = 1;
  const waiting = new Map<number, { resolve: (r: PartsReply) => void; reject: (e: Error) => void }>();
  const ask = (body: Asked, transfer: Transferable[] = []): Promise<PartsReply> => {
    if (!worker) {
      worker = new Worker(new URL("./parts.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<PartsReply>) => {
        const w = waiting.get(e.data.id);
        waiting.delete(e.data.id);
        if (e.data.error) w?.reject(new Error(e.data.error));
        else w?.resolve(e.data);
      };
      worker.onerror = (e) => {
        for (const w of waiting.values()) w.reject(new Error(e.message || "The recording could not be written."));
        waiting.clear();
        worker?.terminate();
        worker = null;
      };
    }
    const id = next++;
    return new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      worker!.postMessage({ ...body, id }, transfer);
    });
  };
  return {
    durable: true,
    async append(name, data) {
      const bytes = await data.arrayBuffer();
      await ask({ op: "write", name, bytes }, [bytes]);
    },
    async writeAt(name, position, data) {
      const bytes = data.slice().buffer;
      await ask({ op: "write", name, bytes, position }, [bytes]);
    },
    async put(name, text) {
      const bytes = new TextEncoder().encode(text).buffer;
      await ask({ op: "write", name, bytes, position: 0, whole: true }, [bytes]);
    },
    async read(name, mime) {
      await ask({ op: "close", name });
      try {
        const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(FOLDER);
        const file = await (await dir.getFileHandle(name)).getFile();
        return file.slice(0, file.size, mime);
      } catch {
        return null;
      }
    },
    async remove(name) {
      await ask({ op: "remove", name });
    },
    async list() {
      return (await ask({ op: "list" })).files ?? [];
    },
    async free() {
      const { quota, usage } = (await navigator.storage.estimate?.()) ?? {};
      return quota === undefined ? null : Math.max(0, quota - (usage ?? 0));
    },
  };
}

/** Read from the Mac app in pieces of this size, so the page never holds a whole long file. */
export const READ_PIECE = 16 * 1024 * 1024;

function desktopParts(bridge: DesktopPartsBridge): PartStore {
  return {
    durable: true,
    async append(name, data) {
      await bridge.write(name, null, await data.arrayBuffer());
    },
    async writeAt(name, position, data) {
      await bridge.write(name, position, data.slice().buffer);
    },
    put: (name, text) => bridge.put(name, text),
    async read(name, mime) {
      const size = (await bridge.list()).find((f) => f.name === name)?.bytes;
      if (size === undefined) return null;
      const pieces: Blob[] = [];
      for (let at = 0; at < size; at += READ_PIECE) pieces.push(new Blob([await bridge.read(name, at, Math.min(size, at + READ_PIECE))]));
      return new Blob(pieces, { type: mime });
    },
    remove: (name) => bridge.remove(name),
    list: () => bridge.list(),
    free: () => bridge.free(),
  };
}

let shared: PartStore | null = null;

/** Where takes are written while they record on this device. */
export function getPartStore(): PartStore {
  if (shared) return shared;
  const bridge = getDesktopBridge();
  if (bridge?.media) shared = bridge.media.parts ? desktopParts(bridge.media.parts) : memoryParts();
  else shared = getMediaStore().kind === "opfs" && typeof Worker !== "undefined" ? opfsParts() : memoryParts();
  return shared;
}
