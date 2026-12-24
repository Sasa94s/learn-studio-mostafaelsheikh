#!/usr/bin/env node
/**
 * Brings the studio's own Egyptian material into the research dataset, without copying it by hand:
 *
 * - every mistake Mostafa heard (HEARD in frontend/src/lib/voice/pronunciation.ts),
 * - every line he accepted, as the narrator is given it (APPROVED in lib/voice/approvedSpeech.ts),
 * - every line of the ready acted scenes with its stage directions (lib/skits/templates.ts).
 *
 * Those files stay the only place a correction is written. This script writes data/studio/*.jsonl
 * from them; `--check` fails when the files here are out of date, as the docs reference check does.
 * Node 22.18 or later reads the .ts files as they are.
 *
 *   node scripts/export_studio.mjs            # write
 *   node scripts/export_studio.mjs --check    # compare only
 *   node scripts/export_studio.mjs --src <path to frontend/src>
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const args = process.argv.slice(2);
const check = args.includes("--check");
const at = args.indexOf("--src");
const src = resolve(at >= 0 ? args[at + 1] : join(root, "../../frontend/src"));
const out = join(root, "data/studio");
process.env.LEARN_STUDIO_SRC = src;
register("./ts-resolve.mjs", import.meta.url);
const labels = JSON.parse(readFileSync(join(root, "schema/labels.json"), "utf8"));

const files = {
  heard: join(src, "lib/voice/pronunciation.ts"),
  approved: join(src, "lib/voice/approvedSpeech.ts"),
  templates: join(src, "lib/skits/templates.ts"),
};
/** Words read two ways by meaning. Optional: it comes after the rest. */
const sensesFile = join(src, "lib/voice/senses.ts");

const pad = (n) => String(n).padStart(2, "0");
const jsonl = (rows) => rows.map((r) => JSON.stringify(r)).join("\n") + (rows.length ? "\n" : "");

/** The label whose stage words appear in a direction, in labels.json order. */
function fromStage(layer, note) {
  for (const [id, v] of Object.entries(labels[layer])) if ((v.stage ?? []).some((w) => note.includes(w))) return id;
  return null;
}

