"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createSecretStore } = require("../src/secretStore");

// A stand-in for Electron safeStorage: reversible, but not plain text.
const fakeSafeStorage = (available = true) => ({
  isEncryptionAvailable: () => available,
  encryptString: (s) => Buffer.from(s, "utf8").reverse(),
  decryptString: (b) => Buffer.from(b).reverse().toString("utf8"),
});

function tmpFile() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ls-secrets-")), "cloud-secrets.json");
}

test("values are stored encrypted and read back", () => {
  const file = tmpFile();
  const store = createSecretStore({ file, safeStorage: fakeSafeStorage() });
  assert.equal(store.get("me_learn_studio_cloud_connections_v1"), null);
  store.set("me_learn_studio_cloud_connections_v1", '[{"token":"SECRET"}]');
  assert.equal(store.get("me_learn_studio_cloud_connections_v1"), '[{"token":"SECRET"}]');
  assert.equal(fs.readFileSync(file, "utf8").includes("SECRET"), false);
  store.delete("me_learn_studio_cloud_connections_v1");
  assert.equal(store.get("me_learn_studio_cloud_connections_v1"), null);
});

test("unknown keys and a missing keychain are refused", () => {
  const store = createSecretStore({ file: tmpFile(), safeStorage: fakeSafeStorage(false) });
  assert.throws(() => store.get("../../etc/passwd"), /unknown secret key/);
  assert.throws(() => store.set("other", "x"), /unknown secret key/);
  assert.throws(() => store.set("me_learn_studio_cloud_connections_v1", "x"), /keychain/);
});
