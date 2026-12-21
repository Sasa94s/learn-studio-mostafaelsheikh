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
