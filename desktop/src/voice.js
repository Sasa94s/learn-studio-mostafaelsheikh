"use strict";

// The Mac app's way to the local voice engine (frontend/src/lib/voice/engine.ts, docs/Voice-Engine.md).
// The bundled app's pages are app://studio, which the engine's cross-origin list cannot name, so the
// main process makes the call. It only ever talks to the engine's own loopback address, and only to
// the calls below.

const ENGINE_URL = "http://127.0.0.1:8178";
const MAX_AUDIO_BYTES = 200 * 1024 * 1024;

const CALLS = [
  { method: "GET", path: /^\/v1\/models$/ },
  { method: "GET", path: /^\/v1\/audio\/voices\?model=[a-z0-9-]{1,64}$/ },
  { method: "POST", path: /^\/v1\/audio\/speech$/, body: "json" },
  { method: "POST", path: /^\/v1\/audio\/alignments$/, body: "form" },
  { method: "POST", path: /^\/v1\/audio\/transcriptions$/, body: "form" },
  { method: "POST", path: /^\/v1\/tasks\/unload_all_models$/, body: "json" },
];

function buildRequest(request) {
  const { method, path, json, form } = request && typeof request === "object" ? request : {};
  const call = typeof path === "string" && CALLS.find((c) => c.method === method && c.path.test(path));
  if (!call) throw new Error("Refused: not a voice engine call.");
  const init = { method, redirect: "error" };
  if (call.body === "json") {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(json ?? {});
  } else if (call.body === "form") {
    if (!form || !(form.file instanceof ArrayBuffer) || form.file.byteLength > MAX_AUDIO_BYTES) throw new Error("Refused: not a voice recording.");
    const data = new FormData();
    for (const [key, value] of Object.entries(form.fields ?? {})) data.append(key, String(value));
    data.append("file", new Blob([form.file], { type: "audio/wav" }), "narration.wav");
    init.body = data;
  }
  return { url: ENGINE_URL + path, init };
}

/** The engine's answer, or null when it is not running. */
async function voiceRequest(request, send) {
  const { url, init } = buildRequest(request);
  let res;
  try {
    res = await send(url, init);
  } catch {
    return null;
  }
  return { status: res.status, body: await res.arrayBuffer() };
}

module.exports = { ENGINE_URL, buildRequest, voiceRequest };
