"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFile, spawn } = require("node:child_process");
const { promisify } = require("node:util");

/**
 * Free self-update, with no Apple Developer account. Squirrel.Mac (electron-updater) needs a paid
 * Developer ID signature, so the app reads a small JSON feed instead:
 *   { "version": "0.2.0", "url": "https://…/Learn-Studio-0.2.0-mac.zip", "sha256": "<64 hex>", "notes": "…" }
 * It downloads the zip over HTTPS, checks the SHA-256, unpacks it with ditto and swaps the app
 * bundle after it quits. With no feed URL configured the updater is off (Mostafa's own Mac is
 * kept current by desktop/scripts/mac-refresh.sh after every merge to main).
 */

function parseVersion(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v).trim());
  return m ? m.slice(1).map(Number) : null;
}

function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) throw new Error(`Not a version: ${pa ? b : a}`);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

function parseFeed(json) {
  if (!json || typeof json !== "object") throw new Error("Update feed is not an object.");
  const { version, url, sha256, notes } = json;
  if (!parseVersion(version)) throw new Error("Update feed has no valid version.");
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("Update feed has no valid url.");
  }
  if (parsed.protocol !== "https:") throw new Error("Update downloads must use https.");
  if (!/^[0-9a-f]{64}$/i.test(String(sha256 || ""))) throw new Error("Update feed has no valid sha256.");
  return { version: String(version).replace(/^v/, ""), url: parsed.toString(), sha256: sha256.toLowerCase(), notes: notes ? String(notes) : "" };
}

/** Resolves with the feed entry when it is newer than currentVersion, otherwise null. */
async function checkForUpdate({ feedUrl, currentVersion, fetchImpl = fetch }) {
  if (!feedUrl) return null;
  const response = await fetchImpl(feedUrl, { headers: { accept: "application/json" }, cache: "no-store" });
  if (!response.ok) throw new Error(`Update feed answered ${response.status}.`);
  const feed = parseFeed(await response.json());
  return compareVersions(feed.version, currentVersion) > 0 ? feed : null;
}

function sha256Hex(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

/** The .app bundle that contains the running executable (…/Learn Studio.app/Contents/MacOS/x). */
function appBundleFor(execPath) {
  const bundle = path.resolve(execPath, "..", "..", "..");
  return bundle.endsWith(".app") ? bundle : null;
}

/**
 * Downloads and stages the update, then starts a detached helper that waits for this process to
 * exit, replaces the bundle and reopens it. The caller quits the app right after this resolves.
 */
async function stageUpdate({ feed, execPath, pid, fetchImpl = fetch }) {
  if (process.platform !== "darwin") throw new Error("Self-update runs on macOS only.");
  const bundle = appBundleFor(execPath);
  if (!bundle) throw new Error("The app is not running from a .app bundle.");
  fs.accessSync(path.dirname(bundle), fs.constants.W_OK);

  const response = await fetchImpl(feed.url);
  if (!response.ok) throw new Error(`Update download answered ${response.status}.`);
  const zip = Buffer.from(await response.arrayBuffer());
  if (sha256Hex(zip) !== feed.sha256) throw new Error("The update download does not match its checksum.");

  const work = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-update-"));
  const zipPath = path.join(work, "update.zip");
  fs.writeFileSync(zipPath, zip);
  const unpacked = path.join(work, "unpacked");
  await promisify(execFile)("/usr/bin/ditto", ["-x", "-k", zipPath, unpacked]);
  const newApp = fs.readdirSync(unpacked).find((name) => name.endsWith(".app"));
  if (!newApp) throw new Error("The update zip has no .app inside.");

  const script = path.join(work, "swap.sh");
  fs.writeFileSync(
    script,
    [
      "#!/bin/sh",
      'while kill -0 "$1" 2>/dev/null; do sleep 0.5; done',
      'rm -rf "$2.old" && mv "$2" "$2.old" && /usr/bin/ditto "$3" "$2" && rm -rf "$2.old"',
      '[ -d "$2" ] || mv "$2.old" "$2"',
      '/usr/bin/xattr -dr com.apple.quarantine "$2" 2>/dev/null',
      '/usr/bin/open "$2"',
      "",
    ].join("\n"),
    { mode: 0o755 }
  );
  spawn("/bin/sh", [script, String(pid), bundle, path.join(unpacked, newApp)], { detached: true, stdio: "ignore" }).unref();
}

module.exports = { compareVersions, parseFeed, checkForUpdate, sha256Hex, appBundleFor, stageUpdate };
