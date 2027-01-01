"use strict";

/**
 * The motion of the avatars, end to end: the real Mac app (Electron, unpackaged) puts each original
 * look on the stage, makes it talk, first with an animation script and then with live acting, and
 * then does the same for every avatar in the library, Real and Cartoon. It measures the pictures the
 * face (or the 3D model) draws while the lesson plays: how many a second, and the
 * longest wait between two. On a Mac the motion must be smooth. A container has no graphics card
 * and draws 12 to 20 a second, so there the limit only catches a motion that has nearly stopped.
 * `npm run test:e2e -- motion` (docs/Testing.md).
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { _electron } = require("playwright-core");

const ROOT = path.join(__dirname, "..");
const SHOTS = process.env.LEARN_STUDIO_E2E_SHOTS;
const LOOKS = ["Bold line", "Cut paper", "Loose ink", "Flowing line", "Soft creature", "Teal tee", "Full figure", "Zip hoodie", "Curls and glasses", "Curls and beard", "Checked shirt", "Denim jacket", "Bow tie", "Narrator"];
/** On a Mac: at least the 25 pictures a second of video, and no wait long enough to be seen as a stop. */
const SMOOTH = process.platform === "darwin" ? { perSec: 25, longestMs: 150 } : { perSec: 5, longestMs: 800 };
/** Another program can take the computer for a moment, so a look that was slow is measured again. */
const TRIES = 3;
const WATCH_MS = 2500;

let data;
let app;
let page;
const problems = [];

/** A few seconds of talking: the jaw, both eyelids and the head, a value every 40 ms. */
function talkingScript() {
  const durationMs = 8000;
  const t = Array.from({ length: durationMs / 40 + 1 }, (_, i) => i * 40);
  const channel = (value) => ({ t, v: t.map((ms) => Math.round(value(ms / 1000) * 1000) / 1000) });
  const blink = (s) => Math.max(0, 1 - Math.abs((s % 2) - 1) / 0.12);
  return {
    version: 1, schema: "anim-v1", id: "script_motion_e2e", name: "Motion test", createdAt: "2026-12-24T00:00:00Z", durationMs, sampleFps: 25,
    source: { kind: "generated", name: "motion" }, coverage: { face: 1, hands: 0, body: 0 },
    channels: {
      "face.jawOpen": channel((s) => 0.35 + 0.35 * Math.sin(s * 14)),
      "face.eyeBlinkLeft": channel(blink),
      "face.eyeBlinkRight": channel(blink),
      "head.yaw": channel((s) => 0.2 * Math.sin(s * 2)), // radians,
    },
  };
}

const button = (name) => page.getByRole("button", { name, exact: true });
const looks = () => page.getByRole("list", { name: "Cartoon avatars" });
const section = (kind) => page.getByRole("list", { name: `${kind} avatars` });

async function togglePanel(name) {
  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name }).first().click();
  await page.keyboard.press("Escape");
}

