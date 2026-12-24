"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { COMMANDS, createRecordingControls, statusTitle } = require("../src/recordingControls");

function setUp({ taken = [] } = {}) {
  const keys = new Map();
  const log = { sent: [], awake: [], titles: [], menus: [], destroyed: 0 };
  const controls = createRecordingControls({
    globalShortcut: {
      register: (key, fn) => {
        if (taken.includes(key)) throw new Error("taken");
        keys.set(key, fn);
      },
      unregister: (key) => keys.delete(key),
    },
    makeTray: () => ({ setTitle: (t) => log.titles.push(t), setToolTip() {}, setContextMenu: (m) => log.menus.push(m), destroy: () => log.destroyed++ }),
    buildMenu: (items) => items,
    send: (c) => log.sent.push(c),
    keepAwake: (on) => log.awake.push(on),
  });
  return { controls, keys, log };
}

test("shows the time in the menu bar", () => {
  assert.strictEqual(statusTitle({ paused: false, elapsedMs: 133_900 }), "● 02:13");
  assert.strictEqual(statusTitle({ paused: true, elapsedMs: 3_661_000 }), "❚❚ 1:01:01");
});

test("takes the shortcuts only while a take runs", () => {
  const { controls, keys, log } = setUp();
  controls.update(null);
  assert.strictEqual(keys.size, 0);
  controls.update({ paused: false, elapsedMs: 0, warning: null });
  controls.update({ paused: false, elapsedMs: 1000, warning: null });
  assert.strictEqual(keys.size, COMMANDS.length);
  assert.strictEqual(log.menus.length, 1, "an open menu is left alone while only the time changes");
  keys.get("Control+Alt+Command+R")();
  controls.update({ paused: true, elapsedMs: 1000, warning: "No sound" });
  assert.deepStrictEqual(log.menus[1].map((i) => i.label), ["No sound", undefined, "Resume", "Say It Again", "Mark This Moment", "Stop Recording"]);
  log.menus[1][5].click();
  assert.deepStrictEqual(log.sent, ["again", "stop"]);
  controls.update(null);
  controls.end();
  assert.strictEqual(keys.size, 0);
  assert.strictEqual(log.destroyed, 1);
  assert.deepStrictEqual(log.awake, [true, false]);
});

test("a shortcut another app owns does not stop the rest", () => {
  const { controls, keys } = setUp({ taken: ["Control+Alt+Command+P"] });
  controls.update({ paused: false, elapsedMs: 0, warning: null });
  assert.strictEqual(keys.size, COMMANDS.length - 1);
});
