#!/usr/bin/env node
// Drives the built page in Chromium with a drawn video and marks at the true points.
//   node check.mjs <page.html> <video.webm> [screenshot folder]
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const [page_, video, shots] = process.argv.slice(2);
const truth = JSON.parse(readFileSync(video.replace(/\.\w+$/, ".json"), "utf8"));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 1000 }, acceptDownloads: true });
const sent = [];
page.on("request", (r) => /^https?:/.test(r.url()) && sent.push(r.url()));
page.on("pageerror", (e) => console.error("page error:", e.message));
const shot = (n) => shots && page.screenshot({ path: `${shots}/${n}.png`, fullPage: true });
await page.goto(pathToFileURL(page_).href);
await shot("1-intro");
await page.setInputFiles("#file", video);
await page.waitForSelector("#pick:not([hidden])", { timeout: 30000 });
const b = await page.locator("#start").boundingBox();
const k = b.width / 640;
const p0 = truth[0].points;
const lo = [0, 1].map((i) => Math.min(...p0.map((p) => p[i])));
const hi = [0, 1].map((i) => Math.max(...p0.map((p) => p[i])));
await page.mouse.move(b.x + lo[0] * k, b.y + lo[1] * k);
await page.mouse.down();
await page.mouse.move(b.x + hi[0] * k, b.y + hi[1] * k, { steps: 4 });
await page.mouse.up();
await shot("2-pick");
await page.click("#read");
const done = await Promise.race([
  page.waitForSelector("#mark:not([hidden])", { timeout: 280000 }).then(() => true),
  page.waitForFunction(() => document.getElementById("start-note").textContent, null, { timeout: 280000 }).then(async () => console.error(await page.textContent("#start-note"))),
]);
if (!done) process.exit(1);
const mid = (a, c) => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
let n = 0;
while (await page.isHidden("#result")) {
  const v = JSON.parse(await page.getAttribute("#pad", "data-view"));
  const t = truth[v.frame];
  const p = t.points;
  const r = await page.locator("#pad").boundingBox();
  const at = [p[48], p[54], p[62], p[66], mid(p[37], p[38]), mid(p[40], p[41]), mid(p[43], p[44]), mid(p[46], p[47])];
  for (const [i, q] of at.entries()) {
    await page.locator("#pad").click({ position: { x: Math.min(Math.max(((q[0] - v.x) / v.side) * r.width, 1), r.width - 1), y: Math.min(Math.max(((q[1] - v.y) / v.side) * r.height, 1), r.height - 1) } });
    if (n === 0 && i === 3) await shot("3-mark");
  }
  if (t.tongue > 0.2) await page.keyboard.press("1");
  if (t.roll > 0.3) await page.keyboard.press("2");
  if (n === 0) await shot("4-marked");
  await page.keyboard.press("Enter");
  await page.waitForFunction((f) => document.getElementById("result").hidden === false || JSON.parse(document.getElementById("pad").dataset.view).frame !== f, v.frame);
  n++;
}
await shot("5-result");
console.log(await page.innerText("#result"));
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#save")]);
const res = JSON.parse(readFileSync(await dl.path(), "utf8"));
console.log(JSON.stringify({ marked: res.marked, compared: res.compared, on: res.mediapipeRunsOn, requests: sent.length }));
await browser.close();
if (sent.length || res.marked !== 60) process.exit(1);
