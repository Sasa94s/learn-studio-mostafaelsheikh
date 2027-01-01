"use strict";

/**
 * Recording, end to end: the real Mac app (Electron, unpackaged) with its real page, recorder, files
 * on the disk and timeline. The camera is Chromium's fake one; the microphone (microphone.js) "says"
 * three sentences, each a tone of its own, over and over. Nothing is heard outside the test.
 * `npm run test:e2e` (docs/Testing.md).
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { _electron } = require("playwright-core");
const { useTestMicrophone } = require("./microphone");
const { useTestScreen } = require("./screen");

const ROOT = path.join(__dirname, "..");
const SHOTS = process.env.LEARN_STUDIO_E2E_SHOTS;

let data;
let app;
let page;
const problems = [];

async function launch() {
  const env = { ...process.env, LEARN_STUDIO_E2E: path.join(__dirname, "standins.js"), LEARN_STUDIO_E2E_DATA: data, LEARN_STUDIO_E2E_NO_ENGINE: "1", LEARN_STUDIO_MODE: "bundled" };
  delete env.ELECTRON_RUN_AS_NODE;
  const flags = ["--autoplay-policy=no-user-gesture-required", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];
  // A container has no user namespaces for Chromium's sandbox.
  if (process.platform === "linux") flags.push("--no-sandbox");
  app = await _electron.launch({ args: [...flags, ROOT], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("dialog", (d) => void d.accept());
  await page.getByRole("region", { name: "Timeline", exact: true }).waitFor({ timeout: 60_000 });
  await useTestMicrophone(page);
  await useTestScreen(page);
}

const shot = async (name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, fn) {
  for (let i = 0; i < 80; i++) {
    if (await fn()) return;
    await wait(100);
  }
  assert.fail(what);
}
const bar = () => page.getByRole("timer");
const working = () => fs.readdirSync(path.join(data, "Media", "Recording")).filter((f) => f.endsWith(".part"));

/**
 * A slow computer: the sound of the `nth` take that is read from now on is ready only while something
 * is pressed, which is the worst moment, because a take that is ready moves what is around it.
 */
async function readyDuringPress(nth) {
  await page.evaluate((nth) => {
    const own = OfflineAudioContext.prototype.decodeAudioData;
    let n = 0;
    OfflineAudioContext.prototype.decodeAudioData = async function (file) {
      const sound = await own.call(this, file);
      if (++n !== nth) return sound;
      OfflineAudioContext.prototype.decodeAudioData = own;
      await new Promise((go) => window.addEventListener("pointerdown", go, { once: true, capture: true }));
      return sound;
    };
  }, nth);
}

