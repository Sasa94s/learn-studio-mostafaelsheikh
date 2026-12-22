"use client";

/**
 * The bottom dock of the canvas, where the timeline lives, as in video editors: it spans the
 * whole width under the stage, the stage and the floating panels keep to the room above it, and
 * its top edge is a grip to make it taller or shorter. Double-click the grip to collapse it to
 * its header or open it again.
 */
import React, { useRef, useState } from "react";
import { DOCK, clampDockHeight } from "@/lib/workspace/panels";

interface Props {
  /** The height the dock takes now (the header alone when collapsed). */
  height: number;
  collapsed: boolean;
  canvasHeight: number;
  onResize: (height: number) => void;
  onToggleCollapsed: () => void;
  children: React.ReactNode;
}

export function TimelineDock({ height, collapsed, canvasHeight, onResize, onToggleCollapsed, children }: Props) {
  const [dragH, setDragH] = useState<number | null>(null);
  const start = useRef<{ y: number; h: number } | null>(null);
  const shown = dragH ?? height;

  const onGripDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { y: e.clientY, h: collapsed ? DOCK.headerHeight : height };
  };
  const onGripMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    setDragH(clampDockHeight(start.current.h + (start.current.y - e.clientY), canvasHeight));
  };
  const onGripUp = () => {
    if (start.current && dragH !== null) onResize(dragH);
    start.current = null;
    setDragH(null);
  };
  const onGripKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 60 : 20;
    if (e.key === "ArrowUp") onResize(clampDockHeight(height + step, canvasHeight));
    else if (e.key === "ArrowDown") onResize(clampDockHeight(height - step, canvasHeight));
    else if (e.key === "Enter") onToggleCollapsed();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <section
      data-panel="timeline"
      data-dock="bottom"
      aria-label="Timeline dock"
      className="absolute inset-x-0 bottom-0 z-30 flex flex-col border-t border-edge bg-surface shadow-brand"
      style={{ height: shown }}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize the timeline"
        aria-valuenow={Math.round(shown)}
        aria-valuemin={DOCK.minHeight}
        tabIndex={0}
        title="Drag to resize, double-click to collapse"
        className="absolute inset-x-0 -top-1 z-10 h-2 cursor-ns-resize hover:bg-accent focus-visible:bg-accent"
        onPointerDown={onGripDown}
        onPointerMove={onGripMove}
        onPointerUp={onGripUp}
        onPointerCancel={onGripUp}
        onDoubleClick={onToggleCollapsed}
        onKeyDown={onGripKey}
      />
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}
