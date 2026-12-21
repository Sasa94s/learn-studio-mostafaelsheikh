"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { readBuildInfo, isNewBuild } = require("../src/buildInfo");

test("reads build-info.json and tolerates a missing or broken file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ls-build-"));
  assert.equal(readBuildInfo(dir), null);
  fs.writeFileSync(path.join(dir, "build-info.json"), "{not json");
  assert.equal(readBuildInfo(dir), null);
  fs.writeFileSync(path.join(dir, "build-info.json"), JSON.stringify({ commit: "abc", builtAt: "t1" }));
  assert.deepEqual(readBuildInfo(dir), { commit: "abc", builtAt: "t1" });
});

test("isNewBuild", () => {
  const a = { commit: "abc", builtAt: "t1" };
  assert.equal(isNewBuild(a, null), false, "mid-install: no file yet");
  assert.equal(isNewBuild(a, { ...a }), false);
  assert.equal(isNewBuild(a, { commit: "def", builtAt: "t2" }), true);
  assert.equal(isNewBuild(a, { commit: "abc", builtAt: "t2" }), true, "same commit rebuilt");
  assert.equal(isNewBuild(null, a), true, "started from a build without the file");
});
