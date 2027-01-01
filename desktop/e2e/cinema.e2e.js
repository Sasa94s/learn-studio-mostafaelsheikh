"use strict";

/**
 * Cinematic animation, end to end: the real Mac app (Electron, unpackaged) opens its first lesson,
 * which gets its voice from the stand-in engine (e2e/voiceEngine.js). The test gives the scene word
 * by word subtitles, an acting presenter and effects, moves the playhead back and forth, exports a
 * short MP4 and looks at the file: its size, length, picture and sound.
 * `npm run test:e2e` (docs/Testing.md).
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { _electron } = require("playwright-core");

const ROOT = path.join(__dirname, "..");
const SHOTS = process.env.LEARN_STUDIO_E2E_SHOTS;
const CLIP_SEC = 2;

let data;
let app;
let page;
const problems = [];

async function until(what, check, ms = 60_000) {
  for (const end = Date.now() + ms; ; ) {
    if (await check()) return;
    if (Date.now() > end) {
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "cinema-failed.png") });
      throw new Error(`Waited too long until ${what}.`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

const cinema = () => page.locator("[data-cinema-panel]");
const timeline = () => page.getByRole("region", { name: "Timeline", exact: true });
const picture = () => page.locator("[data-final-picture] canvas");
const savedFile = () => path.join(data, "export.mp4");

/** Puts the playhead at a second of the scene and returns the final picture there. */
async function pictureAt(sec) {
  const ruler = page.getByLabel("Timeline ruler");
  await page.getByRole("button", { name: "Fit the timeline to the scene" }).click();
  const { width } = await ruler.boundingBox();
  const [m, s, f] = (await page.getByLabel("Transport").innerText()).split("/")[1].trim().split(":").map(Number);
  await ruler.click({ position: { x: Math.round((width * sec) / (m * 60 + s + f / 25)), y: 4 } });
  // The page draws in the frame after the playhead moved.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return { at: await page.getByLabel("Playhead", { exact: true }).innerText(), image: await picture().evaluate((c) => c.toDataURL()) };
}

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-cinema-e2e-"));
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
  // A download goes to the test's folder instead of asking where to save it.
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

test("the Cinema panel puts subtitles, acting and effects on the scene, and Undo takes them back", async () => {
  await until("the lesson has its voice", async () => (await timeline().getByRole("button", { name: /\(AI voice\), / }).count()) > 0);
  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByText("Cinema", { exact: true }).click();
  await page.keyboard.press("Escape");
  await cinema().waitFor();
  await until("the final picture is drawn", async () => (await page.locator("[data-final-picture]").getAttribute("data-final-picture")) === "ready");
  await pictureAt(4);
  await cinema().getByRole("button", { name: "Karaoke", exact: true }).click();
  await cinema().getByLabel(/Speak, blink/).check();
  for (const name of ["Lower third", "Punch-in", "Vignette", "Dust in the light"]) await cinema().getByRole("button", { name, exact: true }).first().click();
  const clip = (name) => timeline().getByRole("button", { name: new RegExp(`^${name}`) });
  assert.equal(await clip("Dust in the light").count(), 1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.equal(await clip("Dust in the light").count(), 0);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  assert.equal(await clip("Dust in the light").count(), 1);
});

test("a key phrase waits for its word, then shows on the picture, and Undo takes it back", async () => {
  const before = await pictureAt(4);
  await cinema().getByRole("group", { name: "Key phrase look" }).getByRole("button", { name: "Stamp", exact: true }).click();
  assert.equal(await timeline().getByRole("button", { name: /^Stamp/ }).count(), 1);
  // It is added at the playhead and offers the words said while it is on; it waits for a later one.
  const cue = cinema().getByLabel("Comes in with the word");
  assert.notEqual(await cue.inputValue(), "start", "a new phrase waits for the word said at the playhead");
  const said = (await cue.locator("option").allInnerTexts()).slice(1).map((label) => {
    const [m, s, f] = label.trim().split(/\s+/).pop().split(":").map(Number);
    return { label, sec: m * 60 + s + f / 25 };
  });
  const word = said.find((w) => w.sec > 4.6 && w.sec < 5.6);
  assert.ok(word, `a word is said between 4.6 and 5.6 s: ${said.map((w) => w.label).join(", ")}`);
  await cue.selectOption({ label: word.label });
  // The phrase brings its own fonts, so the first drawing with it can come a moment later.
  await new Promise((r) => setTimeout(r, 1500));
  const shown = await pictureAt(word.sec + 0.8);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "key-phrase.png") });
  const waiting = await pictureAt(4);
  assert.equal(waiting.at, before.at);
  assert.equal(waiting.image === before.image, true, "the phrase is on the picture before its word is said");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.equal(await timeline().getByRole("button", { name: /^Stamp/ }).count(), 0);
  const without = await pictureAt(word.sec + 0.8);
  assert.equal(without.at, shown.at);
  assert.notEqual(without.image, shown.image, "the phrase is not on the picture after its word is said");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  assert.equal((await pictureAt(word.sec + 0.8)).image === shown.image, true, "the phrase came back different");
});

