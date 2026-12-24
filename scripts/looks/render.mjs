/**
 * Draws the original looks (look-*.svg) into the kit pictures the stage uses.
 * Run it after changing a drawing: node scripts/looks/render.mjs
 * Each gives the whole picture, the body without its raised arms (-body), and one picture for
 * each group whose id starts with "move-", so that an arm can move apart from the face.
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
  const pictures = await page.evaluate(async (data) => {
    const text = new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
    const draw = async (keep) => {
      const svg = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
      keep(svg);
      const image = new Image();
      image.src = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext("2d").drawImage(image, 0, 0);
      return canvas.toDataURL("image/webp", 0.92).split(",")[1];
    };
    const moving = (svg) => [...svg.querySelectorAll('[id^="move-"]')];
    const parts = moving(new DOMParser().parseFromString(text, "image/svg+xml").documentElement).map((g) => g.id);
    const out = { "": await draw(() => {}), "-body": await draw((svg) => moving(svg).forEach((g) => g.remove())) };
    for (const id of parts) {
      out[id.replace("move", "")] = await draw((svg) => {
        const part = svg.querySelector(`#${id}`);
        const drawn = svg.querySelectorAll("path, rect, circle, ellipse, use");
        for (const el of drawn) if (!part.contains(el) && !el.closest("defs")) el.remove();
      });
    }
    return out;
  }, svg);
  for (const [part, webp] of Object.entries(pictures)) {
    writeFileSync(out + file.replace(".svg", `${part}.webp`), Buffer.from(webp, "base64"));
  }
  console.log(file);
}
await browser.close();
