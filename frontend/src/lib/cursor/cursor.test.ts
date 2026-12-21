import { describe, expect, it } from "vitest";
import { demoCursorTrack } from "./demo";
import { activeClicks, clickSoundTimes, cursorDurationMs, cursorFrameAt, prepareCursor } from "./frame";
import { buildKeystrokeCallouts, calloutAt, formatCombo, isShortcut, typedSoFar } from "./keystrokes";
import {
  applyPins,
  findStops,
  idleOpacity,
  moveTimes,
  positionAt,
  removeJitter,
  removePin,
  smoothSamples,
  straightenMoves,
  upsertPin,
} from "./path";
import { DEFAULT_CURSOR_EFFECTS, EFFECT_ACCENT, isBlueOrPurple, safeEffectColor, sanitizeCursorEffects } from "./settings";
import type { CursorEffects, CursorKey, CursorSample, CursorTrack } from "./types";

const line = (from: number, to: number, step = 10): CursorSample[] => {
  const out: CursorSample[] = [];
  for (let t = from; t <= to; t += step) out.push({ t, x: t / 10, y: 0 });
  return out;
};

const track = (over: Partial<CursorTrack> = {}): CursorTrack => ({
  version: 1,
  width: 1000,
  height: 600,
  samples: line(0, 1000),
  clicks: [],
  keys: [],
  ...over,
});

const effects = (over: Partial<CursorEffects> = {}): CursorEffects => sanitizeCursorEffects({ ...DEFAULT_CURSOR_EFFECTS, ...over });

describe("cursor settings", () => {
  it("fills defaults and clamps every number", () => {
    expect(sanitizeCursorEffects(undefined)).toEqual(DEFAULT_CURSOR_EFFECTS);
    const s = sanitizeCursorEffects({ scalePercent: 9000, smoothing: -5, highlight: { kind: "nope", radiusPx: 1 }, look: "pointer" });
    expect(s.scalePercent).toBe(300);
    expect(s.smoothing).toBe(0);
    expect(s.highlight.kind).toBe("off");
    expect(s.highlight.radiusPx).toBe(10);
    expect(s.look).toBe("pointer");
  });

  it("never lets a blue or purple glow through", () => {
    expect(isBlueOrPurple("#3b82f6")).toBe(true);
    expect(isBlueOrPurple("#8b5cf6")).toBe(true);
    expect(isBlueOrPurple("#a855f7")).toBe(true);
    expect(isBlueOrPurple(EFFECT_ACCENT)).toBe(false);
    expect(isBlueOrPurple("#ffffff")).toBe(false);
    expect(isBlueOrPurple("#b7e0c8")).toBe(false);
    expect(safeEffectColor("#00f")).toBe(EFFECT_ACCENT);
    expect(safeEffectColor("not a colour")).toBe(EFFECT_ACCENT);
    expect(safeEffectColor("#FFB4A8")).toBe("#ffb4a8");
    expect(sanitizeCursorEffects({ clicks: { color: "#7c3aed" } }).clicks.color).toBe(EFFECT_ACCENT);
  });

  it("keeps only valid path edits, sorted", () => {
    const s = sanitizeCursorEffects({ pins: [{ t: 500, x: 1, y: 2 }, { t: "x" }, { t: 100, x: 3, y: 4 }] });
    expect(s.pins.map((p) => p.t)).toEqual([100, 500]);
  });
});

