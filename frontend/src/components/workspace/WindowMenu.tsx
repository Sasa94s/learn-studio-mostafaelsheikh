"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, PanelsTopLeft } from "lucide-react";
import { isPanelVisible, panelDef } from "@/lib/workspace/panels";
import type { Workspace } from "./useWorkspaceLayout";

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** The Window menu: a check per panel to show or hide it, plus show all, hide all and reset. */
export function WindowMenu({ workspace }: { workspace: Workspace }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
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
        <div role="menu" aria-label="Window" className="absolute right-0 top-full z-[80] mt-1 w-72 rounded-lg border border-edge bg-surface p-1 text-xs text-ink shadow-brand">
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
            <span className="w-3.5" /> Reset panel layout
          </button>
        </div>
      )}
    </div>
  );
}
