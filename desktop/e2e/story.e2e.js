"use strict";

/**
 * Picture stories, end to end: the real Mac app (Electron, unpackaged) makes the shots from a pasted
 * script, each sentence gets its speech from the stand-in engine (e2e/voiceEngine.js), a shot changes
 * by hand and goes back to the rules, the still-picture check warns, and the story is
 * exported with its sound. `npm run test:e2e -- story` (docs/Testing.md).
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { _electron } = require("playwright-core");

const ROOT = path.join(__dirname, "..");
const SHOTS = process.env.LEARN_STUDIO_E2E_SHOTS;

const SCRIPT = [
  "تجربة بسيطة قلبت طريقة المذاكرة.",
  "طلبة عندهم قلق من الامتحانات، وبيذاكروا كل حاجة آخر ليلة.",
  "المجموعة الأولى ذاكرت المنهج كله ورا بعض.",
  "مسموح تذاكر 20 دقيقة كل يوم.",
  "المخ عامل زي عضلة، بتقوى بالتمرين المتكرر مش بالحمل التقيل.",
  "الخطوة الأولى: حدد ميعاد ثابت كل يوم.",
];

let data;
let app;
let page;
const problems = [];

async function until(what, check, ms = 60_000) {
  for (const end = Date.now() + ms; ; ) {
    if (await check()) return;
    if (Date.now() > end) {
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "story-failed.png") });
      throw new Error(`Waited too long until ${what}.`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}
const shot = (name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

const panel = () => page.locator("[data-story-panel]");
const shots = () => panel().locator("[data-story-shot]");
const timeline = () => page.getByRole("region", { name: "Timeline", exact: true });
const speech = () => timeline().getByRole("button", { name: /\(AI voice\), / });
const picture = () => page.locator("[data-final-picture] canvas");
const savedFile = () => path.join(data, "export.mp4");
const voiced = (n) => until(`${n} sentences are said`, async () => (await speech().count()) === n);

/** The final picture when the playhead is at the start of a shot. */
async function pictureAtShot(n, keep) {
  await panel().getByRole("button", { name: `Go to shot ${n}`, exact: true }).first().click();
  await until("the final picture is drawn", async () => (await page.locator("[data-final-picture]").getAttribute("data-final-picture")) === "ready");
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const url = await picture().evaluate((c) => c.toDataURL());
  if (keep && SHOTS) fs.writeFileSync(path.join(SHOTS, `${keep}.png`), Buffer.from(url.split(",")[1], "base64"));
  return url;
}

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-story-e2e-"));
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

test("a pasted script becomes shots, and every sentence gets a voice and its own picture", async () => {
  await until("the lesson has its voice", async () => (await speech().count()) > 0);
  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByText("Picture story", { exact: true }).click();
  await page.keyboard.press("Escape");
  await panel().getByLabel("Script", { exact: true }).fill(SCRIPT.join("\n"));
  await shot("story-start");
  await panel().getByRole("button", { name: "Make the shots" }).click();
  await until("the shots are made", async () => (await shots().count()) === SCRIPT.length);
  await voiced(SCRIPT.length);
  assert.deepEqual(await shots().evaluateAll((all) => all.map((s) => s.dataset.beat)), ["hook", "problem", "groups", "number", "metaphor", "steps"]);

  const seen = [];
  for (let n = 1; n <= SCRIPT.length; n++) seen.push(await pictureAtShot(n, `story-shot-${n}`));
  assert.equal(new Set(seen).size, SCRIPT.length, "two shots have the same picture");
  assert.equal(await pictureAtShot(1), seen[0], "the picture changed after moving away and back");
  await shot("story-scene");
});

test("a shot changes by hand, goes back to the rules, and Undo works", async () => {
  const second = shots().nth(1);
  const before = await pictureAtShot(2);
  await second.getByRole("button", { name: "Figure, props, place and words" }).click();
  await second.getByLabel("Place of shot 2").selectOption("board");
  await second.getByText("· set by hand").waitFor();
  await until("the place changes", async () => (await pictureAtShot(2)) !== before);
  await shot("story-by-hand");
  await second.getByRole("button", { name: "Let the rules choose the place again" }).click();
  await until("the rules' place is back", async () => (await pictureAtShot(2)) === before);

  await panel().getByRole("button", { name: "Remove shot 6", exact: true }).click();
  await until("the last shot is gone", async () => (await shots().count()) === SCRIPT.length - 1);
  await voiced(SCRIPT.length - 1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await until("Undo brings it back", async () => (await shots().count()) === SCRIPT.length);
  await voiced(SCRIPT.length);
});

test("the still-picture check warns about a shot where nothing moves, and stops when the shot is gone", async () => {
  const still = panel().getByRole("img", { name: /stands still too long$/ });
  assert.equal(await still.count(), 0);
  const long = "الجملة دي طويلة جدا ومقصودة عشان الصورة تفضل واقفة من غير أي حركة لحد آخر كلمة فيها خالص";
  await panel().getByRole("button", { name: "Story", exact: true }).click();
  const longest = panel().getByRole("slider", { name: /^Longest sentence in one shot/ });
  await longest.fill("20");
  await longest.blur();
  const script = panel().getByLabel("Whole script");
  if (!(await script.isVisible())) await panel().getByRole("button", { name: "Whole script as text" }).click();
  await script.fill([...SCRIPT.slice(0, 2), long, ...SCRIPT.slice(2)].join("\n"));
  await panel().getByRole("button", { name: "Put this script in the story" }).click();
  await until("the long shot is there", async () => (await shots().count()) === SCRIPT.length + 1);
  await panel().getByRole("img", { name: "Shot 3 stands still too long" }).waitFor();
  await panel().getByRole("list", { name: "Advice" }).getByText(/^Shot 3: the picture stands still for/).waitFor();
  await shot("story-still");
  await panel().getByRole("button", { name: "Remove shot 3", exact: true }).click();
  await until("the warning is gone", async () => (await still.count()) === 0);
  await voiced(await shots().count());
});

test("the story is exported with its picture and the narrator's voice", async () => {
  await pictureAtShot(2);
  await page.getByRole("button", { name: /^Export video/ }).click();
  await page.getByRole("combobox", { name: /^Preset/ }).selectOption("mp4-720p30");
  await page.getByLabel("Only a short clip from the playhead").check();
  await page.getByLabel("Clip length in seconds").fill("2");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await until("the video is saved", async () => (await app.evaluate(() => globalThis.e2e.saved)) === "completed", 200_000);
  const film = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const sound = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(bytes.buffer);
    return { sec: sound.duration, voice: sound.getChannelData(0).reduce((m, v) => Math.max(m, Math.abs(v)), 0) };
  }, fs.readFileSync(savedFile()).toString("base64"));
  assert.ok(Math.abs(film.sec - 2) < 0.15, `the sound lasts ${film.sec} s`);
  assert.ok(film.voice > 0.01, "the narrator's voice is in the file");
  if (SHOTS) fs.copyFileSync(savedFile(), path.join(SHOTS, "story.mp4"));
  assert.deepEqual(problems, []);
});
