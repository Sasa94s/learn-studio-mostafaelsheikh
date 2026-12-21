"use strict";

const fs = require("node:fs");
const path = require("node:path");

/**
 * Small secrets for the page (cloud connections with their tokens and keys), encrypted with
 * Electron safeStorage, which on macOS uses a key kept in the user's keychain. The encrypted
 * values live in one JSON file in the app's user data folder. Only keys the studio uses are
 * accepted.
 */

const KEY = /^me_learn_studio_[a-z0-9_]{1,64}$/;
const MAX_VALUE = 2 * 1024 * 1024;

function createSecretStore({ file, safeStorage }) {
  function readAll() {
    try {
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      return data && typeof data === "object" ? data : {};
    } catch {
      return {};
    }
  }

  function writeAll(data) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
    fs.renameSync(tmp, file);
  }

  function checkKey(key) {
    if (typeof key !== "string" || !KEY.test(key)) throw new Error("Refused: unknown secret key.");
  }

  function ensureAvailable() {
    if (!safeStorage.isEncryptionAvailable()) throw new Error("The keychain is not available, so cloud sign-ins cannot be kept safely.");
  }

  return {
    get(key) {
      checkKey(key);
      const value = readAll()[key];
      if (typeof value !== "string") return null;
      ensureAvailable();
      return safeStorage.decryptString(Buffer.from(value, "base64"));
    },
    set(key, value) {
      checkKey(key);
      if (typeof value !== "string" || value.length > MAX_VALUE) throw new Error("Refused: the value is too large.");
      ensureAvailable();
      const data = readAll();
      data[key] = safeStorage.encryptString(value).toString("base64");
      writeAll(data);
    },
    delete(key) {
      checkKey(key);
      const data = readAll();
      delete data[key];
      writeAll(data);
    },
  };
}

module.exports = { createSecretStore };
