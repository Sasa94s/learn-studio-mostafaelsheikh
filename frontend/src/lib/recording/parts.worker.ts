/**
 * Writes recording files in the browser's private file storage. Every write is flushed, so what
 * was recorded is on the disk even if the page or the browser stops right after.
 */
export type PartsRequest =
  /** Without `position` the bytes go at the end; `whole` makes the file exactly these bytes. */
  | { id: number; op: "write"; name: string; bytes: ArrayBuffer; position?: number; whole?: boolean }
  | { id: number; op: "close"; name: string }
  | { id: number; op: "remove"; name: string }
  | { id: number; op: "list" };

export interface PartsReply {
  id: number;
  error?: string;
  files?: { name: string; bytes: number }[];
}

interface SyncHandle {
  write(data: ArrayBuffer, options: { at: number }): number;
  truncate(size: number): void;
  getSize(): number;
  flush(): void;
  close(): void;
}
interface FileHandle {
  createSyncAccessHandle(): Promise<SyncHandle>;
  getFile(): Promise<File>;
}
interface DirHandle {
  getDirectoryHandle(name: string, o: { create: boolean }): Promise<DirHandle>;
  getFileHandle(name: string, o?: { create: boolean }): Promise<FileHandle>;
  removeEntry(name: string): Promise<void>;
  keys(): AsyncIterableIterator<string>;
}

let dir: Promise<DirHandle> | null = null;
const folder = () => (dir ??= navigator.storage.getDirectory().then((r) => (r as unknown as DirHandle).getDirectoryHandle("recording", { create: true })));
const open = new Map<string, SyncHandle>();

function close(name: string) {
  open.get(name)?.close();
  open.delete(name);
}

async function handle(m: PartsRequest): Promise<Omit<PartsReply, "id">> {
  const d = await folder();
  if (m.op === "write") {
    let f = open.get(m.name);
    if (!f) {
      f = await (await d.getFileHandle(m.name, { create: true })).createSyncAccessHandle();
      open.set(m.name, f);
    }
    const written = f.write(m.bytes, { at: m.position ?? f.getSize() });
    if (written < m.bytes.byteLength) throw new Error("There is no room left on this device.");
    if (m.whole) f.truncate(m.bytes.byteLength);
    f.flush();
  } else if (m.op === "close") close(m.name);
  else if (m.op === "remove") {
    close(m.name);
    await d.removeEntry(m.name).catch(() => undefined);
  } else {
    const files: { name: string; bytes: number }[] = [];
    for await (const name of d.keys()) files.push({ name, bytes: open.get(name)?.getSize() ?? (await (await d.getFileHandle(name)).getFile()).size });
    return { files };
  }
  return {};
}

// One at a time, in the order they came.
let queue: Promise<unknown> = Promise.resolve();
self.onmessage = (e: MessageEvent<PartsRequest>) => {
  const m = e.data;
  queue = queue
    .then(() => handle(m))
    .then(
      (r) => self.postMessage({ id: m.id, ...r }),
      (err) => self.postMessage({ id: m.id, error: err instanceof Error ? err.message : String(err) })
    );
};
