#!/usr/bin/env node
/**
 * Packs the real test into one HTML file that opens with a double click and needs no network.
 *
 *   npm install && node build.mjs <face.onnx> <face_landmarker.task> <out.html>
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { buildSync } from "esbuild";

const [onnx, task, out] = process.argv.slice(2);
if (!out) throw new Error("Usage: node build.mjs <face.onnx> <face_landmarker.task> <out.html>");
const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const mp = join(dirname(require.resolve("@mediapipe/tasks-vision")), "wasm");
const ort = dirname(require.resolve("onnxruntime-web/wasm"));

const app = buildSync({ entryPoints: [join(here, "app.mjs")], bundle: true, minify: true, format: "esm", target: "es2022", write: false, conditions: ["import"], external: ["module", "node:*", "fs", "path", "worker_threads"] }).outputFiles[0].text;
const asset = (id, file) => `<script type="text/plain" id="${id}">${gzipSync(readFileSync(file), { level: 9 }).toString("base64")}</script>`;
const assets = [
  asset("ort-wasm", join(ort, "ort-wasm-simd-threaded.wasm")),
  asset("face-onnx", onnx),
  asset("mp-js", join(mp, "vision_wasm_internal.js")),
  asset("mp-wasm", join(mp, "vision_wasm_internal.wasm")),
  asset("mp-task", task),
].join("\n");
const python = process.env.PYTHON ?? "python3";
const names = execFileSync(python, ["-c", "import json; from tracker.labels import SHAPES; print(json.dumps(SHAPES))"], { cwd: join(here, ".."), encoding: "utf8" });
const hash = createHash("sha256").update(readFileSync(onnx)).digest("hex").slice(0, 12);
const fill = { __MODEL_NAME__: `${basename(onnx)} ${hash}`, __SHAPES__: names.trim(), __ASSETS__: assets, __APP__: app.replaceAll("</script", "<\\/script") };
let html = readFileSync(join(here, "page.html"), "utf8");
for (const [k, v] of Object.entries(fill)) html = html.replace(k, () => v);
writeFileSync(out, html);
console.log(`${out}: ${(html.length / 1e6).toFixed(1)} MB`);
