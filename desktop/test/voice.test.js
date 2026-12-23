"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { ENGINE_URL, buildRequest, voiceRequest } = require("../src/voice");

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
