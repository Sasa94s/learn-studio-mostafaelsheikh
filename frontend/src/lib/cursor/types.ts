/**
 * Cursor effects (Camtasia parity group G): the settings a screen-recording clip carries for
 * its cursor, and the recorded cursor track they read. The track itself comes from the
 * recorder (group F, `lib/recording/cursorTrack.ts`); this module only describes the fields it
 * reads, so the effects never change what was recorded. Everything here is data, so a kit
 * export renders the same frames every time.
 */

export type MouseButton = "left" | "right" | "middle";

export interface CursorSample {
  /** Milliseconds from the start of the clip. */
  t: number;
  x: number;
  y: number;
}

export interface CursorClick extends CursorSample {
  button: MouseButton;
  double?: boolean;
  /** Release time in ms, when the recorder knows it (drags and holds). */
  up?: number;
}

export interface CursorKey {
  t: number;
  /** `KeyboardEvent.key`. */
  key: string;
  code?: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  meta?: boolean;
  /** Typed in a password or other sensitive field: the recorder stores "•" and no code. */
  redacted?: true;
}

/** The recorded cursor track, in recorded pixels, every list sorted by `t`. */
export interface CursorTrack {
  version: 1;
  width: number;
  height: number;
  source?: "window" | "screen";
  scale?: number;
  samples: CursorSample[];
  clicks: CursorClick[];
  keys: CursorKey[];
}

export interface CursorPin {
  t: number;
  x: number;
  y: number;
}

export type CursorLook = "arrow" | "pointer" | "dot" | "hidden";
export type HighlightKind = "off" | "halo" | "spotlight" | "magnify";
export type ClickEffectKind = "off" | "ring" | "ripple" | "dot";
export type KeystrokePosition = "bottom-center" | "bottom-left" | "bottom-right" | "top-center" | "near-cursor";
export type KeyLabelStyle = "mac" | "windows";

export interface CursorEffects {
  version: 1;
  /** Which cursor image to draw over the recording. "hidden" draws none. */
  look: CursorLook;
  /** Cursor size, 50 to 300 percent of the recorded size. */
  scalePercent: number;
  /** 0 keeps the raw path; 100 is the smoothest. */
  smoothing: number;
  /** Moves shorter than this many px (while the cursor is otherwise still) are jitter and dropped. */
  jitterPx: number;
  /** Replace each move between two stops with a straight, eased glide. */
  straightenMoves: boolean;
  /** Fade the cursor out after it has been still for this many ms; 0 never hides it. */
  hideIdleAfterMs: number;
  /**
   * Path edits made on the canvas: the cursor is pulled to (x, y) at time t, blending back to
   * the recorded path within `PIN_WINDOW_MS`. The recording itself never changes.
   */
  pins: CursorPin[];
  highlight: {
    kind: HighlightKind;
    /** Halo or spotlight radius, or the lens radius, in recorded px. */
    radiusPx: number;
    /** Halo fill, or the spotlight's dim amount (0 to 90 percent). */
    opacityPercent: number;
    /** Lens zoom, 120 to 400 percent. */
    magnifyPercent: number;
    color: string;
  };
  clicks: {
    kind: ClickEffectKind;
    color: string;
    /** How big a ring grows, in recorded px. */
    radiusPx: number;
    durationMs: number;
    /** Only the left button, or every button (right clicks get a second ring style). */
    leftOnly: boolean;
    /** A soft click sound in the preview and the exported audio. */
    sound: boolean;
  };
  keystrokes: {
    enabled: boolean;
    position: KeystrokePosition;
    labelStyle: KeyLabelStyle;
    /** Show plain typing as text, or only shortcuts (keys pressed with Ctrl, Alt or Cmd, plus named keys). */
    showTyping: boolean;
    /** Keys closer together than this join one callout. */
    joinWithinMs: number;
    /** How long a callout stays after its last key. */
    holdMs: number;
    fontSizePx: number;
  };
}