test("the motion model moves the presenter with the voice, and each scene can set it", async () => {
  const moved = async (what) => {
    await until(what, async () => {
      assert.equal(await cinema().getByText("The motion model could not run").count(), 0, "the motion model runs");
      return (await page.locator("[data-voice-motion=model]").count()) === 1 && !(await cinema().getByText("Working out the movement").count());
    });
    // The new movement is on the picture a moment after it is ready.
    await new Promise((r) => setTimeout(r, 500));
    return pictureAt(4);
  };
  const source = cinema().getByLabel("Movement comes from");
  const simple = () => until("the simple movement plays", async () => (await page.locator("[data-voice-motion=simple]").count()) === 1);
  assert.equal(await source.inputValue(), "avatar");
  await simple();
  const start = await pictureAt(4);
  await source.selectOption("model");
  const first = await moved("the voice was listened to");
  assert.equal(first.at, start.at);
  assert.notEqual(first.image, start.image);
  if (SHOTS) {
    await cinema().getByLabel("Strength", { exact: true }).scrollIntoViewIfNeeded();
    await cinema().screenshot({ path: path.join(SHOTS, "movement-settings.png") });
  }
  await cinema().getByRole("button", { name: "Another take" }).click();
  assert.notEqual((await moved("another take is ready")).image, first.image);
  await source.selectOption("avatar");
  await simple();
  assert.equal((await pictureAt(4)).image, start.image);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "voice-motion.png") });
});

test("a moment looks the same however the playhead got there", async () => {
  // The first drawing can come before the last picture or font has loaded.
  await pictureAt(5);
  await new Promise((r) => setTimeout(r, 1500));
  const first = await pictureAt(5);
  const earlier = await pictureAt(1.2);
  await pictureAt(9);
  const again = await pictureAt(5);
  assert.equal(again.at, first.at);
  assert.notEqual(earlier.image, first.image);
  assert.equal(again.image === first.image, true, "the picture at 5 s changed after moving away and back");
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "cinema.png") });
});

test("the presenter's right-click menu changes how it acts", async () => {
  await pictureAt(5);
  const style = cinema().getByLabel("Acting style");
  assert.equal(await style.inputValue(), "news");
  const presenter = page.locator('[data-layer="presenter"]').first();
  // The Real presenter's picture has a speaking face, so its menu offers the styles too.
  await presenter.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Acting style" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Enthusiastic", exact: true }).waitFor();
  assert.equal(await page.getByRole("menuitem", { name: "This picture only moves naturally" }).count(), 0);
  await page.keyboard.press("Escape");
  await presenter.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Preview the Cartoon avatar" }).click();
  await until("the final picture is drawn", async () => (await page.locator("[data-final-picture]").getAttribute("data-final-picture")) === "ready");
  await new Promise((r) => setTimeout(r, 3000));
  const before = await pictureAt(5);
  await presenter.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Acting style" }).click();
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "acting-menu.png") });
  await page.getByRole("menuitemcheckbox", { name: "Enthusiastic", exact: true }).click();
  await until("the panel shows the style", async () => (await style.inputValue()) === "enthusiastic");
  await until("the character acts another way", async () => (await pictureAt(5)).image !== before.image);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "acting-style.png") });

  // One switch goes back to the gestures all styles shared, and forward again.
  const own = cinema().getByLabel("Each style has its own hands and face");
  assert.equal(await own.isChecked(), true);
  const ownMoves = await pictureAt(5);
  await own.uncheck();
  await until("the earlier moves show", async () => (await pictureAt(5)).image !== ownMoves.image);
  await presenter.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Acting style" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Each style has its own hands and face" }).click();
  await until("its own moves are back", async () => (await pictureAt(5)).image === ownMoves.image);
  assert.equal(await own.isChecked(), true);
});

