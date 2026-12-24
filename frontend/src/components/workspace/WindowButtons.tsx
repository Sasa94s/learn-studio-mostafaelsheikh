"use client";

import React from "react";
import { AppWindow, Expand, Maximize2, Minimize2, Minus, Shrink } from "lucide-react";

export type WindowMode = "normal" | "min" | "max" | "full";

const btn = "rounded p-0.5 text-ink-muted hover:bg-ground hover:text-ink";

/**
 * Minimize, maximize and full screen, the same in every window of the studio. Each button undoes
 * itself: pressing it again puts the window back to its size.
 */
export function WindowButtons({
  name,
  mode,
  onMode,
  minimize = true,
  fullOnly = false,
  keys = false,
  className = btn,
}: {
  /** What the window is called, for the buttons' labels. */
  name: string;
  mode: WindowMode;
  onMode: (mode: WindowMode) => void;
  minimize?: boolean;
  /** Only full screen, for a window that always fills the page. */
  fullOnly?: boolean;
  /** The ` keys work on this window (the canvas panels and the timeline). */
  keys?: boolean;
  className?: string;
}) {
  const one = (to: WindowMode, label: string, undo: string, key: string, Icon: typeof Minus, Undo: typeof Minus) => {
    const on = mode === to;
    return (
      <button
        type="button"
        data-window-button={to}
        aria-pressed={on}
        aria-label={`${on ? undo : label} ${name}`}
        title={`${on ? undo : label}${keys && key ? ` (${key})` : ""}`}
        onClick={() => onMode(on ? "normal" : to)}
        className={className}
      >
        {on ? <Undo className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
      </button>
    );
  };
  return (
    <>
      {minimize && mode !== "max" && mode !== "full" && one("min", "Minimize", "Restore", "", Minus, AppWindow)}
      {!fullOnly && mode !== "full" && one("max", "Maximize", "Restore", "`", Maximize2, Minimize2)}
      {one("full", "Full screen:", "Exit full screen:", "Ctrl+`", Expand, Shrink)}
    </>
  );
}
