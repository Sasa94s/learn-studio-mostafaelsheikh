/**
 * SmartFocus: zoom-and-pan clips made from a cursor track, like Camtasia's SmartFocus. Clicks
 * and typing close together in time and place become one focus: the camera zooms in a little
 * before the first event, holds while the work happens, then zooms out, or pans straight to the
 * next focus when it comes soon. It runs in the browser with no AI service; the clips it makes
 * are ordinary camera clips marked "smartfocus", so they can be edited, moved or deleted.
 */
import type { CameraClipPayload, CursorEvent } from "@/types/motion";
import type { CameraSpan } from "./camera";

export interface SmartFocusOptions {
  /** How far to zoom in on a focus. */
  zoom: number;
  /** Start zooming this long before the first event of a focus. */
  leadMs: number;
  /** Stay on a focus this long after its last event. */
  holdMs: number;
  /** Events further apart than this start a new focus. */
  gapMs: number;
  /** Events further apart than this (percent of the frame) start a new focus. */
  distancePercent: number;
  /** Length of a zoom in or out. */
  transitionMs: number;
}

export const DEFAULT_SMART_FOCUS: SmartFocusOptions = {
  zoom: 2,
  leadMs: 400,
  holdMs: 1200,
  gapMs: 1500,
  distancePercent: 25,
  transitionMs: 600,
};

export interface FocusSpan {
  startMs: number;
  endMs: number;
  x: number;
  y: number;
  events: number;
}

/** Groups the clicks and key presses of a cursor track into focus spans. Moves alone never zoom. */
export function focusSpans(track: CursorEvent[], opts: SmartFocusOptions = DEFAULT_SMART_FOCUS): FocusSpan[] {
  const events = track
    .filter((e) => (e.kind === "click" || e.kind === "key") && Number.isFinite(e.t))
    .map((e) => ({ ...e, tMs: Math.round(e.t * 1000) }))
    .sort((a, b) => a.tMs - b.tMs);
  const groups: (typeof events)[] = [];
  for (const e of events) {
    const g = groups[groups.length - 1];
    if (g) {
      const prev = g[g.length - 1];
      const cx = g.reduce((s, v) => s + v.x, 0) / g.length;
      const cy = g.reduce((s, v) => s + v.y, 0) / g.length;
      if (e.tMs - prev.tMs <= opts.gapMs && Math.hypot(e.x - cx, e.y - cy) <= opts.distancePercent) {
        g.push(e);
        continue;
      }
    }
    groups.push([e]);
  }
  return groups.map((g) => ({
    startMs: g[0].tMs,
    endMs: g[g.length - 1].tMs,
    x: g.reduce((s, v) => s + v.x, 0) / g.length,
    y: g.reduce((s, v) => s + v.y, 0) / g.length,
    events: g.length,
  }));
}

/** Camera clips for a cursor track, within a scene `sceneMs` long; they never overlap. */
export function smartFocusClips(track: CursorEvent[], sceneMs: number, opts: SmartFocusOptions = DEFAULT_SMART_FOCUS): CameraSpan[] {
  const spans = focusSpans(track, opts);
  const out: CameraSpan[] = [];
  let cursor = 0;
  spans.forEach((span, i) => {
    const start = Math.max(cursor, span.startMs - opts.leadMs - opts.transitionMs, 0);
    const next = spans[i + 1];
    const holdEnd = span.endMs + opts.holdMs;
    const nextStart = next ? next.startMs - opts.leadMs - opts.transitionMs : Infinity;
    // A focus that comes soon is reached by panning, without zooming out in between.
    const panToNext = nextStart - holdEnd <= opts.transitionMs * 2;
    const end = Math.min(sceneMs, panToNext ? Math.max(holdEnd, Math.min(nextStart, holdEnd + opts.transitionMs * 2)) : holdEnd + opts.transitionMs);
    if (end - start < 40) return;
    const payload: CameraClipPayload = {
      x: Number(span.x.toFixed(2)),
      y: Number(span.y.toFixed(2)),
      zoom: opts.zoom,
      inMs: opts.transitionMs,
      outMs: panToNext && i < spans.length - 1 ? 0 : opts.transitionMs,
      easing: "brand",
      source: "smartfocus",
    };
    out.push({ startMs: Math.round(start), durationMs: Math.round(end - start), payload });
    cursor = end;
  });
  return out;
}

/**
 * A short sample track (a click on the diagram card, typing in it, then two clicks near the
 * drone) to try SmartFocus before a recording exists. Recordings come with the recording PR.
 */
export const SAMPLE_CURSOR_TRACK: CursorEvent[] = [
  { t: 0.5, x: 50, y: 50, kind: "move" },
  { t: 1.6, x: 30, y: 42, kind: "click" },
  { t: 2.1, x: 32, y: 44, kind: "key" },
  { t: 2.5, x: 33, y: 44, kind: "key" },
  { t: 2.9, x: 34, y: 44, kind: "key" },
  { t: 5.8, x: 80, y: 34, kind: "click" },
  { t: 6.4, x: 81, y: 35, kind: "click" },
];

/**
 * Maps a cursor track recorded in a screen clip placed at `rect` (stage percent, from the
 * clip's recording layout) into stage percent, so SmartFocus zooms on the right spot.
 */
export function mapTrackToRect(track: CursorEvent[], rect: { x: number; y: number; width: number; height: number }): CursorEvent[] {
  return track.map((e) => ({ ...e, x: rect.x + (e.x * rect.width) / 100, y: rect.y + (e.y * rect.height) / 100 }));
}
