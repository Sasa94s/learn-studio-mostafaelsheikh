"use strict";

/**
 * The story frame, end to end: the real Mac app (Electron, unpackaged) opens its first lesson. The
 * test exports a still as the stage shows it, turns the story frame on in its panel, names the
 * series and the episode, and exports again: the file is upright, with the scene in the window,
 * the names over it, the tiles under it and the bottom left empty. Then a short MP4 the same way.
 * `npm run test:e2e -- storyFrame` (docs/Testing.md).
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { _electron } = require("playwright-core");

const ROOT = path.join(__dirname, "..");
const SHOTS = process.env.LEARN_STUDIO_E2E_SHOTS;
/** The page colour of the first look, "Night and gold". */
const PAGE = [0x0e, 0x0f, 0x0c];

let data;
let app;
let page;
const problems = [];

async function until(what, check, ms = 60_000) {
  for (const end = Date.now() + ms; ; ) {
    if (await check()) return;
    if (Date.now() > end) {
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "story-frame-failed.png") });
      throw new Error(`Waited too long until ${what}.`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

const panel = () => page.locator("[data-story-frame]");
const savedFile = () => path.join(data, "export.bin");

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-story-frame-e2e-"));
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
  await page.getByRole("region", { name: "Timeline", exact: true }).waitFor({ timeout: 60_000 });
});

after(async () => {
  await app?.close();
  fs.rmSync(data, { recursive: true, force: true });
});

/** Exports with a preset of the Video export panel and gives back the file. */
async function exportAs(presetId, button, ms = 200_000) {
  await app.evaluate(() => (globalThis.e2e.saved = null));
  await page.getByRole("button", { name: /^Export video/ }).click();
  await page.getByRole("combobox", { name: /^Preset/ }).selectOption(presetId);
  if (presetId.startsWith("mp4")) {
    await page.getByLabel("Only a short clip from the playhead").check();
    await page.getByLabel("Clip length in seconds").fill("2");
  }
  await page.getByRole("button", { name: button, exact: true }).click();
  await until("the file is saved", async () => (await app.evaluate(() => globalThis.e2e.saved)) === "completed", ms);
  // The export panel opens over the others; it is put away so the next step reaches its own panel.
  await page.getByRole("button", { name: "Hide Video export" }).click();
  return fs.readFileSync(savedFile());
}

/** Reads a still: its size, and what is in each part of an upright frame. */
function readStill(bytes) {
  return page.evaluate(
    async ({ base64, PAGE }) => {
      const blob = new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: "image/png" });
      const image = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(image.width, image.height);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0);
      const W = image.width;
      const H = image.height;
      /** How many different colours a part has, and the share of it that is not the page's colour. */
      const part = (x0, y0, x1, y1) => {
        const { data } = ctx.getImageData(Math.round(x0 * W), Math.round(y0 * H), Math.round((x1 - x0) * W), Math.round((y1 - y0) * H));
        const colors = new Set();
        let other = 0;
        for (let i = 0; i < data.length; i += 4) {
          colors.add(`${data[i] >> 4},${data[i + 1] >> 4},${data[i + 2] >> 4}`);
          if (Math.abs(data[i] - PAGE[0]) + Math.abs(data[i + 1] - PAGE[1]) + Math.abs(data[i + 2] - PAGE[2]) > 24) other++;
        }
        return { colors: colors.size, other: other / (data.length / 4) };
      };
      return { width: W, height: H, names: part(0.06, 0.12, 0.94, 0.25), window: part(0.1, 0.32, 0.9, 0.52), tiles: part(0.25, 0.59, 0.75, 0.65), bottom: part(0, 0.7, 1, 1), corner: part(0, 0, 0.05, 0.03) };
    },
    { base64: bytes.toString("base64"), PAGE }
  );
}

test("the panel is in the Window menu, and the frame is off until it is turned on", async () => {
  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByText("Story frame", { exact: true }).click();
  await page.keyboard.press("Escape");
  await panel().waitFor();
  assert.equal(await panel().getAttribute("data-story-frame"), "off");
  const still = await readStill(await exportAs("png-thumbnail", "Save thumbnail"));
  assert.deepEqual([still.width, still.height], [1920, 1080]);
});

test("a framed still is upright: names, the scene in the window, tiles, and an empty bottom", async () => {
  await panel().getByLabel("Put this project's videos in a story frame").check();
  await until("the frame is on", async () => (await panel().getAttribute("data-story-frame")) === "on");
  for (const [label, text] of [["Series name", "سلسلة دع القلق"], ["Episode name", "موعد يومي للقلق"]]) {
    const box = panel().getByLabel(label, { exact: true });
    await box.fill(text);
    await box.blur();
  }
  await panel().getByRole("spinbutton", { name: "Part number" }).fill("4");
  // The panel's own picture is drawn by the same code, and is not an empty page.
  const preview = await panel().locator("[data-story-frame-preview]").evaluate((c) => {
    const { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
    const colors = new Set();
    for (let i = 0; i < data.length; i += 4) colors.add(`${data[i] >> 4},${data[i + 1] >> 4},${data[i + 2] >> 4}`);
    return colors.size;
  });
  assert.ok(preview > 6, `the panel's picture has ${preview} colours`);

  const bytes = await exportAs("png-thumbnail", "Save thumbnail");
  if (SHOTS) fs.writeFileSync(path.join(SHOTS, "story-frame.png"), bytes);
  const still = await readStill(bytes);
  assert.deepEqual([still.width, still.height], [1080, 1920]);
  assert.equal(still.corner.other, 0, "the page's colour is in the corner");
  assert.ok(still.names.other > 0.02, `the names are written (${still.names.other})`);
  assert.ok(still.window.other > 0.9 && still.window.colors > 20, `the scene is in the window (${still.window.other}, ${still.window.colors} colours)`);
  assert.ok(still.tiles.other > 0.1, `the tiles are under the window (${still.tiles.other})`);
  assert.equal(still.bottom.other, 0, "the bottom of the page is empty");
  assert.deepEqual(problems, []);
});

test("a framed video is upright too, and plays", async () => {
  const film = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const video = document.createElement("video");
    video.muted = true;
    video.src = URL.createObjectURL(new Blob([bytes], { type: "video/mp4" }));
    await new Promise((ok, no) => ((video.onloadeddata = ok), (video.onerror = () => no(new Error("The file does not play.")))));
    return { width: video.videoWidth, height: video.videoHeight, sec: video.duration };
  }, (await exportAs("mp4-720p30", "Export")).toString("base64"));
  assert.deepEqual([film.width, film.height], [720, 1280]);
  assert.ok(Math.abs(film.sec - 2) < 0.15, `the video lasts ${film.sec} s`);
  assert.deepEqual(problems, []);
});
