/**
 * The cursor track: where the pointer was, what was clicked and which keys were pressed while a
 * recording ran, kept as data next to the screen video instead of being burnt into it. Cursor
 * effects and keystroke callouts (PR G) and SmartFocus auto zoom (PR H) read it.
 *
 * Times are ms from the start of the recording (pauses removed). Positions are px of the recorded
 * surface: the studio window in the browser, the whole display in the Mac app.
 *
 * Privacy: keys are only recorded while the recorder is visibly on, and a key typed in a password
 * or other sensitive field is stored as a redacted dot with no code.
 */

export type CursorButton = "left" | "middle" | "right";

export interface CursorSample {
  t: number;
  x: number;
  y: number;
}

export interface CursorClick {
  t: number;
  x: number;
  y: number;
  button: CursorButton;
  double?: boolean;
  /** When the button was released (ms), for drag and hold effects. */
  up?: number;
}

export interface CursorKey {
  t: number;
  /** KeyboardEvent.key, or "•" when redacted. */
  key: string;
  code?: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  meta?: boolean;
  /** Typed in a password or sensitive field: only the fact that a key was pressed is kept. */
  redacted?: true;
}

export interface CursorTrack {
  version: 1;
  /** Size of the recorded surface in px. */
  width: number;
  height: number;
  /** The studio window (browser, Mac app window) or a whole display (Mac app screen recording). */
  source: "window" | "screen";
  /** devicePixelRatio when it was recorded. */
  scale?: number;
  samples: CursorSample[];
  clicks: CursorClick[];
  keys: CursorKey[];
}

export const REDACTED_KEY = "•";

export function emptyCursorTrack(width: number, height: number, source: CursorTrack["source"] = "window", scale?: number): CursorTrack {
  return { version: 1, width, height, source, ...(scale ? { scale } : {}), samples: [], clicks: [], keys: [] };
}

const BUTTONS: CursorButton[] = ["left", "middle", "right"];

export function buttonName(button: number): CursorButton {
  return BUTTONS[button] ?? "left";
}

/** Keys that are never worth a callout on their own. */
const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "Fn", "AltGraph"]);

export interface SensitiveCheck {
  tagName?: string;
  type?: string;
  autocomplete?: string;
  /** True when the element or an ancestor has `data-no-record`. */
  noRecord?: boolean;
}

const SENSITIVE_AUTOCOMPLETE = /(password|cc-|one-time-code|webauthn)/i;

/** True for a password field, a payment or one-time-code field, or anything marked data-no-record. */
export function isSensitiveField(el: SensitiveCheck | null | undefined): boolean {
  if (!el) return false;
  if (el.noRecord) return true;
  if ((el.tagName ?? "").toUpperCase() === "INPUT" && (el.type ?? "").toLowerCase() === "password") return true;
  return SENSITIVE_AUTOCOMPLETE.test(el.autocomplete ?? "");
}

export interface CursorRecorderOptions {
  /** Drop moves closer together than this (ms). 16 ≈ 60 per second. */
  minIntervalMs?: number;
  /** Drop moves shorter than this (px). */
  minDistancePx?: number;
}

/**
 * Collects cursor events into a track. It knows nothing about the DOM; the recording session
 * feeds it with times from its own clock (which skips pauses), see attachCursorRecorder.
 */
export class CursorRecorder {
  private track: CursorTrack;
  private readonly minInterval: number;
  private readonly minDistance: number;
  private last: CursorSample | null = null;
  private pending: CursorSample | null = null;
  private down = new Map<CursorButton, CursorClick>();

  constructor(width: number, height: number, source: CursorTrack["source"] = "window", scale?: number, opts: CursorRecorderOptions = {}) {
    this.track = emptyCursorTrack(width, height, source, scale);
    this.minInterval = opts.minIntervalMs ?? 16;
    this.minDistance = opts.minDistancePx ?? 1;
  }

  private clampPoint(x: number, y: number): { x: number; y: number } {
    return {
      x: Math.round(Math.min(Math.max(x, 0), this.track.width)),
      y: Math.round(Math.min(Math.max(y, 0), this.track.height)),
    };
  }

  private push(s: CursorSample) {
    this.track.samples.push(s);
    this.last = s;
    this.pending = null;
  }

  move(t: number, x: number, y: number) {
    const p = { t: Math.round(t), ...this.clampPoint(x, y) };
    const last = this.last;
    const ref = this.pending ?? last;
    if (ref && Math.hypot(p.x - ref.x, p.y - ref.y) < this.minDistance) return;
    if (last && p.t - last.t < this.minInterval) {
      // Keep the latest point in the gap so the path ends where the pointer stopped.
      this.pending = p;
      return;
    }
    this.push(p);
  }

  private flushPending() {
    if (this.pending) this.push(this.pending);
  }

  press(t: number, x: number, y: number, button: CursorButton, double = false) {
    this.flushPending();
    const p = this.clampPoint(x, y);
    if (!this.last || this.last.x !== p.x || this.last.y !== p.y) this.push({ t: Math.round(t), ...p });
    const click: CursorClick = { t: Math.round(t), ...p, button, ...(double ? { double: true } : {}) };
    this.track.clicks.push(click);
    this.down.set(button, click);
  }

  /** Marks the latest click as a double click (the browser's dblclick comes after the second press). */
  markDouble() {
    const last = this.track.clicks[this.track.clicks.length - 1];
    if (last) last.double = true;
  }

  release(t: number, button: CursorButton) {
    const click = this.down.get(button);
    if (!click) return;
    click.up = Math.max(click.t, Math.round(t));
    this.down.delete(button);
  }

