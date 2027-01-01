"use strict";

/**
 * Taking the picture of a page's address, end to end: the real Mac app (Electron, unpackaged) adds
 * a page to a walkthrough, types the address of a page served here, and presses "Take the picture
 * of this address". The picture lands on the page. The page has a part that loads only as it
 * scrolls into view, so the test shows that the capture scrolls the page through first.
 * `npm run test:e2e -- pageCapture` (docs/Testing.md).
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { _electron } = require("playwright-core");

const ROOT = path.join(__dirname, "..");
const SHOTS = process.env.LEARN_STUDIO_E2E_SHOTS;

/** A long page. Its bottom part (red) loads only on a scroll, as many sites do (a resize does not load it). */
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Long page</title></head>
<body style="margin:0;background:#1d4f8c;height:3200px;position:relative;font:40px sans-serif;color:#fff">
<h1 style="margin:0;padding:40px">Top of the page</h1>
<div id="late" style="position:absolute;top:2700px;left:0;width:100%;height:300px"></div>
<script>
  window.addEventListener("scroll", () => {
    if (window.scrollY + window.innerHeight < 2600) return;
    document.getElementById("late").style.background = "rgb(220,20,20)";
  });
</script></body></html>`;

let data;
let app;
let page;
let server;
let address;
const problems = [];

async function until(what, check, ms = 60_000) {
  for (const end = Date.now() + ms; ; ) {
    if (await check()) return;
    if (Date.now() > end) {
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "page-capture-failed.png") });
      throw new Error(`Waited too long until ${what}.`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}
const shot = (name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
const panel = () => page.locator("[data-walk-panel]");

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-capture-e2e-"));
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  server = http.createServer((req, res) => {
    if (req.url === "/long") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(PAGE);
    } else {
      res.writeHead(404);
      res.end("not here");
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  address = `http://127.0.0.1:${server.address().port}/long`;

  const env = { ...process.env, LEARN_STUDIO_E2E: path.join(__dirname, "standins.js"), LEARN_STUDIO_E2E_DATA: data, LEARN_STUDIO_MODE: "bundled" };
  delete env.ELECTRON_RUN_AS_NODE;
  const flags = ["--autoplay-policy=no-user-gesture-required"];
  if (process.platform === "linux") flags.push("--no-sandbox");
  app = await _electron.launch({ args: [...flags, ROOT], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => problems.push(e.message));
  await page.getByRole("region", { name: "Timeline", exact: true }).waitFor({ timeout: 60_000 });
});

after(async () => {
  await app?.close();
  server?.close();
  fs.rmSync(data, { recursive: true, force: true });
});

test("the picture of a typed address lands on the page, with the lazy part in it", async () => {
  await page.getByRole("button", { name: "Window", exact: true }).click();
  await page.getByText("Page walkthrough", { exact: true }).click();
  await page.keyboard.press("Escape");
  await panel().getByRole("button", { name: "Start your own" }).click();
  await panel().getByRole("button", { name: "Add a drawn page" }).click();

  const row = panel().locator("[data-walk-page]").first();
  await row.getByRole("button", { name: "Name, address, picture and hidden parts" }).click();
  await row.getByLabel("Address").fill(address);
  await row.getByLabel("Address").blur();

  await row.getByRole("button", { name: "Take the picture of this address" }).click();
  await until("the picture is on the page", async () => !(await row.getByText("drawn stand-in").count()));
  await shot("page-capture-row");

  // The picture is drawn in the part picker; the lazy red part must be in it. The check waits for it
  // to appear (the picture can be drawn a moment after the row shows it), and on failure it says
  // what it found: the picture's size and the share of red.
  const canvas = row.locator("canvas[data-part-picker]");
  const look = () =>
    canvas.evaluate((c) => {
      const { data, width, height } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] > 190 && data[i + 1] < 70 && data[i + 2] < 70) n++;
      return { width, height, red: n, share: n / (width * height) };
    });
  let found = await look();
  for (const end = Date.now() + 15_000; found.share <= 0.01 && Date.now() < end; ) {
    await new Promise((r) => setTimeout(r, 250));
    found = await look();
  }
  await shot("page-capture-picture");
  assert.ok(
    found.share > 0.01,
    `the lazy part is missing from the picture: the picture is ${found.width}x${found.height} px, red pixels ${found.red} (share ${found.share.toFixed(4)}), after waiting 15 s`,
  );
  assert.deepEqual(problems, [], "the page reported errors");
});
