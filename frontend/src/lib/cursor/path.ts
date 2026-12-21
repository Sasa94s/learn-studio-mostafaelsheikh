/**
 * Cursor path clean-up: jitter removal, smoothing, straight moves between stops, idle hiding
 * and path edits (pins). Each step takes samples and returns new ones; the recorded track is
 * never changed. Clicks always land where they were recorded, so smoothing can't make a click
 * look like it missed its button.
 */
import type { CursorClick, CursorPin, CursorSample } from "./types";

/** How far either side of a pin or a click the path blends back to the recording. */
export const PIN_WINDOW_MS = 250;
/** A cursor that stays within the jitter radius this long counts as stopped. */
export const STOP_MIN_MS = 120;
/** How long the idle cursor takes to fade out and back in. */
export const IDLE_FADE_MS = 300;

/** Index of the last sample at or before t (−1 when t is before the first sample). */
export function sampleIndexAt(samples: CursorSample[], t: number): number {
  let lo = 0;
  let hi = samples.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= t) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** The cursor position at time t, linearly between samples and held at both ends. */
export function positionAt(samples: CursorSample[], t: number): { x: number; y: number } | null {
  if (samples.length === 0) return null;
  const i = sampleIndexAt(samples, t);
  if (i < 0) return { x: samples[0].x, y: samples[0].y };
  if (i >= samples.length - 1) return { x: samples[i].x, y: samples[i].y };
  const a = samples[i];
  const b = samples[i + 1];
  const k = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Drop hand tremor: while the cursor stays within `radiusPx` of where it settled, it is held
 * there. A real move (past the radius) is kept as recorded.
 */
export function removeJitter(samples: CursorSample[], radiusPx: number): CursorSample[] {
  if (radiusPx <= 0 || samples.length < 2) return samples.map((s) => ({ ...s }));
  let anchor = samples[0];
  return samples.map((s) => {
    if (dist(s, anchor) > radiusPx) anchor = s;
    return { t: s.t, x: anchor.x, y: anchor.y };
  });
}

/** The smoothing window in ms for a 0 to 100 smoothing amount. */
export function smoothingWindowMs(amount: number): number {
  return Math.max(0, Math.min(100, amount)) * 3;
}

/**
 * Weighted moving average over a time window either side of each sample (triangle weights),
 * so a fast flick and a slow drift are both evened out by the same time span.
 */
export function smoothSamples(samples: CursorSample[], amount: number): CursorSample[] {
  const half = smoothingWindowMs(amount) / 2;
  if (half <= 0 || samples.length < 3) return samples.map((s) => ({ ...s }));
  const out: CursorSample[] = [];
  let lo = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    while (samples[lo].t < s.t - half) lo++;
    let wx = 0;
    let wy = 0;
    let w = 0;
    for (let j = lo; j < samples.length && samples[j].t <= s.t + half; j++) {
      const wt = 1 - Math.abs(samples[j].t - s.t) / (half + 1);
      wx += samples[j].x * wt;
      wy += samples[j].y * wt;
      w += wt;
    }
    out.push({ t: s.t, x: wx / w, y: wy / w });
  }
  // The first and last positions stay where they were recorded.
  out[0] = { ...samples[0] };
  out[out.length - 1] = { ...samples[samples.length - 1] };
  return out;
}

export interface Stop {
  start: number;
  end: number;
  x: number;
  y: number;
}

/**
 * Where the cursor rests: runs of samples within `radiusPx` of each other for at least
 * `STOP_MIN_MS`, plus every click (a click is always a stop). Sorted and merged.
 */
export function findStops(samples: CursorSample[], clicks: CursorClick[], radiusPx: number): Stop[] {
  const stops: Stop[] = [];
  const r = Math.max(1, radiusPx);
  let i = 0;
  while (i < samples.length) {
    let j = i;
    while (j + 1 < samples.length && dist(samples[j + 1], samples[i]) <= r) j++;
    if (samples[j].t - samples[i].t >= STOP_MIN_MS || i === 0 || j === samples.length - 1) {
      stops.push({ start: samples[i].t, end: samples[j].t, x: samples[i].x, y: samples[i].y });
    }
    i = j + 1;
  }
  for (const c of clicks) stops.push({ start: c.t, end: c.up ?? c.t, x: c.x, y: c.y });
  stops.sort((a, b) => a.start - b.start);
  const merged: Stop[] = [];
  for (const s of stops) {
    const last = merged[merged.length - 1];
    if (last && s.start <= last.end) {
      last.end = Math.max(last.end, s.end);
    } else {
      merged.push({ ...s });
    }
  }
  return merged;
}

