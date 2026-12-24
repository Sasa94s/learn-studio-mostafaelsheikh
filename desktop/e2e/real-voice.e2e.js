"use strict";

/**
 * The owner's trained voice, end to end and for real: the real Mac app, the real voice engine and the
 * real voice trainer of this computer. It switches **Trained voice** between the two versions the
 * owner calls good, has a scene said in each, and measures the sound. How it sounds to a person is not
 * measured. Where the voice is not installed, or while a voice is being trained, it is skipped with
 * the reason. `npm run test:e2e -- real-voice` (docs/Testing.md).
 */

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { _electron } = require("playwright-core");
const { DEFAULT_VOICE } = require("./voiceEngine");
const { compare } = require("./measureSpeech");
const { createEngineStarter, engineDir, installedEngine, trainerRequest, voiceRequest } = require("../src/voice");

const ROOT = path.join(__dirname, "..");
const SHOTS = process.env.LEARN_STUDIO_E2E_SHOTS;
/** The versions, and how each was made when it was heard and called good (HEARD_AS in frontend/src/lib/voice/trainer.ts). */
const VOICE = "MostafaV2";
const VERSIONS = { 150: `/v1/voices/${VOICE}/speak?epoch=150&pitch=4&index=0`, 200: `/v1/voices/${VOICE}/speak?epoch=200&pitch=0&index=0.4` };
/** What the higher pitch of 150 must at least amount to: 4 semitones are 1.26. */
const HIGHER = 1.12;

let data;
let app;
let page;
let reason = null;
let trainer = null;
const engine = createEngineStarter({ send: fetch });
const problems = [];

async function until(what, check, ms = 480_000) {
  for (const end = Date.now() + ms; ; ) {
    if (await check()) return;
    const alert = await narration().getByRole("alert").allInnerTexts();
    if (alert.length || Date.now() > end) {
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "real-voice-failed.png") });
      throw new Error(alert.length ? `The app says: ${alert.join(" ")}` : `Waited too long until ${what}.`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

const narration = () => page.getByRole("region", { name: "Narration", exact: true });
const said = () => app.evaluate(() => ({ spoken: globalThis.e2e.voice.spoken, converted: globalThis.e2e.voice.converted }));
const matches = () => until("every line is made", async () => (await narration().getByText("The voice matches the script.").count()) > 0);

const readTrainer = async () => {
  const res = await trainerRequest({ method: "GET", path: "/v1/status" }, fetch);
  return res && JSON.parse(Buffer.from(res.body).toString("utf8"));
};

/** Starts what is installed and not running. Returns why the test cannot run here, or null. */
async function prepare() {
  const engineOn = async () => (await voiceRequest({ method: "GET", path: "/v1/models" }, fetch)) !== null;
  if (!(await engineOn()) && !installedEngine(engineDir())) return "the voice engine is not installed on this computer";
  let status = await readTrainer();
  if (!status) {
    if (!fs.existsSync("/Applications/Applio.app")) return "the voice trainer is not running and Applio is not installed on this computer";
    trainer = spawn(process.execPath, [path.join(ROOT, "..", "voice-engine", "trainer.mjs")], { stdio: "ignore" });
    for (let i = 0; !status && i < 40; i++) {
      await new Promise((r) => setTimeout(r, 250));
      status = await readTrainer();
    }
    if (!status) throw new Error("Applio is installed, but the voice trainer did not start.");
  }
  if (status.run?.state === "running") return "a voice is being trained";
  const voice = [...status.voices, ...(status.others ?? [])].find((v) => v.id === VOICE);
  if (!voice) return `the voice ${VOICE} is not on this computer`;
  assert.equal(status.problem, null, "the voice trainer is ready");
  assert.deepEqual(Object.keys(VERSIONS).filter((v) => !voice.epochs.includes(Number(v))), [], `${VOICE} has both versions`);
  assert.equal(voice.kind ?? "", "speaking", `${VOICE} is marked as a speaking voice, or the setting does not offer it`);
  if (!(await engine.start())) throw new Error("The voice engine is installed, but did not start.");
  return null;
}

/** Plays the shown scene from its start and returns how much of it was heard, from 0 to 1. */
async function heardShare() {
  await page.getByRole("button", { name: "Go to start" }).click();
  await page.getByLabel("Transport").getByRole("button", { name: "Play", exact: true }).click();
  return page.evaluate(async () => {
    const levels = [];
    for (const end = Date.now() + 8000; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) {
      const ear = window.__ear;
      if (!ear || ear.context.state !== "running") continue;
      const wave = new Float32Array(ear.fftSize);
      ear.getFloatTimeDomainData(wave);
      levels.push(Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length));
    }
    document.querySelector('[aria-label="Transport"] [aria-label="Pause"]')?.click();
    return levels.length ? levels.filter((l) => l > 0.005).length / levels.length : 0;
  });
}