describe("cursor path", () => {
  it("interpolates between samples and holds at the ends", () => {
    const s = [
      { t: 0, x: 0, y: 0 },
      { t: 100, x: 100, y: 50 },
    ];
    expect(positionAt(s, 50)).toEqual({ x: 50, y: 25 });
    expect(positionAt(s, -10)).toEqual({ x: 0, y: 0 });
    expect(positionAt(s, 500)).toEqual({ x: 100, y: 50 });
    expect(positionAt([], 0)).toBeNull();
  });

  it("holds the cursor still through small tremor and keeps real moves", () => {
    const shaky = [0, 1, -1, 2, -2, 1, 40, 41].map((x, i) => ({ t: i * 10, x, y: 0 }));
    const out = removeJitter(shaky, 3);
    expect(out.slice(0, 6).every((s) => s.x === 0)).toBe(true);
    expect(out[6].x).toBe(40);
    expect(out[7].x).toBe(40);
    expect(shaky[1].x).toBe(1); // the recording is not changed
  });

  it("smooths a zig-zag and keeps the endpoints", () => {
    const zig = Array.from({ length: 50 }, (_, i) => ({ t: i * 10, x: i * 5, y: i % 2 ? 10 : -10 }));
    const out = smoothSamples(zig, 60);
    const spread = (s: CursorSample[]) => Math.max(...s.slice(5, 45).map((p) => Math.abs(p.y)));
    expect(spread(out)).toBeLessThan(spread(zig) / 3);
    expect(out[0]).toEqual(zig[0]);
    expect(out[49]).toEqual(zig[49]);
    expect(smoothSamples(zig, 0)).toEqual(zig);
  });

  it("finds the stops, including every click", () => {
    const s = [...line(0, 200).map((p) => ({ ...p, x: 0 })), ...line(210, 400), ...line(410, 700).map((p) => ({ ...p, x: 40 }))];
    const stops = findStops(s, [{ t: 300, x: 30, y: 0, button: "left" }], 2);
    expect(stops[0]).toMatchObject({ start: 0, x: 0 });
    expect(stops.some((st) => st.start === 300 && st.x === 30)).toBe(true);
    expect(Math.abs(stops[stops.length - 1].x - 40)).toBeLessThanOrEqual(2);
  });

  it("straightens the wandering move between two stops", () => {
    const s: CursorSample[] = [];
    for (let t = 0; t <= 200; t += 10) s.push({ t, x: 0, y: 0 });
    for (let t = 210; t < 500; t += 10) s.push({ t, x: (t - 200) / 3, y: Math.sin(t / 30) * 40 });
    for (let t = 500; t <= 800; t += 10) s.push({ t, x: 100, y: 0 });
    const out = straightenMoves(s, [], 2);
    const middle = out.filter((p) => p.t > 220 && p.t < 480);
    expect(Math.max(...middle.map((p) => Math.abs(p.y)))).toBeLessThan(1e-9);
    expect(middle.every((p, i) => i === 0 || p.x >= middle[i - 1].x)).toBe(true);
  });

  it("pins a time to an exact point and blends back", () => {
    const out = applyPins(line(0, 1000), [{ t: 500, x: 50, y: 30 }], 200);
    expect(positionAt(out, 500)).toEqual({ x: 50, y: 30 });
    expect(positionAt(out, 400)!.y).toBeCloseTo(15, 5);
    expect(positionAt(out, 800)!.y).toBe(0);
  });

  it("adds, moves and removes path edits", () => {
    let pins = upsertPin([], { t: 400, x: 1, y: 1 });
    pins = upsertPin(pins, { t: 450, x: 5, y: 5 });
    expect(pins).toEqual([{ t: 450, x: 5, y: 5 }]);
    pins = upsertPin(pins, { t: 900, x: 2, y: 2 });
    expect(pins).toHaveLength(2);
    expect(removePin(pins, 460)).toEqual([{ t: 900, x: 2, y: 2 }]);
  });

  it("fades an idle cursor out and brings it back on the next move", () => {
    const s = [...line(0, 100), ...line(110, 3000).map((p) => ({ ...p, x: 10 })), { t: 3010, x: 50, y: 0 }];
    const moves = moveTimes(s);
    expect(idleOpacity(moves, [], 500, 1000)).toBe(1);
    expect(idleOpacity(moves, [], 1250, 1000)).toBeCloseTo(0.5, 1);
    expect(idleOpacity(moves, [], 2000, 1000)).toBe(0);
    expect(idleOpacity(moves, [], 3010, 1000)).toBe(1);
    expect(idleOpacity(moves, [2000], 2100, 1000)).toBe(1);
    expect(idleOpacity(moves, [], 2000, 0)).toBe(1);
  });
});

