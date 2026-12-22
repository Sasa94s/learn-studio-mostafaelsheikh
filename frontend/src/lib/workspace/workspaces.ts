/**
 * Workspaces: saved arrangements of the panels for one kind of work, as in Premiere Pro
 * (Editing, Color, Audio, Captions), After Effects, Photoshop (Essentials, Photography) and
 * DaVinci Resolve's pages. Switching keeps each workspace's own changes, like Premiere does;
 * "Reset to saved layout" brings back its saved arrangement. The owner can save the current
 * arrangement as a new workspace. Everything stays in this browser's localStorage.
 */

import { type PanelId, type WorkspaceLayout, arrangedLayout, DEFAULT_ARRANGEMENT, parseLayout, serializeLayout } from "./panels";

export interface WorkspacePreset {
  id: string;
  title: string;
  hint: string;
  build: () => WorkspaceLayout;
}

const P = (...ids: PanelId[]) => ids;

/** Built-in workspaces, in menu order; Alt+Shift+1..6 switches to them. */
export const WORKSPACE_PRESETS: WorkspacePreset[] = [
  {
    id: "edit",
    title: "Edit",
    hint: "Media and layers on the left, the inspector on the right, the timeline below",
    build: () => arrangedLayout(DEFAULT_ARRANGEMENT),
  },
  {
    id: "design",
    title: "Design",
    hint: "Stage layout: layers, parameters, type, animation and effects; timeline folded",
    build: () =>
      arrangedLayout({
        left: [P("layers"), P("preset", "avatars")],
        right: [P("parameters"), P("typography", "animation", "effects", "motion")],
        timeline: "collapsed",
      }),
  },
  {
    id: "record",
    title: "Record",
    hint: "Recording and cursor effects, with the media bin and the timeline",
    build: () =>
      arrangedLayout({
        left: [P("media")],
        right: [P("recording"), P("cursor", "mocap")],
        leftWidth: 360,
      }),
  },
  {
    id: "audio",
    title: "Audio",
    hint: "Audio tracks, voices and captions next to a taller timeline",
    build: () =>
      arrangedLayout({
        left: [P("media")],
        right: [P("audio", "voices"), P("captions")],
        rightWidth: 420,
        timelineHeight: 360,
      }),
  },
  {
    id: "review",
    title: "Review",
    hint: "Comments, captions and interactions; versions to compare",
    build: () =>
      arrangedLayout({
        left: [P("layers", "versions")],
        right: [P("review", "interactions"), P("captions")],
      }),
  },
  {
    id: "export",
    title: "Export",
    hint: "Video export, the kit and cloud copies",
    build: () =>
      arrangedLayout({
        left: [P("preset")],
        right: [P("export"), P("cloud")],
        timeline: "collapsed",
      }),
  },
];

export const DEFAULT_WORKSPACE = "edit";

export interface CustomWorkspace {
  id: string;
  name: string;
  /** Its saved arrangement, for Reset to saved layout. */
  saved: WorkspaceLayout;
}

export interface WorkspaceStore {
  active: string;
  /** Each workspace's arrangement as last left, so switching back finds it unchanged. */
  layouts: Record<string, WorkspaceLayout>;
  custom: CustomWorkspace[];
}

export const WORKSPACES_STORAGE_KEY = "learn-studio.workspaces.v1";

export function emptyStore(): WorkspaceStore {
  return { active: DEFAULT_WORKSPACE, layouts: {}, custom: [] };
}

export function workspaceExists(store: WorkspaceStore, id: string): boolean {
  return WORKSPACE_PRESETS.some((w) => w.id === id) || store.custom.some((w) => w.id === id);
}

export function workspaceTitle(store: WorkspaceStore, id: string): string {
  return WORKSPACE_PRESETS.find((w) => w.id === id)?.title ?? store.custom.find((w) => w.id === id)?.name ?? "Workspace";
}

/** The arrangement a workspace was saved with. */
export function savedLayout(store: WorkspaceStore, id: string): WorkspaceLayout {
  const preset = WORKSPACE_PRESETS.find((w) => w.id === id);
  if (preset) return preset.build();
  const custom = store.custom.find((w) => w.id === id);
  return custom ? structuredClone(custom.saved) : arrangedLayout(DEFAULT_ARRANGEMENT);
}

/**
 * Switches workspace: the current arrangement is kept for the workspace being left, and the
 * one switched to opens as it was last left (or as saved, the first time).
 */