before(async () => {
  reason = await prepare();
  if (reason) {
    if (process.env.LEARN_STUDIO_E2E_SKIPPED) fs.writeFileSync(process.env.LEARN_STUDIO_E2E_SKIPPED, reason);
    return;
  }
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-real-voice-e2e-"));
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const env = { ...process.env, LEARN_STUDIO_E2E: path.join(__dirname, "standins.js"), LEARN_STUDIO_E2E_DATA: data, LEARN_STUDIO_E2E_REAL_VOICE: "1", LEARN_STUDIO_MODE: "bundled" };
  delete env.ELECTRON_RUN_AS_NODE;
  const flags = ["--autoplay-policy=no-user-gesture-required"];
  // A container has no user namespaces for Chromium's sandbox.
  if (process.platform === "linux") flags.push("--no-sandbox");
  app = await _electron.launch({ args: [...flags, ROOT], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => problems.push(e.message));
  await page.addInitScript(() => {
    // Only the lines this test asks for: a real line takes seconds.
    localStorage.setItem("learn-studio.narration-auto.v1", "off");
    // Listens beside the speakers, which are muted.
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode) {
        const ear = this.context.createAnalyser();
        connect.call(this, ear);
        window.__ear = ear;
      }
      return connect.call(this, to, ...rest);
    };
  });
  await page.reload();
  await page.getByRole("region", { name: "Timeline", exact: true }).waitFor({ timeout: 60_000 });
});

after(async () => {
  await app?.close();
  if (data) fs.rmSync(data, { recursive: true, force: true });
  engine.stop();
  trainer?.kill();
});

test("both versions of the trained voice say a scene, and switching back is instant", async (t) => {
  if (reason) return t.skip(reason);
  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: /^Audio/ }).click();
  assert.equal(await narration().getByLabel("Voice", { exact: true }).inputValue(), DEFAULT_VOICE);
  let lines = 0;
  const pitch = {};
  for (const version of [150, 200]) {
    const from = (await said()).converted.length;
    await narration().getByLabel("Trained voice").selectOption({ label: `${VOICE}, ${version} rounds` });
    // The first version is made with the button. After that, picking another one is enough.
    if (!lines) await narration().getByRole("button", { name: "Make the voice", exact: true }).click();
    await until(`version ${version} says the lines`, async () => (await said()).converted.length > from);
    await matches();
    const now = await said();
    lines ||= now.spoken.length;
    assert.ok(lines > 0, "the scene has lines");
    assert.equal(now.spoken.length, lines, "the narrator does not say the lines again");
    assert.equal(now.converted.length, from + lines, `version ${version} says every line once`);
    const made = now.converted.slice(from);
    pitch[version] = made.map((line, i) => {
      assert.equal(line.request, VERSIONS[version]);
      const m = compare(fs.readFileSync(line.before), fs.readFileSync(line.after));
      t.diagnostic(`version ${version}, line ${i + 1}: ${m.seconds.toFixed(2)} s made in ${(line.ms / 1000).toFixed(1)} s, level ${m.level.toFixed(3)}, in step ${m.inStep.toFixed(2)}, pitch ${Math.round(m.pitchBefore)} to ${Math.round(m.pitchAfter)} Hz`);
      assert.ok(m.level > 0.01, `line ${i + 1} has sound`);
      assert.ok(m.clipped < 0.001, `line ${i + 1} is not clipped`);
      assert.ok(Math.abs(m.seconds - m.secondsBefore) < 0.15, `line ${i + 1} is as long as the narrator's`);
      assert.ok(m.inStep > 0.75, `line ${i + 1} is loud and quiet where the narrator's is (${m.inStep.toFixed(2)})`);
      assert.ok(m.changed > 0.1, `line ${i + 1} is not just the narrator's sound`);
      return m.pitchAfter / m.pitchBefore;
    });
    assert.ok((await heardShare()) > 0.2, `version ${version} is heard when the scene plays`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `real-voice-${version}.png`) });
  }
  const middle = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
  assert.ok(middle(pitch[150]) / middle(pitch[200]) > HIGHER, `150 is said higher than 200, as it was heard: ${middle(pitch[150]).toFixed(2)} and ${middle(pitch[200]).toFixed(2)} times the narrator`);

  const done = await said();
  await narration().getByLabel("Trained voice").selectOption({ label: `${VOICE}, 150 rounds` });
  await until("the first version is back", async () => (await narration().getByText("The voice matches the script.").count()) > 0, 10_000);
  assert.deepEqual(await said(), done, "nothing is made again");
  assert.deepEqual(await app.evaluate(() => globalThis.e2e.voice.refused), []);
  assert.deepEqual(problems, []);
});