async function openPanel() {
  if (await page.getByRole("radiogroup", { name: "What to record" }).first().isVisible()) return;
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
  await page.getByRole("button", { name: "Test the microphone" }).click();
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

test("every input has its own test before recording, and the shared screen is recorded without asking again", async () => {
  await openPanel();
  await page.getByRole("radio", { name: /Screen lesson/ }).click();
  for (const name of [/My camera too/, /^Microphone/, /System audio/]) await page.getByRole("checkbox", { name }).check();
  const tests = page.getByRole("region", { name: "Test before recording" });
  const row = (name) => tests.getByRole("listitem", { name, exact: true });
  const rows = ["Screen", "Camera", "Microphone", "System audio"];
  const shares = () => page.evaluate(() => window.testScreen.shares.map((s) => s.getTracks().some((t) => t.readyState === "live")));
  // The microphone worked in the first test, and the panel remembers.
  for (const name of rows) await row(name).getByText(name === "Microphone" ? "Works" : "Not tested", { exact: true }).waitFor();
  assert.deepEqual(await shares(), [], "nothing is shared until a test is asked for");

  await tests.getByRole("button", { name: "Test all" }).click();
  for (const name of rows) await row(name).getByText("Works", { exact: true }).waitFor();
  await row("Screen").getByText("This is what will be recorded.").waitFor();
  await row("Screen").getByText("1280 × 720").waitFor();
  await row("Camera").getByText("This is how you will look.").waitFor();
  await row("System audio").getByText("The computer's sound is coming in.").waitFor();
  for (const name of ["Microphone", "System audio"]) {
    await row(name).getByRole("button", { name: /5 seconds?/ }).click();
    await row(name).getByRole("button", { name: "Playing your test…" }).waitFor();
    await row(name).getByRole("button", { name: /5 seconds?/ }).waitFor();
    assert.ok(await row(name).getByRole("button", { name: "Play it again" }).isEnabled());
  }
  await shot("input-tests");

  // Another window is shown as soon as it is picked, and a black picture is said in words.
  await page.getByRole("radio", { name: /Notes/ }).click();
  await until("the new window is shared", async () => (await shares()).join() === "false,true");
  await page.evaluate(() => void (window.testScreen.black = true));
  await row("Screen").getByText(/The picture is black/).waitFor();
  await row("Screen").getByText("Needs a look").waitFor();
  await page.evaluate(() => void (window.testScreen.black = false));
  await row("Screen").getByText("Works", { exact: true }).waitFor();

  await page.getByRole("button", { name: "Record", exact: true }).click();
  await bar().waitFor();
  assert.equal(await tests.locator("video").count(), 0, "the tests close when the recording starts");
  assert.equal((await shares()).length, 2, "the screen is not asked for again");
  await wait(2500);
  await page.getByRole("button", { name: "Stop recording" }).click();
  const review = page.getByRole("dialog", { name: /^Review of/ });
  await review.waitFor({ timeout: 30_000 });
  const take = await page.evaluate(() => JSON.parse(localStorage.getItem("learn-studio.recording-takes.v1"))[0]);
  assert.deepEqual(take.media.map((m) => m.kind).sort(), ["camera", "mic", "screen", "system-audio"]);
  await page.keyboard.press("Escape");
  await review.waitFor({ state: "detached" });
  assert.deepEqual(await shares(), [false, false]);

  // Refused, the row says why, and closing a test closes what it opened.
  await page.evaluate(() => void (window.testScreen.refuse = true));
  await row("Screen").getByRole("button", { name: "Test the screen" }).click();
  await row("Screen").getByText(/permission was refused/).waitFor();
  await page.evaluate(() => void (window.testScreen.refuse = false));
  await row("Screen").getByRole("button", { name: "Test the screen" }).click();
  await row("Screen").getByText("This is what will be recorded.").waitFor();
  await row("Screen").getByRole("button", { name: "Stop testing the screen" }).click();
  assert.deepEqual(await shares(), [false, false, false]);
  for (const name of [/My camera too/, /System audio/]) await page.getByRole("checkbox", { name }).uncheck();
});

test("several takes of one caption are compared word for word, joined, and changed later", async () => {
  await openPanel();
  await page.getByRole("radio", { name: /Voice only/ }).click();
  await page.getByRole("button", { name: /One caption at a time/ }).click();
  const takes = page.getByRole("dialog", { name: "Takes of a caption" });
  const caption = await takes.getByLabel("The caption").textContent().then((t) => t.replace(/\s/g, ""));
  await takes.getByRole("button", { name: "Record take 1" }).click();
  await takes.getByRole("timer").waitFor();
  await wait(9500);
  // The next take starts without going back to the start.
  await page.keyboard.press("n");
  await takes.getByText("Take 2", { exact: true }).waitFor();
  await takes.getByRole("timer").waitFor({ timeout: 30_000 });
  await wait(9500);
  await takes.getByRole("button", { name: /^Take 1: / }).first().waitFor();
  await readyDuringPress(1);
  await page.keyboard.press("Space");
  await takes.getByRole("button", { name: "Play take 2" }).waitFor({ timeout: 30_000 });
  // The third is on camera. The press counts, though the second take becomes ready during it.
  const camera = takes.getByRole("radio", { name: "Me on camera" });
  await camera.click({ delay: 150 });
  await until("the camera is chosen", async () => (await camera.getAttribute("aria-checked")) === "true");
  await takes.getByRole("button", { name: "Play take 2", disabled: false }).waitFor();
  await takes.getByRole("button", { name: "Record take 3" }).click();
  await takes.getByRole("timer").waitFor();
  await wait(9500);
  await takes.getByRole("button", { name: "Stop recording" }).click();
  const list = takes.getByRole("list", { name: "Takes" });
  await takes.getByRole("button", { name: /^Take 3: / }).first().waitFor({ timeout: 30_000 });
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("learn-studio.recording-takes.v1")).filter((t) => t.caption));
  assert.equal(kept.length, 3);
  assert.equal(new Set(kept.map((t) => t.caption.id)).size, 1);

  // Without a choice the newest take is used. Any two words can be split.
  const result = takes.getByRole("group", { name: "The result" });
  await result.getByText("Take 3, all of it").waitFor();
  // One playhead crosses the text and every take. It moves by word, and the caption is split at it.
  const head = takes.getByRole("slider", { name: "Playhead" });
  const [line, text, lastLane] = await Promise.all([head.boundingBox(), takes.getByLabel("The caption").boundingBox(), takes.getByRole("group", { name: "Parts of take 1" }).boundingBox()]);
  assert.ok(line.y <= text.y + 1 && line.y + line.height >= lastLane.y + lastLane.height - 1, "the line crosses the text and every take");
  const lanes = await takes.getByRole("region", { name: "Compare" }).boundingBox();
  assert.ok(text.x > lanes.x + 130 && text.x + text.width <= lanes.x + lanes.width, "the whole caption is in view, beside the names of the takes");
  await page.mouse.click(text.x + text.width * 0.5, text.y + 10);
  const middle = Number(await head.getAttribute("aria-valuenow"));
  assert.ok(middle > 2 && middle < 20, `pressing the text moves the line (${middle})`);
  const count = () => takes.getByRole("group", { name: "Parts of take 1" }).getByRole("button").count();
  for (let i = 0; i < 2; i++) {
    const was = await count();
    const change = (await takes.getByRole("button", { name: "Split here" }).isVisible()) ? 1 : -1;
    await page.keyboard.press("s");
    assert.equal(await count(), was + change);
  }
  await takes.getByRole("button", { name: "Compare this part" }).click();
  await wait(600);
  assert.notEqual(await head.getAttribute("aria-valuenow"), String(middle), "the line moves while it plays");
  await page.keyboard.press("c");
  await page.keyboard.press("Home");
  await takes.getByRole("button", { name: /^Take 1: / }).first().click();
  await result.getByText("2 parts: take 1 + take 3").waitFor();
  await takes.getByRole("button", { name: "Stop take 1" }).waitFor();
  await wait(400);
  // Another take carries on from the same word.
  await page.keyboard.press("2");
  await takes.getByRole("button", { name: "Stop take 2" }).waitFor();
  await list.getByRole("button", { name: "Use all of it" }).nth(1).click();
  await result.getByText("Take 2, all of it").waitFor();
  await takes.getByRole("button", { name: /^Take 1: / }).first().click();
  await result.getByText("2 parts: take 1 + take 2").waitFor();
  await result.getByRole("button", { name: "Take 2 starts later" }).click();
  await wait(300);
  await shot("caption-takes");
  await takes.getByRole("button", { name: "Stop take 2" }).waitFor({ state: "detached" });
  await result.getByRole("button", { name: "Play the result" }).click();
  await result.getByRole("button", { name: "Stop the result" }).waitFor();
  await result.getByRole("button", { name: "Play the result" }).waitFor({ timeout: 40_000 });
  await result.getByRole("button", { name: "Use it in the lesson" }).click();
  await result.getByText("In the lesson").waitFor();

  await takes.getByRole("button", { name: "Close the takes" }).click();
  const joined = await recorded("My voice, this caption");
  assert.equal(joined.length, 2);
  assert.ok(Math.abs(joined[0].to - joined[1].from) < 0.05, "the two parts meet");
  await shot("caption-timeline");

  // Opened again from its clip, the choice is as it was, and one whole take can replace it.
  await page.getByRole("region", { name: "Timeline", exact: true }).getByRole("button", { name: /^My voice, this caption, / }).first().focus();
  await page.getByRole("button", { name: "Takes", exact: true }).click();
  // The numbers of the takes that say it come after the text.
  assert.ok((await takes.getByLabel("The caption").textContent()).replace(/\s/g, "").startsWith(caption), "the same caption");
  await result.getByText("2 parts: take 1 + take 2").waitFor({ timeout: 30_000 });
  await result.getByText("In the lesson").waitFor();
  await list.getByRole("button", { name: "Use all of it" }).nth(0).click();
  await wait(500);
  const seen = await takes.locator("video").last().evaluate((v) => v.videoWidth);
  assert.ok(seen > 0, "the camera take is shown");
  await takes.getByRole("button", { name: "Record take 4" }).click();
  await takes.getByRole("timer").waitFor();
  await wait(6000);
  await takes.getByRole("button", { name: "Stop recording" }).click();
  await takes.getByRole("button", { name: /^Take 4: / }).first().waitFor({ timeout: 30_000 });
  await takes.getByRole("checkbox", { name: /side by side/ }).check();
  await takes.getByRole("button", { name: "Play take 3" }).click();
  const times = () => takes.locator("video").evaluateAll((all) => all.map((v) => v.currentTime));
  // Each take pauses in its own places: a picture may wait for its word, but it never goes back to say it again.
  const watched = [await times()];
  const both = () => watched[watched.length - 1].every((t, i) => t > watched[0][i] + 0.3);
  for (const end = Date.now() + 9000; !both() && Date.now() < end; watched.push(await times())) await wait(100);
  assert.ok(both(), `both pictures play together (${JSON.stringify(watched)})`);
  assert.ok(watched.every((now, n) => !n || now.every((t, i) => t >= watched[n - 1][i] - 0.05)), `no picture goes back (${JSON.stringify(watched)})`);
  await shot("caption-camera");
  await result.getByRole("button", { name: "Use this instead" }).click();
  await result.getByText("In the lesson").waitFor();
  await takes.getByRole("button", { name: "Close the takes" }).click();
  assert.equal((await recorded("My voice, this caption")).length, 1);
  assert.equal((await recorded("Me, this caption")).length, 1);
  await page.getByRole("region", { name: "Timeline", exact: true }).getByRole("button", { name: /^Me, this caption, / }).focus();
  await readyDuringPress(4);
  await page.getByRole("button", { name: "Takes", exact: true }).click();
  await result.getByRole("button", { name: "Back to the AI voice" }).click({ delay: 150 });
  await takes.getByRole("button", { name: "Close the takes" }).click();
  assert.equal((await recorded("My voice, this caption")).length, 0);
});

