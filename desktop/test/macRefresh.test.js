"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const SCRIPT = path.join(__dirname, "..", "scripts", "mac-refresh.sh");

/** A repository whose apps are built and whose check was left to this commit, with a stand-in for npm. */
function mac(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ls-refresh-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const at = (...p) => path.join(dir, ...p);
  for (const d of ["bin", "repo/desktop", "repo/frontend", "state"]) fs.mkdirSync(at(d), { recursive: true });
  // `npm run check` writes a line, then lasts until the file "go" is there.
  fs.writeFileSync(at("bin/npm"), `#!/bin/sh\necho "$*" >> "${at("ran")}"\nwhile [ ! -e "${at("go")}" ]; do sleep 0.05; done\n`, { mode: 0o755 });
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: at("repo") }).toString().trim();
  const commit = (file) => {
    fs.writeFileSync(at("repo", file), file);
    git("add", "-A");
    git("commit", "-qm", file);
    return git("rev-parse", "HEAD");
  };
  git("init", "-q");
  fs.writeFileSync(at("state/last-commit"), commit("desktop/a"));
  fs.writeFileSync(at("state/last-check"), "skipped before\n");
  const start = () => {
    const run = spawn("sh", [SCRIPT, at("repo"), at("state/last-commit")], { env: { ...process.env, HOME: dir, PATH: `${at("bin")}:${process.env.PATH}` }, stdio: ["ignore", "pipe", "inherit"] });
    t.after(() => run.kill("SIGKILL"));
    let out = "";
    run.stdout.on("data", (d) => (out += d));
    return { run, done: once(run, "close").then(([code]) => ({ code, out })) };
  };
  const ran = () => (fs.existsSync(at("ran")) ? fs.readFileSync(at("ran"), "utf8").trim().split("\n") : []);
  const started = async (n) => {
    for (let i = 0; i < 400 && ran().length < n; i++) await new Promise((r) => setTimeout(r, 25));
    assert.equal(ran().length, n);
  };
  return { at, commit, start, ran, started };
}

test("a second run leaves while a check is running, and the first goes on to the newer commit", async (t) => {
  const { at, commit, start, ran, started } = mac(t);
  const first = start();
  await started(1);
  fs.utimesSync(at("state/mac-refresh.lock"), 0, 0); // a long check: its lock looks old
  const second = await start().done;
  assert.equal(second.code, 0);
  assert.match(second.out, /already running \(process \d+/);
  assert.deepEqual(ran(), ["run check"]);

  const newer = commit("notes");
  fs.writeFileSync(at("go"), "");
  const { code, out } = await first.done;
  assert.equal(code, 0);
  assert.match(out, /going on to the newer commit/);
  assert.match(out, /no app changes since/);
  assert.notEqual(fs.readFileSync(at("state/last-check"), "utf8").split(" ")[1], newer, "no app change: not checked again");
  assert.deepEqual(ran(), ["run check"]);
  assert.equal(fs.existsSync(at("state/mac-refresh.lock")), false);
});

test("a run that was killed does not hold the next one", async (t) => {
  const { at, start, started } = mac(t);
  const first = start();
  await started(1);
  first.run.kill("SIGKILL");
  await once(first.run, "exit");
  assert.ok(fs.existsSync(at("state/mac-refresh.lock")));
  const next = start();
  await started(2);
  fs.writeFileSync(at("go"), "");
  const { code, out } = await next.done;
  assert.equal(code, 0);
  assert.match(out, /check passed/);
});
