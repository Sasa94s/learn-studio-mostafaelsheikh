"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { EventEmitter } = require("node:events");
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { ENGINE_URL, buildRequest, voiceRequest, createEngineStarter } = require("../src/voice");

test("calls only the voice engine's own address and paths", () => {
  assert.strictEqual(buildRequest({ method: "GET", path: "/v1/models" }).url, `${ENGINE_URL}/v1/models`);
  for (const bad of [
    null,
    { method: "GET", path: "/v1/audio/speech" },
    { method: "POST", path: "/v1/ui/browse-directories" },
    { method: "GET", path: "/v1/models/../ui/models-root" },
    { method: "GET", path: "@example.com/v1/models" },
    { method: "GET", path: "/v1/audio/voices?model=narrator&x=1" },
  ]) {
    assert.throws(() => buildRequest(bad), /Refused/);
  }
});

test("sends speech as JSON and a recording as a form", async () => {
  const speech = buildRequest({ method: "POST", path: "/v1/audio/speech", json: { input: "أهلاً" } });
  assert.deepStrictEqual(JSON.parse(speech.init.body), { input: "أهلاً" });
  const align = buildRequest({ method: "POST", path: "/v1/audio/alignments", form: { fields: { text: "أهلاً" }, file: new ArrayBuffer(8) } });
  assert.strictEqual(align.init.body.get("text"), "أهلاً");
  assert.strictEqual(align.init.body.get("file").size, 8);
  const words = buildRequest({ method: "POST", path: "/v1/audio/transcriptions", form: { fields: { model: "listener" }, file: new ArrayBuffer(8) } });
  assert.strictEqual(words.init.body.get("model"), "listener");
  assert.throws(() => buildRequest({ method: "POST", path: "/v1/audio/alignments", form: { fields: {}, file: "x" } }), /Refused/);
});

test("answers null when the engine is not running", async () => {
  const off = async () => {
    throw new Error("ECONNREFUSED");
  };
  assert.strictEqual(await voiceRequest({ method: "GET", path: "/v1/models" }, off), null);
  const on = async () => new Response("{}", { status: 200 });
  assert.strictEqual((await voiceRequest({ method: "GET", path: "/v1/models" }, on)).status, 200);
});

test("starts the installed engine once, waits for it, and stops only its own", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "voice-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let up = false;
  const send = async () => {
    if (!up) throw new Error("ECONNREFUSED");
    return new Response("{}", { status: 200 });
  };
  const started = [];
  const run = (program, args, options) => {
    const child = Object.assign(new EventEmitter(), { killed: false, kill: () => (child.killed = true) });
    started.push({ program, args, options, child });
    return child;
  };
  let waits = 0;
  const wait = async () => {
    if (++waits === 3) up = true;
  };
  const starter = createEngineStarter({ dir, send, run, wait });
  assert.strictEqual(await starter.start(), false, "not installed");
  assert.strictEqual(started.length, 0);

  fs.mkdirSync(path.join(dir, "engine", "bin"), { recursive: true });
  fs.writeFileSync(path.join(dir, "engine", "bin", "audiocpp_server"), "");
  fs.writeFileSync(path.join(dir, "server.json"), "{}");
  assert.deepStrictEqual(await Promise.all([starter.start(), starter.start()]), [true, true]);
  assert.strictEqual(started.length, 1);
  assert.strictEqual(started[0].program, path.join(dir, "engine", "bin", "audiocpp_server"));
  assert.strictEqual(started[0].options.cwd, dir);
  assert.strictEqual(await starter.start(), true);
  assert.strictEqual(started.length, 1);
  starter.stop();
  assert.strictEqual(started[0].child.killed, true);

  // One that ends at once is not waited for.
  up = false;
  const broken = createEngineStarter({ dir, send, run: (...a) => (queueMicrotask(() => started.at(-1).child.emit("exit")), run(...a)), wait: async () => undefined });
  assert.strictEqual(await broken.start(), false);
});

test("start.sh: a second run says the engine is running, and another program on its port is named as that", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "voice-"));
  let answer = '{"data":[{"id":"narrator"}]}';
  const server = http.createServer((_, res) => res.end(answer));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  fs.mkdirSync(path.join(dir, "engine"));
  fs.writeFileSync(path.join(dir, "engine", "audiocpp_server"), "#!/bin/sh\necho started $*\n", { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "server.json"), JSON.stringify({ host: "127.0.0.1", port: server.address().port }, null, 2));
  const start = () =>
    new Promise((done) => {
      execFile(path.join(__dirname, "../../voice-engine/start.sh"), { env: { ...process.env, LEARN_STUDIO_VOICE_DIR: dir, LEARN_STUDIO_NO_TRAINER: "1" } }, (e, out, err) => done({ code: e ? e.code : 0, out, err }));
    });

  const second = await start();
  assert.strictEqual(second.code, 0);
  assert.match(second.out, /already running/);
  answer = "something else";
  const taken = await start();
  assert.strictEqual(taken.code, 1);
  assert.match(taken.err, /Another program/);
  await new Promise((r) => server.close(r));
  assert.match((await start()).out, /started --config server.json/);
});