export function switchWorkspace(store: WorkspaceStore, current: WorkspaceLayout, id: string): { store: WorkspaceStore; layout: WorkspaceLayout } {
  if (!workspaceExists(store, id)) return { store, layout: current };
  const layouts = { ...store.layouts, [store.active]: current };
  const layout = layouts[id] ? structuredClone(layouts[id]) : savedLayout(store, id);
  return { store: { ...store, active: id, layouts }, layout };
}

/** Puts the active workspace back to its saved arrangement. */
export function resetWorkspace(store: WorkspaceStore): { store: WorkspaceStore; layout: WorkspaceLayout } {
  const layouts = { ...store.layouts };
  delete layouts[store.active];
  return { store: { ...store, layouts }, layout: savedLayout(store, store.active) };
}

export function cleanWorkspaceName(name: string): string {
  return name.replace(/[^\p{L}\p{N} _-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 40);
}

/** Saves the current arrangement as a new workspace and makes it active. */
export function saveAsWorkspace(store: WorkspaceStore, current: WorkspaceLayout, name: string): WorkspaceStore {
  const clean = cleanWorkspaceName(name) || "My workspace";
  const base = clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workspace";
  let id = `custom-${base}`.slice(0, 50);
  for (let n = 2; workspaceExists(store, id); n += 1) id = `custom-${base}-${n}`.slice(0, 60);
  const saved = structuredClone({ ...current, hideAll: false });
  return {
    active: id,
    layouts: { ...store.layouts, [store.active]: current, [id]: saved },
    custom: [...store.custom, { id, name: clean, saved }],
  };
}

/** Overwrites the active custom workspace's saved arrangement with the current one. */
export function updateSavedWorkspace(store: WorkspaceStore, current: WorkspaceLayout): WorkspaceStore {
  if (!store.custom.some((w) => w.id === store.active)) return store;
  const saved = structuredClone({ ...current, hideAll: false });
  return { ...store, custom: store.custom.map((w) => (w.id === store.active ? { ...w, saved } : w)) };
}

/** Deletes a custom workspace; deleting the active one goes back to Edit. */
export function deleteWorkspace(store: WorkspaceStore, id: string): { store: WorkspaceStore; switchTo: string | null } {
  if (!store.custom.some((w) => w.id === id)) return { store, switchTo: null };
  const layouts = { ...store.layouts };
  delete layouts[id];
  const next = { ...store, layouts, custom: store.custom.filter((w) => w.id !== id) };
  if (store.active !== id) return { store: next, switchTo: null };
  return { store: { ...next, active: DEFAULT_WORKSPACE }, switchTo: DEFAULT_WORKSPACE };
}

export function serializeStore(store: WorkspaceStore): string {
  return JSON.stringify({
    active: store.active,
    layouts: Object.fromEntries(Object.entries(store.layouts).map(([id, l]) => [id, serializeLayout(l)])),
    custom: store.custom.map((w) => ({ id: w.id, name: w.name, saved: serializeLayout(w.saved) })),
  });
}

/** Reads the stored workspaces; anything malformed is dropped. */
export function parseStore(raw: string | null): WorkspaceStore {
  const base = emptyStore();
  if (!raw) return base;
  let d: { active?: unknown; layouts?: unknown; custom?: unknown };
  try {
    d = JSON.parse(raw);
  } catch {
    return base;
  }
  if (!d || typeof d !== "object") return base;
  const custom: CustomWorkspace[] = [];
  if (Array.isArray(d.custom)) {
    for (const w of d.custom as { id?: unknown; name?: unknown; saved?: unknown }[]) {
      if (!w || typeof w.id !== "string" || !/^custom-[a-z0-9-]{1,60}$/.test(w.id) || typeof w.saved !== "string") continue;
      if (custom.some((c) => c.id === w.id)) continue;
      custom.push({ id: w.id, name: cleanWorkspaceName(String(w.name ?? "")) || "My workspace", saved: parseLayout(w.saved) });
    }
  }
  const store: WorkspaceStore = { active: DEFAULT_WORKSPACE, layouts: {}, custom };
  if (d.layouts && typeof d.layouts === "object") {
    for (const [id, l] of Object.entries(d.layouts as Record<string, unknown>)) {
      if (typeof l === "string" && workspaceExists(store, id)) store.layouts[id] = parseLayout(l);
    }
  }
  if (typeof d.active === "string" && workspaceExists(store, d.active)) store.active = d.active;
  return store;
}
