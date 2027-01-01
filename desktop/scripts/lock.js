"use strict";

// A lock for a shell script, held by the script's own process and judged like the one of the tests
// (testRecord.js): it counts while that process runs, however long, and not after it is gone.
//   node lock.js take <lock file> <process number>   exit 0: taken; 3: another live process has it
//   node lock.js free <lock file> <process number>   removes it if that process has it
const fs = require("node:fs");
const path = require("node:path");
const { readLock, tryLock } = require("./testRecord");

const [action, file, number] = process.argv.slice(2);
const pid = Number(number);
if (!["take", "free"].includes(action) || !file || !Number.isInteger(pid) || pid <= 0) {
  console.error("Usage: node lock.js take|free <lock file> <process number>");
  process.exit(2);
}
if (action === "free") {
  if (readLock(file)?.pid === pid) fs.rmSync(file, { force: true });
} else if (!tryLock(path.dirname(file), {}, { name: path.basename(file), pid })) {
  const holder = readLock(file);
  console.log(`process ${holder?.pid ?? "unknown"}, since ${holder?.since ?? "just now"}`);
  process.exit(3);
}
