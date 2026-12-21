/**
 * What the cursor overlay shows at one moment: the cleaned-up cursor position, its opacity and
 * size, the click effects still playing, the highlight and the keystroke callout. `prepareCursor`
 * does the path work once per settings change; `cursorFrameAt` is cheap enough to call on
 * every frame of the preview and of the export.
 */
import { applyPins, idleOpacity, moveTimes, positionAt, removeJitter, smoothSamples, straightenMoves } from "./path";
import { buildKeystrokeCallouts, calloutAt, typedSoFar, type KeystrokeCallout } from "./keystrokes";
import type { CursorClick, CursorEffects, CursorLook, CursorSample, CursorTrack, HighlightKind } from "./types";

export interface PreparedCursor {
  track: CursorTrack;
  effects: CursorEffects;
  /** The cursor path after jitter removal, straightening, smoothing, click pins and path edits. */
  path: CursorSample[];
  moves: number[];
  clickTimes: number[];
  callouts: KeystrokeCallout[];
}

export interface ClickEffectFrame {
  x: number;
  y: number;
  button: CursorClick["button"];
  double: boolean;
  /** 0 when the click happens, 1 when its effect is over. */
  progress: number;
}

export interface CursorFrame {
  t: number;
  x: number;
  y: number;
  look: CursorLook;
  /** 0 to 1, from "hide when idle". */
  opacity: number;
  /** 1 is the recorded size. */
  scale: number;
  /** True while a button is held (from a click's down to its up). */
  pressed: boolean;
  highlight: { kind: HighlightKind; radius: number; opacity: number; magnify: number; color: string };
  clicks: ClickEffectFrame[];
  callout: { label: string; kind: "combo" | "text"; rtl: boolean; opacity: number } | null;
}

/** Run the path clean-up for a track and its settings. */
export function prepareCursor(track: CursorTrack, effects: CursorEffects): PreparedCursor {
  let path = removeJitter(track.samples, effects.jitterPx);
  if (effects.straightenMoves) path = straightenMoves(path, track.clicks, effects.jitterPx);
  path = smoothSamples(path, effects.smoothing);
  // Clicks land exactly where they were recorded; then the author's path edits win.
  path = applyPins(path, track.clicks.map((c) => ({ t: c.t, x: c.x, y: c.y })));
  path = applyPins(path, effects.pins);
  return {
    track,
    effects,
    path,
    moves: moveTimes(path),
    clickTimes: track.clicks.map((c) => c.t),
    callouts: buildKeystrokeCallouts(track.keys, effects.keystrokes),
  };
}

/** Clicks whose effect is playing at t. */
export function activeClicks(prepared: PreparedCursor, t: number): ClickEffectFrame[] {
  const { clicks } = prepared.effects;
  if (clicks.kind === "off") return [];
  const out: ClickEffectFrame[] = [];
  for (const c of prepared.track.clicks) {
    if (c.t > t) break;
    if (clicks.leftOnly && c.button !== "left") continue;
    const progress = (t - c.t) / clicks.durationMs;
    if (progress < 1) out.push({ x: c.x, y: c.y, button: c.button, double: !!c.double, progress });
  }
  return out;
}

export function cursorFrameAt(prepared: PreparedCursor, t: number): CursorFrame {
  const { effects, track } = prepared;
  const pos = positionAt(prepared.path, t) ?? { x: track.width / 2, y: track.height / 2 };
  const pressed = track.clicks.some((c) => t >= c.t && t <= (c.up ?? c.t + 120));
  const shown = calloutAt(prepared.callouts, t);
  return {
    t,
    x: pos.x,
    y: pos.y,
    look: effects.look,
    opacity: effects.look === "hidden" ? 0 : idleOpacity(prepared.moves, prepared.clickTimes, t, effects.hideIdleAfterMs),
    scale: (effects.scalePercent / 100) * (pressed ? 0.9 : 1),
    pressed,
    highlight: {
      kind: effects.highlight.kind,
      radius: effects.highlight.radiusPx,
      opacity: effects.highlight.opacityPercent / 100,
      magnify: effects.highlight.magnifyPercent / 100,
      color: effects.highlight.color,
    },
    clicks: activeClicks(prepared, t),
    callout: shown
      ? {
          label: typedSoFar(track.keys, shown.callout, t, effects.keystrokes),
          kind: shown.callout.kind,
          rtl: shown.callout.rtl,
          opacity: shown.opacity,
        }
      : null,
  };
}

/** Times (ms) of the click sounds to mix into the exported audio, when click sounds are on. */
export function clickSoundTimes(prepared: PreparedCursor): number[] {
  const { clicks } = prepared.effects;
  if (!clicks.sound || clicks.kind === "off") return [];
  return prepared.track.clicks.filter((c) => !clicks.leftOnly || c.button === "left").map((c) => c.t);
}

/** The last moment anything in the overlay changes, for the preview's play range. */
export function cursorDurationMs(track: CursorTrack, prepared?: PreparedCursor): number {
  const last = Math.max(
    track.samples[track.samples.length - 1]?.t ?? 0,
    track.clicks[track.clicks.length - 1]?.t ?? 0,
    track.keys[track.keys.length - 1]?.t ?? 0,
    prepared?.callouts[prepared.callouts.length - 1]?.end ?? 0
  );
  return last;
}
