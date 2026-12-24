#!/usr/bin/env node
/**
 * Reads a JSON list of lines on stdin and prints them as the studio's word rules give them to the
 * narrator (egyptianWord in frontend/src/lib/voice/pronunciation.ts). The baseline for
 * egyptian_lm/senses.py. `--src <path to frontend/src>` as in export_studio.mjs.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const at = args.indexOf("--src");
const src = resolve(at >= 0 ? args[at + 1] : join(here, "../../../frontend/src"));
const { egyptianWord } = await import(pathToFileURL(join(src, "lib/voice/pronunciation.ts")).href);

const lines = JSON.parse(readFileSync(0, "utf8"));
const said = lines.map((line) => {
  const words = line.split(" ");
  return words.map((w, i) => egyptianWord(w, words[i - 1], words[i + 1])).join(" ");
});
process.stdout.write(JSON.stringify(said));
