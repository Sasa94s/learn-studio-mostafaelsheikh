"use client";

import { useCallback, useEffect, useState } from "react";
import { getDesktopBridge } from "@/lib/desktop";
import {
  LAYOUT_STORAGE_KEY,
  PANELS,
  type FileCommand,
  type FileCommandDetail,
  type PanelCommand,
  type PanelId,
  type DockState,
  type PanelRect,
  type WorkspaceLayout,
  bringToFront,
  defaultLayout,
  moveRect,
  parseLayout,
  parsePanelCommand,
  serializeLayout,
  setDock,
  setAllPanels,
  setPanelOpen,
  toggleHideAll,
  togglePanel,
} from "@/lib/workspace/panels";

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
  /** The bottom dock (the timeline): its height and whether it is collapsed to its header. */
  setDock: (patch: Partial<DockState>) => void;
  showAll: () => void;
  hideAll: () => void;
  toggleHideAll: () => void;
  reset: () => void;
  run: (cmd: PanelCommand) => void;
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
  const [layout, setLayout] = useState<WorkspaceLayout>(defaultLayout);
  const [loaded, setLoaded] = useState(false);
  const available = PANELS.filter((p) => (p.needs === "voices" ? canManageVoices : p.needs === "review" ? canReview : true)).map((p) => p.id);

  useEffect(() => {
    try {
      setLayout(parseLayout(window.localStorage.getItem(LAYOUT_STORAGE_KEY)));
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
      setLayout((l) => {
        switch (cmd.type) {
          case "toggle":
            return ids.includes(cmd.id) ? togglePanel(l, cmd.id) : l;
          case "hide-all":
            return toggleHideAll(l);
          case "show-all":
            return setAllPanels(l, ids, true);
          case "reset":
            return defaultLayout();
          default:
            return l;
        }
      });
    },
    [availableKey]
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
    showAll: () => run({ type: "show-all" }),
    hideAll: () => setLayout((l) => setAllPanels(l, available, false)),
    toggleHideAll: () => run({ type: "hide-all" }),
    reset: () => run({ type: "reset" }),
    run,
  };
}
