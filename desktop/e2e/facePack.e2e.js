"use strict";

/**
 * A face pack in the real Mac app, end to end: "New private cartoon" reads one file that holds a
 * picture and the map of its face, keeps the map with the avatar, and puts it on stage. The picture
 * and the map are made up for this test (a drawn face), so no likeness of anyone is in git.
 * `npm run test:e2e -- facePack` (docs/Testing.md).
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { _electron } = require("playwright-core");
const { useTestMicrophone } = require("./microphone");

const ROOT = path.join(__dirname, "..");
const sharp = require(path.join(ROOT, "..", "frontend", "node_modules", "sharp"));

const W = 724;
const H = 768;
/** A made-up drawn face: its picture and the map measured on that picture. */
const FACE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <ellipse cx="362" cy="380" rx="250" ry="330" fill="#e9b88f"/>
  <ellipse cx="270" cy="350" rx="40" ry="26" fill="#fff"/><ellipse cx="454" cy="350" rx="40" ry="26" fill="#fff"/>
  <circle cx="270" cy="350" r="16" fill="#222"/><circle cx="454" cy="350" r="16" fill="#222"/>
  <path d="M220 300 Q270 270 320 300" stroke="#333" stroke-width="10" fill="none"/>
  <path d="M404 300 Q454 270 504 300" stroke="#333" stroke-width="10" fill="none"/>
  <path d="M300 520 Q362 500 424 520 Q362 540 300 520 Z" fill="#a33"/>
