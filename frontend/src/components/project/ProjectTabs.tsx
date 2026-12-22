"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Home, Plus, X } from "lucide-react";
import { ContextMenu, type MenuEntry } from "@/components/workspace/ContextMenu";
import type { Projects } from "./useProjects";

/** Marks a dragged tab, so the canvas does not take it for a file or a clip. */
const TAB_MIME = "application/x-learn-studio-tab";

/** The open projects, one tab each, above the canvas as in Photoshop, Figma and Premiere Pro. */
export function ProjectTabs({ projects, canWrite }: { projects: Projects; canWrite: boolean }) {
  const { tabs, project } = projects;
  const row = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  /** Where a dragged tab would land: before this index. */
  const [dropAt, setDropAt] = useState<number | null>(null);
  const dragged = useRef<string | null>(null);
  const activeId = project?.id ?? null;

  useEffect(() => {
    row.current?.querySelector('[aria-selected="true"]')?.parentElement?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeId, tabs.length]);

  const rename = (id: string, name: string) => canWrite && projects.setDialog({ kind: "name", mode: "rename", id, suggested: name });

  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      row.current?.querySelectorAll<HTMLElement>('[role="tab"]')[(to + tabs.length) % tabs.length]?.focus();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      projects.close([tabs[i].project.id]);
    } else return;
    // The canvas has its own use for these keys.
    e.stopPropagation();
  };

  const entries = (id: string): MenuEntry[] => {
    const i = tabs.findIndex((t) => t.project.id === id);
    if (i < 0) return [];
    const ids = tabs.map((t) => t.project.id);
    return [
      { label: "Close", onSelect: () => projects.close([id]) },
      { label: "Close Others", disabled: ids.length < 2, onSelect: () => projects.close(ids.filter((x) => x !== id)) },
      { label: "Close to the Right", disabled: i === ids.length - 1, onSelect: () => projects.close(ids.slice(i + 1)) },
      { label: "Close All", onSelect: () => projects.close(ids) },
      { kind: "separator" },
      { label: "Move Left", disabled: i === 0, onSelect: () => projects.move(id, i - 1) },
      { label: "Move Right", disabled: i === ids.length - 1, onSelect: () => projects.move(id, i + 1) },
      { kind: "separator" },
      { label: "Rename Project…", disabled: !canWrite, hint: canWrite ? undefined : "Read-only for your role", onSelect: () => rename(id, tabs[i].project.name) },
    ];
  };

  const over = (e: React.DragEvent, i: number) => {
    if (!dragged.current || !e.dataTransfer.types.includes(TAB_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const r = e.currentTarget.getBoundingClientRect();
    setDropAt(e.clientX < r.left + r.width / 2 ? i : i + 1);
  };
  const drop = (e: React.DragEvent) => {
    const id = dragged.current;
    if (!id || dropAt === null) return;
    e.preventDefault();
    const from = tabs.findIndex((t) => t.project.id === id);
    // Taking the tab out shifts the places after it.
    projects.move(id, dropAt > from ? dropAt - 1 : dropAt);
    setDropAt(null);
  };

  const icon = "flex h-full w-8 shrink-0 items-center justify-center text-ink-muted hover:bg-raised hover:text-ink";
  return (
    <div className="flex h-8 shrink-0 items-stretch border-b border-line bg-surface text-xs text-ink">
      <button
        type="button"
        aria-label="Projects on this device"
        aria-pressed={!project}
        title="Projects on this device"
        onClick={() => projects.activate(null)}
        className={`${icon} border-r border-line ${project ? "" : "bg-ground text-ink"}`}
      >
        <Home className="h-3.5 w-3.5" />
      </button>
      <div ref={row} role="tablist" aria-label="Open projects" className="flex min-w-0 overflow-x-auto [scrollbar-width:none]" onDrop={drop}>
        {tabs.map((t, i) => {
          const { id, name, temporary } = t.project;
          const active = id === activeId;
          const state = t.dirty ? "unsaved changes" : temporary ? "not saved" : null;
          return (
            <div
              key={id}
              role="presentation"
              draggable
              onDragStart={(e) => {
                dragged.current = id;
                e.dataTransfer.setData(TAB_MIME, id);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => over(e, i)}
              onDragEnd={() => {
                dragged.current = null;
                setDropAt(null);
              }}
              // The middle button closes a tab, as in browsers.
              onMouseDown={(e) => e.button === 1 && e.preventDefault()}
              onAuxClick={(e) => e.button === 1 && projects.close([id])}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenu({ x: e.clientX, y: e.clientY, id });
              }}
              className={`group relative flex w-48 min-w-28 shrink items-center border-r border-line ${active ? "bg-ground" : "text-ink-body hover:bg-raised"}`}
            >
              {active && <span className="absolute inset-x-0 top-0 h-0.5 bg-accent" aria-hidden />}
              {dropAt === i && <span className="absolute inset-y-0 left-0 z-10 w-0.5 bg-accent" aria-hidden />}
              {dropAt === tabs.length && i === tabs.length - 1 && <span className="absolute inset-y-0 right-0 z-10 w-0.5 bg-accent" aria-hidden />}
              <button
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={state ? `${name}, ${state}` : name}
                tabIndex={active || (!project && i === 0) ? 0 : -1}
                title={state ? `${name} (${state})` : name}
                onClick={() => projects.activate(id)}
                onDoubleClick={() => rename(id, name)}
                onKeyDown={(e) => onKeyDown(e, i)}
                className={`h-full min-w-0 flex-1 truncate ps-3 text-start ${active ? "font-semibold" : ""} ${temporary ? "italic" : ""}`}
              >
                <bdi>{name}</bdi>
              </button>
              <button
                type="button"
                tabIndex={-1}
                aria-label={`Close ${name}`}
                title="Close"
                onClick={() => projects.close([id])}
                className="relative me-1.5 ms-1 flex h-5 w-5 shrink-0 items-center justify-center rounded text-ink-muted hover:bg-raised hover:text-ink"
              >
                {t.dirty && <span className="h-2 w-2 rounded-full bg-accent group-hover:hidden" aria-hidden />}
                <X className={`h-3 w-3 ${t.dirty ? "hidden group-hover:block" : active ? "" : "opacity-0 group-hover:opacity-100"}`} />
              </button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        aria-label={canWrite ? "New project" : "Open project"}
        title={canWrite ? "New project" : "Open project"}
        onClick={() => projects.setDialog({ kind: canWrite ? "new" : "open" })}
        className={icon}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
      {menu && createPortal(<ContextMenu entries={entries(menu.id)} x={menu.x} y={menu.y} label="Project tab" onClose={closeMenu} />, document.body)}
    </div>
  );
}
