/** The projects open side by side in tabs: pure functions on their list and on which one is shown. */
import type { ProjectSessionRecord, ProjectTab, StudioProject } from "@/types/project";

export interface TabsState {
  tabs: ProjectTab[];
  /** The tab on the canvas; null shows the start screen, with the tabs still open. */
  activeId: string | null;
}

export const NO_TABS: TabsState = { tabs: [], activeId: null };

export function activeTab(s: TabsState): ProjectTab | null {
  return s.tabs.find((t) => t.project.id === s.activeId) ?? null;
}

/** Shows a project: its own tab when it is already open, else a new one next to the current tab. */
export function openTab(s: TabsState, project: StudioProject): TabsState {
  if (s.tabs.some((t) => t.project.id === project.id)) return { ...s, activeId: project.id };
  const at = s.tabs.findIndex((t) => t.project.id === s.activeId);
  const tabs = [...s.tabs];
  tabs.splice(at < 0 ? tabs.length : at + 1, 0, { project, dirty: false, revision: 0 });
  return { tabs, activeId: project.id };
}

/** Shows a tab, or the start screen for null. An unknown id changes nothing. */
export function activateTab(s: TabsState, id: string | null): TabsState {
  return id === s.activeId || (id !== null && !s.tabs.some((t) => t.project.id === id)) ? s : { ...s, activeId: id };
}

/** Closes a tab. When it was the one shown, the tab that takes its place is shown (or the one before it). */
export function closeTab(s: TabsState, id: string): TabsState {
  const at = s.tabs.findIndex((t) => t.project.id === id);
  if (at < 0) return s;
  const tabs = s.tabs.filter((_, i) => i !== at);
  const next = tabs[at] ?? tabs[at - 1];
  return { tabs, activeId: s.activeId === id ? next?.project.id ?? null : s.activeId };
}

export function updateTab(s: TabsState, id: string, fn: (tab: ProjectTab) => ProjectTab): TabsState {
  if (!s.tabs.some((t) => t.project.id === id)) return s;
  return { ...s, tabs: s.tabs.map((t) => (t.project.id === id ? fn(t) : t)) };
}

/**
 * Puts another project (a saved copy, or the last save) in a tab's place. The revision goes up,
 * so the canvas starts fresh even when the id stays the same.
 */
export function replaceTab(s: TabsState, id: string, project: StudioProject): TabsState {
  const next = updateTab(s, id, (t) => ({ project, dirty: false, revision: t.revision + 1 }));
  return next !== s && s.activeId === id ? { ...next, activeId: project.id } : next;
}

/** Moves a tab to a place in the row (0 is the first). */
export function moveTab(s: TabsState, id: string, to: number): TabsState {
  const from = s.tabs.findIndex((t) => t.project.id === id);
  const target = Math.max(0, Math.min(s.tabs.length - 1, to));
  if (from < 0 || from === target) return s;
  const tabs = [...s.tabs];
  tabs.splice(target, 0, ...tabs.splice(from, 1));
  return { ...s, tabs };
}

/** The tab after (1) or before (-1) the one shown, going round at the ends; null when there is no other. */
export function neighbourTab(s: TabsState, step: 1 | -1): string | null {
  const n = s.tabs.length;
  if (!n) return null;
  const at = s.tabs.findIndex((t) => t.project.id === s.activeId);
  const next = at < 0 ? (step === 1 ? 0 : n - 1) : (at + step + n) % n;
  return next === at ? null : s.tabs[next].project.id;
}

export function toSession(s: TabsState): ProjectSessionRecord {
  return { tabs: s.tabs.map(({ project, dirty }) => ({ project, dirty })), activeId: s.activeId };
}

export function fromSession(r: ProjectSessionRecord): TabsState {
  return { tabs: r.tabs.map((t) => ({ ...t, revision: 0 })), activeId: r.activeId };
}
