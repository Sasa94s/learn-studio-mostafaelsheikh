"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronsLeft, ChevronsRight, PictureInPicture2, X } from "lucide-react";
import {
  SIDE,
  type DockSide,
  type PanelId,
  clampSideWidth,
  groupFront,
  groupTabs,
  panelDef,
} from "@/lib/workspace/panels";
import { trackPointer } from "./ResizeHandles";
import { WindowButtons } from "./WindowButtons";
import type { Workspace } from "./useWorkspaceLayout";

export interface DockedContent {
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

interface Props {
  side: DockSide;
  workspace: Workspace;
  /** The dock's width now (from sideInset); 0 hides it. */
  width: number;
  /** Room kept free at the bottom for the timeline. */
  bottom: number;
  content: Partial<Record<PanelId, DockedContent>>;
  /** A tab is being dragged: report the pointer, and drop it (dock or float) at the end. */
  onTabDrag: (id: PanelId, x: number, y: number) => void;
  onTabDrop: (id: PanelId, x: number, y: number) => void;
}

const btn = "rounded p-0.5 text-ink-muted hover:bg-ground hover:text-ink";

/**
 * A side dock: a column at the canvas edge with groups of tabbed panels, like the panel docks of
 * Premiere Pro, After Effects and Photoshop. Click a tab to bring it to the front, double-click
 * to fold its group, drag a tab to another group, to the other side or out onto the canvas to
 * float it. The dock can fold into a strip of icons (Photoshop's "Collapse to icons"); an icon
 * then opens its panel beside the strip. The line between two groups resizes them, and a group can
 * fill the canvas or the screen, with its tabs still there.
 */
export function SideDock({ side, workspace, width, bottom, content, onTabDrag, onTabDrop }: Props) {
  const { layout, available } = workspace;
  const dock = layout.side[side];
  const [flyout, setFlyout] = useState<PanelId | null>(null);
  const [liveWidth, setLiveWidth] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const maxId = workspace.maximized?.id;
  // The group that fills the canvas: the others only hide, so nothing in them starts over.
  const maxGroup = maxId ? dock.groups.find((g) => g.panels.includes(maxId))?.id : undefined;
  const bigFlyout = !!flyout && flyout === maxId;
  const groups = dock.groups.filter((g) => groupTabs(layout, g, available).length > 0);

  // A click elsewhere or Esc closes the icon flyout.
  useEffect(() => {
    if (!flyout) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setFlyout(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFlyout(null);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [flyout]);
  useEffect(() => {
    if (!dock.iconsOnly) setFlyout(null);
  }, [dock.iconsOnly]);

  // Closing the panel that opened from an icon also ends its full size.
  const { setMode } = workspace;
  useEffect(() => {
    if (dock.iconsOnly && maxGroup && maxId && flyout !== maxId) setMode(maxId, "normal");
  }, [dock.iconsOnly, maxGroup, maxId, flyout, setMode]);

  if (!width || !groups.length) return null;
  const shownWidth = liveWidth ?? width;
  const edge = side === "left" ? "left-0 border-r" : "right-0 border-l";

  const startResize = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    let latest = startW;
    const move = (ev: PointerEvent) => {
      latest = clampSideWidth(startW + (side === "left" ? ev.clientX - startX : startX - ev.clientX));
      setLiveWidth(latest);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setLiveWidth(null);
      workspace.setSide(side, { width: latest });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  /** A tab drag starts after the pointer moves a few px, so a click still just picks the tab. */
  const startTabDrag = (e: React.PointerEvent, id: PanelId) => {
    if (maxGroup || e.button !== 0 || (e.target as HTMLElement).closest("[data-tab-close]")) return;
    const sx = e.clientX;
    const sy = e.clientY;
    let dragging = false;
    const move = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      dragging = true;
      onTabDrag(id, ev.clientX, ev.clientY);
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (dragging) onTabDrop(id, ev.clientX, ev.clientY);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  /** Drags the line between two open groups. The heights are read once, when the drag starts. */
  const startGroupResize = (e: React.PointerEvent, aboveId: string, belowId: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const heightOf = (id: string) => root.current?.querySelector<HTMLElement>(`[data-dock-group="${id}"]`)?.offsetHeight ?? 0;
    const above = { id: aboveId, height: heightOf(aboveId) };
    const below = { id: belowId, height: heightOf(belowId) };
    trackPointer(
      e,
      (_dx, dy) => workspace.resizeGroups(above, below, dy),
      (kept) => !kept && workspace.resizeGroups(above, below, 0)
    );
  };

  const foldButton = (
    <button
      type="button"
      onClick={() => workspace.setSide(side, { iconsOnly: !dock.iconsOnly })}
      aria-label={dock.iconsOnly ? `Expand the ${side} dock` : `Collapse the ${side} dock to icons`}
      title={dock.iconsOnly ? "Expand panels" : "Collapse to icons"}
      className={btn}
    >
      {(side === "left") === dock.iconsOnly ? <ChevronsRight className="h-3.5 w-3.5" /> : <ChevronsLeft className="h-3.5 w-3.5" />}
    </button>
  );

  if (dock.iconsOnly) {
    const flyoutDef = flyout ? panelDef(flyout) : null;
    return (
      <div
        ref={root}
        data-side-dock={side}
        className={`pointer-events-auto absolute top-0 z-[5] flex flex-col items-center gap-1 border-edge bg-surface py-1.5 ${edge}`}
        style={bigFlyout ? { width: "100%", bottom: 0, zIndex: 200 } : { width: SIDE.iconStrip, bottom }}
      >
        {foldButton}
        {groups.map((g) => (
          <div key={g.id} data-dock-group={g.id} className="flex flex-col items-center gap-1 border-t border-line pt-1">
            {groupTabs(layout, g, available).map((id) => (
              <button
                key={id}
                type="button"
                data-dock-icon={id}
                aria-pressed={flyout === id}
                aria-label={panelDef(id).title}
                title={panelDef(id).title}
                onClick={() => setFlyout((f) => (f === id ? null : id))}
                className={`flex h-8 w-8 items-center justify-center rounded ${flyout === id ? "bg-raised ring-1 ring-accent" : "hover:bg-raised"}`}
              >
                {content[id]?.icon ?? <span className="text-[10px] font-semibold">{panelDef(id).title.slice(0, 2)}</span>}
              </button>
            ))}
          </div>
        ))}
        {flyout && flyoutDef && content[flyout] && (
          <section
            role="dialog"
            aria-modal="false"
            aria-label={flyoutDef.title}
            data-panel={flyout}
            className={`absolute top-0 flex max-h-full flex-col overflow-hidden border-edge bg-surface shadow-brand ${bigFlyout ? "h-full" : "rounded-xl border"}`}
            style={bigFlyout ? { left: 0, right: 0 } : { width: clampSideWidth(dock.width), [side === "left" ? "left" : "right"]: SIDE.iconStrip + 6 }}
          >
            <header className="flex shrink-0 items-center gap-1.5 border-b border-line bg-raised px-2 py-1.5 text-xs font-semibold text-ink">
              {content[flyout]?.icon}
              <span className="flex-1 truncate">{flyoutDef.title}</span>
              {content[flyout]?.actions}
              <WindowButtons name={flyoutDef.title} mode={workspace.modeOf(flyout)} onMode={(m) => setMode(flyout, m)} minimize={false} keys />
              <button type="button" onClick={() => setFlyout(null)} aria-label={`Close ${flyoutDef.title}`} className={btn}>
                <X className="h-3.5 w-3.5" />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-auto p-3">{content[flyout]?.children}</div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div
      ref={root}
      data-side-dock={side}
      aria-label={`${side === "left" ? "Left" : "Right"} panel dock`}
      className={`pointer-events-auto absolute top-0 z-[5] flex flex-col border-edge bg-surface ${edge}`}
      style={maxGroup ? { width: "100%", bottom: 0, zIndex: 200 } : { width: shownWidth, bottom }}
    >
      {groups.map((g, gi) => {
        const tabs = groupTabs(layout, g, available);
        const front = groupFront(layout, g, available)!;
        const body = content[front];
        const big = g.id === maxGroup;
        const folded = g.collapsed && !big;
        const above = groups.slice(0, gi).pop();
        const mode = !big ? (folded ? "min" : "normal") : workspace.maximized?.full ? "full" : "max";
        return (
          <section
            key={g.id}
            data-dock-group={g.id}
            aria-label={`${panelDef(front).title} panel group`}
            className={`relative min-h-0 flex-col ${maxGroup && !big ? "hidden" : "flex"} ${folded ? "shrink-0" : ""} ${gi > 0 && !big ? "border-t border-edge" : ""}`}
            style={folded ? undefined : { flex: `${g.size ?? 1} 1 0` }}
          >
            {above && !above.collapsed && !folded && !maxGroup && (
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label={`Resize ${panelDef(groupFront(layout, above, available)!).title} and ${panelDef(front).title}`}
                title="Drag to resize"
                className="absolute inset-x-0 -top-1 z-10 h-2 cursor-row-resize touch-none hover:bg-accent/40"
                onPointerDown={(e) => startGroupResize(e, above.id, g.id)}
              />
            )}
            <div
              role="tablist"
              data-dock-tabs={g.id}
              aria-label="Panels"
              className="flex shrink-0 flex-wrap items-end gap-0.5 bg-raised px-1 pt-1 text-xs"
              onDoubleClick={(e) => {
                if (big || (e.target as HTMLElement).closest("button")) return;
                workspace.collapseGroup(g.id, !g.collapsed);
              }}
            >
              {tabs.map((id) => {
                const on = id === front;
                const def = panelDef(id);
                return (
                  <div
                    key={id}
                    role="tab"
                    tabIndex={0}
                    aria-selected={on}
                    data-dock-tab={id}
                    title={`${def.hint}. Drag to move it to another group or onto the canvas; double-click to fold the group.`}
                    onPointerDown={(e) => startTabDrag(e, id)}
                    onClick={() => workspace.setTab(g.id, id)}
                    onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), workspace.setTab(g.id, id))}
                    className={`group flex shrink-0 cursor-default select-none items-center gap-1 rounded-t-md border border-b-0 px-2 py-1 font-medium ${
                      on ? "border-edge bg-surface text-ink" : "border-transparent text-ink-muted hover:text-ink"
                    }`}
                  >
                    {content[id]?.icon}
                    <span className="max-w-[9rem] truncate">{def.title}</span>
                    <button
                      type="button"
                      data-tab-close
                      onClick={(e) => {
                        e.stopPropagation();
                        workspace.hide(id);
                      }}
                      aria-label={`Close ${def.title}`}
                      title="Close (the Window menu opens it again here)"
                      className={`rounded p-0.5 text-ink-muted hover:bg-ground hover:text-ink ${on ? "" : "opacity-0 group-hover:opacity-100"}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
              <span className="ms-auto flex items-center gap-0.5 pb-1">
              {body?.actions}
              {!big && <button
                type="button"
                onClick={() => {
                  const def = panelDef(front);
                  workspace.float(front, { ...def.defaultRect, anchor: side === "left" ? "left" : "right", x: shownWidth + 12, y: 12 });
                }}
                aria-label={`Float ${panelDef(front).title}`}
                title="Float this panel over the canvas"
                className={btn}
              >
                <PictureInPicture2 className="h-3.5 w-3.5" />
              </button>}
              <WindowButtons
                name={panelDef(front).title}
                mode={mode}
                onMode={(m) => {
                  workspace.collapseGroup(g.id, m === "min");
                  if (big || m !== "min") setMode(front, m);
                }}
                keys
              />
              {gi === 0 && !maxGroup && foldButton}
              </span>
            </div>
            {!folded && (
              <div role="tabpanel" data-panel={front} aria-label={panelDef(front).title} className="min-h-0 flex-1 overflow-auto p-3">
                {body?.children}
              </div>
            )}
          </section>
        );
      })}
      {!maxGroup && <div
        onPointerDown={startResize}
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize the ${side} dock`}
        title="Drag to resize"
        className={`absolute top-0 h-full w-1.5 cursor-col-resize touch-none hover:bg-accent/40 ${side === "left" ? "-right-1" : "-left-1"}`}
      />}
    </div>
  );
}
