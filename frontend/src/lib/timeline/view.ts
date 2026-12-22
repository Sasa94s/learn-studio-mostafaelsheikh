/**
 * How the docked timeline draws time, following video editors (Final Cut Pro, Premiere Pro,
 * DaVinci Resolve, CapCut): a timecode ruler in minutes, seconds and frames, zoom that keeps
 * labels readable, Fit to show the whole scene, and frame steps for the arrow keys.
 */

/** The studio edits at 25 frames per second, the rate of the kit's caption and cue timings. */
export const EDIT_FPS = 25;
export const FRAME_MS = 1000 / EDIT_FPS;

export const ZOOM_LIMITS = { min: 4, max: 800 } as const; // px per second

/** Timecode MM:SS:FF (hours added past an hour), as video editors show it. */
export function formatTimecode(ms: number, fps = EDIT_FPS): string {
  const totalFrames = Math.max(0, Math.round((ms / 1000) * fps));
  const f = totalFrames % fps;
  const totalSec = Math.floor(totalFrames / fps);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const h = Math.floor(totalSec / 3600);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${h ? `${pad(h)}:` : ""}${pad(m)}:${pad(s)}:${pad(f)}`;
}

/** The nearest frame boundary. */
export function snapToFrame(ms: number): number {
  return Math.round(Math.round(ms / FRAME_MS) * FRAME_MS);
}

/** One frame (or one second with `big`) before or after `ms`, within the scene. */
export function stepFrames(ms: number, direction: 1 | -1, durationMs: number, big = false): number {
  const step = big ? 1000 : FRAME_MS;
  return Math.max(0, Math.min(durationMs, snapToFrame(ms + direction * step)));
}

export function clampZoom(pxPerSec: number): number {
  return Math.min(ZOOM_LIMITS.max, Math.max(ZOOM_LIMITS.min, pxPerSec));
}

/** Zoom that shows the whole scene in `widthPx` (Shift+Z in Final Cut Pro and Resolve). */
export function fitZoom(durationMs: number, widthPx: number): number {
  if (durationMs <= 0 || widthPx <= 0) return 80;
  return clampZoom((widthPx / durationMs) * 1000);
}

/** One zoom step in or out, about 1.5x, like Cmd+= and Cmd+-. */
export function zoomStep(pxPerSec: number, direction: 1 | -1): number {
  return clampZoom(direction > 0 ? pxPerSec * 1.5 : pxPerSec / 1.5);
}

const TICKS_MS = [FRAME_MS, FRAME_MS * 5, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000, 120_000, 300_000, 600_000];

/** The ruler's labelled step: the smallest that keeps labels at least `minPx` apart. */
export function rulerStep(pxPerSec: number, minPx = 64): number {
  for (const t of TICKS_MS) if ((t / 1000) * pxPerSec >= minPx) return t;
  return TICKS_MS[TICKS_MS.length - 1];
}

/** Ruler ticks from 0 to `durationMs`, with a label on each major tick. */
export function rulerTicks(durationMs: number, pxPerSec: number): { ms: number; major: boolean }[] {
  const major = rulerStep(pxPerSec);
  const minor = major / 5;
  const out: { ms: number; major: boolean }[] = [];
  const count = Math.floor(durationMs / minor);
  for (let i = 0; i <= count && i < 5000; i++) out.push({ ms: Math.round(i * minor), major: i % 5 === 0 });
  return out;
}

/**
 * How the timeline scrolls while the playhead moves, as in Premiere Pro's "Timeline Playback
 * Auto-Scrolling": "page" jumps a page when the playhead reaches the edge (the default in most
 * editors), "smooth" keeps the playhead in the middle and moves the clips under it, "off" never
 * scrolls.
 */
export type FollowMode = "page" | "smooth" | "off";
export const FOLLOW_MODES: FollowMode[] = ["page", "smooth", "off"];

/** Room kept before the playhead's right edge, and after it once a page has turned. */
export const FOLLOW_MARGIN_PX = 32;

/**
 * The scroll position that keeps the playhead in view, or null to leave the scroll alone.
 * `xPx` is the playhead's position in the scrolled tracks, `scrollLeft` and `viewPx` the
 * visible part of them. While paused (a seek or a frame step) every mode but "off" only brings
 * a playhead that left the view back into it.
 */
export function followScroll(mode: FollowMode, playing: boolean, xPx: number, scrollLeft: number, viewPx: number): number | null {
  if (mode === "off" || viewPx <= 0) return null;
  const margin = Math.min(FOLLOW_MARGIN_PX, viewPx / 4);
  const inView = xPx >= scrollLeft && xPx <= scrollLeft + viewPx - margin;
  if (playing && mode === "smooth") {
    const next = Math.max(0, xPx - viewPx / 2);
    return Math.abs(next - scrollLeft) >= 0.5 ? next : null;
  }
  if (inView) return null;
  if (playing) return Math.max(0, xPx - margin);
  return Math.max(0, xPx - viewPx / 2);
}
