// Copies MediaPipe's WebAssembly from node_modules into public/vendor/mediapipe/wasm, so AI
// background removal loads from the app itself and works with no network (the Mac app and
// localhost). Runs before `next dev`, `next build` and the static export; the copy is not
// committed (it is 14 MB and comes from the pinned npm package).
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
// The package exports no package.json; its main file sits at the package root.
const pkg = dirname(require.resolve("@mediapipe/tasks-vision"));
const target = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "vendor", "mediapipe", "wasm");
mkdirSync(target, { recursive: true });
for (const name of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  const from = join(pkg, "wasm", name);
  const to = join(target, name);
  if (existsSync(to) && statSync(to).size === statSync(from).size && statSync(to).mtimeMs >= statSync(from).mtimeMs) continue;
  copyFileSync(from, to);
}
copyFileSync(join(pkg, "LICENSE"), join(target, "LICENSE"));

// The motion capture models are fetched once, best effort, so the local preview and the Mac
// app get them with no extra step. With no network the studio still runs, and the Motion
// capture panel says to run `npm run models:fetch:capture`. LEARN_STUDIO_SKIP_MODEL_FETCH=1 skips it.
if (process.env.LEARN_STUDIO_SKIP_MODEL_FETCH !== "1") {
  const { spawnSync } = await import("node:child_process");
  const script = join(dirname(fileURLToPath(import.meta.url)), "fetch-mediapipe-models.mjs");
  const run = spawnSync(process.execPath, [script], { stdio: "inherit", timeout: 120_000 });
  if (run.status !== 0) console.warn("Motion capture models were not fetched; run `npm run models:fetch:capture` later.");
}
