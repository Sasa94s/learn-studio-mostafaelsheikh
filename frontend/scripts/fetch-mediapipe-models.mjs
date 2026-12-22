#!/usr/bin/env node
/**
 * Downloads the three MediaPipe models that motion capture uses (face, hands, pose; about 21 MB,
 * Apache-2.0) into public/vendor/mediapipe/models/ once, and checks each file's SHA-256, so the
 * studio and the Mac app read videos with no network afterwards. Files that are already there
 * with the right hash are skipped, so it can be run again. See docs/Motion-Capture.md.
 *
 *   npm run models:fetch:capture
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "vendor", "mediapipe", "models");
const BASE = "https://storage.googleapis.com/mediapipe-models";

export const CAPTURE_MODELS = [
  {
    file: "face_landmarker.task",
    url: `${BASE}/face_landmarker/face_landmarker/float16/latest/face_landmarker.task`,
    sha256: "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff",
  },
  {
    file: "hand_landmarker.task",
    url: `${BASE}/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task`,
    sha256: "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1",
  },
  {
    file: "pose_landmarker_full.task",
    url: `${BASE}/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task`,
    sha256: "4eaa5eb7a98365221087693fcc286334cf0858e2eb6e15b506aa4a7ecdcec4ad",
  },
];

const sha = (buf) => createHash("sha256").update(buf).digest("hex");

mkdirSync(out, { recursive: true });
let failed = false;
for (const m of CAPTURE_MODELS) {
  const dest = join(out, m.file);
  if (existsSync(dest) && sha(readFileSync(dest)) === m.sha256) {
    console.log(`have ${m.file}`);
    continue;
  }
  const res = await fetch(m.url, { redirect: "follow" });
  if (!res.ok) {
    console.error(`${m.file}: ${res.status} from ${m.url}`);
    failed = true;
    continue;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const got = sha(buf);
  if (got !== m.sha256) {
    // "latest" moved: keep the old file, say so, and let a maintainer pin the new hash.
    console.error(`${m.file}: SHA-256 is ${got}, expected ${m.sha256}. Not saved.`);
    failed = true;
    continue;
  }
  writeFileSync(`${dest}.part`, buf);
  renameSync(`${dest}.part`, dest);
  console.log(`got  ${m.file} (${(buf.length / 1e6).toFixed(1)} MB)`);
}
if (failed) process.exit(1);
