"use strict";

const fs = require("node:fs");
const path = require("node:path");

/**
 * Which build of the web export the app is showing. scripts/build-web.js writes
 * web/build-info.json ({ commit, builtAt }). When mac-refresh.sh installs a new build while the
 * app is open, the files on disk change but the open window still runs the old one, so the app
 * notices the new build-info.json and offers a restart (it never restarts by itself).
 */
function readBuildInfo(webRoot) {
  try {
    const info = JSON.parse(fs.readFileSync(path.join(webRoot, "build-info.json"), "utf8"));
    if (info && typeof info.commit === "string" && info.commit) {
      return { commit: info.commit, builtAt: typeof info.builtAt === "string" ? info.builtAt : "" };
    }
  } catch {
    // Missing while a rebuild is replacing the bundle, or an older build without the file.
  }
  return null;
}

/** True when `current` is a different, complete build from the one the app started with. */
function isNewBuild(launched, current) {
  if (!current) return false;
  if (!launched) return true;
  return current.commit !== launched.commit || current.builtAt !== launched.builtAt;
}

module.exports = { readBuildInfo, isNewBuild };
