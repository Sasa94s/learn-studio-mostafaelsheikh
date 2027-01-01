"use strict";

/**
 * Page walkthroughs, end to end: the real Mac app (Electron, unpackaged) adds one from a template,
 * each spoken step gets its speech from the stand-in engine (e2e/voiceEngine.js), a step, a page's
 * picture and a framed part change, the sounds go off and on, and the scene is exported with its
 * picture, voice and sounds. `npm run test:e2e` (docs/Testing.md).
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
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
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "walk-failed.png") });
      throw new Error(`Waited too long until ${what}.`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}
const shot = (name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

const panel = () => page.locator("[data-walk-panel]");
const steps = () => panel().locator("[data-walk-step]");
const timeline = () => page.getByRole("region", { name: "Timeline", exact: true });
const speech = () => timeline().getByRole("button", { name: /\(AI voice\), / });
const sounds = () => timeline().getByRole("button", { name: /^(Whoosh|Click|Typing|Page opens|Pop), \d/ });
const picture = () => page.locator("[data-final-picture] canvas");
const savedFile = () => path.join(data, "export.mp4");
const voiced = (n) => until(`${n} steps are said`, async () => (await speech().count()) === n);

/** The final picture when the playhead is at a step. */
async function pictureAtStep(n) {
  await panel().getByRole("button", { name: `Go to step ${n}`, exact: true }).click();
  await until("the final picture is drawn", async () => (await page.locator("[data-final-picture]").getAttribute("data-final-picture")) === "ready");
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return picture().evaluate((c) => c.toDataURL());
}

/** A picture of a page: 320 by 900, striped, as a PNG file. */
function pagePicture(file, [r, g, b]) {
  const [w, h] = [320, 900];
  // Stripes, so that a blurred part differs from a clear one.
  const row = (dark) => Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 0).map((_, i) => (dark ? [r, g, b][i % 3] >> 2 : [r, g, b][i % 3]))]);
  const chunk = (type, body) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(body.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(Buffer.concat([Buffer.from(type), body])));
    return Buffer.concat([head, Buffer.from(type), body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.concat(Array.from({ length: h }, (_, y) => row(y % 24 < 12))))), chunk("IEND", Buffer.alloc(0))]));
  return file;
}

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-walk-e2e-"));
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

test("a template adds a walkthrough that plays at once, with a voice and sounds", async () => {
  await until("the lesson has its voice", async () => (await speech().count()) > 0);
  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByText("Page walkthrough", { exact: true }).click();
  await page.keyboard.press("Escape");
  await panel().getByRole("group", { name: "Page walkthrough templates" }).waitFor();
  await new Promise((r) => setTimeout(r, 500));
  await shot("walk-templates");
  await panel().getByRole("button", { name: "A tour of one page", exact: true }).click();
  await steps().first().waitFor();
  const n = await steps().count();
  assert.ok(n >= 5);
  await voiced(n);
  await until("the sounds are on the timeline", async () => (await sounds().count()) >= 4);
  // The page opens, then the picture moves to a part of it.
  assert.notEqual(await pictureAtStep(1), await pictureAtStep(3));
  await shot("walk-scene");
  assert.equal(await pictureAtStep(3), (await pictureAtStep(1), await pictureAtStep(3)), "the picture changed after moving away and back");
});

test("the sounds leave and come back with one setting", async () => {
  const n = await sounds().count();
  const on = panel().getByLabel("Sounds on typing, clicks, new pages and new parts");
  await on.uncheck();
  await until("the sounds are gone", async () => (await sounds().count()) === 0);
  await on.check();
  await until("the sounds are back", async () => (await sounds().count()) === n);
});

test("a page gets its picture, a part of it is dragged, and only the changed step is said again", async () => {
  const n = await steps().count();
  const before = await pictureAtStep(2);
  await panel().getByRole("button", { name: "Name, address, picture and hidden parts" }).first().click();
  const chooser = page.waitForEvent("filechooser");
  await panel().getByRole("button", { name: "Give it a picture" }).click();
  await (await chooser).setFiles(pagePicture(path.join(data, "page.png"), [210, 70, 40]));
  await until("the page shows the picture", async () => (await pictureAtStep(2)) !== before);
  await panel().getByText("drawn stand-in").first().waitFor({ state: "detached" }).catch(() => {});
  assert.equal(await panel().locator("[data-walk-page]").first().getByText("drawn stand-in").count(), 0);

  // Hide a part of it: the picture changes where the part is.
  const shown = await pictureAtStep(2);
  const hide = panel().getByRole("img", { name: /^Hide a part of / });
  await hide.scrollIntoViewIfNeeded();
  const box = await hide.boundingBox();
  await page.mouse.move(box.x + box.width * 0.2, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + 90, { steps: 4 });
  await page.mouse.up();
  await panel().getByRole("button", { name: /^Show the last hidden part again \(1\)$/ }).waitFor();
  await until("the part is blurred", async () => (await pictureAtStep(2)) !== shown);
  await shot("walk-own-page");

  // Another wording for one step: its speech is made again, the others stay.
  const kept = await speech().first().getAttribute("aria-label");
  const say = panel().getByLabel(`What step ${n} says`);
  await say.fill("ودي آخر *خطوة* عندنا.");
  await say.blur();
  await voiced(n);
  assert.equal(await speech().first().getAttribute("aria-label"), kept);

  // A new step at the end, then Undo.
  await panel().getByRole("group", { name: "Add a step" }).getByRole("button", { name: "Show a card" }).click();
  await until("the step is added", async () => (await steps().count()) === n + 1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await until("Undo takes it away", async () => (await steps().count()) === n);
  assert.equal(await panel().getByRole("alert").count(), 0);
});

test("the walkthrough is exported with its picture, voice and sounds", async () => {
  await pictureAtStep(1);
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
    return { sec: sound.duration, start: loudest(0, 0.12), rest: loudest(0.3, 2) };
  }, fs.readFileSync(savedFile()).toString("base64"));
  assert.ok(Math.abs(film.sec - 2) < 0.15, `the sound lasts ${film.sec} s`);
  // The window comes in with a whoosh before anyone speaks.
  assert.ok(film.start > 0.02, `the first sound is in the file (${film.start})`);
  assert.ok(film.rest > 0.01, "the voice is in the file");
  assert.deepEqual(problems, []);
});
