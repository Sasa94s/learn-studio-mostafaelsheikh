"use strict";

/**
 * The skin of the 3D cartoon, on the real graphics card: the real Mac app (Electron, unpackaged) draws
 * the head in every mouth shape, turned from one profile to the other, and looks for spots where the
 * mouth, the teeth or the neck shows through the skin (fixtures/skinDots.ts). Mostafa saw them as a
 * dotted line from the corner of the mouth to the chin (24 Dec 2026).
 * `npm run test:e2e -- face` (docs/Testing.md).
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { _electron } = require("playwright-core");

const ROOT = path.join(__dirname, "..");
const FRONTEND = path.join(ROOT, "..", "frontend");
const DEGREES = [-90, -70, -50, -35, -20, -8, 0, 8, 20, 35, 50, 70, 90];
/** One single spot in a picture is not seen. A line of them is. */
const SPOTS = { picture: 2, all: 10 };

let data;
let app;
let page;

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-face-e2e-"));
  const env = { ...process.env, LEARN_STUDIO_E2E: path.join(__dirname, "standins.js"), LEARN_STUDIO_E2E_DATA: data, LEARN_STUDIO_E2E_NO_ENGINE: "1", LEARN_STUDIO_MODE: "bundled" };
  delete env.ELECTRON_RUN_AS_NODE;
  // A container has no user namespaces for Chromium's sandbox.
  app = await _electron.launch({ args: [...(process.platform === "linux" ? ["--no-sandbox"] : []), ROOT], env });
  page = await app.firstWindow();
  await page.getByRole("region", { name: "Timeline", exact: true }).waitFor({ timeout: 60_000 });
});

after(async () => {
  await app?.close();
  fs.rmSync(data, { recursive: true, force: true });
});

test("nothing inside the head shows through the skin", async (t) => {
  const { buildSync } = require(path.join(FRONTEND, "node_modules", "esbuild"));
  const code = buildSync({
    entryPoints: [path.join(__dirname, "fixtures", "skinDots.ts")],
    bundle: true, write: false, format: "iife", logLevel: "error",
    tsconfig: path.join(FRONTEND, "tsconfig.json"), nodePaths: [path.join(FRONTEND, "node_modules")],
  }).outputFiles[0].text;
  await page.evaluate(code);
  const look = (keepOffset, degrees) =>
    page.evaluate(async ([keep, deg]) => globalThis.skinDots(await (await fetch("/brand-kit/derived/models/studio-cartoon.glb")).blob(), deg, keep), [keepOffset, degrees]);

  const got = await look(true, DEGREES);
  const spots = Object.values(got.dots);
  const sum = spots.reduce((a, b) => a + b, 0);
  t.diagnostic(`${got.pictures} pictures on ${got.renderer}: ${sum} spots ${JSON.stringify(got.dots)}`);
  assert.equal(got.skin, 1, "the skin of the model was not found");
  assert.ok(got.pictures >= 200, `only ${got.pictures} pictures were drawn`);
  assert.ok(Math.max(0, ...spots) <= SPOTS.picture, `a line shows through the skin: ${JSON.stringify(got.dots)}`);
  assert.ok(sum <= SPOTS.all, `${sum} spots show through the skin: ${JSON.stringify(got.dots)}`);

  // The search itself works: without the fix it finds many.
  const without = Object.values((await look(false, [-35, 35])).dots).reduce((a, b) => a + b, 0);
  t.diagnostic(`without the fix: ${without} spots in two directions`);
  assert.ok(without > 100, `the search found only ${without} spots without the fix`);
});
