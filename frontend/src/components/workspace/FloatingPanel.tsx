"use client";

import React, { useRef, useState } from "react";
import { GripVertical, PanelLeft, PanelRight, X } from "lucide-react";
import {
  PANEL_GAP,
  PANEL_MIN_H,
  PANEL_MIN_W,
  type PanelId,
  type PanelRect,
  clampRect,
  panelDef,
  placeRect,
  rectLeft,
} from "@/lib/workspace/panels";
import { type ResizeEdge, type WinBox, resizeBox } from "@/lib/workspace/windows";
import { ResizeHandles } from "./ResizeHandles";
import { WindowButtons, type WindowMode } from "./WindowButtons";

interface Props {
  id: PanelId;
  rect: PanelRect;
  z: number;
  canvas: { width: number; height: number };
  onMove: (rect: PanelRect) => void;
  onFocus: () => void;
  onClose: () => void;
  /** Filling the canvas or the screen; minimized is kept here. */
  mode: "normal" | "max" | "full";
  onMode: (mode: WindowMode) => void;
  icon?: React.ReactNode;
  /** Small extra controls in the title bar. */
  actions?: React.ReactNode;
  /**
   * Docking: while the title bar is dragged the pointer is reported, and a drop that the
   * studio takes as a dock (true) does not move the panel.
   */
  onDragAt?: (clientX: number, clientY: number) => void;
  onDragEnd?: (clientX: number, clientY: number) => boolean;
  /** Dock into the left or right dock without dragging. */
  onDockSide?: (side: "left" | "right") => void;
  children: React.ReactNode;
}

/**
 * A window over the canvas: drag the title bar to move it, drag any edge or corner to resize it,
 * minimize it to its title, maximize it over the canvas, take it full screen, or close it (the
 * Window menu opens it again).
 */
export function FloatingPanel({ id, rect, z, canvas, onMove, onFocus, onClose, mode, onMode, icon, actions, onDragAt, onDragEnd, onDockSide, children }: Props) {
  const def = panelDef(id);
  const box = useRef<HTMLElement>(null);
  const [minimized, setMinimized] = useState(false);
  const big = mode !== "normal";
  const collapsed = minimized && !big;
  const changeMode = (next: WindowMode) => {
    setMinimized(next === "min");
    if (big || next !== "min") onMode(next);
  };
  const [drag, setDrag] = useState<PanelRect | null>(null);
  const shown = clampRect(drag ?? rect, canvas);
  const left = rectLeft(shown, canvas.width);
  const maxH = Math.max(PANEL_MIN_H, canvas.height - shown.y - PANEL_GAP);

  const startMove = (e: React.PointerEvent) => {
    if (big || e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    onFocus();
    const start = { px: e.clientX, py: e.clientY, left, y: shown.y };
    let latest = shown;
    const onMoveEv = (ev: PointerEvent) => {
      latest = placeRect(shown, start.left + ev.clientX - start.px, start.y + ev.clientY - start.py, canvas);
      setDrag(latest);
      onDragAt?.(ev.clientX, ev.clientY);
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMoveEv);
      window.removeEventListener("pointerup", onUp);
      setDrag(null);
      if (onDragEnd?.(ev.clientX, ev.clientY)) return;
      onMove(latest);
    };
    window.addEventListener("pointermove", onMoveEv);
    window.addEventListener("pointerup", onUp);
  };

  /** The box when a resize began: every move is measured from it. */
  const from = useRef<{ box: WinBox; rect: PanelRect; latest?: PanelRect } | null>(null);
  const startResize = () => {
    onFocus();
    from.current = { box: { left, top: shown.y, width: shown.w, height: box.current?.offsetHeight ?? shown.h ?? PANEL_MIN_H }, rect: shown };
  };
  const resize = (edge: ResizeEdge, dx: number, dy: number) => {
    const start = from.current;
    if (!start) return;
    const next = resizeBox(start.box, edge, dx, dy, { width: PANEL_MIN_W, height: PANEL_MIN_H }, canvas);
    // A panel resized sideways only keeps growing with its content.
    const h = /[ns]/.test(edge) ? next.height : start.rect.h;
    start.latest = placeRect({ ...start.rect, w: next.width, h }, next.left, next.top, canvas);
    setDrag(start.latest);
  };
  const endResize = (kept: boolean) => {
    const latest = from.current?.latest;
    from.current = null;
    setDrag(null);
    if (kept && latest) onMove(latest);
  };

  /** Arrow keys on the title bar move the panel, for keyboard users. */
  const onTitleKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 40 : 10;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d || big || e.target !== e.currentTarget) return;
    e.preventDefault();
    onMove(placeRect(shown, left + d[0], shown.y + d[1], canvas));
  };

  return (
    <section
      ref={box}
      role="dialog"
      aria-modal="false"
      aria-label={def.title}
      data-panel={id}
      onPointerDownCapture={onFocus}
      className={`pointer-events-auto absolute flex flex-col overflow-hidden border-edge bg-surface shadow-brand ${big ? "" : "rounded-xl border"}`}
      style={
        big
          ? { inset: 0, zIndex: 200 }
          : { left, top: shown.y, width: shown.w, height: collapsed ? undefined : shown.h ?? undefined, maxHeight: maxH, zIndex: z }
      }
    >
      <header
        tabIndex={0}
        onPointerDown={startMove}
        onKeyDown={onTitleKey}
        onDoubleClick={(e) => !(e.target as HTMLElement).closest("button") && !big && setMinimized((c) => !c)}
        title="Drag to move; drop at the left or right edge, or on a dock's tabs, to dock it. Double-click to minimize. Arrow keys move it too."
        className="flex shrink-0 cursor-grab touch-none select-none items-center gap-1.5 border-b border-line bg-raised px-2 py-1.5 text-xs font-semibold text-ink active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <GripVertical className="h-3.5 w-3.5 text-ink-muted" aria-hidden />
        {icon}
        <span className="flex-1 truncate">{def.title}</span>
        {actions}
        {onDockSide && !big && (
          <>
            <button
              type="button"
              onClick={() => onDockSide("left")}
              aria-label={`Dock ${def.title} on the left`}
              title="Dock on the left"
              className="rounded p-0.5 text-ink-muted hover:bg-ground hover:text-ink"
            >
              <PanelLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDockSide("right")}
              aria-label={`Dock ${def.title} on the right`}
              title="Dock on the right"
              className="rounded p-0.5 text-ink-muted hover:bg-ground hover:text-ink"
            >
              <PanelRight className="h-3.5 w-3.5" />
            </button>
          </>
        )}
        <WindowButtons name={def.title} mode={collapsed ? "min" : mode} onMode={changeMode} keys />
        <button
          type="button"
          onClick={onClose}
          aria-label={`Hide ${def.title}`}
          title={def.key ? `Hide (Alt+${def.key})` : "Hide"}
          className="rounded p-0.5 text-ink-muted hover:bg-ground hover:text-ink"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </header>
      {!collapsed && (
        <>
          <div className="min-h-0 flex-1 overflow-auto p-3">{children}</div>
          {!big && <ResizeHandles onStart={startResize} onMove={resize} onEnd={endResize} />}
        </>
      )}
    </section>
  );
}
