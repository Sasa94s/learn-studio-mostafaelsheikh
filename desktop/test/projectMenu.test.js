"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { EMPTY, parseProjectMenu, fileMenu } = require("../src/projectMenu");

test("drops malformed menu state from the page", () => {
  assert.deepEqual(parseProjectMenu(null), EMPTY);
  const s = parseProjectMenu({ recent: [{ id: "project_1", name: "A" }, { id: "../x", name: "B" }, { id: "ok" }], open: "yes", tabs: "3", canWrite: true });
  assert.deepEqual(s, { recent: [{ id: "project_1", name: "A" }], open: false, tabs: 0, canWrite: true, canRevert: false });
});

test("lists recent projects and sends their id", () => {
  const sent = [];
  const menu = fileMenu(parseProjectMenu({ recent: [{ id: "project_1", name: "A & B" }], open: true, canWrite: true }), (c) => sent.push(c));
  const recent = menu.submenu.find((i) => i.label === "Open Recent");
  assert.equal(recent.submenu[0].label, "A && B");
  recent.submenu[0].click();
  assert.deepEqual(sent, [{ type: "file", command: "open-recent", id: "project_1" }]);
});

test("project items are off with no project open, but New and Open stay on", () => {
  const menu = fileMenu({ ...EMPTY, canWrite: true }, () => {});
  const on = (label) => menu.submenu.find((i) => i.label === label).enabled !== false;
  assert.equal(on("Save"), false);
  assert.equal(on("Close Project"), false);
  assert.equal(on("New Project…"), true);
  assert.equal(on("Open Project…"), true);
});

test("moving between projects needs another open tab", () => {
  const next = (state) => fileMenu(parseProjectMenu(state), () => {}).submenu.find((i) => i.label === "Next Project").enabled;
  assert.equal(next({ open: true, tabs: 1 }), false);
  assert.equal(next({ open: true, tabs: 2 }), true);
  // On the start screen one open tab is enough.
  assert.equal(next({ open: false, tabs: 1 }), true);
});
