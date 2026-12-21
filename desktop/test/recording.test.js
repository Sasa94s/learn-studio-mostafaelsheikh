"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { describeSources, pickSource, displayFor, createCursorPoller } = require("../src/recording");

const sources = [
  { id: "window:12:0", name: "Safari", display_id: "", thumbnail: { toDataURL: () => "data:image/png;base64,AA" } },
  { id: "screen:1:0", name: "Entire Screen", display_id: "1" },
  { id: "screen:2:0", name: "Screen 2", display_id: "2" },
];

test("describes sources for the page's picker", () => {
  assert.deepStrictEqual(describeSources(sources)[0], { id: "window:12:0", name: "Safari", kind: "window", displayId: null, thumbnail: "data:image/png;base64,AA" });
  assert.strictEqual(describeSources(sources)[2].kind, "screen");
});

test("picks the chosen source, else the first screen", () => {
  assert.strictEqual(pickSource(sources, "screen:2:0").id, "screen:2:0");
  assert.strictEqual(pickSource(sources, "gone").id, "screen:1:0");
  assert.strictEqual(pickSource([], "x"), null);
});

test("finds the display of a screen source", () => {
  const displays = [{ id: 1, bounds: {} }, { id: 2, bounds: {} }];
  assert.strictEqual(displayFor(sources[2], displays, displays[0]).id, 2);
  assert.strictEqual(displayFor(sources[0], displays, displays[0]), null);
});

test("samples the cursor relative to the display, skipping pauses and repeats", () => {
  let clock = 1000;
  let tick = null;
  let point = { x: 1600, y: 100 };
  const poller = createCursorPoller({
    getPoint: () => point,
    bounds: { x: 1512, y: 0, width: 1920, height: 1080 },
    scale: 1,
    now: () => clock,
    setTimer: (fn) => ((tick = fn), 1),
    clearTimer: () => {},
  });
  poller.start();
  clock += 16;
  tick(); // same point: skipped
  point = { x: 1000, y: 2000 }; // off the display: clamped
  clock += 16;
  tick();
  poller.pause();
  clock += 5000;
  point = { x: 1700, y: 500 };
  tick(); // paused
  poller.resume();
  clock += 20;
  tick();
  assert.deepStrictEqual(poller.stop(), {
    width: 1920,
    height: 1080,
    scale: 1,
    samples: [
      { t: 0, x: 88, y: 100 },
      { t: 32, x: 0, y: 1080 },
      { t: 52, x: 188, y: 500 },
    ],
  });
});
