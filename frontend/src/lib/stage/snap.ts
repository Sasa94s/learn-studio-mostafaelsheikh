/**
 * Smart guides, snapping and distances for moving layers, following the design tools:
 *
 * - Dragging snaps a layer's left, centre or right (top, middle or bottom) to the stage's
 *   edges and centre, to the other layers' edges and centres, and to the template's zones,
 *   and draws a guide line where it snapped (Figma, XD, Sketch, Photoshop smart guides).
 * - Shift while dragging locks the move to the X or Y axis, whichever moved more.
 * - ⌘ (Ctrl on Windows) while dragging turns snapping off for that move (Figma).
 * - Alt (Option on a Mac) shows the distances from the selected layer to the stage edges and
 *   its nearest neighbours (Figma, XD, Sketch); ⌘/Ctrl while dragging shows them too, as
 *   Photoshop's smart guides do.
 *
 * Every box is in percent of the stage (x of its width, y of its height).
 */
import type { Box } from "./layout";
import { videoWidth } from "@/lib/workspace/viewport";

export interface Guide {
  axis: "x" | "y";
  /** Where the line is: x for a vertical line, y for a horizontal one. */
  at: number;
  /** Its extent along the other axis. */
  from: number;
  to: number;
  /** The stage centre line is drawn in the accent colour. */
  centre?: boolean;
}

export interface Measure {
  axis: "x" | "y";
  /** Where the measuring line runs: y for a horizontal measure, x for a vertical one. */
  at: number;
  from: number;
  to: number;
  /** Length in pixels of the video frame. */
  px: number;
}

export interface Target {
  box: Box;
  /** Stage targets (edges, centre) draw their guide across the whole stage. */
  stage?: boolean;
}

/** About 6 screen pixels, as design tools snap, in percent of a stage `stagePx` wide. */
export function snapThreshold(stagePx: number, screenPx = 6): number {
  return stagePx > 0 ? (screenPx / stagePx) * 100 : 0.6;
}

export function moveBox(b: Box, dx: number, dy: number): Box {
  return { left: b.left + dx, right: b.right + dx, top: b.top + dy, bottom: b.bottom + dy };
}

/** A box around several boxes, for moving a group. */
export function unionBox(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  return {
    left: Math.min(...boxes.map((b) => b.left)),
    top: Math.min(...boxes.map((b) => b.top)),
    right: Math.max(...boxes.map((b) => b.right)),
    bottom: Math.max(...boxes.map((b) => b.bottom)),
  };
}

/** Shift-drag: keep only the axis that moved more. */
export function lockAxis(dx: number, dy: number): { dx: number; dy: number } {
  return Math.abs(dx) >= Math.abs(dy) ? { dx, dy: 0 } : { dx: 0, dy };
}

const STAGE: Box = { left: 0, top: 0, right: 100, bottom: 100 };

function lines(b: Box, axis: "x" | "y"): number[] {
  return axis === "x" ? [b.left, (b.left + b.right) / 2, b.right] : [b.top, (b.top + b.bottom) / 2, b.bottom];
}

/**
 * Snaps a box moved by (dx, dy) to the stage and the targets. Returns the corrected move and
 * the guides to draw. `threshold` is in stage percent (see snapThreshold).
 */
export function snapMove(start: Box, dx: number, dy: number, targets: Target[], threshold: number): { dx: number; dy: number; guides: Guide[] } {
  const all: Target[] = [{ box: STAGE, stage: true }, ...targets];
  const out = { dx, dy };
  const guides: Guide[] = [];
  for (const axis of ["x", "y"] as const) {
    const moved = moveBox(start, out.dx, out.dy);
    const mine = lines(moved, axis);
    let best: { diff: number; at: number } | null = null;
    for (const t of all) {
      for (const at of lines(t.box, axis)) {
        for (const m of mine) {
          const diff = at - m;
          if (Math.abs(diff) <= threshold && (!best || Math.abs(diff) < Math.abs(best.diff))) best = { diff, at };
        }
      }
    }
    if (!best) continue;
    if (axis === "x") out.dx += best.diff;
    else out.dy += best.diff;
    const snapped = moveBox(start, out.dx, out.dy);
    // A guide for every target that now lines up with the box, spanning both.
    for (const t of all) {
      if (!lines(t.box, axis).some((v) => Math.abs(v - best!.at) < 0.01)) continue;
      if (!lines(snapped, axis).some((v) => Math.abs(v - best!.at) < 0.01)) continue;
      const [a, b] = axis === "x" ? [snapped.top, snapped.bottom] : [snapped.left, snapped.right];
      const [c, d] = axis === "x" ? [t.box.top, t.box.bottom] : [t.box.left, t.box.right];
      guides.push({
        axis,
        at: best.at,
        from: t.stage ? 0 : Math.min(a, c),
        to: t.stage ? 100 : Math.max(b, d),
        centre: t.stage && Math.abs(best.at - 50) < 0.01,
      });
    }
  }
  return { ...out, guides };
}

/** Stage percent to video pixels along an axis. */
export function toPx(percent: number, axis: "x" | "y", aspectRatio: string): number {
  const w = videoWidth(aspectRatio);
  const ratio = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 }[aspectRatio] ?? 16 / 9;
  return Math.round((percent / 100) * (axis === "x" ? w : w / ratio));
}

/**
 * Distances from a box to the stage edges, or to the nearest layer on each side when one
 * faces it (overlapping on the other axis), as design tools show with Alt/Option.
 */
export function measureDistances(box: Box, others: Box[], aspectRatio: string): Measure[] {
  const midY = (box.top + box.bottom) / 2;
  const midX = (box.left + box.right) / 2;
  const facingX = others.filter((o) => o.bottom > box.top && o.top < box.bottom);
  const facingY = others.filter((o) => o.right > box.left && o.left < box.right);
  const left = Math.max(0, ...facingX.filter((o) => o.right <= box.left).map((o) => o.right));
  const right = Math.min(100, ...facingX.filter((o) => o.left >= box.right).map((o) => o.left));
  const top = Math.max(0, ...facingY.filter((o) => o.bottom <= box.top).map((o) => o.bottom));
  const bottom = Math.min(100, ...facingY.filter((o) => o.top >= box.bottom).map((o) => o.top));
  const out: Measure[] = [
    { axis: "x", at: midY, from: left, to: box.left, px: toPx(box.left - left, "x", aspectRatio) },
    { axis: "x", at: midY, from: box.right, to: right, px: toPx(right - box.right, "x", aspectRatio) },
    { axis: "y", at: midX, from: top, to: box.top, px: toPx(box.top - top, "y", aspectRatio) },
    { axis: "y", at: midX, from: box.bottom, to: bottom, px: toPx(bottom - box.bottom, "y", aspectRatio) },
  ];
  return out.filter((m) => m.to - m.from > 0.05);
}

/**
 * The range a box's top-left corner can take so the box stays inside `zone` (the layer's
 * template zone, or the stage). When the box is bigger than the zone, its corner is held at
 * the zone's start.
 */
export function positionRange(box: Box, zone: Box = STAGE): { x: [number, number]; y: [number, number] } {
  const w = box.right - box.left;
  const h = box.bottom - box.top;
  return {
    x: [zone.left, Math.max(zone.left, zone.right - w)],
    y: [zone.top, Math.max(zone.top, zone.bottom - h)],
  };
}