async function putOnStage(name, kind = "Cartoon") {
  // The exact name, or a kit original's short name ("Bold line" for "Bold line (kit original)").
  const exact = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( \\(kit original\\))?$`);
  const card = section(kind).getByRole("listitem").filter({ has: page.locator("strong", { hasText: exact }) }).first();
  const onStage = card.getByRole("button", { name: "On stage", exact: true });
  if (await onStage.count()) return;
  await card.getByRole("button", { name: /(Put|Show) on stage/ }).click();
  const change = button(`Switch to ${kind}`);
  await onStage.or(change).first().waitFor();
  if (await change.count()) await change.click();
  await onStage.waitFor();
}

/** Plays from the start of the scene and reports the faces drawn meanwhile. */
async function measure() {
  await button("Go to start").click();
  await button("Play").first().click();
  const drawn = await page.evaluate(
    (ms) =>
      new Promise((done) => {
        const proto = CanvasRenderingContext2D.prototype;
        const put = proto.putImageData;
        const at = [];
        const faces = new Set();
        proto.putImageData = function (image, ...rest) {
          // The moving face is a part of the avatar's picture; the whole picture under it is not counted.
          if (image.width < this.canvas.width && image.height < this.canvas.height) {
            at.push(performance.now());
            let sum = 0;
            for (let i = 0; i < image.data.length; i += 997) sum = (sum * 31 + image.data[i]) | 0;
            faces.add(sum);
          }
          return put.call(this, image, ...rest);
        };
        // An avatar with a 3D model draws it with WebGL: each new picture of the model counts.
        const gl = [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype];
        const draws = gl.map((p) => p.drawElements);
        const models = new Set();
        let drawn = false;
        gl.forEach((p, k) => {
          p.drawElements = function (...args) {
            models.add(this.canvas);
            drawn = true;
            return draws[k].apply(this, args);
          };
        });
        // Each screen frame in which the model was drawn counts as a picture; what it shows is
        // read a few times a second, which is enough to tell a moving model from a still one.
        let watching = true;
        const frames = () => {
          if (!watching) return;
          if (drawn) at.push(performance.now());
          drawn = false;
          requestAnimationFrame(frames);
        };
        requestAnimationFrame(frames);
        const looked = setInterval(() => {
          for (const c of models) {
            const d = c.toDataURL("image/jpeg", 0.5);
            let sum = 0;
            for (let i = 0; i < d.length; i += 101) sum = (sum * 31 + d.charCodeAt(i)) | 0;
            faces.add(sum);
          }
        }, 250);
        // The first moments load pictures and are not counted.
        setTimeout(() => {
          at.length = 0;
          faces.clear();
          const from = performance.now();
          setTimeout(() => {
            proto.putImageData = put;
            clearInterval(looked);
            watching = false;
            gl.forEach((p, k) => (p.drawElements = draws[k]));
            const all = [from, ...at, performance.now()];
            done({ perSec: Math.round((at.length * 1000) / (performance.now() - from)), longestMs: Math.round(Math.max(...all.slice(1).map((v, i) => v - all[i]))), pictures: at.length, faces: faces.size, model: models.size > 0 });
          }, ms);
        }, 700);
      }),
    WATCH_MS
  );
  const pause = button("Pause").first();
  if (await pause.count()) await pause.click();
  return drawn;
}

async function movesSmoothly(t, name, how) {
  let got;
  for (let i = 0; i < TRIES; i++) {
    got = await measure();
    t.diagnostic(`${name}, ${how}: ${got.perSec} pictures a second, longest wait ${got.longestMs} ms, ${got.faces} different faces`);
    if (got.faces >= 2 && ((got.model && process.platform !== "darwin") || (got.perSec >= SMOOTH.perSec && got.longestMs <= SMOOTH.longestMs))) break;
  }
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `motion-${how}-${name}.png`) });
  assert.ok(got.faces >= 2, `the face of ${name} does not move (${how})`);
  // A container draws 3D with the processor alone, a few pictures a second: there only the motion of a model is checked.
  if (got.model && process.platform !== "darwin") return;
  assert.ok(got.perSec >= SMOOTH.perSec, `${name} draws only ${got.perSec} pictures a second (${how})`);
  assert.ok(got.longestMs <= SMOOTH.longestMs, `${name} stops for ${got.longestMs} ms (${how})`);
}

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-motion-e2e-"));
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const env = { ...process.env, LEARN_STUDIO_E2E: path.join(__dirname, "standins.js"), LEARN_STUDIO_E2E_DATA: data, LEARN_STUDIO_E2E_NO_ENGINE: "1", LEARN_STUDIO_MODE: "bundled" };
  delete env.ELECTRON_RUN_AS_NODE;
  const flags = ["--autoplay-policy=no-user-gesture-required"];
  // A container has no user namespaces for Chromium's sandbox.
  if (process.platform === "linux") flags.push("--no-sandbox");
  app = await _electron.launch({ args: [...flags, ROOT], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => problems.push(e.message));
  // A window that is not shown, or is fully transparent, draws once or twice a second, which would
  // measure the system's thrift and not the motion. So this one is shown, almost transparent,
  // without the focus and letting every click through.
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    win.setBounds({ x: 0, y: 0, width: 1900, height: 1200 });
    win.setOpacity(0.01);
    win.setIgnoreMouseEvents(true);
    win.showInactive();
  });
  await page.getByRole("region", { name: "Timeline", exact: true }).waitFor({ timeout: 60_000 });
  await togglePanel(/Avatars/);
  if (!(await looks().count())) await togglePanel(/Avatars/);
  await looks().waitFor();
});

after(async () => {
  await app?.close();
  fs.rmSync(data, { recursive: true, force: true });
});

test("the original looks move smoothly with an animation script", async (t) => {
  await putOnStage(LOOKS[0]);
  await togglePanel(/Motion capture/);
  await page.locator('input[accept^="video/*,.json"]').setInputFiles({ name: "motion.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(talkingScript())) });
  await button("Add to timeline").click();
  await togglePanel(/Motion capture/);
  for (const name of LOOKS) {
    await putOnStage(name);
    await movesSmoothly(t, name, "script");
  }
});

test("the original looks move smoothly while they act", async (t) => {
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await togglePanel(/Cinema/);
  await page.locator("[data-cinema-panel]").getByLabel(/Speak, blink/).check();
  await togglePanel(/Cinema/);
  for (const name of LOOKS) {
    await putOnStage(name);
    await movesSmoothly(t, name, "acting");
  }
  assert.deepEqual(problems, []);
});

// It is then one of the library's avatars, so the test after this one checks that it moves.
test("an avatar made in the designer goes to the library with the parts that were picked", async () => {
  await button("Design an avatar").click();
  const designer = page.getByRole("dialog", { name: "Design an avatar" });
  await designer.getByRole("button", { name: "Student" }).click();
  await designer.getByRole("tab", { name: "Lashes" }).click();
  await designer.getByRole("radio", { name: "Wispy extensions" }).check({ force: true });
  await designer.getByRole("button", { name: "Undo" }).click();
  assert.equal(await designer.getByRole("radio", { name: "Wispy extensions" }).isChecked(), false);
  await designer.getByRole("button", { name: "Redo" }).click();
  await designer.getByLabel("Name").fill("Designed student");
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "designer.png") });
  await designer.getByRole("button", { name: "Save avatar" }).click();
  await designer.waitFor({ state: "hidden" });
  const card = section("Cartoon").getByRole("listitem").filter({ hasText: "Designed student" });
  await card.getByRole("button", { name: "Design", exact: true }).click();
  const again = page.getByRole("dialog", { name: "Design Designed student" });
  await again.getByRole("tab", { name: "Lashes" }).click();
  assert.equal(await again.getByRole("radio", { name: "Wispy extensions" }).isChecked(), true);
  await again.getByRole("button", { name: "Close", exact: true }).click();
  await again.waitFor({ state: "hidden" });
});

// A simple figure (docs/Simple-Figures.md) is a second base of the same designer. Saving one here puts
// it in the library, so the next test measures that it speaks and moves like every other avatar.
test("a simple figure made in the designer goes to the library and shows its poses", async () => {
  await button("Design an avatar").click();
  const designer = page.getByRole("dialog", { name: "Design an avatar" });
  await designer.getByRole("button", { name: "Worker", exact: true }).click();
  await designer.getByRole("tab", { name: "Pose", exact: true }).click();
  await designer.getByTestId("figure-poses").waitFor();
  await designer.getByRole("radio", { name: "Pushing" }).check({ force: true });
  await designer.getByLabel("Name").fill("Simple worker");
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "designer-figure.png") });
  await designer.getByRole("button", { name: "Save avatar" }).click();
  await designer.waitFor({ state: "hidden" });
  const card = section("Cartoon").getByRole("listitem").filter({ hasText: "Simple worker" });
  await card.getByRole("button", { name: "Design", exact: true }).click();
  const again = page.getByRole("dialog", { name: "Design Simple worker" });
  await again.getByRole("tab", { name: "Pose", exact: true }).click();
  assert.equal(await again.getByRole("radio", { name: "Pushing" }).isChecked(), true);
  await again.getByRole("button", { name: "Close", exact: true }).click();
  await again.waitFor({ state: "hidden" });
});

// Mostafa (24 Dec): the studio's job is to move whichever avatar is picked. So every avatar in the
// library, Real and Cartoon, must move its face (or its 3D model) while it talks; none may stay still.
test("every avatar in the library moves while it talks", async (t) => {
  const still = [];
  for (const kind of ["Real", "Cartoon"]) {
    const names = (await section(kind).getByRole("listitem").locator("strong").allTextContents()).map((n) => n.trim()).filter(Boolean);
    assert.ok(names.length > 0, `no ${kind} avatars are listed`);
    for (const name of names) {
      await putOnStage(name, kind);
      try {
        await movesSmoothly(t, name, "acting");
      } catch (e) {
        still.push(`${kind} ${name}: ${e.message}`);
      }
    }
  }
  assert.deepEqual(still, [], "these avatars do not move while they talk");
  assert.deepEqual(problems, []);
});
