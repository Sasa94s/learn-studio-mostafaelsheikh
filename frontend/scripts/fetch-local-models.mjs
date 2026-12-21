#!/usr/bin/env node
/**
 * Downloads the on-device captions models into public/models/ once, so the studio runs them
 * with no network afterwards, and copies the ONNX Runtime WebAssembly files next to them.
 *
 *   npm run models:fetch                  # the default models, for WebGPU and WebAssembly
 *   npm run models:fetch -- --all         # also the optional ones (Whisper small)
 *   npm run models:fetch -- --device wasm # only the files one device needs
 *   npm run models:fetch -- --only Xenova/m2m100_418M   # one model
 *
 * Files that are already there with the right size are skipped, so it can be run again.
 */
import { createWriteStream, existsSync, mkdirSync, readFileSync, statSync, copyFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "models");
const catalog = JSON.parse(readFileSync(join(root, "src/lib/captions/localModels.json"), "utf8"));
const args = process.argv.slice(2);
const all = args.includes("--all");
const deviceArg = args.includes("--device") ? args[args.indexOf("--device") + 1] : "both";
const devices = deviceArg === "both" ? ["webgpu", "wasm"] : [deviceArg];
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const HOST = "https://huggingface.co";

async function listFiles(repo) {
  const res = await fetch(`${HOST}/api/models/${repo}`);
  if (!res.ok) throw new Error(`${repo}: ${res.status}`);
  return (await res.json()).siblings.map((s) => s.rfilename);
}

async function download(repo, file) {
  const dest = join(out, repo, file);
  const url = `${HOST}/${repo}/resolve/main/${file}`;
  const head = await fetch(url, { method: "HEAD", redirect: "follow" });
  const size = Number(head.headers.get("content-length") ?? 0);
  if (existsSync(dest) && size > 0 && statSync(dest).size === size) {
    console.log(`  have ${file}`);
    return;
  }
  mkdirSync(dirname(dest), { recursive: true });
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`);
  console.log(`  get  ${file}${size ? ` (${(size / 1e6).toFixed(0)} MB)` : ""}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
}

for (const model of catalog.models) {
  if (only ? model.repo !== only : model.optional && !all) continue;
  console.log(`${model.repo} (${model.licence})`);
  const files = await listFiles(model.repo);
  const wanted = new Set(files.filter((f) => !f.includes("/") && /\.(json|txt|model)$/.test(f)));
  for (const device of devices) {
    for (const [name, dtype] of Object.entries(model.dtype[device])) {
      const onnx = `onnx/${name}${catalog.suffix[dtype] ?? ""}.onnx`;
      for (const f of files) if (f === onnx || f.startsWith(`${onnx}_data`)) wanted.add(f);
    }
  }
  for (const f of wanted) await download(model.repo, f);
}

// ONNX Runtime's WebAssembly files, so it never loads them from a CDN.
const ortDist = join(root, "node_modules", "onnxruntime-web", "dist");
const ortOut = join(out, "ort");
mkdirSync(ortOut, { recursive: true });
for (const f of readdirSync(ortDist)) {
  if (/^ort-wasm.*\.(wasm|mjs)$/.test(f)) copyFileSync(join(ortDist, f), join(ortOut, f));
}
console.log(`Done. Models are in ${out}`);
