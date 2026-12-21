import { describe, expect, it } from "vitest";
import { CursorRecorder, REDACTED_KEY, cursorAt, isSensitiveField, parseCursorTrack, sliceCursorTrack, toCursorEvents } from "./cursorTrack";

describe("cursor track", () => {
  it("thins moves but keeps where the pointer stopped", () => {
    const r = new CursorRecorder(1000, 500);
    r.move(0, 10, 10);
    r.move(5, 11, 10); // too soon: pending
    r.move(10, 12, 10); // replaces the pending one
    r.move(40, 12.3, 10); // too short a move
    const t = r.finish(100);
    expect(t.samples).toEqual([
      { t: 0, x: 10, y: 10 },
      { t: 10, x: 12, y: 10 },
    ]);
  });

  it("clamps points to the recorded surface", () => {
    const r = new CursorRecorder(100, 100);
    r.move(0, -5, 500);
    expect(r.finish(1).samples).toEqual([{ t: 0, x: 0, y: 100 }]);
  });

  it("records clicks with release times and closes held buttons", () => {
    const r = new CursorRecorder(800, 600);
    r.move(0, 1, 1);
    r.press(100, 50, 60, "left");
    r.release(180, "left");
    r.press(300, 70, 80, "right", true);
    const t = r.finish(400);
    expect(t.clicks).toEqual([
      { t: 100, x: 50, y: 60, button: "left", up: 180 },
      { t: 300, x: 70, y: 80, button: "right", double: true, up: 400 },
    ]);
    // A press adds a sample at the click point so the path reaches it.
    expect(t.samples.map((s) => s.t)).toEqual([0, 100, 300]);
  });

  it("records keys, skips bare modifiers and repeats, and redacts sensitive fields", () => {
    const r = new CursorRecorder(800, 600);
    r.key(10, { key: "Shift" }, false);
    r.key(20, { key: "s", code: "KeyS", metaKey: true }, false);
    r.key(25, { key: "s", repeat: true }, false);
    r.key(30, { key: "p", code: "KeyP" }, true);
    expect(r.finish(40).keys).toEqual([
      { t: 20, key: "s", code: "KeyS", meta: true },
      { t: 30, key: REDACTED_KEY, redacted: true },
    ]);
  });

  it("knows which fields are sensitive", () => {
    expect(isSensitiveField({ tagName: "input", type: "password" })).toBe(true);
    expect(isSensitiveField({ tagName: "INPUT", type: "text", autocomplete: "cc-number" })).toBe(true);
    expect(isSensitiveField({ tagName: "INPUT", autocomplete: "one-time-code" })).toBe(true);
    expect(isSensitiveField({ tagName: "DIV", noRecord: true })).toBe(true);
    expect(isSensitiveField({ tagName: "TEXTAREA" })).toBe(false);
    expect(isSensitiveField(null)).toBe(false);
  });

  it("interpolates the position at any time", () => {
    const r = new CursorRecorder(1000, 1000);
    r.move(0, 0, 0);
    r.move(100, 100, 200);
    const t = r.finish(100);
    expect(cursorAt(t, -1)).toBeNull();
    expect(cursorAt(t, 50)).toEqual({ x: 50, y: 100 });
    expect(cursorAt(t, 500)).toEqual({ x: 100, y: 200 });
  });

  it("uses whole-screen samples from the Mac app", () => {
    const r = new CursorRecorder(800, 600);
    r.move(0, 5, 5);
    r.press(10, 5, 5, "left");
    r.useScreenSamples(1512, 982, [
      { t: 0, x: 700, y: 400 },
      { t: 50, x: 900, y: 500 },
    ], 2);
    const t = r.finish(60);
    expect(t).toMatchObject({ source: "screen", width: 1512, height: 982, scale: 2 });
    expect(t.samples).toHaveLength(2);
    expect(t.clicks).toHaveLength(1);
  });

  it("parses stored tracks, dropping bad entries and sorting", () => {
    const t = parseCursorTrack({
      version: 1,
      width: 10,
      height: 10,
      samples: [{ t: 5, x: 1, y: 1 }, { t: 1, x: 2, y: 2 }, { t: "x" }],
      clicks: [{ t: 1, x: 1, y: 1, button: "nope", up: 0 }],
      keys: [{ t: 2, key: "secret", redacted: true }],
    });
    expect(t?.samples.map((s) => s.t)).toEqual([1, 5]);
    expect(t?.clicks).toEqual([{ t: 1, x: 1, y: 1, button: "left" }]);
    expect(t?.keys).toEqual([{ t: 2, key: REDACTED_KEY, redacted: true }]);
    expect(parseCursorTrack({ version: 2, width: 1, height: 1 })).toBeNull();
  });

  it("converts to SmartFocus events in seconds and percent", () => {
    const r = new CursorRecorder(200, 100);
    r.move(0, 0, 0);
    r.move(1000, 100, 50);
    r.press(1000, 100, 50, "left");
    r.key(1500, { key: "a" }, false);
    const ev = toCursorEvents(r.finish(2000), 500);
    expect(ev).toEqual([
      { t: 0.5, x: 0, y: 0, kind: "move" },
      { t: 1.5, x: 50, y: 50, kind: "move" },
      { t: 1.5, x: 50, y: 50, kind: "click" },
      { t: 2, x: 50, y: 50, kind: "key" },
    ]);
  });

  it("slices a time range and shifts it to zero", () => {
    const r = new CursorRecorder(100, 100);
    r.move(0, 0, 0);
    r.move(100, 100, 0);
    r.press(150, 100, 0, "left");
    r.release(400, "left");
    r.key(300, { key: "x" }, false);
    const s = sliceCursorTrack(r.finish(500), 50, 200);
    expect(s.samples[0]).toEqual({ t: 0, x: 50, y: 0 });
    expect(s.clicks).toEqual([{ t: 100, x: 100, y: 0, button: "left", up: 150 }]);
    expect(s.keys).toEqual([]);
  });
});