test("nothing covers a menu taller than the window", async () => {
  const resize = (bounds) => app.evaluate(({ BrowserWindow }, to) => BrowserWindow.getAllWindows()[0].setBounds(to), bounds);
  const full = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
  await resize({ ...full, height: 640 });
  await until("the window is short", () => page.evaluate(() => innerHeight <= 640));
  // In a short window the bars over the canvas hide the presenter, so the right-click is sent to it directly.
  await page.locator('[data-layer="presenter"]').first().evaluate((el) => el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 500, clientY: 300 })));
  await page.getByRole("menuitem", { name: "Acting style" }).click();
  const menu = page.getByRole("menu", { name: "Acting style" });
  await menu.waitFor();
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "tall-menu.png") });
  // Scrolls each entry into view and asks the page what a click on it would hit.
  const covered = await menu.evaluate((el) =>
    [...el.querySelectorAll("button")].filter((b) => {
      b.scrollIntoView({ block: "nearest" });
      const r = b.getBoundingClientRect();
      return !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }).map((b) => b.textContent),
  );
  assert.equal(await menu.evaluate((el) => el.scrollHeight > el.clientHeight), true, "the menu fits, so this proves nothing");
  assert.deepEqual(covered, []);
  await page.keyboard.press("Escape");
  await resize(full);
});

/** Exports a short clip from the playhead and looks at the file. */
async function exportClip() {
  await app.evaluate(() => (globalThis.e2e.saved = null));
  await page.getByRole("button", { name: /^Export video/ }).click();
  await page.getByRole("combobox", { name: /^Preset/ }).selectOption("mp4-720p30");
  await page.getByLabel("Only a short clip from the playhead").check();
  await page.getByLabel("Clip length in seconds").fill(String(CLIP_SEC));
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await until("the video is saved", async () => (await app.evaluate(() => globalThis.e2e.saved)) === "completed", 200_000);

  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const video = document.createElement("video");
    video.muted = true;
    video.src = URL.createObjectURL(new Blob([bytes], { type: "video/mp4" }));
    await new Promise((ok, no) => ((video.onloadeddata = ok), (video.onerror = () => no(new Error("The file does not play.")))));
    video.currentTime = 1;
    await new Promise((ok) => (video.onseeked = ok));
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 36;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, 64, 36);
    const colors = new Set();
    const { data } = ctx.getImageData(0, 0, 64, 36);
    for (let i = 0; i < data.length; i += 4) colors.add(`${data[i] >> 4},${data[i + 1] >> 4},${data[i + 2] >> 4}`);
    canvas.width = 320;
    canvas.height = 180;
    ctx.drawImage(video, 0, 0, 320, 180);
    const frame = Array.from(ctx.getImageData(0, 0, 320, 180).data);
    const sound = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(bytes.buffer);
    const loudest = sound.getChannelData(0).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    return { width: video.videoWidth, height: video.videoHeight, sec: video.duration, soundSec: sound.duration, colors: colors.size, loudest, frame };
  }, fs.readFileSync(savedFile()).toString("base64"));
}

test("a short export has the picture and the voice, and moves the way the scene chose", async () => {
  await pictureAt(5);
  const source = cinema().getByLabel("Movement comes from");
  assert.equal(await source.inputValue(), "avatar");
  const film = await exportClip();
  assert.deepEqual([film.width, film.height], [1280, 720]);
  assert.ok(Math.abs(film.sec - CLIP_SEC) < 0.15, `the video lasts ${film.sec} s`);
  assert.ok(Math.abs(film.soundSec - CLIP_SEC) < 0.15, `the sound lasts ${film.soundSec} s`);
  assert.ok(film.colors > 20, `the frame has ${film.colors} colors`);
  assert.ok(film.loudest > 0.01, "the voice is in the file");

  // The same moment of the same scene, exported with each choice: only the movement can differ.
  const films = { simple: film };
  await page.keyboard.press("Escape");
  await source.selectOption("model");
  films.model = await exportClip();
  await page.keyboard.press("Escape");
  await cinema().getByLabel("Strength", { exact: true }).selectOption("lively");
  films.lively = await exportClip();
  const moved = (a, b) => a.frame.filter((v, i) => i % 4 === 0 && Math.abs(v - b.frame[i]) > 40).length;
  for (const [a, b] of [["model", "simple"], ["lively", "simple"], ["lively", "model"]]) {
    const n = moved(films[a], films[b]);
    assert.ok(n > 60, `the files of ${a} and ${b} differ in ${n} points`);
    if (SHOTS) console.log(`${a} and ${b} differ in ${n} points`);
  }
  assert.deepEqual(problems, []);
});
