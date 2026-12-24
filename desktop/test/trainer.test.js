"use strict";

// The voice trainer (voice-engine/trainer.mjs) with a stand-in for Applio's Python: a script that
// writes the files Applio would write. The real one is tried by hand (docs/Voice-Creation.md).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { TRAINER_URL, buildTrainerRequest, trainerRequest } = require("../src/voice");

const APPLIO = `#!${process.execPath}
const fs = require("fs"), path = require("path");
const [script, ...a] = process.argv.slice(2);
const logs = process.env.APPLIO_LOGS_DIR;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  switch (path.basename(script)) {
    case "preprocess.py": fs.mkdirSync(a[0] + "/sliced_audios"); fs.writeFileSync(a[0] + "/seen", fs.readdirSync(a[1]).join()); break;
    case "extract.py": if (fs.existsSync(logs + "/fail")) { console.error("Error: out of memory"); process.exit(1); } break;
    case "extract_index.py": fs.writeFileSync(a[0] + "/" + path.basename(a[0]) + ".index", ""); break;
    case "train.py": {
      const dir = path.join(logs, a[0]), every = +a[1], total = +a[2], state = dir + "/G_2333333.pth";
      let e = fs.existsSync(state) && fs.readFileSync(state, "utf8") !== "bad" ? +fs.readFileSync(state, "utf8") : 0;
      if (!e) console.log("Loaded pretrained (G) 'x'");
      while (++e <= total) {
        await wait(15);
        console.log(a[0] + " | epoch=" + e + " | step=" + e * 7 + " | time=1");
        if (e % every === 0 || e === total) {
          fs.writeFileSync(state, String(e)); fs.writeFileSync(dir + "/D_2333333.pth", "x");
          fs.writeFileSync(dir + "/" + a[0] + "_" + e + "e_" + e * 7 + "s.pth", "voice");
        }
      }
      break;
    }
    case "worker.py":
      require("readline").createInterface({ input: process.stdin }).on("line", (l) => {
        const r = JSON.parse(l);
        if (r.params.pitch === 7) return console.log(JSON.stringify({ type: "error", id: r.id, error: "broken" }));
        fs.writeFileSync(r.outputPath, Buffer.concat([fs.readFileSync(r.inputPath), Buffer.from(path.basename(r.params.pthPath))]));
        console.log(JSON.stringify({ type: "done", id: r.id, success: true }));
      });
  }
})();
`;
const WAV = Buffer.concat([Buffer.from("RIFF0000WAVE"), Buffer.alloc(40)]);

