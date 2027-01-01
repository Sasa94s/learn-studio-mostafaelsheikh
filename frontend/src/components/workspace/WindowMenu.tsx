"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, LayoutDashboard, PanelsTopLeft } from "lucide-react";
import { TIMELINE_EDGES, isPanelVisible, panelDef } from "@/lib/workspace/panels";
import { WORKSPACE_PRESETS, workspaceTitle } from "@/lib/workspace/workspaces";
import type { Workspace } from "./useWorkspaceLayout";

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** The top bar's workspace switcher and Window menu, side by side. */
export function WindowMenu({ workspace }: { workspace: Workspace }) {
  return (
    <div className="flex items-center gap-1.5">
      <WorkspaceMenu workspace={workspace} />
      <PanelsMenu workspace={workspace} />
    </div>
  );
}

function useMenu() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return { open, setOpen, root };
}

/**
 * Fits an open dropdown to the window: it is as tall as the room below its top edge, and it
 * scrolls past that, so every item stays reachable by mouse (wheel or scrollbar) and by keyboard
 * (focus scrolls it into view). A dropdown that would cross the left edge is moved right.
 */
function useFitMenu(open: boolean, root: React.RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    if (!open) return;
    const fit = () => {
      const menu = root.current?.querySelector<HTMLElement>('[role="menu"]');
      if (!menu) return;
      menu.style.maxHeight = "";
      menu.style.right = "";
      const r = menu.getBoundingClientRect();
      menu.style.maxHeight = `${Math.max(160, window.innerHeight - r.top - 8)}px`;
      const overflow = 8 - r.left;
      if (overflow > 0) menu.style.right = `${-overflow}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [open, root]);
}

const menuCls = "absolute right-0 top-full z-[80] mt-1 overflow-y-auto overscroll-contain rounded-lg border border-edge bg-surface p-1 text-xs text-ink shadow-brand";

const itemCls = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-start hover:bg-raised focus:bg-raised focus:outline-none disabled:opacity-50";

/**
 * Workspaces, as in Premiere Pro's workspace bar: one arrangement of the panels per kind of work.
 * Changes stay with each workspace until Reset to saved layout.
 */
function WorkspaceMenu({ workspace }: { workspace: Workspace }) {
  const { open, setOpen, root } = useMenu();
  useFitMenu(open, root);
  const [naming, setNaming] = useState<string | null>(null);
  const [mod, setMod] = useState("Alt+Shift+");
  useEffect(() => setMod(isMac() ? "⌥⇧" : "Alt+Shift+"), []);
  const store = workspace.workspaces;
  const custom = store.custom.find((w) => w.id === store.active);
  const pick = (id: string) => {
    workspace.switchWorkspace(id);
    setOpen(false);
  };
  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Workspaces: panel arrangements for editing, design, recording, audio, review and export"
        onClick={() => {
          setOpen((o) => !o);
          setNaming(null);
        }}
        className={`flex h-9 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium text-ink hover:border-accent ${open ? "border-accent bg-raised" : "border-edge bg-surface"}`}
      >
        <LayoutDashboard className="h-4 w-4 text-accent max-[1360px]:hidden" />
        <span className="text-ink-muted max-[1500px]:hidden">Workspace:</span> {workspaceTitle(store, store.active)}
      </button>
      {open && (
        <div role="menu" aria-label="Workspaces" className={menuCls + " w-80"}>
          <div className="px-2 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Workspaces</div>
          {WORKSPACE_PRESETS.map((w, i) => (
            <button key={w.id} type="button" role="menuitemradio" aria-checked={store.active === w.id} title={w.hint} onClick={() => pick(w.id)} className={itemCls}>
              <span className="w-3.5">{store.active === w.id && <Check className="h-3.5 w-3.5 text-accent" />}</span>
              <span className="flex-1">
                {w.title}
                <span className="block text-[10px] font-normal text-ink-muted">{w.hint}</span>
              </span>
              <kbd className="font-mono text-[10px] text-ink-muted">{mod}{i + 1}</kbd>
            </button>
          ))}
          {store.custom.map((w) => (
            <button key={w.id} type="button" role="menuitemradio" aria-checked={store.active === w.id} onClick={() => pick(w.id)} className={itemCls}>
              <span className="w-3.5">{store.active === w.id && <Check className="h-3.5 w-3.5 text-accent" />}</span>
              <span className="flex-1">{w.name}</span>
            </button>
          ))}
          <div className="my-1 border-t border-line" />
          {naming === null ? (
            <button type="button" role="menuitem" onClick={() => setNaming("")} className={itemCls}>
              <span className="w-3.5" /> Save as new workspace…
            </button>
          ) : (
            <form
              className="flex items-center gap-1 px-2 py-1"
              onSubmit={(e) => {
                e.preventDefault();
                workspace.saveWorkspaceAs(naming);
                setNaming(null);
                setOpen(false);
              }}
            >
              <input
                autoFocus
                value={naming}
                maxLength={40}
                onChange={(e) => setNaming(e.target.value)}
                placeholder="Workspace name"
                aria-label="New workspace name"
                className="min-w-0 flex-1 rounded border border-edge bg-raised px-2 py-1 text-ink"
              />
              <button type="submit" className="rounded border border-edge bg-raised px-2 py-1 hover:border-accent">
                Save
              </button>
            </form>
          )}
          {custom && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                workspace.updateSavedWorkspace();
                setOpen(false);
              }}
              className={itemCls}
            >
              <span className="w-3.5" /> Save changes to “{custom.name}”
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              workspace.reset();
              setOpen(false);
            }}
            className={itemCls}
          >
            <span className="w-3.5" /> Reset to saved layout
          </button>
          {custom && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                workspace.deleteWorkspace(custom.id);
                setOpen(false);
              }}
              className={itemCls}
            >
              <span className="w-3.5" /> Delete “{custom.name}”
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** The Window menu: a check per panel to show or hide it, plus show all, hide all and reset. */
function PanelsMenu({ workspace }: { workspace: Workspace }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useFitMenu(open, root);
  const [mod, setMod] = useState("Ctrl");
  useEffect(() => setMod(isMac() ? "⌘" : "Ctrl"), []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const { layout } = workspace;
  const item = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-start hover:bg-raised focus:bg-raised focus:outline-none";
  const act = (fn: () => void) => () => {
    fn();
    setOpen(false);
  };

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex h-9 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium text-ink hover:border-accent ${open ? "border-accent bg-raised" : "border-edge bg-surface"}`}
      >
        <PanelsTopLeft className="h-4 w-4 text-accent max-[1360px]:hidden" /> Window
      </button>
      {open && (
        <div role="menu" aria-label="Window" className={menuCls + " w-72"}>
          <div className="px-2 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Panels</div>
          {workspace.available.map((id) => {
            const def = panelDef(id);
            const on = isPanelVisible(layout, id);
            return (
              <button key={id} type="button" role="menuitemcheckbox" aria-checked={on} title={def.hint} onClick={() => workspace.toggle(id)} className={item}>
                <span className="w-3.5">{on && <Check className="h-3.5 w-3.5 text-accent" />}</span>
                <span className="flex-1">{def.title}</span>
                {def.key ? <kbd className="font-mono text-[10px] text-ink-muted">{mod === "⌘" ? "⌥" : "Alt+"}{def.key}</kbd> : null}
              </button>
            );
          })}
          <div className="my-1 border-t border-line" />
          {TIMELINE_EDGES.map((edge) => (
            <button
              key={edge}
              type="button"
              role="menuitemradio"
              aria-checked={layout.dock.edge === edge}
              onClick={act(() => workspace.moveTimeline(edge, window.innerWidth))}
              className={item}
            >
              <span className="w-3.5">{layout.dock.edge === edge && <Check className="h-3.5 w-3.5 text-accent" />}</span>
              {edge === "bottom" ? "Timeline at the bottom" : `Timeline on the ${edge}`}
            </button>
          ))}
          <div className="my-1 border-t border-line" />
          <button type="button" role="menuitem" onClick={act(workspace.showAll)} className={item}>
            <span className="w-3.5" /> Show all panels
          </button>
          <button type="button" role="menuitem" onClick={act(workspace.hideAll)} className={item}>
            <span className="w-3.5" /> Close all panels
          </button>
          <button type="button" role="menuitem" onClick={act(workspace.toggleHideAll)} className={item}>
            <span className="w-3.5" />
            <span className="flex-1">{layout.hideAll ? "Show interface" : "Hide interface (canvas only)"}</span>
            <kbd className="font-mono text-[10px] text-ink-muted">{mod}\</kbd>
          </button>
          <button type="button" role="menuitem" onClick={act(workspace.reset)} className={item}>
            <span className="w-3.5" /> Reset workspace to saved layout
          </button>
        </div>
      )}
    </div>
  );
}
