"use strict";

const test = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createMediaFolder } = require("../src/media");
const { createPartsFolder } = require("../src/parts");

const PART = "rec-1766500000000.camera.part";
const bytes = (s) => new Uint8Array(Buffer.from(s)).buffer;
const text = (b) => Buffer.from(b).toString();

function folders(t) {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "parts-")), "Media");
  t.after(() => fs.rmSync(path.dirname(dir), { recursive: true, force: true }));
  return { dir, parts: createPartsFolder(dir), media: createMediaFolder(dir) };
}

test("what was recorded is on the disk as it comes, in order", async (t) => {
  const { dir, parts } = folders(t);
  await Promise.all(["one ", "two ", "three"].map((s) => parts.write(PART, null, bytes(s))));
  assert.strictEqual(fs.readFileSync(path.join(dir, "Recording", PART), "utf8"), "one two three");
  await parts.write(PART, 4, bytes("TWO"));
  assert.strictEqual(text(await parts.read(PART, 0, 100)), "one TWO three");
  assert.deepStrictEqual(await parts.list(), [{ name: PART, bytes: 13 }]);
  await parts.put("rec-1766500000000.json", "{}");
  await parts.remove(PART);
  assert.deepStrictEqual((await parts.list()).map((f) => f.name), ["rec-1766500000000.json"]);
});

test("a finished file moves into the media folder only under its own hash", async (t) => {
  const { parts, media } = folders(t);
  const sha = crypto.createHash("sha256").update("take").digest("hex");
  await parts.write(`${sha}.part`, 0, bytes("take"));
  await assert.rejects(parts.keep(`${sha}.part`, `${"0".repeat(64)}.webm`), /does not match/);
  await parts.keep(`${sha}.part`, `${sha}.webm`);
  assert.strictEqual(text(await media.read(`${sha}.webm`)), "take");
  assert.strictEqual(await parts.mediaSize(`${sha}.webm`), 4);
  assert.strictEqual(text(await parts.readMedia(`${sha}.webm`, 1, 3)), "ak");
  assert.strictEqual(await parts.mediaSize(`${"0".repeat(64)}.webm`), null);
  assert.deepStrictEqual(await parts.list(), []);
});

test("a page cannot reach outside the recording folder", (t) => {
  const { parts } = folders(t);
  for (const name of ["../x.part", "rec-1.camera.part", "rec-1766500000000.camera.part/../../x", "", null]) {
    assert.throws(() => parts.write(name, null, bytes("x")), /Refused/);
    assert.throws(() => parts.remove(name), /Refused/);
  }
  assert.throws(() => parts.keep(PART, "../x.webm"), /Refused/);
});

test("tells how much room is left", async (t) => {
  assert.ok((await folders(t).parts.free()) > 0);
});
