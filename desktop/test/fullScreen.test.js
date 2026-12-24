"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { EventEmitter } = require("node:events");
const { watchFullScreen } = require("../src/fullScreen");

function setUp(native = false) {
  const win = new EventEmitter();
  win.isFullScreen = () => native;
  return { win, watch: watchFullScreen(win) };
}
/** Whether the promise has answered by now. */
const answered = (p) => Promise.race([p.then(() => true), new Promise((r) => setImmediate(() => r(false)))]);

test("on a Mac, the page waits for the window's animation both ways", async () => {
  const { win, watch } = setUp();
  const entered = watch.settled(true);
  win.emit("enter-html-full-screen");
  assert.strictEqual(await answered(entered), false);
  win.emit("enter-full-screen");
  assert.strictEqual(await answered(entered), true);

  win.emit("leave-html-full-screen");
  const left = watch.settled(false);
  assert.strictEqual(await answered(left), false);
  win.emit("leave-full-screen");
  assert.strictEqual(await answered(left), true);
});

test("where the window moves first, there is nothing to wait for", async () => {
  const { win, watch } = setUp();
  win.emit("enter-full-screen");
  win.emit("enter-html-full-screen");
  assert.strictEqual(await answered(watch.settled(true)), true);
  win.emit("leave-full-screen");
  win.emit("leave-html-full-screen");
  assert.strictEqual(await answered(watch.settled(false)), true);
});

test("a window the person made full screen does not move", async () => {
  const { win, watch } = setUp(true);
  win.emit("enter-html-full-screen");
  assert.strictEqual(await answered(watch.settled(true)), true);
  win.emit("leave-html-full-screen");
  assert.strictEqual(await answered(watch.settled(false)), true);
});

test("a window that never reports is not waited for forever", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { win, watch } = setUp();
  win.emit("enter-html-full-screen");
  const entered = watch.settled(true);
  assert.strictEqual(await answered(entered), false);
  t.mock.timers.tick(3000);
  assert.strictEqual(await answered(entered), true);
});
