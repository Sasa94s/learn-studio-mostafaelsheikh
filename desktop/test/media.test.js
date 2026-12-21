"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { assertMediaName, createMediaFolder } = require("../src/media");

const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

test("accepts only <sha256>.<ext> names", () => {
  assert.doesNotThrow(() => assertMediaName(`${"a".repeat(64)}.webm`));
  assert.doesNotThrow(() => assertMediaName(`${"a".repeat(64)}.meta.json`));
  for (const bad of ["../x.webm", `${"a".repeat(64)}.webm/../../x`, "a.webm", `${"A".repeat(64)}.webm`, 5]) {
    assert.throws(() => assertMediaName(bad));
  }
});

test("writes, lists, reads and removes files in the folder", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ls-media-"));
  const folder = createMediaFolder(path.join(dir, "Media"));
  assert.deepStrictEqual(await folder.list(), []);
  const name = `${sha("screen")}.webm`;
  await folder.write(name, new TextEncoder().encode("screen").buffer);
  await folder.write(`${sha("screen")}.meta.json`, Buffer.from("{}"));
  assert.deepStrictEqual((await folder.list()).sort(), [`${sha("screen")}.meta.json`, name].sort());
  assert.strictEqual(Buffer.from(await folder.read(name)).toString(), "screen");
  await folder.remove(name);
  assert.strictEqual(await folder.read(name), null);
});

test("refuses bytes that do not match the name", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ls-media-"));
  const folder = createMediaFolder(dir);
  await assert.rejects(folder.write(`${sha("a")}.webm`, Buffer.from("b")), /SHA-256/);
  await assert.rejects(folder.write(`${sha("a")}.meta.json`, Buffer.alloc(70 * 1024)), /too large/);
});