async function setUp(t, options = {}) {
  const { createTrainer, serve } = await import("../../voice-engine/trainer.mjs");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "trainer-test-"));
  const paths = { data: path.join(root, "data"), code: path.join(root, "code"), python: path.join(root, "python"), logs: path.join(root, "data/logs") };
  const put = (file, text = "") => (fs.mkdirSync(path.dirname(file), { recursive: true }), fs.writeFileSync(file, text));
  put(paths.python, APPLIO);
  fs.chmodSync(paths.python, 0o755);
  put(path.join(paths.code, "rvc/train/train.py"));
  for (const f of ["pretraineds/hifi-gan/f0G40k.pth", "pretraineds/hifi-gan/f0D40k.pth", "embedders/contentvec/pytorch_model.bin", "predictors/rmvpe.pt"]) put(path.join(paths.data, "rvc/models", f));
  put(path.join(paths.logs, "MostafaV1/MostafaV1_200e_9s.pth"), "his");
  const trainer = createTrainer({ paths, freeMb: () => 9000, ...options });
  t.after(() => {
    trainer.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const make = (id = "Me-1") => {
    trainer.createVoice({ id, label: "Me", setId: "set:1", fingerprint: "f", minutes: 30, ownVoice: true });
    trainer.addClip(id, "0001.wav", WAV);
    return id;
  };
  const ended = async () => {
    for (let i = 0; i < 500; i++) {
      if (trainer.status().run.state !== "running") return trainer.status().run;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("still running");
  };
  return { trainer, paths, make, ended, serve };
}

test("trains a voice, keeps versions along the way, continues it, and speaks with any of them", async (t) => {
  const { trainer, paths, make, ended } = await setUp(t);
  const id = make();
  trainer.train(id, { epochs: 5, saveEvery: 2 });
  assert.throws(() => trainer.train(id, { epochs: 5 }), /Another training/);
  assert.throws(() => trainer.removeVoice(id), /Stop the training/);
  assert.strictEqual((await ended()).state, "done");
  let voice = trainer.status().voices[0];
  assert.deepStrictEqual(voice.epochs, [2, 4, 5]);
  assert.strictEqual(fs.readFileSync(path.join(paths.logs, id, "seen"), "utf8"), "0001.wav");
  assert.ok(!fs.existsSync(path.join(paths.logs, id, "dataset")), "the copy of the recordings is gone");

  assert.throws(() => trainer.train(id, { epochs: 5 }), /already has 5/);
  trainer.train(id, { epochs: 8, saveEvery: 2 });
  assert.strictEqual((await ended()).state, "done");
  assert.deepStrictEqual(trainer.status().voices[0].epochs, [2, 4, 5, 6, 8]);

  const how = { epoch: 4, pitch: 0, index: 0.4, protect: 0.33 };
  const [one, two] = await Promise.all([trainer.speak(id, how, WAV), trainer.speak(id, { ...how, epoch: 8 }, WAV)]);
  assert.match(one.toString(), /Me-1_4e_28s\.pth$/);
  assert.match(two.toString(), /Me-1_8e_56s\.pth$/);
  await assert.rejects(trainer.speak(id, { ...how, pitch: 7 }, WAV), /broken/);
  assert.match((await trainer.speak(id, how, WAV)).toString(), /4e/);
  assert.throws(() => trainer.speak(id, { ...how, epoch: 3 }, WAV), /not on this computer/);

  trainer.keepOnly(id, 4);
  voice = trainer.status().voices[0];
  assert.deepStrictEqual([voice.epochs, voice.canContinue], [[4], false]);
  assert.throws(() => trainer.train(id, { epochs: 20 }), /cannot be trained further/);
  trainer.removeVoice(id);
  assert.deepStrictEqual(trainer.status().voices, []);
});

test("stops, says why it failed, and never starts over in silence", async (t) => {
  const { trainer, paths, make, ended } = await setUp(t);
  const id = make();
  trainer.train(id, { epochs: 900, saveEvery: 100 });
  while (trainer.status().run.epoch < 3) await new Promise((r) => setTimeout(r, 10));
  trainer.stop();
  assert.deepStrictEqual([(await ended()).state, trainer.status().run.message], ["stopped", "Stopped."]);

  const other = make("Me-2");
  fs.writeFileSync(path.join(paths.logs, "fail"), "");
  trainer.train(other, { epochs: 2, saveEvery: 1 });
  assert.match((await ended()).message, /out of memory/);
  assert.strictEqual(trainer.status().run.state, "failed");
  fs.rmSync(path.join(paths.logs, "fail"));
  trainer.train(other, { epochs: 2, saveEvery: 1 });
  assert.strictEqual((await ended()).state, "done", "a failed preparation is cleared and done again");
});

test("does not lose good versions when the saved state cannot be read", async (t) => {
  const { trainer, paths, make, ended } = await setUp(t);
  const id = make();
  trainer.train(id, { epochs: 2, saveEvery: 2 });
  await ended();
  fs.writeFileSync(path.join(paths.logs, id, "G_2333333.pth"), "bad");
  trainer.train(id, { epochs: 50, saveEvery: 2 });
  assert.match((await ended()).message, /could not be read/);
  assert.deepStrictEqual(trainer.status().voices[0].epochs, [2]);
});

test("uses a voice only for its own kind, and sorts Applio's other voices without touching them", async (t) => {
  const { trainer, paths, make, ended } = await setUp(t);
  const id = make();
  trainer.train(id, { epochs: 2, saveEvery: 2 });
  await ended();
  const how = { epoch: 2, pitch: 0, index: 0.4, protect: 0.33 };
  assert.strictEqual(trainer.status().voices[0].kind, "speaking");
  assert.throws(() => trainer.speak(id, { ...how, kind: "singing" }, WAV), /not a singing voice/);
  trainer.setKind(id, { kind: "singing", ownVoice: true });
  assert.strictEqual(trainer.status().voices[0].kind, "singing");
  assert.throws(() => trainer.speak(id, how, WAV), /not a speaking voice/);
  assert.match((await trainer.speak(id, { ...how, kind: "singing" }, WAV)).toString(), /2e/);

  const his = { ...how, epoch: 200 };
  assert.deepStrictEqual(trainer.status().others, [{ id: "MostafaV1", kind: null, epochs: [200] }]);
  for (const kind of ["speaking", "singing"]) assert.throws(() => trainer.speak("MostafaV1", { ...his, kind }, WAV), /not a/);
  assert.throws(() => trainer.setKind("MostafaV1", { kind: "singing" }), /own voice/);
  assert.throws(() => trainer.setKind("MostafaV1", { kind: "other", ownVoice: true }), /speaking or for singing/);
  assert.throws(() => trainer.setKind("nobody", { kind: "singing", ownVoice: true }), /not on this computer/);
  trainer.setKind("MostafaV1", { kind: "singing", ownVoice: true });
  assert.strictEqual(trainer.status().others[0].kind, "singing");
  assert.throws(() => trainer.speak("MostafaV1", his, WAV), /not a speaking voice/);
  assert.match((await trainer.speak("MostafaV1", { ...his, kind: "singing" }, WAV)).toString(), /MostafaV1_200e/);
  assert.deepStrictEqual(fs.readdirSync(path.join(paths.logs, "MostafaV1")), ["MostafaV1_200e_9s.pth"]);
});

test("needs free space, the owner's word, and leaves Applio's other voices alone", async (t) => {
  const { trainer, paths, make } = await setUp(t, { freeMb: () => 3000 });
  assert.throws(() => trainer.train(make(), { epochs: 10 }), /3000 MB free, 4500 MB needed/);
  assert.throws(() => trainer.createVoice({ id: "X", label: "X", setId: "s", fingerprint: "f" }), /own voice/);
  assert.deepStrictEqual(trainer.status().voices.map((v) => v.id), ["Me-1"]);
  assert.throws(() => trainer.removeVoice("MostafaV1"), /not on this computer/);
  assert.throws(() => trainer.createVoice({ id: "MostafaV1", label: "X", setId: "s", fingerprint: "f", ownVoice: true }), /already has/);
  for (const bad of ["..", "a/b", "", ".hidden"]) assert.throws(() => trainer.removeVoice(bad), /Not a voice name/);
  assert.throws(() => trainer.addClip("Me-1", "../x.wav", WAV), /Not a clip name/);
  assert.strictEqual(fs.readFileSync(path.join(paths.logs, "MostafaV1/MostafaV1_200e_9s.pth"), "utf8"), "his");
});

test("answers only the studio's page and this computer's own name", async (t) => {
  const { trainer, serve } = await setUp(t);
  const server = await serve(trainer, { port: 0 });
  t.after(() => server.close());
  const { port } = server.address();
  const ask = (headers, method = "GET") =>
    new Promise((resolve, reject) => {
      http.request({ host: "127.0.0.1", port, path: "/v1/status", method, headers }, (res) => resolve(res.resume())).on("error", reject).end();
    });
  assert.strictEqual((await ask({})).statusCode, 200);
  const page = await ask({ Origin: "http://localhost:3100" });
  assert.deepStrictEqual([page.statusCode, page.headers["access-control-allow-origin"]], [200, "http://localhost:3100"]);
  assert.strictEqual((await ask({ Origin: "https://example.com" })).statusCode, 403);
  assert.strictEqual((await ask({ Origin: "https://example.com" }, "OPTIONS")).statusCode, 403);
  assert.strictEqual((await ask({ Host: "evil.example" })).statusCode, 403);
});

test("the Mac app reaches only the trainer's own calls", async () => {
  assert.strictEqual(buildTrainerRequest({ method: "GET", path: "/v1/status" }).url, `${TRAINER_URL}/v1/status`);
  assert.strictEqual(buildTrainerRequest({ method: "PUT", path: "/v1/voices/Me-1/clips/0001.wav", wav: new ArrayBuffer(8) }).init.body.byteLength, 8);
  assert.ok(buildTrainerRequest({ method: "POST", path: "/v1/voices/Me-1/speak?epoch=200&pitch=-12", wav: new ArrayBuffer(8) }));
  assert.ok(buildTrainerRequest({ method: "POST", path: "/v1/voices/Me-1/speak?epoch=200&pitch=0&index=0.4", wav: new ArrayBuffer(8) }));
  assert.ok(buildTrainerRequest({ method: "POST", path: "/v1/voices/Me-1/speak?epoch=200&pitch=0&kind=singing", wav: new ArrayBuffer(8) }));
  assert.ok(buildTrainerRequest({ method: "POST", path: "/v1/voices/Me-1/kind", json: { kind: "singing" } }));
  for (const bad of [null, { method: "GET", path: "/v1/stop" }, { method: "DELETE", path: "/v1/voices/../x" }, { method: "PUT", path: "/v1/voices/Me/clips/0001.wav" }, { method: "GET", path: "@example.com/v1/status" }])
    assert.throws(() => buildTrainerRequest(bad), /Refused/);
  assert.strictEqual(await trainerRequest({ method: "GET", path: "/v1/status" }, () => Promise.reject(new Error("off"))), null);
});
