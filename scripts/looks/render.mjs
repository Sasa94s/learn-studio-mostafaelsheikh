/**
 * Draws the original looks (look-*.svg) into the kit pictures the stage uses.
 * Run it after changing a drawing: node scripts/looks/render.mjs
 * It needs Playwright with Chromium. A drawing whose face moved also needs its points in
 * frontend/src/lib/avatars/pictureFace.ts changed. See docs/Original-Looks.md.
 */
import { createRequire } from "node:module";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const here = fileURLToPath(new URL(".", import.meta.url));
const out = fileURLToPath(new URL("../../frontend/public/brand-kit/derived/presenters/", import.meta.url));

const browser = await chromium.launch();
const page = await browser.newPage();
for (const file of readdirSync(here).filter((f) => /^look-[a-z]+\.svg$/.test(f))) {
  const svg = readFileSync(here + file).toString("base64");
  const webp = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/svg+xml;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext("2d").drawImage(image, 0, 0);
    return canvas.toDataURL("image/webp", 0.92).split(",")[1];
  }, svg);
  writeFileSync(out + file.replace(".svg", ".webp"), Buffer.from(webp, "base64"));
  console.log(file);
}
await browser.close();
