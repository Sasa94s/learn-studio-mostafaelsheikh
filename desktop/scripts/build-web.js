"use strict";

// Builds the web app as a static export (frontend/out) and copies it to desktop/web, which the
// Mac app serves at app://studio/. Next reads the NEXT_PUBLIC_* values from frontend/.env* files.
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const frontend = path.resolve(__dirname, "..", "..", "frontend");
const target = path.resolve(__dirname, "..", "web");

execSync("npm run build:static", { cwd: frontend, stdio: "inherit", env: { ...process.env, STATIC_EXPORT: "1" } });
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(path.join(frontend, "out"), target, { recursive: true });
console.log(`Copied the static export to ${target}`);
