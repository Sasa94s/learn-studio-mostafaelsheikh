"use strict";

/**
 * Acted scenes, end to end: the real Mac app (Electron, unpackaged) adds one from a template, each
 * line gets its speech from the stand-in engine (e2e/voiceEngine.js), the script and the cast
 * change, the presenter takes a part, and the scene is exported. `npm run test:e2e` (docs/Testing.md).
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { _electron } = require("playwright-core");

const ROOT = path.join(__dirname, "..");
const SHOTS = process.env.LEARN_STUDIO_E2E_SHOTS;

let data;
let app;
let page;
const problems = [];

async function until(what, check, ms = 60_000) {
  for (const end = Date.now() + ms; ; ) {
    if (await check()) return;
    if (Date.now() > end) {
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "skit-failed.png") });
      throw new Error(`Waited too long until ${what}.`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}
const shot = (name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

const panel = () => page.locator("[data-skit-panel]");
const lines = () => panel().locator("[data-skit-line]");
const timeline = () => page.getByRole("region", { name: "Timeline", exact: true });
const speech = () => timeline().getByRole("button", { name: /\(AI voice\), / });
const laugh = () => timeline().getByRole("button", { name: /^[^,]*(laugh|giggle|chuckle|ha ha)[^,]*, \d/i });
const picture = () => page.locator("[data-final-picture] canvas");
const savedFile = () => path.join(data, "export.mp4");
const voiced = (n) => until(`${n} lines are said`, async () => (await speech().count()) === n);

/** The final picture when the playhead is at a line. */
async function pictureAtLine(n) {
  await panel().getByRole("button", { name: `Go to line ${n}`, exact: true }).click();
  await until("the final picture is drawn", async () => (await page.locator("[data-final-picture]").getAttribute("data-final-picture")) === "ready");
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return picture().evaluate((c) => c.toDataURL());
}

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-skit-e2e-"));
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const env = { ...process.env, LEARN_STUDIO_E2E: path.join(__dirname, "standins.js"), LEARN_STUDIO_E2E_DATA: data, LEARN_STUDIO_MODE: "bundled" };
  delete env.ELECTRON_RUN_AS_NODE;
  const flags = ["--autoplay-policy=no-user-gesture-required"];
  // A container has no user namespaces for Chromium's sandbox.
  if (process.platform === "linux") flags.push("--no-sandbox");
  app = await _electron.launch({ args: [...flags, ROOT], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => problems.push(e.message));
  await app.evaluate(({ BrowserWindow }, file) => {
    BrowserWindow.getAllWindows()[0].webContents.session.on("will-download", (_e, item) => {
      item.setSavePath(file);
      item.once("done", (_d, state) => (globalThis.e2e.saved = state));
    });
  }, savedFile());
  await timeline().waitFor({ timeout: 60_000 });
});

after(async () => {
  await app?.close();
  fs.rmSync(data, { recursive: true, force: true });
});

test("a template adds an acted scene, and every line gets a voice", async () => {
  await until("the lesson has its voice", async () => (await speech().count()) > 0);
  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByText("Acted scene", { exact: true }).click();
  await page.keyboard.press("Escape");
  await panel().getByRole("group", { name: "Acted scene templates" }).waitFor();
  await new Promise((r) => setTimeout(r, 500));
  await shot("skit-templates");
  await panel().getByRole("button", { name: "The waiter", exact: true }).or(panel().getByRole("button", { name: /waiter/i })).first().click();
  await lines().first().waitFor();
  const n = await lines().count();
  assert.ok(n >= 5);
  await voiced(n);
  assert.notEqual(await pictureAtLine(1), await pictureAtLine(2));
  await shot("skit-scene");
});

