/**
 * The device's project library (IndexedDB). Nothing here is uploaded: a project moves to another
 * device as a .lstudio file. Each record belongs to a scope (the signed-in user, or "demo"), so
 * people who share a browser do not see each other's projects.
 */
import type { ProjectSessionRecord, StudioProject } from "@/types/project";
import { isStoredProject, sortRecent } from "./project";

const DB_NAME = "learn-studio-projects";
const PROJECTS = "projects";
const SESSIONS = "sessions";

type StoredProject = StudioProject & { scope: string };

export interface ProjectStore {
  list(): Promise<StudioProject[]>;
  save(project: StudioProject): Promise<void>;
  remove(id: string): Promise<void>;
  /** What was open last time, or null when the app was never used here. */
  loadSession(): Promise<ProjectSessionRecord | null>;
  saveSession(session: ProjectSessionRecord): Promise<void>;
  /** Deletes this scope's projects and session (the demo reset). */
  clear(): Promise<void>;
}

function strip(stored: StoredProject): StudioProject {
  const project: Partial<StoredProject> = { ...stored };
  delete project.scope;
  return project as StudioProject;
}

/** Reads a stored session, also one from before tabs (`{ project, dirty }`). Damaged projects are dropped. */
export function parseSession(raw: unknown): ProjectSessionRecord | null {
  const s = raw as { tabs?: unknown; activeId?: unknown; project?: unknown; dirty?: unknown } | null | undefined;
  if (!s || typeof s !== "object") return null;
  if (!Array.isArray(s.tabs)) {
    if (s.project === null) return { tabs: [], activeId: null };
    return isStoredProject(s.project) ? { tabs: [{ project: s.project, dirty: s.dirty === true }], activeId: s.project.id } : null;
  }
  const seen = new Set<string>();
  const tabs: ProjectSessionRecord["tabs"] = [];
  for (const t of s.tabs as { project?: unknown; dirty?: unknown }[]) {
    if (!isStoredProject(t?.project) || seen.has(t.project.id)) continue;
    seen.add(t.project.id);
    tabs.push({ project: t.project, dirty: t.dirty === true });
  }
  if (s.tabs.length && !tabs.length) return null;
  const activeId = s.activeId === null ? null : seen.has(s.activeId as string) ? (s.activeId as string) : tabs[0]?.project.id ?? null;
  return { tabs, activeId };
}

/** For tests, and for a window where IndexedDB is blocked: projects last until it closes. */
export function memoryProjectStore(): ProjectStore {
  const projects = new Map<string, StudioProject>();
  let session: ProjectSessionRecord | null = null;
  return {
    list: async () => sortRecent([...projects.values()]),
    save: async (p) => void projects.set(p.id, structuredClone(p)),
    remove: async (id) => void projects.delete(id),
    loadSession: async () => session,
    saveSession: async (s) => void (session = structuredClone(s)),
    clear: async () => {
      projects.clear();
      session = null;
    },
  };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(PROJECTS, { keyPath: "id" });
      req.result.createObjectStore(SESSIONS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("The project library could not be opened."));
  });
}

/** Opens the library, or a memory one (`persistent: false`) when this browser blocks IndexedDB. */
export async function openProjectStore(scope: string): Promise<{ store: ProjectStore; persistent: boolean }> {
  if (typeof indexedDB === "undefined") return { store: memoryProjectStore(), persistent: false };
  let db: IDBDatabase;
  try {
    db = await openDb();
  } catch {
    return { store: memoryProjectStore(), persistent: false };
  }
  const run = <T,>(name: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void) =>
    new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(name, mode);
      const req = fn(tx.objectStore(name));
      // Wait for the whole transaction, so "saved" means it is on disk.
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("The project library refused the change."));
    });
  const mine = async () =>
    ((await run<StoredProject[]>(PROJECTS, "readonly", (s) => s.getAll() as IDBRequest<StoredProject[]>)) ?? []).filter(
      (p) => p.scope === scope && isStoredProject(p)
    );
  const store: ProjectStore = {
    list: async () => sortRecent((await mine()).map(strip)),
    save: async (p) => void (await run(PROJECTS, "readwrite", (s) => s.put({ ...p, scope }))),
    remove: async (id) => void (await run(PROJECTS, "readwrite", (s) => s.delete(id))),
    loadSession: async () => parseSession(await run(SESSIONS, "readonly", (s) => s.get(scope))),
    saveSession: async (v) => void (await run(SESSIONS, "readwrite", (s) => s.put(v, scope))),
    clear: async () => {
      const ids = (await mine()).map((p) => p.id);
      await run(PROJECTS, "readwrite", (s) => ids.forEach((id) => s.delete(id)));
      await run(SESSIONS, "readwrite", (s) => s.delete(scope));
    },
  };
  return { store, persistent: true };
}
