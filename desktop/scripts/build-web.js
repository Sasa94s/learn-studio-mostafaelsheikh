"use strict";

// Builds the web app as a static export and copies it to desktop/web, which the Mac app serves at
// app://studio/. The build runs in a private copy of frontend/ (desktop/.web-build/), never in
// frontend/ itself: a `next build` there would overwrite the .next folder of a running
// `next dev`, which is how the local preview on localhost:3100 runs. Next reads the
// NEXT_PUBLIC_* values from the copied frontend/.env* files or the environment.
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const repo = path.resolve(__dirname, "..", "..");
const work = path.resolve(__dirname, "..", ".web-build");
const target = path.resolve(__dirname, "..", "web");
const SKIP = new Set(["node_modules", ".next", ".next-static", "out", "coverage"]);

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

execSync("npm run build:static", { cwd: path.join(work, "frontend"), stdio: "inherit", env: { ...process.env, STATIC_EXPORT: "1" } });
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(path.join(work, "frontend", "out"), target, { recursive: true });
fs.rmSync(work, { recursive: true, force: true });
console.log(`Copied the static export to ${target}`);