test("the listener laughs out loud after the joke, and the library adds any other sound", async () => {
  // Line 6 is the joke and line 7 answers it: one laugh, between the two.
  await until("the laugh is on the timeline", async () => (await laugh().count()) === 1);
  const louder = panel().getByLabel("People laugh, gasp and sigh out loud");
  await louder.uncheck();
  await until("the laugh is gone", async () => (await laugh().count()) === 0);
  await louder.check();
  await until("the laugh is back", async () => (await laugh().count()) === 1);

  await panel().getByRole("button", { name: "Go to line 7", exact: true }).click();
  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByText("Reaction sounds", { exact: true }).click();
  await page.keyboard.press("Escape");
  const sounds = page.locator("[data-reactions-panel]");
  await sounds.getByRole("button", { name: /^Hear / }).first().click();
  await sounds.getByRole("button", { name: /^Stop / }).waitFor();
  await shot("reaction-sounds");
  await sounds.getByRole("button", { name: "Cheers and applause", exact: true }).click();
  const applause = timeline().getByRole("button", { name: /^[^,]*applause[^,]*, \d/i });
  await sounds.getByRole("button", { name: /^Add [^,]*applause/i }).first().click();
  await until("the applause is on the timeline", async () => (await applause.count()) === 1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await until("Undo takes it away", async () => (await applause.count()) === 0);
  assert.equal(await sounds.getByRole("alert").count(), 0);
  await page.getByRole("button", { name: /^(Hide|Close) Reaction sounds$/ }).first().click();
});

test("where people look is off until it is turned on, and turning it off puts the scene back", async () => {
  const look = panel().getByLabel("Look at the zoomed character");
  const listen = panel().getByLabel("Listen to the speaker");
  assert.equal(await look.isChecked(), false);
  assert.equal(await listen.isChecked(), false);
  const before = await pictureAtLine(2);
  await listen.check();
  await panel().getByRole("slider", { name: /^Looks back at the camera/ }).waitFor();
  await until("the silent one listens", async () => (await pictureAtLine(2)) !== before);
  await shot("skit-listen");
  await listen.uncheck();
  await until("the scene is as it was", async () => (await pictureAtLine(2)) === before);
  await look.check();
  await panel().getByText("Who turns their head").waitFor();
  await look.uncheck();
});

test("the script, the cast and one line change, and only what changed is said again", async () => {
  const n = await lines().count();
  const script = panel().getByLabel("Whole script");
  if (!(await script.isVisible())) await panel().getByRole("button", { name: "Whole script as text" }).click();
  const text = await script.inputValue();
  await script.fill(text.split("\n").slice(0, -1).join("\n"));
  await panel().getByRole("button", { name: "Put this script in the scene" }).click();
  await until("the last line is gone", async () => (await lines().count()) === n - 1);
  await voiced(n - 1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await until("Undo brings it back", async () => (await lines().count()) === n);

  const before = await pictureAtLine(1);
  await panel().getByRole("button", { name: /^Look and voice of/ }).first().click();
  await panel().getByRole("button", { name: "Grandmother", exact: true }).click();
  await until("another person plays the part", async () => (await pictureAtLine(1)) !== before);
  await voiced(n);

  // The real presenter plays a part, drawn from their own picture.
  const grandmother = await pictureAtLine(1);
  await panel().getByRole("button", { name: "The presenter", exact: true }).click();
  await panel().getByLabel("Acting style").waitFor();
  await until("the presenter plays the part", async () => (await pictureAtLine(1)) !== grandmother);
  await new Promise((r) => setTimeout(r, 2500));
  await pictureAtLine(1);
  await shot("skit-presenter");
  assert.equal(await pictureAtLine(1), (await pictureAtLine(3), await pictureAtLine(1)), "the picture changed after moving away and back");
  await voiced(n);

  // Their Cartoon version acts from the start; the picture on the stage is a choice.
  const cartoon = await pictureAtLine(1);
  await panel().getByLabel("Shown as").selectOption("stage");
  await until("the picture on the stage plays the part", async () => (await pictureAtLine(1)) !== cartoon);
  await panel().getByLabel("Shown as").selectOption("cartoon");
  await until("the Cartoon version is back", async () => (await pictureAtLine(1)) === cartoon);
});

test("a word the sentence does not settle is asked about, and the pick is kept", async () => {
  const script = panel().getByLabel("Whole script");
  if (!(await script.isVisible())) await panel().getByRole("button", { name: "Whole script as text" }).click();
  const text = await script.inputValue();
  assert.match(text, /وأنا أوصّل\./, "the waiter's line says which reading it wants");
  await script.fill(text.replace("وأنا أوصّل.", "وأنا أوصل."));
  await panel().getByRole("button", { name: "Put this script in the scene" }).click();

  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: /^Audio/ }).click();
  await page.keyboard.press("Escape");
  const word = page.getByRole("group", { name: "Reading of أوصل", exact: true });
  await word.waitFor();
  await page.getByText("Words with two readings (1 to check)").waitFor();
  await word.scrollIntoViewIfNeeded();
  await shot("skit-two-readings");
  await word.getByTitle("delivers", { exact: true }).click();
  await until("the pick shows", async () => (await word.getByTitle("delivers", { exact: true }).getAttribute("aria-pressed")) === "true");
  await page.getByText("Words with two readings", { exact: true }).waitFor();
  await voiced(await lines().count());
  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: /^Audio/ }).click();
  await page.keyboard.press("Escape");
});

test("the acted scene is exported with its picture, voices and laugh", async () => {
  // From one second before the answer to the joke: the laugh is alone there, then the voice comes.
  await pictureAtLine(7);
  await timeline().getByRole("button", { name: "Select tool" }).focus();
  await page.keyboard.press("Shift+ArrowLeft");
  await page.getByRole("button", { name: /^Export video/ }).click();
  await page.getByRole("combobox", { name: /^Preset/ }).selectOption("mp4-720p30");
  await page.getByLabel("Only a short clip from the playhead").check();
  await page.getByLabel("Clip length in seconds").fill("2");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await until("the video is saved", async () => (await app.evaluate(() => globalThis.e2e.saved)) === "completed", 200_000);
  const film = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const sound = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(bytes.buffer);
    const loudest = (from, to) => sound.getChannelData(0).slice(from * 48000, to * 48000).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    return { sec: sound.duration, laugh: loudest(0, 0.8), voice: loudest(1.2, 2) };
  }, fs.readFileSync(savedFile()).toString("base64"));
  assert.ok(Math.abs(film.sec - 2) < 0.15, `the sound lasts ${film.sec} s`);
  assert.ok(film.laugh > 0.05, `the laugh is in the file (${film.laugh})`);
  assert.ok(film.voice > 0.01, "the voices are in the file");

  // Nothing changed, so the second file takes the picture of the first one and is just as good.
  const first = fs.statSync(savedFile()).size;
  await app.evaluate(() => (globalThis.e2e.saved = null));
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await until("the video is saved again", async () => (await app.evaluate(() => globalThis.e2e.saved)) === "completed", 200_000);
  await page.getByText("100% of the picture was ready from an earlier export.").waitFor();
  assert.ok(Math.abs(fs.statSync(savedFile()).size - first) < first * 0.02, "the second file is not like the first one");
  assert.deepEqual(problems, []);
});
