"use strict";

// The Mac app's local media folder: recordings and other large files stay on this Mac (see
// docs/Recording.md). The page names files `<sha256>.<ext>` (frontend/src/lib/media/localStore.ts);
// anything else is refused, so a page can never reach outside the folder.

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const MEDIA_NAME = /^[0-9a-f]{64}\.(?:[a-z0-9]{2,5}|meta\.json)$/;

function assertMediaName(name) {
  if (typeof name !== "string" || !MEDIA_NAME.test(name)) throw new Error("Refused: not a media file name.");
  return name;
}

function toBuffer(data) {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  if (ArrayBuffer.isView(data)) return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  throw new Error("Refused: media data must be bytes.");
}

function createMediaFolder(dir) {
  const file = (name) => path.join(dir, assertMediaName(name));
  return {
    dir,
    async write(name, data) {
      const target = file(name);
      const bytes = toBuffer(data);
      // A media file must be what its name says; sidecars are only checked for size.
      if (!name.endsWith(".meta.json")) {
        const sha = crypto.createHash("sha256").update(bytes).digest("hex");
        if (sha !== name.slice(0, 64)) throw new Error("Refused: the file does not match its SHA-256 name.");
      } else if (bytes.length > 64 * 1024) {
        throw new Error("Refused: media record too large.");
      }
      await fs.promises.mkdir(dir, { recursive: true });
      const tmp = `${target}.${process.pid}.tmp`;
      await fs.promises.writeFile(tmp, bytes);
      await fs.promises.rename(tmp, target);
    },
    async read(name) {
      try {
        const buf = await fs.promises.readFile(file(name));
        return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      } catch (err) {
        if (err && err.code === "ENOENT") return null;
        throw err;
      }
    },
    async remove(name) {
      await fs.promises.rm(file(name), { force: true });
    },
    async list() {
      try {
        return (await fs.promises.readdir(dir)).filter((n) => MEDIA_NAME.test(n));
      } catch (err) {
        if (err && err.code === "ENOENT") return [];
        throw err;
      }
    },
  };
}

module.exports = { MEDIA_NAME, assertMediaName, createMediaFolder };
