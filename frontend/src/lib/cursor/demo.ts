/**
 * A short made-up cursor track for the Cursor effects panel, so the effects can be tried before
 * anything is recorded: the cursor moves to a button, clicks it, types a word, then presses a
 * shortcut. It is generated, not recorded, and never goes into a kit.
 */
import type { CursorTrack } from "./types";

export const DEMO_TRACK_SIZE = { width: 1280, height: 720 };

/** A deterministic hand-like wobble, so the jitter and smoothing settings have something to fix. */
function wobble(i: number): number {
  return Math.sin(i * 1.7) * 1.6 + Math.sin(i * 0.37) * 1.1;
}

export function demoCursorTrack(): CursorTrack {
  const samples: CursorTrack["samples"] = [];
  const waypoints = [
    { t: 0, x: 240, y: 560 },
    { t: 900, x: 250, y: 556 },
    { t: 1700, x: 640, y: 300 },
    { t: 2600, x: 642, y: 302 },
    { t: 3400, x: 980, y: 470 },
    { t: 6200, x: 982, y: 468 },
    { t: 7000, x: 520, y: 520 },
    { t: 8200, x: 520, y: 520 },
  ];
  let i = 0;
  for (let w = 0; w + 1 < waypoints.length; w++) {
    const a = waypoints[w];
    const b = waypoints[w + 1];
    for (let t = a.t; t < b.t; t += 16) {
      const k = (t - a.t) / (b.t - a.t);
      // A slight curve, as a real hand draws it.
      const bow = Math.sin(k * Math.PI) * Math.min(40, Math.hypot(b.x - a.x, b.y - a.y) * 0.1);
      samples.push({ t, x: a.x + (b.x - a.x) * k + bow * 0.4 + wobble(i), y: a.y + (b.y - a.y) * k - bow + wobble(i + 11) });
      i++;
    }
  }
  const end = waypoints[waypoints.length - 1];
  samples.push({ t: end.t, x: end.x, y: end.y });
  const typed = "hello".split("").map((key, n) => ({ t: 3700 + n * 140, key, code: `Key${key.toUpperCase()}` }));
  return {
    version: 1,
    ...DEMO_TRACK_SIZE,
    source: "window",
    scale: 1,
    samples,
    clicks: [
      { t: 2200, x: 641, y: 301, button: "left", up: 2300 },
      { t: 3550, x: 981, y: 469, button: "left", double: true, up: 3640 },
      { t: 7600, x: 520, y: 520, button: "right", up: 7680 },
    ],
    keys: [
      ...typed,
      { t: 4500, key: "Backspace", code: "Backspace" },
      { t: 4650, key: "o", code: "KeyO" },
      { t: 5400, key: "Meta", code: "MetaLeft", meta: true },
      { t: 5450, key: "s", code: "KeyS", meta: true },
    ],
  };
}