/** The ready scenes, read from the source text: templates.ts imports app code that node cannot load alone. */
function templates(text) {
  const found = [];
  const block = /\{\s*id: "([^"]+)",[\s\S]*?audience: "([^"]+)",[\s\S]*?place: "([^"]+)",[\s\S]*?point: "([^"]+)",\s*script: `([\s\S]*?)`,/g;
  for (const m of text.matchAll(block)) found.push({ id: m[1], audience: m[2], place: m[3], point: m[4], script: m[5] });
  return found;
}

/** One script row: "name: [beat] (note) (note) what is said". */
function scriptLine(row) {
  const notes = [];
  const said = row.replace(/[([]([^()[\]]{1,80})[)\]]/g, (_, n) => (notes.push(n), " ")).replace(/\s+/g, " ").trim();
  const m = /^([^:：]{1,40}?)\s*[:：]\s*(.*)$/.exec(said);
  return m ? { speaker: m[1].trim(), written: m[2].trim(), notes } : null;
}

async function build() {
  const rows = { "heard.jsonl": [], "scenes.jsonl": [], "senses.jsonl": [] };
  const missing = Object.entries(files).filter(([, f]) => !existsSync(f)).map(([k]) => k);
  if (missing.length) return { rows, missing };

  const { HEARD } = await import(pathToFileURL(files.heard).href);
  const { APPROVED, APPROVED_WITH } = await import(pathToFileURL(files.approved).href);

  HEARD.forEach((h, i) =>
    rows["heard.jsonl"].push({
      id: `heard/${h.on}/${pad(i + 1)}`,
      written: h.written,
      spoken: h.said,
      wrong: { heard: h.wrong, right: h.right },
      source: { kind: "heard", ref: "frontend/src/lib/voice/pronunciation.ts#HEARD", licence: "own" },
      on: h.on,
      certainty: { spoken: h.certainty ?? "heard" },
    }),
  );

  if (existsSync(sensesFile)) {
    const mod = await import(pathToFileURL(sensesFile).href);
    // The list is the exported array whose entries carry an example sentence.
    const list = Object.values(mod).find((v) => Array.isArray(v) && v.length && v.every((e) => e && typeof e.example === "string" && typeof e.word === "string"));
    if (!list) throw new Error("senses.ts has no list of { word, spoken, example }");
    const seen = {};
    const bare = (w) => w.replace(/[\u064B-\u0652\u0670]/g, "");
    for (const e of list) {
      const n = (seen[e.word] = (seen[e.word] ?? 0) + 1);
      // `word` is the root both readings share; the word itself in the example is the one spelled as `spoken`.
      const surface = e.example.split(/\s+/).map((w) => w.replace(/[،,.!؟?]+$/, "")).find((w) => bare(w) === bare(e.spoken));
      if (!surface) throw new Error(`senses.ts: "${e.example}" has no word spelled as "${e.spoken}"`);
      rows["senses.jsonl"].push({
        id: `sense/${e.word}/${pad(n)}`,
        written: e.example,
        spoken: e.example.replace(surface, e.spoken),
        target: { root: e.word, word: surface, spoken: e.spoken, held: !!e.held },
        meaning: e.meaning ?? null,
        source: { kind: "sense", ref: "frontend/src/lib/voice/senses.ts#SENSES", licence: "own" },
        on: e.heard ?? null,
        certainty: { spoken: e.heard ? "heard" : "rule" },
      });
    }
  }

  for (const t of templates(readFileSync(files.templates, "utf8"))) {
    const lines = t.script.split(/\r?\n/).map(scriptLine).filter(Boolean);
    const approved = APPROVED[t.id];
    if (approved && approved.length !== lines.length) throw new Error(`${t.id}: ${lines.length} script lines but ${approved.length} approved ones`);
    let prev = null;
    lines.forEach((l, i) => {
      const note = l.notes.join(" ");
      const id = `scene/${t.id}/${pad(i + 1)}`;
      const analysis = {};
      const certainty = {};
      for (const layer of ["beat", "mood", "gesture", "to"]) {
        const v = fromStage(layer, note);
        if (v) (analysis[layer] = v), (certainty[layer] = "written");
      }
      // A line with no beat of its own is part of the setup, as the studio reads it (lib/skits/skit.ts).
      if (!analysis.beat) (analysis.beat = "setup"), (certainty.beat = "rule");
      const row = {
        id,
        written: l.written,
        spoken: null,
        speaker: l.speaker,
        source: { kind: "scene", ref: `frontend/src/lib/skits/templates.ts#${t.id}`, licence: "own" },
        context: { scene: t.id, prev: prev ? [prev] : [], audience: t.audience, setting: t.place, point: t.point },
        analysis,
        certainty: { ...certainty, audience: "written", setting: "written" },
      };
      if (approved) {
        const [said, pace, pauses, range, pitch] = approved[i];
        row.spoken = said;
        row.delivery = { pace, pauses, range, pitch, voice: APPROVED_WITH.voice, seed: APPROVED_WITH.seed };
        row.certainty.spoken = "approved";
        row.certainty.delivery = "approved";
      }
      rows["scenes.jsonl"].push(row);
      prev = id;
    });
  }
  return { rows, missing };
}

const { rows, missing } = await build();
if (missing.length) {
  console.log(`Not on this branch yet: ${missing.join(", ")} (they come with the acted scenes). The files in data/studio are kept as they are.`);
  process.exit(0);
}
mkdirSync(out, { recursive: true });
let stale = [];
for (const [name, list] of Object.entries(rows)) {
  const file = join(out, name);
  const text = jsonl(list);
  if (check) {
    if (!existsSync(file) || readFileSync(file, "utf8") !== text) stale.push(name);
  } else {
    writeFileSync(file, text);
    console.log(`${name}: ${list.length} lines`);
  }
}
if (stale.length) {
  console.error(`Out of date: ${stale.join(", ")}. Run node ml/egyptian-lm/scripts/export_studio.mjs`);
  process.exit(1);
}
if (check) console.log("data/studio is up to date.");
