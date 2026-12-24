"use strict";

/**
 * Space plays and pauses the timeline from the playhead, whatever has the focus, in the real app.
 * Holding Space and dragging pans the canvas, and text fields and dialogs keep the key.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { _electron } = require("playwright-core");

const ROOT = path.join(__dirname, "..");
let data;
let app;
let page;
let timeline;

const playing = async () => (await timeline.getByRole("button", { name: "Pause", exact: true }).count()) === 1;
const playhead = () => timeline.getByLabel("Playhead", { exact: true }).innerText();
const blur = () => page.evaluate(() => document.activeElement?.blur());
async function tap() {
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
}
/** Space starts from where the playhead stands, and Space again stops it further on. */
async function playsAndPauses(what) {
  const from = await playhead();
  await tap();
  assert.equal(await playing(), true, `plays: ${what}`);
  // The first play waits until the scene's sound is mixed.
  for (const end = Date.now() + 15_000; (await playhead()) === from && Date.now() < end; ) await page.waitForTimeout(50);
  await tap();
  assert.equal(await playing(), false, `pauses: ${what}`);
  assert.ok((await playhead()) > from, `went on from ${from}: ${what}`);
}

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-space-e2e-"));
  const env = { ...process.env, LEARN_STUDIO_E2E: path.join(__dirname, "standins.js"), LEARN_STUDIO_E2E_DATA: data, LEARN_STUDIO_E2E_NO_ENGINE: "1", LEARN_STUDIO_MODE: "bundled" };
  delete env.ELECTRON_RUN_AS_NODE;
  // A container has no user namespaces for Chromium's sandbox.
  app = await _electron.launch({ args: [...(process.platform === "linux" ? ["--no-sandbox"] : []), ROOT], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(20_000);
  timeline = page.getByRole("region", { name: "Timeline", exact: true });
  await timeline.waitFor({ timeout: 60_000 });
});

after(async () => {
  await app?.close();
  fs.rmSync(data, { recursive: true, force: true });
});

test("Space plays and pauses from the playhead, whatever has the focus", async () => {
  await blur();
  await playsAndPauses("nothing focused");
  await page.getByLabel("Timeline ruler").click({ position: { x: 200, y: 4 } });
  await playsAndPauses("after moving the playhead");
  const snap = timeline.getByRole("button", { name: "Snap" });
  await snap.click();
  await playsAndPauses("a button");
  assert.equal(await snap.getAttribute("aria-pressed"), "false", "the button was not pressed again");
  await timeline.locator("select").first().focus();
  await playsAndPauses("a list");
  await timeline.locator("input[type=range]").first().focus();
  await playsAndPauses("a slider");
  await page.locator("[data-dock-tab]").last().click();
  await playsAndPauses("a panel's tab");
});

test("holding Space and dragging pans the stage and does not play", async () => {
  await blur();
  const stage = page.locator('[aria-roledescription="stage preview"]').first();
  const was = await stage.boundingBox();
  await page.keyboard.down("Space");
  await page.mouse.move(was.x + 120, was.y + 80);
  await page.mouse.down();
  await page.mouse.move(was.x + 170, was.y + 110, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up("Space");
  await page.waitForTimeout(150);
  assert.equal(await playing(), false);
  assert.notEqual((await stage.boundingBox()).x, was.x);
});

test("text fields and dialogs keep Space", async () => {
  const field = timeline.locator("input:not([type]), input[type=text]").first();
  await field.focus();
  await page.keyboard.press("End");
  const text = await field.inputValue();
  await tap();
  assert.equal(await field.inputValue(), `${text} `);
  assert.equal(await playing(), false);
  await page.keyboard.press("Backspace");
  await page.getByRole("button", { name: /Change template/ }).first().click();
  await page.locator('[aria-modal="true"]').waitFor();
  await blur();
  await tap();
  assert.equal(await playing(), false);
});
