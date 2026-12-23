"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getDesktopBridge } from "@/lib/desktop";
import {
  LAYOUT_STORAGE_KEY,
  PANELS,
  type FileCommand,
  type FileCommandDetail,
  type PanelCommand,
  type PanelId,
  type DockState,
  type DockSide,
  type TimelineEdge,
  type DockTarget,
  type PanelRect,
  type SideDock,
  type WorkspaceLayout,
  bringToFront,
  closeGroup,
  dockPanel,
  floatPanel,
  isPanelVisible,
  moveRect,
  moveTimeline,
  resizeGroups,
  setActiveTab,
  setGroupCollapsed,
  setSideDock,
  parseLayout,
  parsePanelCommand,
  serializeLayout,
  setDock,
  setAllPanels,
  setPanelOpen,
  toggleHideAll,
  togglePanel,
} from "@/lib/workspace/panels";
import { enterFullScreen, leaveFullScreen, onFullScreenEnd } from "./fullScreen";
import type { WindowMode } from "./WindowButtons";
import {
  WORKSPACES_STORAGE_KEY,
  WORKSPACE_PRESETS,
  type WorkspaceStore,
  deleteWorkspace,
  emptyStore,
  parseStore,
  resetWorkspace,
  saveAsWorkspace,
  savedLayout,
  serializeStore,
  switchWorkspace,
  updateSavedWorkspace,
} from "@/lib/workspace/workspaces";

/** Window event that carries a canvas command (zoom) from the Mac app's View menu to the canvas. */
export const CANVAS_COMMAND_EVENT = "learn-studio:canvas-command";
/** Window event that carries a File menu command to the page (projects) and the canvas (the stage). */
export const FILE_COMMAND_EVENT = "learn-studio:file-command";

export function sendFileCommand(command: FileCommand, id?: string): void {
  window.dispatchEvent(new CustomEvent<FileCommandDetail>(FILE_COMMAND_EVENT, { detail: { command, id } }));
}

export interface Workspace {
  layout: WorkspaceLayout;
  /** Panels this role can open, in Window menu order. */
  available: PanelId[];
  toggle: (id: PanelId) => void;
  show: (id: PanelId) => void;
  hide: (id: PanelId) => void;
  focus: (id: PanelId) => void;
  move: (id: PanelId, rect: PanelRect) => void;
  /** The timeline's dock: its edge, its size and whether it is collapsed to its header. */
  setDock: (patch: Partial<DockState>) => void;
  /** Docks the timeline at another edge; `canvasWidth` tells whether a panel dock must fold for it. */
  moveTimeline: (edge: TimelineEdge, canvasWidth: number) => void;
  showAll: () => void;
  hideAll: () => void;
  toggleHideAll: () => void;
  /** Puts the active workspace back to its saved arrangement. */
  reset: () => void;
  run: (cmd: PanelCommand) => void;
  /** Docking, as in Premiere Pro and Photoshop. */
  dock: (id: PanelId, target: DockTarget) => void;
  float: (id: PanelId, rect: PanelRect) => void;
  setTab: (groupId: string, id: PanelId) => void;
  collapseGroup: (groupId: string, collapsed: boolean) => void;
  closeGroup: (groupId: string) => void;
  resizeGroups: (above: { id: string; height: number }, below: { id: string; height: number }, dy: number) => void;
  /** The panel (or the timeline) that fills the canvas, or the whole screen. Not saved with the layout. */
  maximized: Maximized | null;
  /** How a panel shows now, apart from being minimized, which each kind of panel keeps itself. */
  modeOf: (id: PanelId) => "normal" | "max" | "full";
  setMode: (id: PanelId, mode: WindowMode) => void;
  setSide: (side: DockSide, patch: Partial<Omit<SideDock, "groups">>) => void;
  /** Saved arrangements per kind of work. */
  workspaces: WorkspaceStore;
  switchWorkspace: (id: string) => void;
  saveWorkspaceAs: (name: string) => void;
  updateSavedWorkspace: () => void;
  deleteWorkspace: (id: string) => void;
}

export interface Maximized {
  id: PanelId;
  full: boolean;
  /** Going back from full screen leaves it maximized. */
  back?: boolean;
}

function isEditable(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
}