describe("keystroke callouts", () => {
  const ks = DEFAULT_CURSOR_EFFECTS.keystrokes;
  const k = (t: number, key: string, mods: Partial<CursorKey> = {}): CursorKey => ({ t, key, ...mods });

  it("labels shortcuts the Mac and the Windows way", () => {
    const cmdShiftP = k(0, "P", { code: "KeyP", meta: true, shift: true });
    expect(formatCombo(cmdShiftP, "mac")).toBe("⇧ ⌘ P");
    expect(formatCombo(k(0, "s", { ctrl: true, shift: true, code: "KeyS" }), "windows")).toBe("Ctrl + Shift + S");
    expect(formatCombo(k(0, "∂", { alt: true, code: "KeyD" }), "mac")).toBe("⌥ D");
    expect(formatCombo(k(0, "Enter"), "mac")).toBe("↩");
    expect(isShortcut(k(0, "a"))).toBe(false);
    expect(isShortcut(k(0, "A", { shift: true }))).toBe(false);
    expect(isShortcut(k(0, "Escape"))).toBe(true);
  });

  it("joins a burst of typing, takes back Backspace, and splits on a pause", () => {
    const keys = [k(0, "S", { shift: true }), k(100, "Shift"), k(150, "q"), k(300, "l"), k(400, "x"), k(500, "Backspace"), k(3000, "o"), k(3100, "k")];
    const callouts = buildKeystrokeCallouts(keys, ks);
    expect(callouts.map((c) => c.label)).toEqual(["Sql", "ok"]);
    expect(callouts[0].kind).toBe("text");
    expect(callouts[0].end).toBe(500 + ks.holdMs);
  });

  it("counts repeats of the same shortcut and keeps callouts from overlapping", () => {
    const keys = [k(0, "z", { meta: true, code: "KeyZ" }), k(300, "z", { meta: true, code: "KeyZ" }), k(600, "Enter")];
    const callouts = buildKeystrokeCallouts(keys, ks);
    expect(callouts.map((c) => c.label)).toEqual(["⌘ Z ×2", "↩"]);
    expect(callouts[0].end).toBe(600);
  });

  it("shows only dots for redacted keys and can hide typing", () => {
    const keys = [k(0, "•", { redacted: true }), k(100, "•", { redacted: true }), k(2000, "c", { ctrl: true, code: "KeyC" }), k(4000, "x")];
    expect(buildKeystrokeCallouts(keys, ks).map((c) => c.label)).toEqual(["••", "⌃ C", "x"]);
    expect(buildKeystrokeCallouts(keys, { ...ks, showTyping: false }).map((c) => c.label)).toEqual(["⌃ C"]);
    expect(buildKeystrokeCallouts(keys, { ...ks, enabled: false })).toEqual([]);
  });

  it("marks Arabic typing right-to-left and shows only what was typed so far", () => {
    const keys = [k(0, "س"), k(100, "ل"), k(200, "ا"), k(300, "م")];
    const [c] = buildKeystrokeCallouts(keys, ks);
    expect(c.label).toBe("سلام");
    expect(c.rtl).toBe(true);
    expect(typedSoFar(keys, c, 150, ks)).toBe("سل");
    expect(calloutAt([c], 50)?.callout).toBe(c);
    expect(calloutAt([c], c.end + 1)).toBeNull();
  });
});

describe("cursor frame", () => {
  it("plays each click effect for its duration, honouring left-only", () => {
    const t = track({
      clicks: [
        { t: 100, x: 10, y: 0, button: "left" },
        { t: 200, x: 20, y: 0, button: "right" },
      ],
    });
    const p = prepareCursor(t, effects());
    expect(activeClicks(p, 50)).toHaveLength(0);
    expect(activeClicks(p, 250).map((c) => c.button)).toEqual(["left", "right"]);
    expect(activeClicks(p, 250)[0].progress).toBeCloseTo(0.3);
    expect(activeClicks(p, 900)).toHaveLength(0);
    const leftOnly = prepareCursor(t, effects({ clicks: { ...DEFAULT_CURSOR_EFFECTS.clicks, leftOnly: true, sound: true } }));
    expect(activeClicks(leftOnly, 250).map((c) => c.button)).toEqual(["left"]);
    expect(clickSoundTimes(leftOnly)).toEqual([100]);
    expect(clickSoundTimes(p)).toEqual([]);
  });

  it("puts the cursor exactly on each recorded click, however smooth the path", () => {
    const demo = demoCursorTrack();
    const p = prepareCursor(demo, effects({ smoothing: 100, straightenMoves: true }));
    for (const c of demo.clicks) {
      const f = cursorFrameAt(p, c.t);
      expect(f.x).toBeCloseTo(c.x, 6);
      expect(f.y).toBeCloseTo(c.y, 6);
      expect(f.pressed).toBe(true);
      expect(f.scale).toBeLessThan(1);
    }
  });

  it("builds the demo's callouts and frame state", () => {
    const demo = demoCursorTrack();
    const p = prepareCursor(demo, effects({ highlight: { ...DEFAULT_CURSOR_EFFECTS.highlight, kind: "spotlight" } }));
    expect(p.callouts.map((c) => c.label)).toEqual(["hello", "⌘ S"]);
    const f = cursorFrameAt(p, 5500);
    expect(f.callout?.label).toBe("⌘ S");
    expect(f.highlight.kind).toBe("spotlight");
    expect(cursorDurationMs(demo, p)).toBeGreaterThanOrEqual(8200);
    const hidden = cursorFrameAt(prepareCursor(demo, effects({ look: "hidden" })), 1000);
    expect(hidden.opacity).toBe(0);
  });

  it("applies the author's path edit over the recording", () => {
    const p = prepareCursor(track(), effects({ smoothing: 0, jitterPx: 0, pins: [{ t: 500, x: 70, y: 90 }] }));
    const f = cursorFrameAt(p, 500);
    expect([f.x, f.y]).toEqual([70, 90]);
  });
});
