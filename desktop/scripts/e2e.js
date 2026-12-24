"use strict";

// Runs the end-to-end tests of the real app, each test file once per version of the code
// (docs/Testing.md, "No test runs twice"):
//   node scripts/e2e.js [--build] [--again] [name ...]      e.g. node scripts/e2e.js windows space
// A test that already passed on the same code, in any copy of the repository on this computer, is
// not run again; its result is reported. Only one test file runs at a time on the computer; the
// others wait. A test that failed twice on the same code is not tried a third time.
// A test that cannot run here (real-voice needs the voice on this computer) says why in the file named
// by LEARN_STUDIO_E2E_SKIPPED. It is reported as skipped and not recorded, so it runs once it can.
// --build builds the page first when its code changed. --again runs the tests whatever is recorded.
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const record = require("./testRecord");

const ROOT = path.join(__dirname, "..");
const REPO = path.join(ROOT, "..");
const TRIES = 2;
const say = (line) => console.log(`[e2e] ${line}`);

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const names = args.filter((a) => !a.startsWith("--")).map((a) => path.basename(a).replace(/\.e2e\.js$/, ""));
const all = fs.readdirSync(path.join(ROOT, "e2e")).filter((f) => f.endsWith(".e2e.js")).sort();
const unknown = [...flags].filter((f) => f !== "--build" && f !== "--again").concat(names.filter((n) => !all.includes(`${n}.e2e.js`)));
if (unknown.length) {
  console.error(`Unknown: ${unknown.join(", ")}. The tests are ${all.map((f) => f.replace(".e2e.js", "")).join(", ")}.`);
  process.exit(2);
}
const files = names.length ? all.filter((f) => names.includes(f.replace(".e2e.js", ""))) : all;
// Someone who asks to see the app or its pictures wants it to run.
const again = flags.has("--again") || !!process.env.LEARN_STUDIO_E2E_SHOW || !!process.env.LEARN_STUDIO_E2E_SHOTS;
const folder = record.recordFolder();
const builtFrom = () => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, "web", "build-info.json"), "utf8")).source ?? null;
  } catch {
    return null;
  }
};

/** The recorded result that makes running `file` pointless, or null. */
function known(file, web) {
  if (again) return null;
  const result = record.readResult(folder, file, record.testKey(REPO, file, web));
  return result && (result.passed || result.failures >= TRIES) ? result : null;
}

let child = null;
let release = null;
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    child?.kill("SIGTERM");
    release?.();
    process.exit(1);
  });
}

async function lock(file) {
  for (let told = ""; ; ) {
    release = record.tryLock(folder, { file, where: REPO });
    if (release) return;
    const holder = record.readLock(path.join(folder, "running.lock"));
    if (holder?.text !== told && holder?.alive) {
      told = holder.text;
      say(`${file} waits: ${holder.file} is running from ${holder.where} since ${holder.since}`);
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}

const skipFile = path.join(os.tmpdir(), `learn-studio-e2e-skipped-${process.pid}`);
/** Why the test that just ended did not run, or null. */
function skipped() {
  try {
    return fs.readFileSync(skipFile, "utf8").trim() || null;
  } catch {
    return null;
  } finally {
    fs.rmSync(skipFile, { force: true });
  }
}

const run = (file) =>
  new Promise((resolve) => {
    child = spawn(process.execPath, ["--test", "--test-concurrency=1", "--test-timeout=600000", path.join("e2e", file)], { cwd: ROOT, stdio: "inherit", env: { ...process.env, LEARN_STUDIO_E2E_SKIPPED: skipFile } });
    child.on("error", () => resolve(false));
    child.on("exit", (code) => resolve(code === 0));
  });

async function main() {
  const now = record.webSource(REPO, process.env);
  let web = builtFrom();
  if (flags.has("--build")) {
    if (now && files.every((f) => known(f, now))) web = now;
    else if (now && web === now) say("the page is already built from this code");
    else {
      const built = spawnSync(process.execPath, [path.join(__dirname, "build-web.js")], { stdio: "inherit" });
      if (built.status !== 0) process.exit(built.status ?? 1);
      web = builtFrom();
    }
  } else if (now && web !== now) say("the page in desktop/web was built from other code; `npm run test:e2e` builds it first");

  const outcome = [];
  for (const file of files) {
    let result = known(file, web);
    if (!result) {
      await lock(file);
      try {
        result = known(file, web); // another run may have finished it while this one waited
        if (!result) {
          const key = record.testKey(REPO, file, web);
          const passed = await run(file);
          const why = skipped();
          // Code edited while the test ran was not what it tested.
          if (!why && key === record.testKey(REPO, file, web) && web === (builtFrom() ?? null)) record.writeResult(folder, file, key, passed, REPO);
          outcome.push({ file, passed, how: !passed ? "FAILED" : why ? `skipped, not recorded: ${why}` : "passed" });
        }
      } finally {
        release();
        release = null;
      }
    }
    if (result) {
      const how = result.passed
        ? `passed already on this code (${result.at}, ${result.where}), not run again`
        : `FAILED ${result.failures} times on this code (last ${result.at}, ${result.where}), not run again: change the code, or add --again`;
      outcome.push({ file, passed: result.passed, how });
    }
  }
  for (const { file, how } of outcome) say(`${file}: ${how}`);
  process.exitCode = outcome.every((o) => o.passed) ? 0 : 1;
}

main();
