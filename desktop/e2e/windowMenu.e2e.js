"use strict";

/**
 * The top bar's Window and Workspace dropdowns, in a short window: the real Mac app (Electron,
 * unpackaged) is made 1024x640, as a small laptop screen. Each dropdown must fit the window, and
 * every item in it must be reachable: scrolled into view, inside the window, and focusable by
 * keyboard. The Window menu lists every panel, so Story frame is the last one checked.
 * `npm run test:e2e:only -- windowMenu` (docs/Testing.md).
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { _electron } = require("playwright-core");

const ROOT = path.join(__dirname, "..");
const SMALL = { width: 1024, height: 640 };

let data;
let app;
let page;
const problems = [];

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-window-menu-e2e-"));
  const env = { ...process.env, LEARN_STUDIO_E2E: path.join(__dirname, "standins.js"), LEARN_STUDIO_E2E_DATA: data, LEARN_STUDIO_MODE: "bundled" };
  delete env.ELECTRON_RUN_AS_NODE;
  const flags = ["--autoplay-policy=no-user-gesture-required"];
  // A container has no user namespaces for Chromium's sandbox.
  if (process.platform === "linux") flags.push("--no-sandbox");
  app = await _electron.launch({ args: [...flags, ROOT], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => problems.push(e.message));
  await page.getByRole("region", { name: "Timeline", exact: true }).waitFor({ timeout: 60_000 });
  await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(size.width, size.height), SMALL);
  await page.waitForFunction(({ w, h }) => window.innerWidth <= w && window.innerHeight <= h, { w: SMALL.width, h: SMALL.height });
});

after(async () => {
  if (app) await app.close();
  fs.rmSync(data, { recursive: true, force: true });
  assert.deepEqual(problems, [], "the page threw errors");
});

/** Opens a dropdown by its button, and checks every item in it can be reached inside the window. */
async function checkMenu(button, menuName) {
  await button().click();
  const menu = page.locator(`[role="menu"][aria-label="${menuName}"]`);
  await menu.waitFor();
  const items = menu.getByRole("menuitem").or(menu.getByRole("menuitemcheckbox")).or(menu.getByRole("menuitemradio"));
  const count = await items.count();
  assert.ok(count > 3, `${menuName} has ${count} items`);

  const box = await menu.boundingBox();
  const viewport = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
  assert.ok(box.y + box.height <= viewport.h, `${menuName} ends at ${box.y + box.height}, below the ${viewport.h}px window`);
  assert.ok(box.x >= 0 && box.x + box.width <= viewport.w, `${menuName} is outside the ${viewport.w}px window sideways`);

  const unreachable = [];
  for (let i = 0; i < count; i++) {
    const item = items.nth(i);
    await item.scrollIntoViewIfNeeded();
    const r = await item.boundingBox();
    const label = (await item.textContent()).trim().replace(/\s+/g, " ");
    const inside = r && r.y >= 0 && r.y + r.height <= viewport.h && r.y >= box.y - 1 && r.y + r.height <= box.y + box.height + 1;
    if (!inside) unreachable.push(label);
  }
  assert.deepEqual(unreachable, [], `${menuName}: items not reachable inside the window`);

  // The last item takes keyboard focus, and the menu scrolls to show it.
  await items.nth(count - 1).focus();
  const focused = await items.nth(count - 1).boundingBox();
  assert.ok(focused.y >= 0 && focused.y + focused.height <= viewport.h, `${menuName}: the last item is not visible after keyboard focus`);
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "detached" });
}

test("the Window menu fits a small window and every panel in it is reachable, Story frame last", async () => {
  await checkMenu(() => page.getByRole("button", { name: "Window", exact: true }), "Window");
  // Story frame is the last panel in the list; it was out of the window before this fix.
  await page.getByRole("button", { name: "Window", exact: true }).click();
  const story = page.locator('[role="menu"][aria-label="Window"]').getByRole("menuitemcheckbox", { name: "Story frame" });
  await story.scrollIntoViewIfNeeded();
  assert.ok(await story.isVisible(), "Story frame is not visible in the Window menu");
});

test("the Workspace menu fits a small window and every workspace in it is reachable", async () => {
  await checkMenu(() => page.locator('button[aria-haspopup="menu"]', { hasText: "Workspace" }).first(), "Workspaces");
});
