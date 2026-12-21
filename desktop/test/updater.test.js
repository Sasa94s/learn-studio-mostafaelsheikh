"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { compareVersions, parseFeed, checkForUpdate, sha256Hex, appBundleFor } = require("../src/updater");

const SHA = "a".repeat(64);

test("compareVersions", () => {
  assert.equal(compareVersions("0.2.0", "0.1.9"), 1);
  assert.equal(compareVersions("v1.0.0", "1.0.0"), 0);
  assert.equal(compareVersions("1.0.0", "1.0.10"), -1);
  assert.throws(() => compareVersions("1.0", "1.0.0"));
});

test("parseFeed refuses bad feeds", () => {
  assert.throws(() => parseFeed({ version: "x", url: "https://a.test/a.zip", sha256: SHA }));
  assert.throws(() => parseFeed({ version: "1.0.0", url: "http://a.test/a.zip", sha256: SHA }));
  assert.throws(() => parseFeed({ version: "1.0.0", url: "https://a.test/a.zip", sha256: "abc" }));
  assert.deepEqual(parseFeed({ version: "v1.2.3", url: "https://a.test/a.zip", sha256: SHA.toUpperCase() }), {
    version: "1.2.3",
    url: "https://a.test/a.zip",
    sha256: SHA,
    notes: "",
  });
});

function fakeFetch(body, status = 200) {
  return async () => ({ ok: status < 400, status, json: async () => body });
}

test("checkForUpdate returns only newer versions", async () => {
  const feed = { version: "0.2.0", url: "https://a.test/a.zip", sha256: SHA };
  assert.equal((await checkForUpdate({ feedUrl: "https://f.test", currentVersion: "0.1.0", fetchImpl: fakeFetch(feed) })).version, "0.2.0");
  assert.equal(await checkForUpdate({ feedUrl: "https://f.test", currentVersion: "0.2.0", fetchImpl: fakeFetch(feed) }), null);
  assert.equal(await checkForUpdate({ feedUrl: "", currentVersion: "0.1.0", fetchImpl: fakeFetch(feed) }), null);
  await assert.rejects(checkForUpdate({ feedUrl: "https://f.test", currentVersion: "0.1.0", fetchImpl: fakeFetch({}, 404) }));
});

test("sha256Hex and appBundleFor", () => {
  assert.equal(sha256Hex(Buffer.from("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(appBundleFor("/Applications/Learn Studio.app/Contents/MacOS/Learn Studio"), "/Applications/Learn Studio.app");
  assert.equal(appBundleFor("/usr/local/bin/electron"), null);
});
