"use strict";

/**
 * The studio's windows, end to end in the real Mac app: minimizing, maximizing, resizing and full
 * screen for panels, the timeline and the boxes that show a camera or a take, and the timeline
 * moved between the edges. `npm run test:e2e` (docs/Testing.md).
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { _electron } = require("playwright-core");
const { useTestMicrophone } = require("./microphone");

const ROOT = path.join(__dirname, "..");
const SHOTS = process.env.LEARN_STUDIO_E2E_SHOTS;

let data;
let app;
let page;
const problems = [];

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-windows-e2e-"));
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const env = { ...process.env, LEARN_STUDIO_E2E: path.join(__dirname, "standins.js"), LEARN_STUDIO_E2E_DATA: data, LEARN_STUDIO_E2E_NO_ENGINE: "1", LEARN_STUDIO_MODE: "bundled" };
  delete env.ELECTRON_RUN_AS_NODE;
  const flags = ["--autoplay-policy=no-user-gesture-required", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];
  if (process.platform === "linux") flags.push("--no-sandbox");
  app = await _electron.launch({ args: [...flags, ROOT], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => problems.push(e.message));
  await timeline().waitFor({ timeout: 60_000 });
  await useTestMicrophone(page);
  size = await windowSize();
});

after(async () => {
  await app?.close();
  fs.rmSync(data, { recursive: true, force: true });
});

const shot = async (name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `windows-${name}.png`) });
const timeline = () => page.locator('section[data-panel="timeline"]');
const canvas = () => timeline().locator("xpath=..");
const button = (name, within = page) => within.getByRole("button", { name, exact: true });
const near = (a, b, by = 3) => Math.abs(a - b) <= by;
const fullScreen = () => page.evaluate(() => !!document.fullscreenElement);
const windowFull = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen());
let size;
/** Out of full screen, with the window at its own size again: macOS takes most of a second to get there. */
const windowIsBack = async () => {
  if ((await fullScreen()) || (await windowFull())) return false;
  const now = await windowSize();
  return now.width === size.width && now.height === size.height;
};
async function openPanel(title) {
  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: new RegExp(`^${title}`) }).click();
  await page.keyboard.press("Escape");
}
/** Waits until the box stops moving, so a size is read once the panel has finished opening or resizing. */
async function settled(el) {
  let last = null;
  for (let i = 0; i < 100; i++) {
    const b = await el.boundingBox();
    if (last && b && ["x", "y", "width", "height"].every((k) => near(b[k], last[k], 0.5))) return b;
    last = b;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail("the box never stopped moving");
}
/** Waits until `fn` holds: sizes settle a frame or two after a click. */
async function until(what, fn) {
  for (let i = 0; i < 100; i++) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail(what);
}
async function drag(from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
}
const fills = async (inner, outer) => {
  const [a, b] = [await inner.boundingBox(), await outer.boundingBox()];
  return !!a && !!b && near(a.width, b.width) && near(a.height, b.height);
};
const windowSize = () => page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
async function fillsWindow(el) {
  const [b, w] = [await el.boundingBox(), await windowSize()];
  return !!b && near(b.width, w.width) && near(b.height, w.height);
}

test("the timeline is dragged to a side and back, and the stage keeps its room", async () => {
  const area = await canvas().boundingBox();
  const title = await timeline().getByText("Timeline", { exact: true }).boundingBox();
  await drag({ x: title.x + 5, y: title.y + 5 }, { x: area.x + area.width - 60, y: area.y + 150 });
  await page.locator('[data-drop-hint="timeline"]').waitFor();
  await shot("timeline-dragging");
  await page.mouse.up();
  assert.equal(await page.evaluate(() => String(getSelection())), "", "dragging selects no text");
  await page.locator('section[data-dock="right"]').waitFor();
  const box = await timeline().boundingBox();
  assert.ok(near(box.x + box.width, area.x + area.width) && near(box.height, area.height), "it is a column at the right edge");
  const dock = await page.locator('[data-side-dock="right"]').boundingBox();
  assert.ok(near(dock.x + dock.width, box.x), "the panel dock moved beside it");
  await shot("timeline-right");

  // Its inner edge resizes it.
  assert.ok(dock.width < 60, "it folded to icons, so the stage keeps its room");
  const wide = (await timeline().boundingBox()).width;
  const grip = await page.getByRole("separator", { name: "Resize the timeline" }).boundingBox();
  await drag({ x: grip.x + 3, y: grip.y + 200 }, { x: grip.x - 97, y: grip.y + 200 });
  await page.mouse.up();
  await until("the timeline is wider", async () => near((await timeline().boundingBox()).width, wide + 100, 6));

  await button("Minimize timeline").click();
  await until("it is a strip", async () => (await timeline().boundingBox()).width < 40);
  await button("Restore timeline").click();

  // Esc calls a drag off.
  const again = await timeline().getByText("Timeline", { exact: true }).boundingBox();
  await drag({ x: again.x + 5, y: again.y + 5 }, { x: area.x + 40, y: area.y + 200 });
  await page.locator('[data-drop-hint="timeline"]').waitFor();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  assert.equal(await timeline().getAttribute("data-dock"), "right");

  await button("Dock the timeline on the left").click();
  await page.locator('section[data-dock="left"]').waitFor();
  await shot("timeline-left");
  await page.reload();
  await page.locator('section[data-dock="left"]').waitFor({ timeout: 60_000 });
  await button("Dock the timeline at the bottom").click();
  await until("it spans the bottom", async () => near((await timeline().boundingBox()).width, area.width));
  assert.ok((await page.locator('[data-side-dock="right"]').boundingBox()).width > 300, "the panel dock opened again");
});

test("the timeline fills the canvas and the screen", async () => {
  await button("Maximize timeline").click();
  await until("it fills the canvas", () => fills(timeline(), canvas()));
  await button("Restore timeline").click();
  await button("Full screen: timeline").click();
  await until("it fills the screen", async () => (await fullScreen()) && (await fillsWindow(timeline())));
  await shot("timeline-full");
  await button("Exit full screen: timeline").click();
  await until("it is back", async () => (await windowIsBack()) && (await timeline().boundingBox()).height < 400);
});

test("full screen can be left at once, entered again and called off with Esc", async () => {
  const back = async () => (await windowIsBack()) && (await timeline().boundingBox()).height < 400;
  await button("Full screen: timeline").click();
  await button("Exit full screen: timeline").click();
  await until("it is back", back);

  await button("Full screen: timeline").click();
  await button("Exit full screen: timeline").click();
  await button("Full screen: timeline").click();
  // Nothing is asked of the page meanwhile, and it is long enough for macOS to have thrown it out again.
  await new Promise((r) => setTimeout(r, 3000));
  assert.ok((await fullScreen()) && (await windowFull()) && (await fillsWindow(timeline())), "it stays full screen");
  await button("Exit full screen: timeline").click();
  // Pressed again while the window is still on its way out.
  await button("Full screen: timeline").click();
  await new Promise((r) => setTimeout(r, 3000));
  assert.ok((await fullScreen()) && (await windowFull()) && (await fillsWindow(timeline())), "it went back in");
  await button("Exit full screen: timeline").click();
  await until("it is back", back);

  // Esc as the keyboard sends it, through the app and not straight to the page: at once after the
  // way out, while the way in still waits its turn; and later, while the window is on its way in.
  for (const [rest, wait] of [[0, 0], [2000, 0], [2000, 300]]) {
    await new Promise((r) => setTimeout(r, rest));
    await button("Full screen: timeline").click();
    await new Promise((r) => setTimeout(r, wait));
    await app.evaluate(({ BrowserWindow }) => {
      for (const type of ["keyDown", "keyUp"]) BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type, keyCode: "Escape" });
    });
    await until(`Esc ${wait} ms after the press brought it back`, back);
  }
});