test("a picked part is recorded again in its place, and without one a new layer goes above the take", async () => {
  const takes = page.getByRole("dialog", { name: "Takes of a caption" });
  await openPanel();
  await page.getByRole("button", { name: /One caption at a time/ }).click();
  const lane = (n) => takes.getByRole("group", { name: `Parts of take ${n}` });
  const order = () => takes.getByRole("group", { name: /^Parts of take/ }).evaluateAll((all) => all.map((e) => Number(e.getAttribute("aria-label").match(/\d+/)[0])));
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem("learn-studio.recording-takes.v1")).filter((t) => t.caption).map((t) => t.caption));
  for (const n of [1, 2, 3, 4]) await lane(n).getByRole("button").first().waitFor({ timeout: 30_000 });
  assert.deepEqual(await order(), [4, 3, 2, 1], "the newest layer is on top");

  // The first part of take 1, which was said by voice.
  const before = await kept();
  const others = await lane(1).getByRole("button").evaluateAll((all) => all.slice(1).map((e) => e.title));
  await lane(1).getByRole("button").first().click();
  await takes.getByText("Ready", { exact: true }).waitFor();
  await takes.getByRole("button", { name: "Replace this part of take 1" }).click();
  await takes.getByRole("timer").waitFor();
  // It ends by itself once the words are said.
  await lane(1).getByRole("button", { name: /, recorded again$/ }).waitFor({ timeout: 30_000 });
  assert.equal(await takes.getByRole("button", { name: /, recorded again$/ }).count(), 1, "only the picked part changed");
  assert.deepEqual(await lane(1).getByRole("button").evaluateAll((all) => all.slice(1).map((e) => e.title)), others);
  assert.deepEqual(await order(), [4, 3, 2, 1], "it is not a take of its own");
  const after = await kept();
  assert.equal(after.length, before.length + 1);
  assert.equal(after[0].replaces.words[0], 0);
  await shot("caption-replace");
  const result = takes.getByRole("group", { name: "The result" });
  await result.getByRole("button", { name: /^Use (it in the lesson|this instead)$/ }).click();
  await result.getByText("In the lesson").waitFor();

  // A part of a camera take is recorded on camera, and its picture is over the old one for these words only.
  await lane(3).getByRole("button").first().click();
  await takes.getByRole("button", { name: "Replace this part of take 3" }).click();
  await lane(3).getByRole("button", { name: /, recorded again$/ }).waitFor({ timeout: 40_000 });
  const pictures = () => takes.getByRole("button", { name: "Picture of take 3" }).locator("video").evaluateAll((all) => all.map((v) => getComputedStyle(v).visibility));
  const seen = async (want) => {
    for (let i = 0; i < 40 && String(await pictures()) !== String(want); i++) await wait(100);
    assert.deepEqual(await pictures(), want);
  };
  await seen(["hidden", "visible"]);
  const words = await takes.getByLabel("The caption", { exact: true }).boundingBox();
  await page.mouse.click(words.x + 12, words.y + 25);
  await seen(["visible", "hidden"]);

  // Unselected, the next recording is a new take right above the one that was stood on.
  await page.keyboard.press("Escape");
  await takes.getByRole("list", { name: "Takes" }).getByRole("button", { name: "Take 2", exact: true }).click();
  await takes.getByRole("radio", { name: "My voice" }).click();
  await takes.getByRole("button", { name: "Record take 5" }).click();
  await takes.getByRole("timer").waitFor();
  await wait(4000);
  await page.keyboard.press("Space");
  await lane(5).getByRole("button").first().waitFor({ timeout: 30_000 });
  assert.deepEqual(await order(), [4, 3, 5, 2, 1]);
  await shot("caption-layers");

  // The old words come back, and a deleted take leaves the other numbers as they are.
  await lane(1).getByRole("button").first().click();
  await takes.getByRole("button", { name: "Back to what it was" }).click();
  await lane(1).getByRole("button", { name: /, recorded again$/ }).waitFor({ state: "detached" });
  await takes.getByRole("button", { name: "Delete take 2" }).click();
  await lane(2).waitFor({ state: "detached" });
  assert.deepEqual(await order(), [4, 3, 5, 1]);
  await page.keyboard.press("Escape");

  // The window: its size stays from one caption to the next, and Esc closes one thing at a time.
  const button = (name, within = takes) => within.getByRole("button", { name, exact: true });
  const frame = takes.locator("[data-window]");
  const picture = takes.getByRole("group", { name: "the picture" });
  const wide = async (el) => (await el.boundingBox()).width;
  await takes.getByRole("list", { name: "Takes" }).getByRole("button", { name: "Take 3", exact: true }).click();
  const [small, lanes] = [await wide(picture), await wide(lane(3))];
  await button("Maximize the takes").click();
  await until("the picture and the lanes grow", async () => (await wide(picture)) > small * 1.1 && (await wide(lane(3))) > lanes);
  await shot("caption-window-max");
  await button("Maximize the picture", picture).click();
  await until("the picture fills the window", async () => (await wide(picture)) >= (await page.evaluate(() => innerWidth)) - 3);
  await page.keyboard.press("Escape");
  await until("the picture is back", async () => (await wide(picture)) < 900);
  assert.equal(await takes.isVisible(), true, "Esc did not close the takes");
  await button("Next caption").click();
  await takes.getByText("Caption 2 of").waitFor();
  assert.equal(await frame.getAttribute("data-window"), "max");
  await button("Previous caption").click();
  await button("Restore the takes").click();

  // Minimized while it records, the studio's bar takes over, and the take still lands here.
  await takes.getByRole("radio", { name: "My voice" }).click();
  await takes.getByRole("button", { name: "Record take 6" }).click();
  await takes.getByRole("timer").waitFor();
  await button("Minimize the takes").click();
  await bar().waitFor();
  await shot("caption-window-min");
  await wait(4000);
  await page.getByRole("button", { name: "Stop recording" }).filter({ visible: true }).first().click();
  await until("the take is kept", async () => (await kept()).some((t) => t.number === 6));
  assert.equal(await page.getByRole("dialog", { name: /^Review of/ }).count(), 0, "no review opens for it");
  // Asked for again, it comes back.
  await page.getByRole("button", { name: /One caption at a time/ }).click();
  await until("the window is back", async () => (await frame.getAttribute("data-window")) === "normal");
  await lane(6).getByRole("button").first().waitFor({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await takes.waitFor({ state: "detached" });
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
