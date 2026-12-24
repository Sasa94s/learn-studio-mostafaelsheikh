#!/usr/bin/env node
/**
 * Reads a JSON list of lines on stdin and prints them as the studio gives them to the narrator
 * (speakableWords in frontend/src/lib/voice/egyptianText.ts: readings by meaning, grammar, word rules). The baseline for
 * egyptian_lm/senses.py. `--src <path to frontend/src>` as in export_studio.mjs.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const at = args.indexOf("--src");
const src = resolve(at >= 0 ? args[at + 1] : join(here, "../../../frontend/src"));
process.env.LEARN_STUDIO_SRC = src;
register("./ts-resolve.mjs", import.meta.url);
const { speakableWords, speakableText } = await import(pathToFileURL(join(src, "lib/voice/egyptianText.ts")).href);

const lines = JSON.parse(readFileSync(0, "utf8"));
// The whole line as the narrator gets it: numbers, readings by meaning, grammar and word rules.
const said = lines.map((line) => speakableText(speakableWords(line)));
process.stdout.write(JSON.stringify(said));
