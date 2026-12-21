"use client";

import React, { useEffect, useState } from "react";
import type { Box } from "@/lib/stage/layout";
import { positionRange, toPx } from "@/lib/stage/snap";

interface Props {
  /** The layer's box on the stage, in percent. */
  box: Box;
  /** Where the layer may go: its template zone, or the stage. */
  zone: Box;
  zoneLabel: string;
  aspectRatio: string;
  canWrite: boolean;
  /** Axes that cannot move (subtitles move only along their edge). */
  lockX?: boolean;
  lockY?: boolean;
  /** Moves the layer by (dx, dy) percent of the stage. */
  onMove: (dx: number, dy: number) => void;
}

function NumberField({
  label,
  value,
  min,
  max,
  disabled,
  title,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled: boolean;
  title: string;
  onCommit: (v: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = Number(text);
    if (!Number.isFinite(n)) return setText(String(value));
    const clamped = Math.round(Math.min(max, Math.max(min, n)));
    setText(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };
  return (
    <label className="flex items-center gap-1.5" title={title}>
      <span className="w-3 font-semibold text-ink-muted">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        value={text}
        min={min}
        max={max}
        disabled={disabled}
        aria-label={`${label} position in pixels`}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const step = (e.shiftKey ? 10 : 1) * (e.key === "ArrowUp" ? 1 : -1);
            const next = Math.round(Math.min(max, Math.max(min, value + step)));
            if (next !== value) onCommit(next);
          }
        }}
        className="w-20 rounded border border-edge bg-surface px-2 py-1 font-mono text-xs text-ink disabled:opacity-50"
      />
      <span className="text-ink-muted">px</span>
    </label>
  );
}

/**
 * X and Y of the selected layer's top-left corner, in pixels of the video frame, as design
 * tools show them. Values are limited to the layer's template zone.
 */
export function PositionFields({ box, zone, zoneLabel, aspectRatio, canWrite, lockX, lockY, onMove }: Props) {
  const range = positionRange(box, zone);
  const px = (v: number, axis: "x" | "y") => toPx(v, axis, aspectRatio);
  const pct = (v: number, axis: "x" | "y") => (v / px(100, axis)) * 100;
  const x = px(box.left, "x");
  const y = px(box.top, "y");
  const xr = [px(range.x[0], "x"), px(range.x[1], "x")] as const;
  const yr = [px(range.y[0], "y"), px(range.y[1], "y")] as const;
  return (
    <div className="mb-5 rounded-lg border border-line bg-ground p-3 text-xs" data-position-fields="true">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-ink">Position</span>
        <span className="text-ink-muted">
          W {px(box.right - box.left, "x")} · H {px(box.bottom - box.top, "y")} px
        </span>
      </div>
      <div className="flex flex-wrap gap-3">
        <NumberField
          label="X"
          value={x}
          min={xr[0]}
          max={xr[1]}
          disabled={!canWrite || Boolean(lockX)}
          title={lockX ? "Subtitles on a side edge move only up and down" : `${xr[0]} to ${xr[1]} px inside ${zoneLabel}`}
          onCommit={(v) => onMove(pct(v - x, "x"), 0)}
        />
        <NumberField
          label="Y"
          value={y}
          min={yr[0]}
          max={yr[1]}
          disabled={!canWrite || Boolean(lockY)}
          title={lockY ? "Subtitles on the top or bottom edge move only sideways" : `${yr[0]} to ${yr[1]} px inside ${zoneLabel}`}
          onCommit={(v) => onMove(0, pct(v - y, "y"))}
        />
      </div>
      <p className="mt-2 text-ink-muted">
        Top-left corner in video pixels, kept inside {zoneLabel}: X {xr[0]}–{xr[1]}, Y {yr[0]}–{yr[1]}. Arrow keys step by 1 (Shift: 10).
        Some layers also stop at their parameter&apos;s range.
      </p>
    </div>
  );
}
