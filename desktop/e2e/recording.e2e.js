"use strict";

/**
 * Recording, end to end: the real Mac app (Electron, unpackaged) with its real page, recorder, files
 * on the disk and timeline. The camera and the microphone are Chromium's fake ones; the microphone
 * "says" three sentences, each a tone of its own, over and over. Nothing is heard outside the test.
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

let data;
let app;
let page;
const problems = [];

/** Two seconds of sound and one of quiet, three times: 9 s that Chromium plays in a loop. */
function writeVoice(file) {
  const rate = 48000;
  const samples = new Int16Array(rate * 9);
  [440, 660, 880].forEach((hz, i) => {
    for (let n = 0; n < rate * 2; n++) samples[(i * 3 + 1) * rate + n] = Math.sin((2 * Math.PI * hz * n) / rate) * 8000;
  });
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + samples.byteLength, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(samples.byteLength, 40);
  fs.writeFileSync(file, Buffer.concat([head, Buffer.from(samples.buffer)]));
}

async function launch() {
  const env = { ...process.env, LEARN_STUDIO_E2E: path.join(__dirname, "standins.js"), LEARN_STUDIO_E2E_DATA: data, LEARN_STUDIO_E2E_NO_ENGINE: "1", LEARN_STUDIO_MODE: "bundled" };
  delete env.ELECTRON_RUN_AS_NODE;
  const flags = ["--autoplay-policy=no-user-gesture-required", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${path.join(data, "voice.wav")}`];
  // A container has no user namespaces for Chromium's sandbox.
  if (process.platform === "linux") flags.push("--no-sandbox");
  app = await _electron.launch({ args: [...flags, ROOT], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("dialog", (d) => void d.accept());
  await page.getByRole("region", { name: "Timeline", exact: true }).waitFor({ timeout: 60_000 });
}

const shot = async (name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const bar = () => page.getByRole("timer");
const working = () => fs.readdirSync(path.join(data, "Media", "Recording")).filter((f) => f.endsWith(".part"));

async function openPanel() {
  if (await page.getByRole("radiogroup", { name: "What to record" }).isVisible()) return;
  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: /^Recording/ }).click();
  await page.getByRole("radiogroup", { name: "What to record" }).waitFor();
}

/** Clips of a recorded source on the timeline, with the seconds each takes. */
async function recorded(label) {
  const labels = await page.getByRole("region", { name: "Timeline", exact: true }).getByRole("button", { name: new RegExp(`^${label}, `) }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  const seconds = (t) => t.split(":").map(Number).reduce((n, v, i) => n + v * [60, 1, 1 / 25][i], 0);
  return labels.map((l) => /, (\S+) to (\S+)$/.exec(l)).map(([, a, b]) => ({ from: seconds(a), to: seconds(b) }));
}

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-recording-e2e-"));
  writeVoice(path.join(data, "voice.wav"));
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  await launch();
});

after(async () => {
  await app?.close();
  fs.rmSync(data, { recursive: true, force: true });
});

test("a sentence said again replaces the mistake without stopping the recording", async () => {
  await openPanel();
  await page.getByRole("radio", { name: /Voice only/ }).click();
  await page.getByRole("checkbox", { name: /Read the script/ }).uncheck();
  await page.getByRole("button", { name: "Check my sound" }).click();
  await page.getByText("Sounds good.").waitFor();
  await shot("panel");
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await bar().waitFor();
  await wait(7000);
  assert.ok(working().length === 1, "the take is on the disk while it records");
  await page.getByRole("button", { name: /^Say it again/ }).click();
  await page.getByText(/Listen, then carry on/).waitFor();
  await shot("again");
  await page.getByRole("button", { name: "Say it again (1)" }).waitFor();
  await wait(4000);
  await page.getByRole("button", { name: "Mark", exact: true }).click();
  await wait(2000);
  await shot("bar");
  await page.getByRole("button", { name: "Stop recording" }).click();

  const review = page.getByRole("dialog", { name: /^Review of/ });
  await review.waitFor();
  await review.getByRole("radio", { name: "Try 2" }).waitFor();
  const drawn = () => review.locator("canvas").evaluate((c) => c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v) => v > 0));
  for (let i = 0; i < 50 && !(await drawn()); i++) await wait(100);
  assert.ok(await drawn(), "the sound is drawn");
  await shot("review");
  const take = await page.evaluate(() => JSON.parse(localStorage.getItem("learn-studio.recording-takes.v1"))[0]);
  assert.equal(take.edit.redos.length, 1);
  assert.equal(take.edit.marks.length, 1);
  assert.deepEqual(working(), [], "the working files are gone once the take is saved");

  // The saved file can be jumped in, and is as long as the take.
  const length = await review.locator("audio").evaluate((a) => a.duration);
  assert.ok(Math.abs(length * 1000 - take.durationMs) < 500, `${length} s for ${take.durationMs} ms`);

  // Playing skips what is left out: it reaches the end sooner than the take is long.
  await review.getByRole("button", { name: "Play", exact: true }).click();
  const started = Date.now();
  await review.getByRole("button", { name: "Pause", exact: true }).waitFor();
  await review.getByRole("button", { name: "Play", exact: true }).waitFor({ timeout: 30_000 });
  assert.ok(Date.now() - started < take.durationMs - 3000, "the mistake is not played");

  await review.getByRole("button", { name: "Add to the timeline" }).click();
  await review.waitFor({ state: "detached" });
  const clips = await recorded("Microphone");
  assert.equal(clips.length, 2);
  assert.ok(Math.abs(clips[0].to - clips[1].from) < 0.05, "the two parts meet");
  await shot("timeline");
});

test("reading the script, the line goes back to its start and the camera take holds every try", async () => {
  await openPanel();
  await page.getByRole("radio", { name: /Me on camera/ }).click();
  await page.getByRole("checkbox", { name: /Read the script/ }).check();
  await page.getByRole("button", { name: "Open the script" }).click();
  const reader = page.getByRole("dialog", { name: "Script reader" });
  await reader.getByRole("button", { name: "Record", exact: true }).click();
  await bar().waitFor();
  await wait(4000);
  await page.keyboard.press("r");
  await reader.getByText(/Listen, then carry on/).waitFor();
  await shot("reader");
  await reader.getByRole("button", { name: "Say it again (1)" }).waitFor();
  await wait(3000);
  await page.keyboard.press("m");
  await reader.getByRole("button", { name: "Stop recording" }).click();
  const review = page.getByRole("dialog", { name: /^Review of/ });
  await review.waitFor({ timeout: 30_000 });
  await wait(800);
  await shot("reader-review");
  const take = await page.evaluate(() => JSON.parse(localStorage.getItem("learn-studio.recording-takes.v1"))[0]);
  assert.ok(take.edit.redos[0].label.length > 3, "the redo names its line");
  assert.deepEqual(take.media.map((m) => m.kind), ["camera", "mic"]);
  await review.getByRole("button", { name: "Keep for later" }).click();
});

test("without Screen Recording allowed, the panel says what to do", async () => {
  await openPanel();
  const refuse = (on) => app.evaluate((_, v) => void (globalThis.e2e.screenRefused = v), on);
  const again = async () => {
    await page.getByRole("radio", { name: /Voice only/ }).click();
    await page.getByRole("radio", { name: /Screen lesson/ }).click();
  };
  await refuse(true);
  await again();
  await page.getByText(/Allow Learn Studio in System Settings.*Screen Recording/).waitFor();
  await refuse(false);
  await again();
  await page.getByRole("radio", { name: /Screen 1/ }).waitFor();
});

test("a recording the app died in comes back", async () => {
  await openPanel();
  await page.getByRole("radio", { name: /Me on camera/ }).click();
  await page.getByRole("checkbox", { name: /Read the script/ }).uncheck();
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await bar().waitFor();
  await wait(6000);
  const gone = new Promise((r) => app.process().once("exit", r));
  app.process().kill("SIGKILL");
  await gone;
  await launch();
  await page.getByText(/was cut off/).waitFor();
  await shot("recover");
  await page.getByRole("button", { name: "Recover it" }).first().click();
  const review = page.getByRole("dialog", { name: /^Review of/ });
  await review.waitFor({ timeout: 30_000 });
  const seconds = await review.locator("video").evaluate(async (v) => {
    while (v.readyState < 2) await new Promise((r) => setTimeout(r, 50));
    return v.duration;
  });
  assert.ok(seconds > 3.5 && seconds < 9, `${seconds} s came back`);
  await review.getByRole("button", { name: "Keep for later" }).click();
  assert.deepEqual(working(), []);
});

test("no page errors", () => assert.deepEqual(problems, []));
