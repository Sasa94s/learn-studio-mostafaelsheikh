"use strict";

/**
 * The voice of open projects, end to end: the real Mac app (Electron, unpackaged) with its real page,
 * timeline, files and sound mix. Only the voice engine is a stand-in (e2e/voiceEngine.js), which says
 * every line as a tone of its own. The test listens to what goes to the speakers while the timeline
 * plays and checks that each line is heard at its own place. Nothing is heard outside the test.
 * `npm run test:e2e` (docs/Testing.md); the Mac runs it after each build of the apps.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { _electron } = require("playwright-core");
const { toneOf } = require("./voiceEngine");

const ROOT = path.join(__dirname, "..");
const SHOTS = process.env.LEARN_STUDIO_E2E_SHOTS;

let data;
let app;
let page;
const problems = [];

/** Listens beside the speakers: everything the page plays also goes to this analyser. */
function putEar() {
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode) {
      const ear = this.context.createAnalyser();
      ear.fftSize = 4096;
      ear.smoothingTimeConstant = 0;
      connect.call(this, ear);
      window.__ear = ear;
    }
    return connect.call(this, to, ...rest);
  };
}

async function launch({ engine = true } = {}) {
  const env = { ...process.env, LEARN_STUDIO_E2E: path.join(__dirname, "standins.js"), LEARN_STUDIO_E2E_DATA: data, LEARN_STUDIO_E2E_NO_ENGINE: engine ? "" : "1", LEARN_STUDIO_MODE: "bundled" };
  delete env.ELECTRON_RUN_AS_NODE;
  const flags = ["--autoplay-policy=no-user-gesture-required"];
  // A container has no user namespaces for Chromium's sandbox.
  if (process.platform === "linux") flags.push("--no-sandbox");
  app = await _electron.launch({ args: [...flags, ROOT], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => problems.push(e.message));
  await page.addInitScript(putEar);
  await page.reload();
  await page.getByRole("region", { name: "Timeline", exact: true }).waitFor({ timeout: 60_000 });
}

const spoken = () => app.evaluate(() => globalThis.e2e.voice.spoken);
const projectTab = (name) => page.getByRole("tablist", { name: "Open projects" }).getByRole("tab", { name });

async function until(what, check, ms = 60_000) {
  for (const end = Date.now() + ms; ; ) {
    if (await check()) return;
    if (Date.now() > end) {
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "voice-failed.png") });
      throw new Error(`Waited too long until ${what}.`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** MM:SS:FF, as the timeline writes it, in seconds. */
function seconds(timecode) {
  const [m, s, f] = timecode.trim().split(":").map(Number);
  return m * 60 + s + f / 25;
}

/** Where the shown scene's speech is on the timeline, from the clips' own labels. */
async function clips() {
  const labels = await page.getByRole("region", { name: "Timeline", exact: true }).getByRole("button", { name: /\(AI voice\), / }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  return labels.map((l) => /, (\S+) to (\S+)$/.exec(l)).map(([, from, to]) => ({ from: seconds(from), to: seconds(to) }));
}

/** Plays the shown scene from `fromSec`, to its end or for `sec`, and returns the loudest tone at each place. */
async function listen(fromSec = 0, sec = 120) {
  await page.getByRole("button", { name: "Go to start" }).click();
  if (fromSec) {
    const ruler = page.getByLabel("Timeline ruler");
    await page.getByRole("button", { name: "Fit the timeline to the scene" }).click();
    const { width } = await ruler.boundingBox();
    const total = seconds(await page.getByLabel("Transport").innerText().then((t) => t.split("/")[1]));
    await ruler.click({ position: { x: (width * fromSec) / total, y: 4 } });
  }
  await page.getByRole("button", { name: "Play", exact: true }).click();
  return page.evaluate(async (ms) => {
    const heard = [];
    const label = (name) => document.querySelector(`[aria-label="Transport"] [aria-label="${name}"]`);
    for (const end = Date.now() + ms; label("Pause") && Date.now() < end; await new Promise((r) => setTimeout(r, 50))) {
      const ear = window.__ear;
      if (!ear || ear.context.state !== "running") continue;
      const bins = new Float32Array(ear.frequencyBinCount);
      ear.getFloatFrequencyData(bins);
      const top = bins.reduce((best, v, i) => (v > bins[best] ? i : best), 0);
      heard.push({ at: label("Playhead").textContent, hz: bins[top] > -60 ? (top * ear.context.sampleRate) / ear.fftSize : 0 });
    }
    label("Pause")?.click();
    return heard;
  }, sec * 1000);
}

/** The drawn playhead may be this far behind the sound on a busy machine, in seconds. */
const BEHIND = 1.5;

/** Each line is heard while its clip plays, in order, with quiet before the first and after the last. */
function assertHeard(heard, spots, lines) {
  const sounds = (h, i) => Math.abs(h.hz - toneOf(lines[i])) < 13;
  spots.forEach(({ from, to }, i) => {
    const there = heard.filter((h) => seconds(h.at) > from + 0.5 && seconds(h.at) < to - BEHIND);
    assert.ok(there.length > 5, `line ${i + 1} was played`);
    const right = there.filter((h) => sounds(h, i)).length;
    assert.ok(right / there.length > 0.9, `line ${i + 1}: ${right} of ${there.length} moments had its sound`);
  });
  // Any sound belongs to a line whose clip is there, or that close.
  const stray = heard.filter((h) => h.hz > 0 && !spots.some(({ from, to }, i) => sounds(h, i) && seconds(h.at) > from - BEHIND && seconds(h.at) < to + 0.5));
  // Where two lines meet, one reading can hold a bit of both.
  assert.ok(stray.length <= lines.length, `sounds that are no line's own: ${JSON.stringify(stray)}`);
}

/** The voice is not an edit: no tab is marked as changed (which is what a review goes by), and there is nothing to undo. */
async function assertUntouched() {
  const tabs = await page.getByRole("tablist", { name: "Open projects" }).getByRole("tab").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  assert.deepEqual(tabs.filter((t) => t.includes("unsaved changes")), []);
  assert.equal(await page.getByRole("button", { name: "Undo", exact: true }).isDisabled(), true);
}

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-voice-e2e-"));
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  await launch();
});

after(async () => {
  await app?.close();
  fs.rmSync(data, { recursive: true, force: true });
});

let lesson;

test("a project that opens gets its voice by itself, and Play is heard line by line", async () => {
  await until("the first project has its voice", async () => (await clips()).length > 0);
  lesson = await spoken();
  const spots = await clips();
  assert.equal(spots.length, lesson.length);
  await assertUntouched();
  assertHeard(await listen(), spots, lesson);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "voice.png") });
});