  key(t: number, e: { key: string; code?: string; ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean; metaKey?: boolean; repeat?: boolean }, sensitive: boolean) {
    if (e.repeat || MODIFIER_KEYS.has(e.key)) return;
    const k: CursorKey = sensitive
      ? { t: Math.round(t), key: REDACTED_KEY, redacted: true }
      : {
          t: Math.round(t),
          key: e.key,
          ...(e.code ? { code: e.code } : {}),
          ...(e.ctrlKey ? { ctrl: true } : {}),
          ...(e.altKey ? { alt: true } : {}),
          ...(e.shiftKey ? { shift: true } : {}),
          ...(e.metaKey ? { meta: true } : {}),
        };
    this.track.keys.push(k);
  }

  /** Replaces the samples with whole-screen positions from the Mac app (clicks and keys stay). */
  useScreenSamples(width: number, height: number, samples: CursorSample[], scale?: number) {
    this.track = { ...this.track, width, height, source: "screen", ...(scale ? { scale } : {}), samples: [] };
    this.last = null;
    this.pending = null;
    for (const s of samples) this.move(s.t, s.x, s.y);
  }

  finish(t: number): CursorTrack {
    this.flushPending();
    for (const button of [...this.down.keys()]) this.release(t, button);
    return parseCursorTrack(this.track) ?? emptyCursorTrack(this.track.width, this.track.height, this.track.source);
  }
}

function finite(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

const byT = <T extends { t: number }>(a: T, b: T) => a.t - b.t;

/** Validates a stored track and sorts each list by time. Bad entries are dropped. */
export function parseCursorTrack(raw: unknown): CursorTrack | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<CursorTrack>;
  if (r.version !== 1 || !finite(r.width) || !finite(r.height) || r.width <= 0 || r.height <= 0) return null;
  const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const samples = list<CursorSample>(r.samples)
    .filter((s) => s && finite(s.t) && finite(s.x) && finite(s.y))
    .map((s) => ({ t: s.t, x: s.x, y: s.y }))
    .sort(byT);
  const clicks = list<CursorClick>(r.clicks)
    .filter((c) => c && finite(c.t) && finite(c.x) && finite(c.y))
    .map((c) => ({
      t: c.t,
      x: c.x,
      y: c.y,
      button: BUTTONS.includes(c.button) ? c.button : "left",
      ...(c.double ? { double: true } : {}),
      ...(finite(c.up) && c.up >= c.t ? { up: c.up } : {}),
    }))
    .sort(byT);
  const keys = list<CursorKey>(r.keys)
    .filter((k) => k && finite(k.t) && typeof k.key === "string")
    .map((k): CursorKey =>
      k.redacted
        ? { t: k.t, key: REDACTED_KEY, redacted: true }
        : {
            t: k.t,
            key: k.key,
            ...(typeof k.code === "string" ? { code: k.code } : {}),
            ...(k.ctrl ? { ctrl: true } : {}),
            ...(k.alt ? { alt: true } : {}),
            ...(k.shift ? { shift: true } : {}),
            ...(k.meta ? { meta: true } : {}),
          }
    )
    .sort(byT);
  return {
    version: 1,
    width: r.width,
    height: r.height,
    source: r.source === "screen" ? "screen" : "window",
    ...(finite(r.scale) && r.scale > 0 ? { scale: r.scale } : {}),
    samples,
    clicks,
    keys,
  };
}

/** The cursor position at time t (ms), interpolated between samples; null before the first one. */
export function cursorAt(track: CursorTrack, t: number): { x: number; y: number } | null {
  const s = track.samples;
  if (s.length === 0 || t < s[0].t) return null;
  let lo = 0;
  let hi = s.length - 1;
  if (t >= s[hi].t) return { x: s[hi].x, y: s[hi].y };
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = s[lo];
  const b = s[hi];
  const f = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t);
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

/** The SmartFocus shape (PR H): seconds, percent of the frame, one list sorted by time. */
export interface CursorEvent {
  t: number;
  x: number;
  y: number;
  kind: "move" | "click" | "key";
}

export function toCursorEvents(track: CursorTrack, offsetMs = 0): CursorEvent[] {
  const pct = (v: number, size: number) => Math.round((v / size) * 10000) / 100;
  const ev = (t: number, x: number, y: number, kind: CursorEvent["kind"]): CursorEvent => ({
    t: (t + offsetMs) / 1000,
    x: pct(x, track.width),
    y: pct(y, track.height),
    kind,
  });
  const out: CursorEvent[] = [
    ...track.samples.map((s) => ev(s.t, s.x, s.y, "move")),
    ...track.clicks.map((c) => ev(c.t, c.x, c.y, "click")),
    ...track.keys.map((k) => {
      const at = cursorAt(track, k.t) ?? { x: track.width / 2, y: track.height / 2 };
      return ev(k.t, at.x, at.y, "key");
    }),
  ];
  const order = { move: 0, click: 1, key: 2 };
  return out.sort((a, b) => a.t - b.t || order[a.kind] - order[b.kind]);
}

/** Everything between `from` and `to` (ms), shifted to start at 0. For trimming a take. */
export function sliceCursorTrack(track: CursorTrack, from: number, to: number): CursorTrack {
  const keep = <T extends { t: number }>(list: T[]) => list.filter((e) => e.t >= from && e.t <= to).map((e) => ({ ...e, t: e.t - from }));
  const start = cursorAt(track, from);
  const samples = keep(track.samples);
  if (start && (samples.length === 0 || samples[0].t > 0)) samples.unshift({ t: 0, x: Math.round(start.x), y: Math.round(start.y) });
  return {
    ...track,
    samples,
    clicks: keep(track.clicks).map((c) => (c.up !== undefined ? { ...c, up: Math.min(c.up, to) - from } : c)),
    keys: keep(track.keys),
  };
}