export function easeInOutCubic(k: number): number {
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
}

/**
 * Replace each move between two stops with a straight, eased glide from one to the next, the
 * way a tutorial cursor looks when the author did not wander. Drags (a click held while moving)
 * keep their recorded path.
 */
export function straightenMoves(samples: CursorSample[], clicks: CursorClick[], radiusPx: number): CursorSample[] {
  const stops = findStops(samples, clicks, radiusPx);
  if (stops.length < 2) return samples.map((s) => ({ ...s }));
  const dragging = (t: number) => clicks.some((c) => c.up !== undefined && t > c.t && t < c.up);
  let k = 0;
  return samples.map((s) => {
    while (k + 1 < stops.length && stops[k + 1].start <= s.t) k++;
    const a = stops[k];
    const b = stops[k + 1];
    if (!b || s.t <= a.end || s.t < a.start || dragging(s.t)) {
      return s.t >= a.start && s.t <= a.end ? { t: s.t, x: a.x, y: a.y } : { ...s };
    }
    const span = b.start - a.end;
    const p = span <= 0 ? 1 : easeInOutCubic((s.t - a.end) / span);
    return { t: s.t, x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p };
  });
}

/**
 * Pull the path to each target (a click or a path edit) at its time, blending back to the
 * path within `PIN_WINDOW_MS` either side.
 */
export function applyPins(samples: CursorSample[], pins: CursorPin[], windowMs: number = PIN_WINDOW_MS): CursorSample[] {
  if (pins.length === 0 || samples.length === 0) return samples.map((s) => ({ ...s }));
  const base = samples;
  const out = samples.map((s) => ({ ...s }));
  for (const pin of pins) {
    const at = positionAt(base, pin.t);
    if (!at) continue;
    const dx = pin.x - at.x;
    const dy = pin.y - at.y;
    if (dx === 0 && dy === 0) continue;
    for (const s of out) {
      const d = Math.abs(s.t - pin.t);
      if (d >= windowMs) continue;
      const w = 1 - d / windowMs;
      s.x += dx * w;
      s.y += dy * w;
    }
  }
  // Insert a sample at each pin time so the cursor is exactly on target there.
  for (const pin of pins) {
    const i = sampleIndexAt(out, pin.t);
    if (i >= 0 && out[i].t === pin.t) {
      out[i] = { t: pin.t, x: pin.x, y: pin.y };
    } else {
      out.splice(i + 1, 0, { t: pin.t, x: pin.x, y: pin.y });
    }
  }
  return out;
}

/** Add or move the path edit nearest to t (within half a pin window), or add a new one. */
export function upsertPin(pins: CursorPin[], pin: CursorPin): CursorPin[] {
  const near = pins.findIndex((p) => Math.abs(p.t - pin.t) < PIN_WINDOW_MS / 2);
  const next = near >= 0 ? pins.map((p, i) => (i === near ? { ...pin } : p)) : [...pins, { ...pin }];
  return next.sort((a, b) => a.t - b.t);
}

export function removePin(pins: CursorPin[], t: number): CursorPin[] {
  return pins.filter((p) => Math.abs(p.t - t) >= PIN_WINDOW_MS / 2);
}

/** Times at which the cursor started moving again after resting, plus the first sample. */
export function moveTimes(samples: CursorSample[], epsilonPx = 0.5): number[] {
  const times: number[] = [];
  for (let i = 1; i < samples.length; i++) {
    if (dist(samples[i], samples[i - 1]) > epsilonPx) times.push(samples[i].t);
  }
  return times;
}

/**
 * Cursor opacity for "hide when idle": 1 while moving, fading to 0 once the cursor has been
 * still for `hideAfterMs`, and back to 1 as soon as it moves or clicks again.
 */
export function idleOpacity(moves: number[], clickTimes: number[], t: number, hideAfterMs: number): number {
  if (hideAfterMs <= 0) return 1;
  const lastBefore = (list: number[]) => {
    let lo = 0;
    let hi = list.length - 1;
    let found = -Infinity;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid] <= t) {
        found = list[mid];
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return found;
  };
  const last = Math.max(lastBefore(moves), lastBefore(clickTimes), 0);
  const still = t - last;
  if (still <= hideAfterMs) return 1;
  return Math.max(0, 1 - (still - hideAfterMs) / IDLE_FADE_MS);
}