test("docked panels: resize two groups, maximize with the key, and full screen", async () => {
  const left = page.locator('[data-side-dock="left"]');
  const groups = left.locator("[data-dock-group]");
  const before = (await groups.nth(0).boundingBox()).height;
  const line = await left.getByRole("separator", { name: /^Resize .+ and / }).boundingBox();
  await drag({ x: line.x + 60, y: line.y + 4 }, { x: line.x + 60, y: line.y + 74 });
  await page.mouse.up();
  await until("the first group is taller", async () => near((await groups.nth(0).boundingBox()).height, before + 70, 6));

  const kept = left.getByRole("tabpanel").first();
  await kept.evaluate((el) => (el.dataset.same = "1"));
  await kept.hover();
  await page.keyboard.press("Backquote");
  await until("the group fills the canvas", () => fills(left, canvas()));
  assert.equal(await groups.nth(1).isVisible(), false);
  assert.equal(await kept.getAttribute("data-same"), "1", "the panel was not made again");
  await shot("panel-max");
  await page.keyboard.press("Escape");
  await until("it is back", async () => (await left.boundingBox()).width < 700);

  await groups.nth(0).getByRole("button", { name: /^Full screen: / }).click();
  await until("it fills the screen", async () => (await fullScreen()) && (await fillsWindow(left)));
  await groups.nth(0).getByRole("button", { name: /^Exit full screen: / }).click();
  await until("it is back", async () => (await windowIsBack()) && (await left.boundingBox()).width < 700);
  assert.equal(await groups.nth(1).isVisible(), true);
});

