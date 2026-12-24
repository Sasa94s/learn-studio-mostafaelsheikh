"use strict";

// Files that are still being written: a take's sources while it records, and any media file too big
// to pass to the page in one piece (see docs/Recording.md). They live in `Media/Recording/`; a
// finished one moves into the media folder under its SHA-256 name, after the name is checked
// against the bytes on the disk.

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { assertMediaName } = require("./media");

const PART_NAME = /^(?:rec-\d{13}(?:\.(?:screen|camera|mic|system-audio)(?:\.done)?\.part|\.json)|[0-9a-f]{64}\.part)$/;
/** The page asks for at most this much at a time. */
const MAX_PIECE = 32 * 1024 * 1024;

function assertPartName(name) {
  if (typeof name !== "string" || !PART_NAME.test(name)) throw new Error("Refused: not a recording file name.");
  return name;
}

async function readPiece(file, from, to) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from || to - from > MAX_PIECE) throw new Error("Refused: not a piece of a file.");
  const handle = await fs.promises.open(file, "r");
  try {
    const bytes = Buffer.alloc(to - from);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, from);
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytesRead);
  } finally {
    await handle.close();
  }
}

function createPartsFolder(mediaDir) {
  const dir = path.join(mediaDir, "Recording");
  const part = (name) => path.join(dir, assertPartName(name));
  /** Open files by name, and the last write of each: writes to one file never overlap. */
  const open = new Map();
  const last = new Map();

  function inOrder(name, work) {
    const run = (last.get(name) || Promise.resolve()).catch(() => undefined).then(work);
    last.set(name, run);
    return run;
  }

  async function close(name) {
    const handle = open.get(name);
    open.delete(name);
    if (handle) await handle.close();
  }

  return {
    dir,
    write(name, position, data) {
      const file = part(name);
      if (position !== null && (!Number.isInteger(position) || position < 0)) throw new Error("Refused: not a place in a file.");
      const bytes = Buffer.from(data);
      return inOrder(name, async () => {
        let handle = open.get(name);
        if (!handle) {
          await fs.promises.mkdir(dir, { recursive: true });
          handle = await fs.promises.open(file, fs.constants.O_RDWR | fs.constants.O_CREAT);
          open.set(name, handle);
        }
        const at = position === null ? (await handle.stat()).size : position;
        for (let done = 0; done < bytes.length; ) done += (await handle.write(bytes, done, bytes.length - done, at + done)).bytesWritten;
        await handle.datasync();
      });
    },
    put(name, text) {
      const file = part(name);
      return inOrder(name, async () => {
        await fs.promises.mkdir(dir, { recursive: true });
        await fs.promises.writeFile(`${file}.tmp`, String(text));
        await fs.promises.rename(`${file}.tmp`, file);
      });
    },
    read(name, from, to) {
      const file = part(name);
      return inOrder(name, () => readPiece(file, from, to));
    },
    remove(name) {
      const file = part(name);
      return inOrder(name, async () => {
        await close(name);
        await fs.promises.rm(file, { force: true });
      });
    },
    async list() {
      const names = await fs.promises.readdir(dir).catch(() => []);
      return Promise.all(names.filter((n) => PART_NAME.test(n)).map(async (name) => ({ name, bytes: (await fs.promises.stat(path.join(dir, name))).size })));
    },
    keep(name, mediaName) {
      const file = part(name);
      const target = path.join(mediaDir, assertMediaName(mediaName));
      return inOrder(name, async () => {
        await close(name);
        const hash = crypto.createHash("sha256");
        for await (const piece of fs.createReadStream(file, { highWaterMark: 4 * 1024 * 1024 })) hash.update(piece);
        if (mediaName.endsWith(".meta.json") || hash.digest("hex") !== mediaName.slice(0, 64)) throw new Error("Refused: the file does not match its SHA-256 name.");
        await fs.promises.rename(file, target);
      });
    },
    async mediaSize(mediaName) {
      const s = await fs.promises.stat(path.join(mediaDir, assertMediaName(mediaName))).catch(() => null);
      return s ? s.size : null;
    },
    readMedia: (mediaName, from, to) => readPiece(path.join(mediaDir, assertMediaName(mediaName)), from, to),
    async free() {
      const s = await fs.promises.statfs(fs.existsSync(mediaDir) ? mediaDir : path.dirname(mediaDir)).catch(() => null);
      return s ? s.bavail * s.bsize : null;
    },
  };
}

module.exports = { PART_NAME, createPartsFolder };
