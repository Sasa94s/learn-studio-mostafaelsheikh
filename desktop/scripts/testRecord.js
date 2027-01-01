"use strict";

// What the end-to-end tests remember, shared by every copy of the repository on this computer:
// which test file passed or failed on exactly which code, and who is testing right now. It lets
// scripts/e2e.js skip a test that already passed on the same code, and run one test at a time.
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function recordFolder() {
  if (process.env.LEARN_STUDIO_TEST_RECORD) return process.env.LEARN_STUDIO_TEST_RECORD;
  return process.platform === "darwin"
    ? path.join(os.homedir(), "Library", "Application Support", "Learn Studio Build", "tests")
    : path.join(os.homedir(), ".cache", "learn-studio-tests");
}

/**
 * A hash of the files git knows about (or would add) under `paths`, as they are on the disk now, so
 * uncommitted edits count and the same code gives the same hash in any copy and on any commit.
 * `skip` leaves files out by their path in the repository. Null when this is not a git checkout.
 */
function hashFiles(repo, paths, skip = () => false) {
  let list;
  try {
    list = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z", "--", ...paths], { cwd: repo, maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return null;
  }
  const hash = crypto.createHash("sha256");
  for (const file of [...new Set(list.toString().split("\0"))].filter((f) => f && !skip(f)).sort()) {
    const full = path.join(repo, file);
    const stat = fs.lstatSync(full, { throwIfNoEntry: false });
    if (!stat) continue; // deleted, not committed yet
    const content = stat.isSymbolicLink() ? fs.readlinkSync(full) : stat.isFile() ? fs.readFileSync(full) : "";
    hash.update(`${file}\0${crypto.createHash("sha256").update(content).digest("hex")}\0`);
  }
  return hash.digest("hex");
}

/** The code and settings a web build is made from. `env` is the environment the build gets. */
function webSource(repo, env) {
  const code = hashFiles(repo, ["frontend", "shared"], (f) => /\.test\.tsx?$/.test(f));
  if (!code) return null;
  const hash = crypto.createHash("sha256").update(code);
  // Settings that are not in git but end up in the build.
  for (const name of fs.readdirSync(path.join(repo, "frontend")).filter((n) => n.startsWith(".env")).sort()) {
    hash.update(`${name}\0`).update(fs.readFileSync(path.join(repo, "frontend", name)));
  }
  for (const name of Object.keys(env).filter((n) => n.startsWith("NEXT_PUBLIC_") || n === "LEARN_STUDIO_DEMO").sort()) {
    hash.update(`${name}=${env[name]}\0`);
  }
  return hash.digest("hex");
}

/** What one end-to-end test file depends on: the web build, the app, the stand-ins and itself. */
function testKey(repo, file, web) {
  const own = `desktop/e2e/${file}`;
  const code = hashFiles(repo, ["desktop/src", "desktop/e2e", "desktop/package-lock.json"], (f) => f.endsWith(".e2e.js") && f !== own);
  if (!code || !web) return null;
  const hash = crypto.createHash("sha256").update(`${process.platform}\0${web}\0${code}\0`);
  // The app's settings, except the ones it falls back to anyway when the file is missing.
  let config = {};
  try {
    config = JSON.parse(fs.readFileSync(path.join(repo, "desktop", "app-config.json"), "utf8"));
  } catch {
    // Not written yet.
  }
  for (const [name, value] of Object.entries(config)) {
    if (value && value !== "bundled" && value !== "http://localhost:3100") hash.update(`${name}=${value}\0`);
  }
  return hash.digest("hex");
}

const resultFile = (folder, file, key) => path.join(folder, `${file}-${key.slice(0, 32)}.json`);

function readResult(folder, file, key) {
  if (!key) return null;
  try {
    return JSON.parse(fs.readFileSync(resultFile(folder, file, key), "utf8"));
  } catch {
    return null; // never ran, or a broken record: run it
  }
}

