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
const { DEFAULT_VOICE, RATE, TRAINED_HZ, secondsOf, toneOf, toneWav } = require("./voiceEngine");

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
  // **Try it** plays a file of its own: that one goes past the ear too.
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    if (this instanceof HTMLAudioElement && this.src.startsWith("blob:")) {
      const context = new AudioContext();
      context.createMediaElementSource(this).connect(context.destination);
    }
    return play.call(this);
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

/**
 * Waits until the studio has nothing left to speak by itself. A new choice of voice counts for every
 * open tab, so their lines are made again in the background, a few seconds after the last work.
 */
async function quiet() {
  let count = -1;
  let since = Date.now();
  await until("the background has nothing left to say", async () => {
    const now = (await spoken()).length;
    if (now !== count) [count, since] = [now, Date.now()];
    return Date.now() - since > 8000;
  });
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
  await page.getByLabel("Transport").getByRole("button", { name: "Play", exact: true }).click();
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

/** Presses a line's **Try it** and returns the tone that is heard most. */
async function tryIt() {
  const narration = page.getByRole("region", { name: "Narration", exact: true });
  await narration.getByRole("button", { name: "Try it", exact: true }).click();
  await narration.getByRole("button", { name: "Stop trying" }).waitFor();
  return page.evaluate(async () => {
    const count = new Map();
    while (document.querySelector('[aria-label="Stop trying"]')) {
      await new Promise((r) => setTimeout(r, 50));
      const ear = window.__ear;
      if (!ear || ear.context.state !== "running") continue;
      const bins = new Float32Array(ear.frequencyBinCount);
      ear.getFloatFrequencyData(bins);
      const top = bins.reduce((best, v, i) => (v > bins[best] ? i : best), 0);
      if (bins[top] > -60) count.set(top, (count.get(top) ?? 0) + 1);
    }
    const [top] = [...count].sort((a, b) => b[1] - a[1])[0] ?? [0];
    return (top * window.__ear.context.sampleRate) / window.__ear.fftSize;
  });
}

/** The drawn playhead may be this far behind the sound on a busy machine, in seconds. */
const BEHIND = 1.5;

/** Each line is heard while its clip plays, in order, with quiet before the first and after the last. */
function assertHeard(heard, spots, lines, tone = toneOf) {
  const sounds = (h, i) => Math.abs(h.hz - tone(lines[i])) < 13;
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
  // In the voice Mostafa chose, though the engine lists others before it.
  assert.deepEqual([...new Set(await app.evaluate(() => globalThis.e2e.voice.voices))], [DEFAULT_VOICE]);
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
  const line = "السطر ده اتغيّر، والصوت لازم يتغيّر معاه لوحده، من غير ما أي سطر تاني في الدرس يتقال من الأول.";
  await box.fill(line);
  await box.blur();
  await page.getByRole("button", { name: "Stage Canvas" }).click();
  await until("the changed line is spoken", async () => (await spoken()).includes(line));
  await until("the new speech took the old one's place", async () => Math.abs((await clips())[1].to - (await clips())[1].from - secondsOf(line)) < 0.1);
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

test("a chosen way of speaking, then the trained voice on top: what Try it says is what Play says", async () => {
  await app.evaluate(() => (globalThis.e2e.voice.trained = true));
  await projectTab("The copy").click();
  await until("the copy is shown with its voice", async () => (await clips()).length === lesson.length);
  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: /^Audio/ }).click();
  const narration = page.getByRole("region", { name: "Narration", exact: true });

  // The owner's voice, from a voice file with two ways of speaking.
  const says = { Explaining: "ده شرح بهدوء.", Storytelling: "وفي يوم من الأيام." };
  const names = Object.keys(says);
  const file = {
    format: "learn-studio-voice",
    version: 1,
    id: "own:test",
    name: "Test recordings",
    styles: names.map((name) => ({ id: `style:${name.toLowerCase()}`, name, text: says[name], clip: name })),
    clips: Object.fromEntries(names.map((name, i) => [name, toneWav(200 + i * 40, RATE * 5).toString("base64")])),
  };
  await narration.getByRole("button", { name: "Open voice file" }).click();
  await narration.getByLabel("Voice file", { exact: true }).setInputFiles({ name: "test.lsvoice", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await narration.getByRole("checkbox", { name: /my own voice/ }).check();
  await narration.getByRole("button", { name: "Open", exact: true }).click();

  await narration.getByLabel("Speaking", { exact: true }).selectOption("Storytelling");
  const tone = (line) => toneOf(line, says.Storytelling) + TRAINED_HZ;
  // Picking the trained voice is enough: the lines are made again in it at once.
  const matches = () => until("every line is made again", async () => (await narration.getByText("The voice matches the script.").count()) > 0);
  await quiet();
  const before = (await spoken()).length;
  await narration.getByLabel("Trained voice").selectOption({ label: "Test voice, 200 rounds" });
  await matches();
  // The shown scene is said first; the other tabs follow in the background.
  const lines = (await spoken()).slice(before, before + lesson.length);
  assert.equal(lines.length, lesson.length);
  await quiet();

  // Another version starts from the speech that is there, and going back needs nobody at all.
  const converted = () => app.evaluate(() => globalThis.e2e.voice.converted);
  const said = (await spoken()).length;
  const first = (await converted()).length;
  await narration.getByLabel("Trained voice").selectOption({ label: "Test voice, 150 rounds" });
  await matches();
  assert.deepEqual((await converted()).slice(first, first + lesson.length), Array(lesson.length).fill(150));
  await quiet();
  const second = (await converted()).length;
  await narration.getByLabel("Trained voice").selectOption({ label: "Test voice, 200 rounds" });
  await matches();
  assert.equal((await converted()).length, second, "the first version was made a second time");
  assert.equal((await spoken()).length, said, "the narrator said the lines again");

  const tried = await tryIt();
  assert.ok(Math.abs(tried - tone(lines[0])) < 13, `Try it was heard at ${tried} Hz instead of ${tone(lines[0])}`);
  const spots = (await clips()).slice(0, 2);
  assertHeard(await listen(0, spots[1].to), spots, lines.slice(0, 2), tone);
  // Back to how it was, for the next test.
  await narration.getByLabel("Voice", { exact: true }).selectOption(DEFAULT_VOICE);
  await narration.getByLabel("Trained voice").selectOption("");
  await matches();
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Undo", exact: true }).click();
  await until("the first voice is back", async () => (await clips()).length === lesson.length);
});

test("the background waits while a line is being tried", async () => {
  await quiet();
  const narration = page.getByRole("region", { name: "Narration", exact: true });
  const asked = () => app.evaluate(() => globalThis.e2e.voice.asked);
  // Another pace, as the settings save it: every tab's lines need the engine again.
  const pace = (value) =>
    page.evaluate((v) => {
      localStorage.setItem("learn-studio.narration-speaking.v1", JSON.stringify({ pace: v, pauses: 1 }));
      window.dispatchEvent(new Event("learn-studio:narration-choice"));
    }, value);
  const count = await asked();
  await app.evaluate(() => (globalThis.e2e.voice.slow = true));
  await narration.getByRole("button", { name: "Try it", exact: true }).click();
  await until("the engine has the line", async () => (await asked()) > count);
  await pace(0.9);
  await page.waitForTimeout(4000);
  assert.equal(await asked(), count + 1);
  await app.evaluate(() => (globalThis.e2e.voice.slow = false));
  await until("the background goes on afterwards", async () => (await asked()) > count + 1);
  await pace(1);
  await quiet();
});

test("one caption is sung: its style decides the voices on offer, and Play has the owner's melody", async () => {
  const narration = page.getByRole("region", { name: "Narration", exact: true });
  await narration.getByText("Advanced settings for one caption").click();
  await narration.getByLabel("Caption", { exact: true }).selectOption({ index: 2 });
  const caption = narration.getByRole("group", { name: "Settings for this caption" });
  const offered = (label) => caption.getByLabel(label, { exact: true }).locator("option").allInnerTexts();
  assert.deepEqual(await offered("Trained voice"), ["Same as the lesson", "Off", "Test voice, 200 rounds", "Test voice, 150 rounds"]);
  await caption.getByLabel("Style").selectOption({ label: "I sing it myself" });
  assert.deepEqual(await offered("Trained singing voice"), ["None yet", "Test singer, 200 rounds"]);
  const use = caption.getByRole("button", { name: "Use it for this caption" });
  assert.equal(await use.isDisabled(), true);

  const MELODY = 1700;
  await caption.getByLabel("Sung recording").setInputFiles({ name: "sung.wav", mimeType: "audio/wav", buffer: toneWav(MELODY, RATE * 5) });
  await caption.getByText("Sung, 5.0 s").waitFor();
  await caption.getByLabel("Trained singing voice").selectOption({ label: "Test singer, 200 rounds" });
  await quiet();
  const count = (await spoken()).length;
  await use.click();
  await until("the sung line is on the timeline", async () => Math.abs((await clips())[1].to - (await clips())[1].from - 5) < 0.1);
  assert.equal((await spoken()).length, count, "the narrator does not say a sung line");
  const [, spot, after] = await clips();
  const lines = ["sung", (await app.evaluate(() => globalThis.e2e.voice.spoken)).find((l) => l.startsWith(lesson[2].slice(0, 20)))];
  assertHeard(await listen(spot.from - 1, after.to - spot.from + 2), [spot, after], lines, (l) => (l === "sung" ? MELODY + TRAINED_HZ : toneOf(l)));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "sung-caption.png") });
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
