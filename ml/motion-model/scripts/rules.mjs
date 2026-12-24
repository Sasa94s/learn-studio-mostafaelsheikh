// What the studio's own rules do for some voices, to compare the network with.
//
//   node scripts/rules.mjs levels.json out.json     (Node 22.15 or later, nothing to install)
//
// levels.json: [{ name, rms: [loudness 0 to 1, 30 a second] }]
// out.json: { name: { pictures: [channels], blinks: [ms] } }
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const src = new URL("../../../frontend/src/", import.meta.url).href;
registerHooks({
  resolve(name, context, next) {
    const url = name.startsWith("@/") ? src + name.slice(2) : name.startsWith(".") ? new URL(name, context.parentURL).href : null;
    // The studio's bundler reads JSON without being told that it is JSON; Node has to be told.
    if (url?.endsWith(".json")) return { ...next(url, { ...context, importAttributes: { type: "json" } }), importAttributes: { type: "json" } };
    const file = url && [`${url}.ts`, `${url}/index.ts`].find((u) => existsSync(fileURLToPath(u)));
    return next(file || name, context);
  },
});

const { avatarStateAt, blinkTime } = await import(`${src}lib/cinema/avatar.ts`);
const { smoothLevelAt } = await import(`${src}lib/cinema/audioAnalysis.ts`);

const FPS = 30;
const [from, to] = process.argv.slice(2);
const out = {};
JSON.parse(readFileSync(from, "utf8")).forEach(({ name, rms }, i) => {
  const analysis = { hopMs: 1000 / FPS, rms };
  const data = { lipSyncMode: "amplitude", visemes: [], expressions: [], blinkSeed: 101 + i * 37, idleMotionIntensity: 1, frame: "none", groundShadow: false };
  const pictures = rms.map((_, n) => {
    const { channels } = avatarStateAt(name, data, (n * 1000) / FPS, (t, window) => smoothLevelAt(analysis, "rms", t, window));
    return Object.fromEntries(Object.entries(channels).filter(([k]) => /^(head|body|face\.(eye|brow|cheek))/.test(k)).map(([k, v]) => [k, Math.round(v * 1e4) / 1e4]));
  });
  const blinks = [];
  for (let n = 0; blinkTime(data.blinkSeed, n) < (rms.length * 1000) / FPS; n++) blinks.push(Math.round(blinkTime(data.blinkSeed, n)));
  out[name] = { pictures, blinks };
});
writeFileSync(to, JSON.stringify(out));
