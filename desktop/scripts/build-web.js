"use strict";

// Builds the web app as a static export and copies it to desktop/web, which the Mac app serves at
// app://studio/. The build runs in a private copy of frontend/ (desktop/.web-build/), never in
// frontend/ itself: a `next build` there would overwrite the .next folder of a running
// `next dev`, which is how the local preview on localhost:3100 runs. Next reads the
// NEXT_PUBLIC_* values from the copied frontend/.env* files or the environment.
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { webSource } = require("./testRecord");

const repo = path.resolve(__dirname, "..", "..");
const work = path.resolve(__dirname, "..", ".web-build");
const target = path.resolve(__dirname, "..", "web");
const SKIP = new Set(["node_modules", ".next", ".next-static", "out", "coverage"]);

// Which code this build is made from, so a test that passed on it is not run again (scripts/e2e.js).
const source = webSource(repo, process.env);

fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true });
fs.cpSync(path.join(repo, "frontend"), path.join(work, "frontend"), {
  recursive: true,
  filter: (src) => !SKIP.has(path.basename(src)) || path.dirname(src) !== path.join(repo, "frontend"),
});
fs.cpSync(path.join(repo, "shared"), path.join(work, "shared"), { recursive: true });
// docs/ is read only by `next dev`; the production build never includes it, but keep imports resolvable.
fs.cpSync(path.join(repo, "docs"), path.join(work, "docs"), { recursive: true });
fs.symlinkSync(path.join(repo, "frontend", "node_modules"), path.join(work, "frontend", "node_modules"), "dir");

// LEARN_STUDIO_DEMO=1 builds the experimental demo app: the role switcher with demo users and
// data kept on this Mac, allowed only on the app's own host ("studio", from app://studio/).
// The real domains always refuse demo sign-in (frontend/src/lib/session/authMode.ts).
const demo = process.env.LEARN_STUDIO_DEMO === "1"
  ? { NEXT_PUBLIC_AUTH_MODE: "demo", NEXT_PUBLIC_ALLOW_DEMO_AUTH: "1", NEXT_PUBLIC_DEMO_AUTH_HOSTS: "studio" }
  : {};
if (process.env.LEARN_STUDIO_DEMO === "1") console.log("Building the demo app (role switcher, data on this Mac).");
execSync("npm run build:static", { cwd: path.join(work, "frontend"), stdio: "inherit", env: { ...process.env, ...demo, STATIC_EXPORT: "1" } });
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(path.join(work, "frontend", "out"), target, { recursive: true });
// Lets a running app notice that a newer build was installed (src/buildInfo.js).
let commit = "unknown";
try {
  commit = execSync("git rev-parse HEAD", { cwd: repo }).toString().trim();
} catch {
  // Not a git checkout: keep "unknown"; builtAt still changes.
}
fs.writeFileSync(path.join(target, "build-info.json"), JSON.stringify({ commit, builtAt: new Date().toISOString(), source }) + "\n");
fs.rmSync(work, { recursive: true, force: true });
console.log(`Copied the static export to ${target}`);
