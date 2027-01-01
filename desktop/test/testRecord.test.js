"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const record = require("../scripts/testRecord");

function tmp(t, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ls-${name}-`));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function repository(t) {
  const dir = tmp(t, "repo");
  const files = { "frontend/page.ts": "1", "frontend/page.test.ts": "1", "shared/schema.json": "{}", "desktop/src/main.js": "1", "desktop/e2e/standins.js": "1", "desktop/e2e/a.e2e.js": "a", "desktop/e2e/b.e2e.js": "b", "docs/x.md": "x" };
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  execFileSync("git", ["init", "-q"], { cwd: dir });
  return dir;
}

test("the same code has the same key in every copy, and only what a test uses changes it", (t) => {
  const one = repository(t);
  const two = repository(t);
  const key = (repo, file = "a.e2e.js", env = {}) => record.testKey(repo, file, record.webSource(repo, env));
  const before = key(one);
  assert.equal(key(two), before);

  fs.writeFileSync(path.join(one, "docs/x.md"), "y");
  fs.writeFileSync(path.join(one, "frontend/page.test.ts"), "2");
  fs.writeFileSync(path.join(one, "desktop/e2e/b.e2e.js"), "bb");
  fs.writeFileSync(path.join(one, "desktop/app-config.json"), JSON.stringify({ mode: "bundled", previewUrl: "http://localhost:3100", googleClientId: "" }));
  assert.equal(key(one), before, "docs, unit tests, another end-to-end test and default settings do not matter");

  assert.notEqual(key(one, "a.e2e.js", { NEXT_PUBLIC_X: "1" }), before, "a build setting");
  for (const file of ["frontend/page.ts", "desktop/src/main.js", "desktop/e2e/standins.js", "desktop/e2e/a.e2e.js"]) {
    const was = key(one);
    fs.appendFileSync(path.join(one, file), "!");
    assert.notEqual(key(one), was, file);
  }
  assert.equal(record.testKey(one, "a.e2e.js", null), null, "a page of unknown code is never recorded");
});

test("results are kept per key; failures add up until a pass", (t) => {
  const dir = path.join(tmp(t, "record"), "tests");
  assert.equal(record.readResult(dir, "a.e2e.js", "k1"), null);
  record.writeResult(dir, "a.e2e.js", "k1", false, "/x");
  record.writeResult(dir, "a.e2e.js", "k1", false, "/x");
  assert.equal(record.readResult(dir, "a.e2e.js", "k1").failures, 2);
  record.writeResult(dir, "a.e2e.js", "k1", true, "/x");
  assert.deepEqual([record.readResult(dir, "a.e2e.js", "k1").passed, record.readResult(dir, "a.e2e.js", "k1").failures], [true, 0]);
  assert.equal(record.readResult(dir, "a.e2e.js", "k2"), null);
  record.writeResult(dir, "a.e2e.js", null, true, "/x");
  assert.equal(fs.readdirSync(dir).length, 1);
});

test("one run holds the lock; a killed one does not keep it", async (t) => {
  const dir = tmp(t, "lock");
  const release = record.tryLock(dir, { file: "a.e2e.js" });
  assert.ok(release);
  assert.equal(record.tryLock(dir, { file: "b.e2e.js" }), null);
  release();
  assert.deepEqual(fs.readdirSync(dir), []);

  const script = `require(${JSON.stringify(require.resolve("../scripts/testRecord"))}).tryLock(${JSON.stringify(dir)}, {}); console.log("held"); setInterval(() => {}, 1000);`;
  const other = spawn(process.execPath, ["-e", script], { stdio: ["ignore", "pipe", "inherit"] });
  await once(other.stdout, "data");
  assert.equal(record.tryLock(dir, {}), null);
  other.kill("SIGKILL");
  await once(other, "exit");
  const after = record.tryLock(dir, {});
  assert.ok(after, "taken from the killed run");
  after();
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("a lock is as good as its process: its age does not matter, a reused number does", (t) => {
  const dir = tmp(t, "lock-age");
  const lock = path.join(dir, "running.lock");
  const release = record.tryLock(dir, {});
  const held = JSON.parse(fs.readFileSync(lock, "utf8"));
  release();
  const alive = (change) => {
    fs.writeFileSync(lock, JSON.stringify({ ...held, ...change }));
    return record.readLock(lock).alive;
  };
  fs.writeFileSync(lock, JSON.stringify({ ...held, since: "2020-01-01T00:00:00.000Z" }));
  fs.utimesSync(lock, 0, 0);
  assert.equal(record.readLock(lock).alive, true, "held for years by a live process");
  assert.equal(alive({ startedUtc: undefined }), true, "written by an older copy");
  assert.equal(alive({ started: "", startedUtc: "" }), true, "ps could not tell: not a proof that it is gone");
  assert.equal(alive({ startedUtc: "Thu Jan  2 03:04:05 2020" }), false, "the number belongs to another process now");

  const zone = process.env.TZ;
  t.after(() => (zone === undefined ? delete process.env.TZ : (process.env.TZ = zone)));
  process.env.TZ = "Africa/Cairo";
  assert.equal(alive({}), true, "read by a shell in another time zone");
});