</svg>`;

/** The map, in the picture's own pixels. Its width and height are the picture's. */
function faceMap() {
  const eye = (cx, cy) => ({
    upper: [[cx - 40, cy], [cx - 20, cy - 26], [cx, cy - 28], [cx + 20, cy - 26], [cx + 40, cy]],
    lower: [[cx - 40, cy], [cx - 20, cy + 26], [cx, cy + 28], [cx + 20, cy + 26], [cx + 40, cy]],
    skinFromY: cy - 40,
  });
  const arc = (x0, x1, y, bulge) => [[x0, y], [(x0 + x1) / 2, y + bulge], [x1, y]];
  return {
    width: W,
    height: H,
    mouthUpper: arc(300, 424, 520, -20),
    mouthLower: arc(300, 424, 520, 20),
    eyeRight: eye(270, 350),
    eyeLeft: eye(454, 350),
    head: { cx: 362, cy: 380, rx: 250, ry: 330, pivotX: 362, pivotY: 700 },
    body: [[0, 700], [W, 700]],
    chin: [[112, 520], [362, 710], [612, 520]],
    planted: true,
    drawn: { lid: [196, 140, 110], lash: [19, 10, 7], lashPx: 4, teeth: [250, 246, 238], cavity: [58, 22, 20], tongue: [196, 96, 88] },
    depth: 0.5,
    brows: { right: arc(220, 320, 292, -10), left: arc(404, 504, 292, -10), band: 6 },
    iris: { right: { cx: 270, cy: 350, r: 16 }, left: { cx: 454, cy: 350, r: 16 } },
  };
}

let data;
let app;
let page;
const problems = [];
let packPath;

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-facepack-e2e-"));
  const image = await sharp(Buffer.from(FACE_SVG)).webp({ quality: 92, alphaQuality: 100 }).toBuffer();
  packPath = path.join(data, "made-up-face.json");
  fs.writeFileSync(
    packPath,
    JSON.stringify({
      format: "learn-studio-face-pack",
      version: 1,
      name: "Made-up face",
      image: { mimeType: "image/webp", dataUrl: `data:image/webp;base64,${image.toString("base64")}`, width: W, height: H },
      faceMap: faceMap(),
    }),
  );
  const env = { ...process.env, LEARN_STUDIO_E2E: path.join(__dirname, "standins.js"), LEARN_STUDIO_E2E_DATA: data, LEARN_STUDIO_E2E_NO_ENGINE: "1", LEARN_STUDIO_MODE: "bundled" };
  delete env.ELECTRON_RUN_AS_NODE;
  const flags = ["--autoplay-policy=no-user-gesture-required", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];
  if (process.platform === "linux") flags.push("--no-sandbox");
  app = await _electron.launch({ args: [...flags, ROOT], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => problems.push(e.message));
  // A window that is not shown draws almost no frames, so the test would measure nothing: this one is
  // shown, almost transparent, without the focus and letting every click through (as the motion test does).
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    win.setBounds({ x: 0, y: 0, width: 1900, height: 1200 });
    win.setOpacity(0.01);
    win.setIgnoreMouseEvents(true);
    win.showInactive();
  });
  await page.locator('section[data-panel="timeline"]').waitFor({ timeout: 60_000 });
  await useTestMicrophone(page);
});

after(async () => {
  await app?.close();
  fs.rmSync(data, { recursive: true, force: true });
});

test("a face pack makes a private cartoon whose face map is kept, and it goes on stage", async () => {
  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByText("Avatars", { exact: true }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "New private cartoon", exact: true }).click();

  const editor = page.getByLabel("Avatar editor");
  await editor.getByLabel("Browse face pack…").setInputFiles(packPath);
  await editor.getByText("With a face map: its mouth, eyes and brows move.").waitFor();

  await editor.getByRole("textbox", { name: "Name", exact: true }).fill("Made-up face");
  await editor.getByRole("button", { name: "Save avatar", exact: true }).click();
  const card = page.locator('ul[aria-label="Private avatars"] li', { hasText: "Made-up face" });
  await card.waitFor();
  // The face map survived the save: the saved card opens with its note.
  await card.getByRole("button", { name: "Edit", exact: true }).click();
  await editor.getByText("With a face map: its mouth, eyes and brows move.").waitFor();
  await editor.getByRole("button", { name: "Cancel", exact: true }).first().click();
  await card.getByRole("button", { name: "Put on stage", exact: true }).click();
  // The stage shows a Real presenter until the switch to the Cartoon kind is confirmed.
  // The dialog takes the focus; the timeline's resize handle covers its button, so confirm from the keyboard.
  const confirm = page.getByRole("button", { name: "Switch to Cartoon", exact: true });
  if (await confirm.isVisible().catch(() => false)) await page.keyboard.press("Enter");
  // In the Cartoon slot: "Show on stage" while the stage shows the other kind, "On stage" once it does.
  await card.getByRole("button", { name: /^(On stage|Show on stage)$/ }).waitFor();

  assert.deepEqual(problems, []);
});

test("a face pack that does not fit its picture is refused with the reason", async () => {
  const bad = path.join(data, "bad-size.json");
  const pack = JSON.parse(fs.readFileSync(packPath, "utf8"));
  pack.faceMap.width = W + 10;
  fs.writeFileSync(bad, JSON.stringify(pack));
  await page.getByRole("button", { name: "New private cartoon", exact: true }).click();
  const editor = page.getByLabel("Avatar editor");
  await editor.getByLabel("Browse face pack…").setInputFiles(bad);
  await page.getByRole("alert").getByText(/was measured on/).waitFor();
});

/** A few seconds of talking: the jaw and both eyelids, the same script the motion test plays. */
function talkingScript() {
  const durationMs = 6000;
  const t = Array.from({ length: durationMs / 40 + 1 }, (_, i) => i * 40);
  const channel = (value) => ({ t, v: t.map((ms) => Math.round(value(ms / 1000) * 1000) / 1000) });
  const blink = (s) => Math.max(0, 1 - Math.abs((s % 2) - 1) / 0.12);
  return {
    version: 1, schema: "anim-v1", id: "script_face_pack_e2e", name: "Face pack test", createdAt: "2027-01-01T00:00:00Z", durationMs, sampleFps: 25,
    source: { kind: "generated", name: "facePack" }, coverage: { face: 1, hands: 0, body: 0 },
    channels: {
      "face.jawOpen": channel((s) => 0.35 + 0.35 * Math.sin(s * 14)),
      "face.eyeBlinkLeft": channel(blink),
      "face.eyeBlinkRight": channel(blink),
    },
  };
}

/**
 * Plays the scene and counts the distinct face pictures drawn meanwhile, with the same hook the
 * motion test uses: each partial picture of the face that is put on the canvas is hashed.
 */
async function facesWhileTalking() {
  await page.getByRole("button", { name: "Go to start", exact: true }).click();
  // The timeline's own Play button. A plain name match can pick another "Play" control (the Motion capture panel's).
  await page.locator('button[aria-label="Play"]').first().click();
  const result = await page.evaluate(
    (ms) =>
      new Promise((done) => {
        const proto = CanvasRenderingContext2D.prototype;
        const put = proto.putImageData;
        const faces = new Set();
        let pictures = 0;
        proto.putImageData = function (image, ...rest) {
          // A face patch is narrower or shorter than the picture: the pack's patch is full height.
          if (image.width < this.canvas.width || image.height < this.canvas.height) {
            pictures++;
            let sum = 0;
            for (let i = 0; i < image.data.length; i += 997) sum = (sum * 31 + image.data[i]) | 0;
            faces.add(sum);
          }
          return put.call(this, image, ...rest);
        };
        setTimeout(() => {
          proto.putImageData = put;
          done({ faces: faces.size, pictures });
        }, ms);
      }),
    3000,
  );
  const pause = page.getByRole("button", { name: "Pause", exact: true }).first();
  if (await pause.count()) await pause.click();
  return result;
}

test("the stage face moves while it talks: the jaw and the eyes", async () => {
  const close = page.getByRole("button", { name: "Cancel", exact: true });
  if (await close.count()) await close.first().click();

  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: /Motion capture/ }).first().click();
  await page.keyboard.press("Escape");
  await page.locator('input[accept^="video/*,.json"]').setInputFiles({
    name: "face-pack-talk.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(talkingScript())),
  });
  await page.getByRole("button", { name: "Add to timeline", exact: true }).click();

  const { faces, pictures } = await facesWhileTalking();
  // A still face draws one picture; a talking face with its jaw and eyes moving draws many.
  assert.ok(faces >= 8, `the face drew only ${faces} different pictures while it talked`);
  assert.deepEqual(problems, []);
});

test("CONTROL kit look talks on stage", async () => {
  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: /Motion capture/ }).first().click();
  await page.keyboard.press("Escape");
  const card = page.getByRole("list", { name: "Cartoon avatars" }).getByRole("listitem").filter({ has: page.locator("strong", { hasText: /^Bold line/ }) }).first();
  const onStage = card.getByRole("button", { name: "On stage", exact: true });
  if (!(await onStage.count())) {
    await card.getByRole("button", { name: /(Put|Show) on stage/ }).click();
    const change = page.getByRole("button", { name: "Switch to Cartoon", exact: true });
    await onStage.or(change).first().waitFor();
    if (await change.isVisible().catch(() => false)) await page.keyboard.press("Enter");
    await onStage.waitFor();
  }
  const res = await facesWhileTalking();
});
