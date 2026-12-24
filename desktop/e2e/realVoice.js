"use strict";

/**
 * The real voice engine and voice trainer of this computer, for real-voice.e2e.js. The app's calls
 * go through unchanged and are written down. Nothing that changes a trained voice gets through, and
 * the sound stays in the test's own folder, which is deleted after it.
 */

const fs = require("node:fs");
const path = require("node:path");
const { TRAINER_URL, voiceRequest } = require("../src/voice");

function createRealVoice() {
  const folder = path.join(process.env.LEARN_STUDIO_E2E_DATA, "said");
  fs.mkdirSync(folder, { recursive: true });
  /**
   * `spoken`: the lines the engine said. `converted`: what the trained voice said again, with the
   * request, how long it took and the files of the line before and after. `refused`: calls that were not let through.
   */
  const state = { spoken: [], converted: [], refused: [] };

  async function send(url, init) {
    const { origin, pathname, search } = new URL(url);
    const speak = /^\/v1\/voices\/[^/]+\/speak$/.test(pathname);
    if (origin === TRAINER_URL && !speak && init.method !== "GET") {
      state.refused.push(`${init.method} ${pathname}`);
      return new Response(JSON.stringify({ error: "Refused in a test." }), { status: 403 });
    }
    const from = Date.now();
    const res = await fetch(url, init);
    if (origin !== TRAINER_URL && pathname === "/v1/audio/speech" && res.ok) state.spoken.push(JSON.parse(init.body).input);
    if (origin === TRAINER_URL && speak && res.ok) {
      const name = path.join(folder, String(state.converted.length + 1));
      const line = { request: pathname + search, ms: 0, before: `${name}-before.wav`, after: `${name}-after.wav` };
      state.converted.push(line);
      fs.writeFileSync(line.before, Buffer.from(init.body));
      fs.writeFileSync(line.after, Buffer.from(await res.clone().arrayBuffer()));
      line.ms = Date.now() - from;
    }
    return res;
  }

  return {
    state,
    fetch: send,
    // The test starts the engine itself before the app, and stops it only if it did.
    start: async () => (await voiceRequest({ method: "GET", path: "/v1/models" }, send)) !== null,
    stop() {},
  };
}

module.exports = { createRealVoice };
