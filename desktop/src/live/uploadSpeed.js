"use strict";

const { execFile } = require("node:child_process");

/** Reads `networkQuality -c` output: upload speed in bits per second, or null. */
function parseNetworkQuality(text) {
  try {
    const n = Number(JSON.parse(text).ul_throughput);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  } catch {
    return null;
  }
}

/**
 * Measures the Mac's upload speed with the tool that comes with macOS 12 and later. It talks to
 * Apple's servers for about ten seconds and uploads test data only, so it runs only on request.
 */
function measureUpload({ platform = process.platform, run = execFile } = {}) {
  if (platform !== "darwin") return Promise.reject(new Error("The upload test needs macOS 12 or later."));
  return new Promise((resolve, reject) => {
    run("/usr/bin/networkQuality", ["-c", "-s"], { timeout: 60_000 }, (err, stdout) => {
      const speed = parseNetworkQuality(stdout);
      if (speed) resolve(speed);
      else reject(new Error(err ? "The upload test did not finish. Check the internet connection." : "The upload test gave no number."));
    });
  });
}

module.exports = { measureUpload, parseNetworkQuality };