test("a floating panel resizes from its left edge, minimizes and maximizes", async () => {
  await openPanel("Avatars");
  const panel = page.locator('section[data-panel="avatars"]');
  await panel.waitFor();
  const before = await settled(panel);
  await drag({ x: before.x + 2, y: before.y + 200 }, { x: before.x + 82, y: before.y + 200 });
  await page.mouse.up();
  await until("only its left edge moved", async () => {
    const b = await panel.boundingBox();
    return near(b.x, before.x + 80) && near(b.x + b.width, before.x + before.width);
  });
  await button("Minimize Avatars", panel).click();
  await until("only its title shows", async () => (await panel.boundingBox()).height < 50);
  await button("Maximize Avatars", panel).click();
  await until("it fills the canvas", () => fills(panel, canvas()));
  await button("Restore Avatars", panel).click();
  await until("it is back at its size", async () => near((await panel.boundingBox()).width, before.width - 80));
  await button("Hide Avatars", panel).click();
});

test("the camera box and the take's window while recording", async () => {
  await openPanel("Recording");
  await page.getByRole("radio", { name: /Me on camera/ }).click();
  await page.getByRole("checkbox", { name: /Read the script/ }).check();
  await page.getByRole("button", { name: "Open the script" }).click();
  const reader = page.getByRole("dialog", { name: "Script reader" });
  const camera = reader.getByRole("group", { name: "your camera" });
  const video = camera.locator("video");
  await until("the camera runs", () => video.evaluate((v) => v.videoWidth > 0));
  await button("Full screen: the script reader", reader).click();
  await until("the reader fills the screen", fullScreen);
  await button("Record", reader).click();
  await page.getByRole("timer").waitFor();

  const start = await camera.boundingBox();
  await drag({ x: start.x + 40, y: start.y + 60 }, { x: start.x + 340, y: start.y + 160 });
  await page.mouse.up();
  await until("the box moved", async () => near((await camera.boundingBox()).x, start.x + 300));
  const moved = await camera.boundingBox();
  await drag({ x: moved.x + moved.width - 4, y: moved.y + moved.height - 4 }, { x: moved.x + moved.width + 156, y: moved.y + moved.height + 10 });
  await page.mouse.up();
  await until("the box is bigger", async () => near((await camera.boundingBox()).width, moved.width + 160, 6));
  await shot("reader-box");
  await button("Minimize your camera", camera).click();
  await until("only its name shows", async () => (await camera.boundingBox()).height < 40);
  await button("Restore your camera", camera).click();
  await button("Maximize your camera", camera).click();
  await shot("reader-behind");
  assert.equal(await video.evaluate((v) => v.videoWidth > 0 && !v.paused), true, "the camera never stopped");
  await button("Restore your camera", camera).click();
  await button("Stop recording", reader).click();

  const review = page.getByRole("dialog", { name: /^Review of/ });
  await review.waitFor({ timeout: 30_000 });
  const frame = review.locator("[data-window]");
  await button("Maximize the review", review).click();
  await until("the review fills the window", () => fillsWindow(frame));
  await shot("review-max");
  await button("Restore the review", review).click();
  const take = review.getByRole("group", { name: "the take" });
  await button("Maximize the take", take).click();
  await until("the take fills the window", () => fillsWindow(take));
  await shot("take-max");
  await page.keyboard.press("Escape");
  await until("the take is back", async () => !(await fillsWindow(take)));
  assert.equal(await review.isVisible(), true, "Esc did not close the review");
  await button("Full screen: the take", take).click();
  await until("the take fills the screen", () => page.evaluate(() => document.fullscreenElement?.getAttribute("aria-label") === "the take"));
  await button("Exit full screen: the take", take).click();
  await until("the take is back", async () => !(await fillsWindow(take)));
  await until("the review stands still", async () => {
    const was = await frame.boundingBox();
    await new Promise((r) => setTimeout(r, 300));
    const now = await frame.boundingBox();
    return was.x === now.x && was.y === now.y && was.width === now.width && was.height === now.height;
  });

  const size = await settled(frame);
  await drag({ x: size.x + size.width - 5, y: size.y + size.height - 5 }, { x: size.x + size.width - 125, y: size.y + size.height - 65 });
  await page.mouse.up();
  await until("the review is smaller", async () => near((await frame.boundingBox()).width, size.width - 120, 6));
  const small = await settled(frame);
  await drag({ x: small.x + small.width - 5, y: small.y + small.height - 5 }, { x: small.x + small.width + 60, y: small.y + small.height + 30 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await until("Esc called the resize off", async () => near((await frame.boundingBox()).width, small.width));
  assert.equal(await review.isVisible(), true, "and did not close the review");
  await button("Minimize the review", review).click();
  await until("the review is a bar", async () => (await frame.boundingBox()).height < 60);
  await shot("review-min");
  await button("Restore the review", review).click();
  await button("Keep for later", review).click();
  await review.waitFor({ state: "detached" });
});

test("no page errors", () => assert.deepEqual(problems, []));