/**
 * Which panels are open and where, kept in localStorage per browser. `active` turns the keyboard
 * shortcuts on only while the canvas is on screen.
 */
export function useWorkspaceLayout({
  canManageVoices,
  canReview = false,
  active,
}: {
  canManageVoices: boolean;
  /** Owner, reviewer, author and the AI pipeline see the Review panel. */
  canReview?: boolean;
  active: boolean;
}): Workspace {
  const [layout, setLayout] = useState<WorkspaceLayout>(() => savedLayout(emptyStore(), "edit"));
  const [store, setStore] = useState<WorkspaceStore>(emptyStore);
  const [loaded, setLoaded] = useState(false);
  const available = PANELS.filter((p) => (p.needs === "voices" ? canManageVoices : p.needs === "review" ? canReview : true)).map((p) => p.id);

  useEffect(() => {
    try {
      setLayout(parseLayout(window.localStorage.getItem(LAYOUT_STORAGE_KEY)));
      setStore(parseStore(window.localStorage.getItem(WORKSPACES_STORAGE_KEY)));
    } catch {
      /* storage blocked: keep the default layout */
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, serializeLayout(layout));
    } catch {
      /* storage full or blocked: the layout still works for this visit */
    }
  }, [layout, loaded]);

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(WORKSPACES_STORAGE_KEY, serializeStore(store));
    } catch {
      /* storage full or blocked */
    }
  }, [store, loaded]);

  // The layout and the store change together when switching, so both are read from refs.
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const storeRef = useRef(store);
  storeRef.current = store;
  const goTo = useCallback((id: string) => {
    const r = switchWorkspace(storeRef.current, layoutRef.current, id);
    setStore(r.store);
    setLayout(r.layout);
  }, []);
  const resetActive = useCallback(() => {
    const r = resetWorkspace(storeRef.current);
    setStore(r.store);
    setLayout(r.layout);
  }, []);

  // One panel at a time can fill the canvas or the screen.
  const [max, setMax] = useState<Maximized | null>(null);
  const maxRef = useRef(max);
  maxRef.current = max;
  const setMode = useCallback((id: PanelId, mode: WindowMode) => {
    const was = maxRef.current;
    if (mode === "full") {
      enterFullScreen();
      setMax({ id, full: true, back: was?.id === id && !was.full });
      return;
    }
    if (was?.full) leaveFullScreen();
    setMax(mode === "max" || (mode === "normal" && was?.full && was.back) ? { id, full: false } : null);
  }, []);
  useEffect(() => onFullScreenEnd(() => setMax((m) => (m?.full ? (m.back ? { id: m.id, full: false } : null) : m))), []);
  // Closing the panel, or switching to a workspace without it, or leaving the canvas ends it.
  const maxShows = !!max && active && isPanelVisible(layout, max.id) && available.includes(max.id);
  useEffect(() => {
    if (!max || maxShows) return;
    if (max.full) leaveFullScreen();
    setMax(null);
  }, [max, maxShows]);

  // As in Premiere Pro, ` maximizes the panel under the pointer and Ctrl+` takes it full screen;
  // the same key, or Esc, puts it back.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isEditable(e.target) || document.querySelector('[aria-modal="true"], [role="menu"]')) return;
      const was = maxRef.current;
      if (e.key === "Escape" && was) {
        e.preventDefault();
        setMode(was.id, "normal");
        return;
      }
      if (e.code !== "Backquote" || e.altKey || e.metaKey || e.shiftKey || e.repeat) return;
      const under = [...document.querySelectorAll<HTMLElement>("[data-panel]:hover")].pop() ?? (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-panel]");
      const id = was?.id ?? (under?.dataset.panel as PanelId | undefined);
      if (!id) return;
      e.preventDefault();
      const to = e.ctrlKey ? "full" : "max";
      const now = !was ? "normal" : was.full ? "full" : "max";
      setMode(id, now === to || (now === "full" && to === "max") ? "normal" : to);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, setMode]);

  const availableKey = available.join(",");
  const run = useCallback(
    (cmd: PanelCommand) => {
      const ids = availableKey.split(",") as PanelId[];
      if (cmd.type === "canvas") {
        window.dispatchEvent(new CustomEvent(CANVAS_COMMAND_EVENT, { detail: cmd.command }));
        return;
      }
      if (cmd.type === "file") {
        sendFileCommand(cmd.command, cmd.id);
        return;
      }
      if (cmd.type === "workspace") {
        goTo(cmd.id);
        return;
      }
      if (cmd.type === "reset") {
        resetActive();
        return;
      }
      setLayout((l) => {
        switch (cmd.type) {
          case "toggle":
            return ids.includes(cmd.id) ? togglePanel(l, cmd.id) : l;
          case "hide-all":
            return toggleHideAll(l);
          case "show-all":
            return setAllPanels(l, ids, true);
          default:
            return l;
        }
      });
    },
    [availableKey, goTo, resetActive]
  );

  // Alt+1..9 toggles a panel; Cmd/Ctrl+\ hides or shows every panel. In the Mac app the native
  // Window menu owns these keys and sends the same commands.
  // The native File menu works on every tab, since projects are not only a canvas matter.
  useEffect(() => {
    const bridge = getDesktopBridge();
    const unsubscribe = bridge?.onPanelCommand?.((raw) => {
      const cmd = parsePanelCommand(raw);
      if (cmd && (active || cmd.type === "file")) run(cmd);
    });
    if (bridge?.onPanelCommand) return unsubscribe;
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.code === "Backslash") {
        e.preventDefault();
        run({ type: "hide-all" });
        return;
      }
      // Alt+Shift+1..9 switches workspace, as in Premiere Pro.
      if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && /^Digit[1-9]$/.test(e.code) && !isEditable(e.target)) {
        const w = WORKSPACE_PRESETS[Number(e.code.slice(5)) - 1];
        if (w) {
          e.preventDefault();
          run({ type: "workspace", id: w.id });
        }
        return;
      }
      if (e.altKey && !e.metaKey && !e.ctrlKey && /^Digit[1-9]$/.test(e.code) && !isEditable(e.target)) {
        const def = PANELS.find((p) => p.key === e.code.slice(5));
        if (def) {
          e.preventDefault();
          run({ type: "toggle", id: def.id });
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, run]);

  return {
    layout,
    available,
    toggle: (id) => run({ type: "toggle", id }),
    show: (id) => setLayout((l) => setPanelOpen(l, id, true)),
    hide: (id) => setLayout((l) => setPanelOpen(l, id, false)),
    focus: (id) => setLayout((l) => bringToFront(l, id)),
    move: (id, rect) => setLayout((l) => moveRect(l, id, rect)),
    setDock: (patch) => setLayout((l) => setDock(l, patch)),
    moveTimeline: (edge, canvasWidth) => setLayout((l) => setPanelOpen(moveTimeline(l, edge, available, canvasWidth), "timeline", true)),
    showAll: () => run({ type: "show-all" }),
    hideAll: () => setLayout((l) => setAllPanels(l, available, false)),
    toggleHideAll: () => run({ type: "hide-all" }),
    reset: () => run({ type: "reset" }),
    run,
    dock: (id, target) => setLayout((l) => dockPanel(l, id, target)),
    float: (id, rect) => setLayout((l) => floatPanel(l, id, rect)),
    setTab: (groupId, id) => setLayout((l) => setActiveTab(l, groupId, id)),
    collapseGroup: (groupId, collapsed) => setLayout((l) => setGroupCollapsed(l, groupId, collapsed)),
    closeGroup: (groupId) => setLayout((l) => closeGroup(l, groupId)),
    resizeGroups: (above, below, dy) => setLayout((l) => resizeGroups(l, above, below, dy)),
    maximized: maxShows ? max : null,
    modeOf: (id) => (!maxShows || max?.id !== id ? "normal" : max.full ? "full" : "max"),
    setMode,
    setSide: (side, patch) => setLayout((l) => setSideDock(l, side, patch)),
    workspaces: store,
    switchWorkspace: goTo,
    saveWorkspaceAs: (name) => setStore((s) => saveAsWorkspace(s, layoutRef.current, name)),
    updateSavedWorkspace: () => setStore((s) => updateSavedWorkspace(s, layoutRef.current)),
    deleteWorkspace: (id) => {
      const r = deleteWorkspace(storeRef.current, id);
      if (r.switchTo) {
        setStore(r.store);
        setLayout(r.store.layouts[r.switchTo] ?? savedLayout(r.store, r.switchTo));
      } else setStore(r.store);
    },
  };
}