test("a tab that is not shown gets its voice too, and a copy does not need it twice", async () => {
  await page.getByRole("button", { name: "File", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Save As/ }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("The copy");
  await page.getByRole("dialog").getByRole("button", { name: /^Save/ }).click();
  await projectTab("The copy").waitFor();
  await until("the copy has its voice", async () => (await clips()).length === lesson.length);
  assert.equal((await spoken()).length, lesson.length);
  await assertUntouched();

  await app.evaluate(() => (globalThis.e2e.voice.slow = true));
  await page.getByRole("button", { name: "Course & Concepts" }).click();
  await page.getByRole("button", { name: /Capstone Project|مشروع عملي/ }).first().click();
  await page.getByRole("button", { name: "Stage Canvas" }).click();
  await page.getByRole("region", { name: "Timeline", exact: true }).waitFor();
  await projectTab("The copy").click();
  assert.equal((await spoken()).length, lesson.length, "the second lesson has no voice while it is shown");
  await app.evaluate(() => (globalThis.e2e.voice.slow = false));
  await until("the hidden tab's line is spoken", async () => (await spoken()).length > lesson.length);

  await projectTab(/Capstone|بوابة/).click();
  await until("its voice is on the timeline", async () => (await clips()).length > 0);
  const [spot] = await clips();
  const line = (await spoken()).at(-1);
  assertHeard(await listen(Math.max(0, spot.from - 1), spot.to - spot.from + 3), [spot], [line]);
});

test("a line whose script changes is spoken again, alone", async () => {
  const count = (await spoken()).length;
  await page.getByRole("button", { name: "Course & Concepts" }).click();
  const texts = page.getByLabel("Spoken text");
  const values = await texts.evaluateAll((els) => els.map((e) => e.value));
  // The lesson's second line.
  const box = texts.nth(values.findIndex((v) => v.startsWith(lesson[1].slice(0, 20))));
  const line = "السطر ده اتغيّر، والصوت لازم يتغيّر معاه لوحده.";
  await box.fill(line);
  await box.blur();
  await page.getByRole("button", { name: "Stage Canvas" }).click();
  await until("the changed line is spoken", async () => (await spoken()).includes(line));
  await until("the new speech took the old one's place", async () => (await clips())[1].to - (await clips())[1].from < 4);
  assert.deepEqual((await spoken()).slice(count), [line]);
  const [, spot] = await clips();
  assertHeard(await listen(spot.from - 1, spot.to - spot.from + 3), [spot], [line]);
});

test("a running voice training is left alone", async () => {
  await app.evaluate(() => (globalThis.e2e.voice.training = true));
  const count = (await spoken()).length;
  await page.getByRole("button", { name: "Course & Concepts" }).click();
  const texts = page.getByLabel("Spoken text");
  await texts.first().fill("سطر جديد وقت التدريب.");
  await texts.first().blur();
  await page.getByRole("button", { name: "Stage Canvas" }).click();
  await page.waitForTimeout(4000);
  assert.equal((await spoken()).length, count);
  await app.evaluate(() => (globalThis.e2e.voice.training = false));
});

test("after a restart, with no engine on this Mac, the voice is still there", async () => {
  await page.waitForTimeout(1000); // The session is kept half a second after a change.
  await app.close();
  await launch({ engine: false });
  await projectTab("The copy").click();
  await until("the voice is back", async () => (await clips()).length === lesson.length);
  const [spot] = await clips();
  assertHeard(await listen(Math.max(0, spot.from - 1), spot.to - spot.from + 2), [spot], [lesson[0]]);
  assert.deepEqual(await spoken(), []);
  assert.deepEqual(problems, []);
});