/** Adds a run to the record. A pass clears the failures before it. */
function writeResult(folder, file, key, passed, where) {
  if (!key) return;
  const failures = passed ? 0 : (readResult(folder, file, key)?.failures ?? 0) + 1;
  fs.mkdirSync(folder, { recursive: true });
  const target = resultFile(folder, file, key);
  fs.writeFileSync(`${target}.${process.pid}`, JSON.stringify({ passed, failures, at: new Date().toISOString(), where }) + "\n");
  fs.renameSync(`${target}.${process.pid}`, target);
  // Old code is not tested again: forget its results after a month.
  for (const name of fs.readdirSync(folder)) {
    const full = path.join(folder, name);
    const stat = fs.statSync(full, { throwIfNoEntry: false });
    if (stat && stat.mtimeMs < Date.now() - 30 * 86_400_000) fs.rmSync(full, { force: true });
  }
}

/** When a process started, or "" when `ps` cannot tell. A fixed `zone` reads the same in every shell. */
function startedAt(pid, zone = process.env.TZ) {
  const env = { ...process.env, LC_ALL: "C", TZ: zone };
  if (zone === undefined) delete env.TZ;
  try {
    return execFileSync("ps", ["-o", "lstart=", "-p", String(pid)], { env, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
}

/**
 * Whether the process that took a lock still runs. Its age says nothing: a check can take long. Only
 * proof that it is gone counts: no process has its number, or the one that has it started at another time.
 */
function isAlive({ pid, started, startedUtc }) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0); // sends nothing, only asks
  } catch (e) {
    if (e.code === "ESRCH") return false;
  }
  const [then, now] = startedUtc ? [startedUtc, startedAt(pid, "UTC")] : [started, startedAt(pid)];
  if (!then || !now || then === now) return true;
  return Math.abs(Date.parse(then) - Date.parse(now)) <= 2000; // Linux may round it to the next second
}

/** The holder of the lock, or null. `text` is the lock as read, `alive` false after a crash. */
function readLock(lock) {
  let text;
  try {
    text = fs.readFileSync(lock, "utf8");
  } catch {
    return null;
  }
  try {
    const holder = JSON.parse(text);
    return { ...holder, text, alive: isAlive(holder) };
  } catch {
    return { text, alive: false };
  }
}

/**
 * Takes the lock if it is free or its holder is gone. Returns a function that gives it back, or null.
 * The lock belongs to process `pid`, this one unless told otherwise (scripts/lock.js).
 */
function tryLock(folder, what, { name = "running.lock", pid = process.pid } = {}) {
  fs.mkdirSync(folder, { recursive: true });
  const lock = path.join(folder, name);
  const held = readLock(lock);
  if (held?.alive) return null;
  const mine = `${lock}.${process.pid}`;
  if (held) {
    // Left by a run that was killed. Move it away, and give it back if another run took it meanwhile.
    try {
      fs.renameSync(lock, `${mine}.old`);
      if (fs.readFileSync(`${mine}.old`, "utf8") !== held.text) fs.linkSync(`${mine}.old`, lock);
    } catch {
      // Another run cleaned it up first.
    }
    fs.rmSync(`${mine}.old`, { force: true });
  }
  // `started` stays for copies of the repository from before `startedUtc`.
  const text = JSON.stringify({ pid, started: startedAt(pid), startedUtc: startedAt(pid, "UTC"), since: new Date().toISOString(), ...what });
  fs.writeFileSync(mine, text);
  try {
    fs.linkSync(mine, lock); // fails when the lock exists, so only one run can win
  } catch {
    return null;
  } finally {
    fs.rmSync(mine, { force: true });
  }
  return () => {
    if (readLock(lock)?.text === text) fs.rmSync(lock, { force: true });
  };
}

module.exports = { recordFolder, hashFiles, webSource, testKey, readResult, writeResult, readLock, tryLock };
