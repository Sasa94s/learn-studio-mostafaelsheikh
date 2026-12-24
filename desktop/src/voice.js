"use strict";

// The Mac app's way to the local voice engine (frontend/src/lib/voice/engine.ts, docs/Voice-Engine.md).
// The bundled app's pages are app://studio, which the engine's cross-origin list cannot name, so the
// main process makes the call. It only ever talks to the engine's own loopback address, and only to
// the calls below.

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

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

// The voice trainer (voice-engine/trainer.mjs, docs/Voice-Creation.md#training) is a second local
// server, with its own address and calls.
const TRAINER_URL = "http://127.0.0.1:8179";
const VOICE = "/v1/voices/[A-Za-z0-9][A-Za-z0-9_-]{0,63}";
const TRAINER_CALLS = [
  { method: "GET", path: /^\/v1\/status$/ },
  { method: "POST", path: /^\/v1\/(stop|voices)$/, body: "json" },
  { method: "POST", path: new RegExp(`^${VOICE}/(train|keep|kind)$`), body: "json" },
  { method: "POST", path: new RegExp(`^${VOICE}/speak\\?epoch=\\d{1,5}&pitch=-?\\d{1,2}(&index=[01](\\.\\d{1,2})?)?(&kind=singing)?$`), body: "wav" },
  { method: "PUT", path: new RegExp(`^${VOICE}/clips/\\d{4}\\.wav$`), body: "wav" },
  { method: "DELETE", path: new RegExp(`^${VOICE}$`) },
];

function buildTrainerRequest(request) {
  const { method, path, json, wav } = request && typeof request === "object" ? request : {};
  const call = typeof path === "string" && TRAINER_CALLS.find((c) => c.method === method && c.path.test(path));
  if (!call) throw new Error("Refused: not a voice trainer call.");
  const init = { method, redirect: "error" };
  if (call.body === "json") {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(json ?? {});
  } else if (call.body === "wav") {
    if (!(wav instanceof ArrayBuffer) || wav.byteLength > MAX_AUDIO_BYTES) throw new Error("Refused: not a voice recording.");
    init.headers = { "Content-Type": "audio/wav" };
    init.body = wav;
  }
  return { url: TRAINER_URL + path, init };
}

/** The server's answer, or null when it is not running. */
async function answer({ url, init }, send) {
  let res;
  try {
    res = await send(url, init);
  } catch {
    return null;
  }
  return { status: res.status, body: await res.arrayBuffer() };
}

const voiceRequest = async (request, send) => answer(buildRequest(request), send);
const trainerRequest = async (request, send) => answer(buildTrainerRequest(request), send);

/** Where voice-engine/setup.sh puts the engine. */
const engineDir = () => process.env.LEARN_STUDIO_VOICE_DIR || path.join(os.homedir(), "Library", "Application Support", "Learn Studio Voice");

/** The engine's program and its folder, or null when setup.sh was not run. The same as voice-engine/start.sh. */
function installedEngine(dir) {
  if (!fs.existsSync(path.join(dir, "server.json"))) return null;
  const engine = path.join(dir, "engine");
  const found = fs.existsSync(engine) && fs.readdirSync(engine, { recursive: true }).find((f) => path.basename(String(f)) === "audiocpp_server");
  return found ? { program: path.join(engine, String(found)), dir } : null;
}

const START_MS = 20_000;

/**
 * Starts the installed engine when it is not running, and stops the one it started. The engine
 * listens on this Mac only and loads its model at the first line, so waiting costs little memory.
 */
function createEngineStarter({ dir = engineDir(), send, run = spawn, wait = (ms) => new Promise((r) => setTimeout(r, ms)), startMs = START_MS }) {
  let child = null;
  let starting = null;
  const answers = async () => (await voiceRequest({ method: "GET", path: "/v1/models" }, send)) !== null;

  async function begin() {
    if (await answers()) return true;
    if (!child) {
      const engine = installedEngine(dir);
      if (!engine) return false;
      const own = run(engine.program, ["--config", "server.json", "--no-ui"], { cwd: engine.dir, stdio: "ignore" });
      child = own;
      const ended = () => {
        if (child === own) child = null;
      };
      own.on("exit", ended);
      own.on("error", ended);
    }
    for (let waited = 0; child && waited < startMs; waited += 250) {
      await wait(250);
      if (await answers()) return true;
    }
    return false;
  }

  return {
    start() {
      starting ??= begin().finally(() => {
        starting = null;
      });
      return starting;
    },
    stop() {
      child?.kill();
      child = null;
    },
  };
}

module.exports = { ENGINE_URL, TRAINER_URL, buildRequest, buildTrainerRequest, createEngineStarter, engineDir, installedEngine, trainerRequest, voiceRequest };
