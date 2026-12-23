#!/usr/bin/env node
// Trains the owner's voice with the Applio that is already on this Mac, and speaks with the result
// (docs/Voice-Creation.md#training). A small server on 127.0.0.1:8179 that the voice wizard calls;
// voice-engine/start.sh starts it. It runs Applio's own scripts, downloads nothing and sends
// nothing anywhere.
//
// Voices are folders in Applio's logs folder, so Applio shows them too. Only folders with this
// server's own mark file are changed or deleted. The owner's other models are listed by name, and
// their folders are never written to.
//
// A voice is for speaking or for singing, and is only used for the kind it is asked for: a voice
// trained on songs sings its words. What the owner says about the other models is kept in KINDS, outside their folders.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { pathToFileURL } from "node:url";

export const TRAINER_PORT = 8179;
const PAGE_ORIGIN = "http://localhost:3100";
const MARK = "learn-studio.json";
const KINDS = "learn-studio-voice-kinds.json";
const SAMPLE_RATE = 40000;
const MAX_CLIP_BYTES = 8 * 1024 * 1024;
const MAX_LINE_BYTES = 200 * 1024 * 1024;
const MB = 1024 * 1024;
/** Features, one resumable state and a copy of the voice every few rounds; a 36-minute voice took 2.7 GB. */
export const NEED_MB = 4500;
/** Training stops here instead of filling the disk. */
export const FLOOR_MB = 1500;
/** The speaking process gives its memory back after this long without a line. */
const IDLE_MS = 120_000;

/** Where Applio's desktop app keeps its code, its data and its Python. */
export function applioPaths(env = process.env) {
  const data = env.LEARN_STUDIO_APPLIO_DATA || path.join(os.homedir(), "Library/Application Support/Applio/data");
  return {
    data,
    code: env.LEARN_STUDIO_APPLIO_CODE || "/Applications/Applio.app/Contents/Resources/app/backend/applio",
    python: env.LEARN_STUDIO_APPLIO_PYTHON || path.join(data, ".venv/bin/python"),
    logs: path.join(data, "logs"),
  };
}

class Refused extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const whole = (v, min, max, name) => {
  if (!Number.isInteger(v) || v < min || v > max) throw new Refused(`${name} must be a whole number from ${min} to ${max}.`);
  return v;
};
const between = (v, min, max, fallback) => {
  const n = v === null || v === "" ? NaN : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export function createTrainer({ paths = applioPaths(), freeMb, idleMs = IDLE_MS } = {}) {
  const free = freeMb ?? (() => {
    const s = fs.statfsSync(paths.data);
    return Math.floor((s.bavail * s.bsize) / MB);
  });
  const model = (...p) => path.join(paths.data, "rvc", "models", ...p);
  const pretrained = { g: model("pretraineds", "hifi-gan", "f0G40k.pth"), d: model("pretraineds", "hifi-gan", "f0D40k.pth") };
  const script = (...p) => path.join(paths.code, "rvc", ...p);
  const env = {
    ...process.env,
    APPLIO_ROOT: paths.data,
    APPLIO_CODE_ROOT: paths.code,
    APPLIO_BACKEND_ROOT: paths.code,
    APPLIO_LOGS_DIR: paths.logs,
    PYTHONPATH: paths.code,
    PYTHONUNBUFFERED: "1",
    PYTHONIOENCODING: "utf-8",
    // Compiled files written into Applio's app would break its signature.
    PYTHONDONTWRITEBYTECODE: "1",
    PYTORCH_ENABLE_MPS_FALLBACK: "1",
    // As Applio's own app does on a Mac: its libraries clash with more threads.
    ...(process.platform === "darwin" ? { OMP_NUM_THREADS: "1" } : {}),
    TORCH_FORCE_WEIGHTS_ONLY_LOAD: "1",
  };

  /** Why training cannot run here, or null. */
  function problem() {
    if (!fs.existsSync(paths.python) || !fs.existsSync(script("train", "train.py"))) return "Applio is not installed on this computer.";
    const missing = [pretrained.g, pretrained.d, model("embedders", "contentvec", "pytorch_model.bin"), model("predictors", "rmvpe.pt")].filter((f) => !fs.existsSync(f));
    return missing.length ? `Applio is missing ${missing.map((f) => path.basename(f)).join(", ")}. Open Applio once to let it get them.` : null;
  }

  // ---- voices on disk

  function folder(id) {
    if (typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id)) throw new Refused("Not a voice name.");
    return path.join(paths.logs, id);
  }
  function readMark(id) {
    try {
      return JSON.parse(fs.readFileSync(path.join(folder(id), MARK), "utf8"));
    } catch {
      return null;
    }
  }
  function own(id) {
    const dir = folder(id);
    const mark = readMark(id);
    if (!mark) throw new Refused("This voice is not on this computer.", 404);
    return { dir, mark };
  }
  const writeMark = (dir, mark) => {
    const file = path.join(dir, MARK);
    fs.writeFileSync(`${file}.new`, JSON.stringify(mark, null, 2));
    fs.renameSync(`${file}.new`, file);
  };
  /** The copies of the voice saved along the way, oldest first: [{ epoch, file }]. */
  function copies(id) {
    return fs
      .readdirSync(folder(id))
      .flatMap((file) => {
        const m = file.startsWith(`${id}_`) && /^_(\d+)e_\d+s\.pth$/.exec(file.slice(id.length));
        return m ? [{ epoch: Number(m[1]), file }] : [];
      })
      .sort((a, b) => a.epoch - b.epoch);
  }
  const stateFiles = (dir) => fs.readdirSync(dir).filter((f) => /^[GD]_\d+\.pth$/.test(f));
  function voices() {
    if (!fs.existsSync(paths.logs)) return [];
    return fs.readdirSync(paths.logs, { withFileTypes: true }).flatMap((d) => {
      if (!d.isDirectory() || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(d.name)) return [];
      const mark = readMark(d.name);
      if (!mark) return [];
      const { label, setId, fingerprint, minutes, medianHz, createdAt, prepared = false } = mark;
      return [{ id: d.name, label, kind: kindOf(d.name, mark), setId, fingerprint, minutes, medianHz, createdAt, prepared, epochs: copies(d.name).map((c) => c.epoch), canContinue: stateFiles(path.join(paths.logs, d.name)).length === 2 }];
    });
  }

  const kindsFile = path.join(paths.data, KINDS);
  /** What the owner said about models this server did not make: { name: kind }. */
  function kinds() {
    let text;
    try {
      text = fs.readFileSync(kindsFile, "utf8");
    } catch {
      return {};
    }
    try {
      return JSON.parse(text) ?? {};
    } catch {
      // Unreadable means unknown, and an unknown voice does not speak.
      return {};
    }
  }
  /** "speaking", "singing", or null when the owner has not said. Voices from before kinds are speech. */
  function kindOf(id, mark = readMark(id)) {
    const kind = mark ? (mark.kind ?? "speaking") : Object.hasOwn(kinds(), id) ? kinds()[id] : null;
    return kind === "speaking" || kind === "singing" ? kind : null;
  }
  /** Finished voices in Applio that this server did not make. */
  function others() {
    if (!fs.existsSync(paths.logs)) return [];
    return fs.readdirSync(paths.logs, { withFileTypes: true }).flatMap((d) => {
      if (!d.isDirectory() || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(d.name) || readMark(d.name)) return [];
      const epochs = copies(d.name).map((c) => c.epoch);
      return epochs.length ? [{ id: d.name, kind: kindOf(d.name, null), epochs }] : [];
    });
  }
  function setKind(id, { kind, ownVoice } = {}) {
    if (kind !== "speaking" && kind !== "singing") throw new Refused("A voice is for speaking or for singing.");
    const mark = readMark(id);
    if (mark) {
      writeMark(folder(id), { ...mark, kind });
      return {};
    }
    if (!others().some((o) => o.id === id)) throw new Refused("This voice is not on this computer.", 404);
    // A kind lets lessons use the voice, and nothing here says whose voice Applio learned.
    if (ownVoice !== true) throw new Refused("Only your own voice can be used in lessons.");
    fs.writeFileSync(`${kindsFile}.new`, JSON.stringify({ ...kinds(), [id]: kind }, null, 2));
    fs.renameSync(`${kindsFile}.new`, kindsFile);
    return {};
  }

  function createVoice({ id, label, setId, fingerprint, minutes, medianHz, ownVoice, kind = "speaking" } = {}) {
    if (kind !== "speaking" && kind !== "singing") throw new Refused("A voice is for speaking or for singing.");
    if (ownVoice !== true) throw new Refused("Only your own voice can be trained.");
    const dir = folder(id);
    if (typeof label !== "string" || !label.trim() || typeof setId !== "string" || typeof fingerprint !== "string") throw new Refused("The voice needs a name and its recordings.");
    if (fs.existsSync(dir)) {
      const mark = readMark(id);
      // An upload that was cut short starts again; anything else keeps its folder.
      if (!mark || mark.fingerprint !== fingerprint) throw new Refused("Applio already has a voice with this name.", 409);
      return { id };
    }
    fs.mkdirSync(path.join(dir, "dataset"), { recursive: true });
    writeMark(dir, { label: label.trim().slice(0, 40), setId, fingerprint, minutes: Number(minutes) || 0, medianHz: Number(medianHz) || null, ownVoice: true, kind, createdAt: new Date().toISOString() });
    return { id };
  }

  function addClip(id, name, wav) {
    const { dir } = own(id);
    if (run?.state === "running" && run.voice === id) throw new Refused("This voice is being trained.", 409);
    if (!/^\d{4}\.wav$/.test(name)) throw new Refused("Not a clip name.");
    if (wav.length < 44 || wav.toString("latin1", 0, 4) !== "RIFF" || wav.toString("latin1", 8, 12) !== "WAVE") throw new Refused("Not a WAV recording.");
    fs.mkdirSync(path.join(dir, "dataset"), { recursive: true });
    fs.writeFileSync(path.join(dir, "dataset", name), wav);
    return { sha256: crypto.createHash("sha256").update(wav).digest("hex") };
  }

  function removeVoice(id) {
    const { dir } = own(id);
    if (run?.state === "running" && run.voice === id) throw new Refused("Stop the training first.", 409);
    closeSpeaker();
    fs.rmSync(dir, { recursive: true });
    if (run?.voice === id) run = null;
    return {};
  }

  /** Keeps one copy and what it needs to speak; everything training needs goes, which frees most of the space. */
  function keepOnly(id, epoch) {
    const { dir } = own(id);
    if (run?.state === "running" && run.voice === id) throw new Refused("Stop the training first.", 409);
    const all = copies(id);
    const kept = all.find((c) => c.epoch === epoch);
    if (!kept) throw new Refused("That version is not on this computer.", 404);
    for (const f of [...all.filter((c) => c !== kept).map((c) => c.file), ...stateFiles(dir)]) fs.rmSync(path.join(dir, f));
    for (const f of ["dataset", "sliced_audios", "extracted", "f0", "f0_voiced", "eval"]) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
    return {};
  }

  // ---- training

  /** The current or last training: what the wizard shows. */
  let run = null;
  let child = null;
  let stopping = null;

  /** Runs one of Applio's scripts to its end. `onLine` sees what it prints. */
  function step(args, onLine) {
    return new Promise((resolve, reject) => {
      // Its own process group: Applio starts more processes, and stopping has to reach them all.
      const p = spawn(paths.python, args, { cwd: paths.data, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
      child = p;
      const last = [];
      for (const stream of [p.stdout, p.stderr])
        readline.createInterface({ input: stream }).on("line", (line) => {
          if (line.trim() && last.push(line.trim()) > 30) last.shift();
          onLine?.(line);
        });
      p.on("error", reject);
      p.on("close", (code, signal) => {
        child = null;
        if (stopping) reject(new Error(stopping));
        else if (signal) reject(new Error("Applio was closed before it finished, most likely because memory ran out."));
        else if (code) {
          console.error(last.join("\n"));
          // The last line that reads like an error says more than a progress bar.
          reject(new Error(`Applio stopped: ${(last.findLast((l) => /error|not found|memory/i.test(l)) ?? last.at(-1) ?? `code ${code}`).slice(0, 300)}`));
        } else resolve();
      });
    });
  }
  function killChild() {
    if (!child) return;
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      /* it ended by itself */
    }
  }
  /** Stops at once, or right after the copy being written: half a file could not be continued. */
  function stop(why = "Stopped.") {
    if (run?.state !== "running" || stopping) return {};
    if (run.saving && Date.now() - run.saving < 120_000) {
      run.stopAfterSave = why;
      return {};
    }
    stopping = why;
    killChild();
    return {};
  }

  function train(id, { epochs, saveEvery = 10, batch = 4 } = {}) {
    const { dir, mark } = own(id);
    const why = problem();
    if (why) throw new Refused(why, 409);
    if (run?.state === "running") throw new Refused("Another training is running.", 409);
    whole(epochs, 1, 1000, "Rounds");
    whole(saveEvery, 1, 100, "Saving");
    whole(batch, 1, 16, "Batch");
    const reached = copies(id).at(-1)?.epoch ?? 0;
    const continues = stateFiles(dir).length === 2;
    if (reached && !continues) throw new Refused("What training needs was deleted, so this voice cannot be trained further.", 409);
    if (reached >= epochs) throw new Refused(`This voice already has ${reached} rounds.`);
    const room = free();
    const need = continues ? FLOOR_MB + 1000 : NEED_MB;
    if (room < need) throw new Refused(`Not enough free disk space: ${room} MB free, ${need} MB needed.`, 409);
    if (!mark.prepared && !fs.existsSync(path.join(dir, "dataset"))) throw new Refused("The recordings are missing.");
    stopping = null;
    run = { voice: id, state: "running", stage: mark.prepared ? "learning" : "preparing", epoch: reached, epochs, secondsPerEpoch: null, startedAt: new Date().toISOString(), message: null, saving: null };
    const now = run;
    // A Mac that falls asleep stops learning.
    const awake = process.platform === "darwin" ? spawn("caffeinate", ["-i", "-w", String(process.pid)], { stdio: "ignore" }).on("error", () => undefined) : null;
    const guard = setInterval(() => {
      if (free() < FLOOR_MB) stop("Stopped because the disk is nearly full. Free some space, then continue.");
    }, 20_000);
    void work(id, dir, mark, now, { epochs, saveEvery, batch, continues })
      .then(
        () => Object.assign(now, { state: "done", stage: null, message: null }),
        (err) => Object.assign(now, { state: stopping ? "stopped" : "failed", stage: null, message: err.message })
      )
      .finally(() => {
        clearInterval(guard);
        awake?.kill();
      });
    return {};
  }

  async function work(id, dir, mark, now, { epochs, saveEvery, batch, continues }) {
    if (!mark.prepared) {
      for (const f of ["sliced_audios", "extracted", "f0", "f0_voiced"]) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
      // Applio's own defaults: 3-second pieces, and rumble under the voice removed.
      await step([script("train", "preprocess", "preprocess.py"), dir, path.join(dir, "dataset"), SAMPLE_RATE, 4, "Automatic", "True", "3.0", "0.3", "none"].map(String));
      now.stage = "listening";
      await step([script("train", "extract", "extract.py"), dir, "rmvpe", 4, "0", SAMPLE_RATE, "contentvec", "None", 2].map(String));
      await step([script("train", "process", "extract_index.py"), dir, "Auto"]);
      mark.prepared = true;
      writeMark(dir, mark);
      // The studio still has the recordings; Applio's own copies are enough from here.
      fs.rmSync(path.join(dir, "dataset"), { recursive: true, force: true });
      now.stage = "learning";
    }
    let at = Date.now();
    const saved = () => {
      now.saving = null;
      if (now.stopAfterSave) stop(now.stopAfterSave);
    };
    const args = [script("train", "train.py"), id, saveEvery, epochs, pretrained.g, pretrained.d, "0", batch, SAMPLE_RATE, "True", "True", "False", "False", "HiFi-GAN", "False"].map(String);
    let restarted = false;
    await step(args, (line) => {
      // Applio starts over without a word when it cannot read its state.
      if (continues && line.startsWith("Loaded pretrained")) {
        restarted = true;
        killChild();
      }
      const m = /\| epoch=(\d+) \| step=/.exec(line);
      if (m) {
        const spent = (Date.now() - at) / 1000;
        at = Date.now();
        // The first round also loads everything, so it says little about the rest.
        if (now.epoch !== 0 && now.timed) now.secondsPerEpoch = now.secondsPerEpoch ? now.secondsPerEpoch * 0.7 + spent * 0.3 : spent;
        now.timed = true;
        now.epoch = Number(m[1]);
        if (now.epoch % saveEvery === 0) now.saving = Date.now();
      } else if (now.saving && line.startsWith("Saved model") && /[\\/]D_\d+\.pth/.test(line)) {
        // The voice itself is written right after, and is small.
        setTimeout(saved, 3000);
      }
    }).catch((err) => {
      throw restarted ? new Error("The saved training could not be read, so it was not continued. The versions already saved still work.") : err;
    });
    if (copies(id).at(-1)?.epoch !== epochs) throw new Error("Applio ended without a finished voice.");
  }

  // ---- speaking with a trained voice

  let speaker = null;
  let idle = null;
  let queue = Promise.resolve();
  function closeSpeaker() {
    clearTimeout(idle);
    speaker?.process.kill();
    speaker = null;
  }
  function openSpeaker() {
    if (speaker) return speaker;
    const p = spawn(paths.python, [script("infer", "worker.py")], { cwd: paths.data, env, stdio: ["pipe", "pipe", "pipe"] });
    const me = { process: p, waiting: null, log: [] };
    const end = (err) => {
      if (speaker === me) speaker = null;
      me.waiting?.reject(err);
      me.waiting = null;
    };
    const note = (line) => me.log.push(line) > 20 && me.log.shift();
    p.on("error", end);
    p.stdin.on("error", () => undefined);
    p.on("close", () => end(new Error(`Applio could not speak: ${me.log.at(-1)?.slice(0, 300) ?? "it closed"}`)));
    readline.createInterface({ input: p.stderr }).on("line", note);
    readline.createInterface({ input: p.stdout }).on("line", (line) => {
      let m;
      try {
        m = JSON.parse(line);
      } catch {
        return note(line);
      }
      if (m?.type === "log") note(String(m.message));
      else if (m?.type === "done" && me.waiting) me.waiting.resolve();
      else if (m?.type === "error" && me.waiting) me.waiting.reject(new Error(`Applio could not speak: ${String(m.error).slice(0, 300)}`));
      else return;
      if (m.type !== "log") me.waiting = null;
    });
    speaker = me;
    return me;
  }

  /** The same words, pace and tone as the WAV, in the trained voice. One line at a time. */
  function speak(id, { kind = "speaking", epoch, pitch, index, protect }, wav) {
    const dir = folder(id);
    if (!fs.existsSync(dir)) throw new Refused("This voice is not on this computer.", 404);
    if (kindOf(id) !== kind) throw new Refused(kind === "singing" ? "This is not a singing voice." : "This is not a speaking voice.", 409);
    const copy = copies(id).find((c) => c.epoch === epoch);
    if (!copy) throw new Refused("That version of the voice is not on this computer.", 404);
    if (wav.length < 44 || wav.toString("latin1", 0, 4) !== "RIFF") throw new Refused("Not a WAV recording.");
    const next = queue.then(async () => {
      clearTimeout(idle);
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-voice-"));
      try {
        const input = path.join(tmp, "in.wav");
        const output = path.join(tmp, "out.wav");
        fs.writeFileSync(input, wav);
        const s = openSpeaker();
        const indexPath = path.join(dir, `${id}.index`);
        await new Promise((resolve, reject) => {
          s.waiting = { resolve, reject };
          s.process.stdin.write(
            JSON.stringify({
              command: "infer",
              id: path.basename(tmp),
              inputPath: input,
              outputPath: output,
              params: { pthPath: path.join(dir, copy.file), indexPath: fs.existsSync(indexPath) ? indexPath : "", pitch, indexRate: index, protect, f0Method: "rmvpe", embedderModel: "contentvec", exportFormat: "WAV" },
            }) + "\n"
          );
        });
        if (!fs.existsSync(output)) throw new Error(`Applio could not speak: ${s.log.at(-1)?.slice(0, 300) ?? "no sound came back"}`);
        return fs.readFileSync(output);
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
        idle = setTimeout(closeSpeaker, idleMs);
        idle.unref();
      }
    });
    queue = next.catch(() => undefined);
    return next;
  }

  function status() {
    const why = problem();
    const { saving: _s, timed: _t, stopAfterSave, ...shown } = run ?? {};
    return { ready: !why, problem: why, freeMb: fs.existsSync(paths.data) ? free() : null, needMb: NEED_MB, run: run ? { ...shown, stopping: !!stopAfterSave } : null, voices: voices(), others: others() };
  }

  function close() {
    if (run?.state === "running") stopping = "The trainer was closed. Continue from the last saved version.";
    killChild();
    closeSpeaker();
  }

  return { status, createVoice, addClip, train, stop, keepOnly, removeVoice, setKind, speak, close };
}

// ---- the server

async function readBody(req, max) {
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) throw new Refused("Too large.", 413);
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}
async function readJson(req) {
  try {
    return JSON.parse((await readBody(req, 64 * 1024)).toString("utf8"));
  } catch (err) {
    throw err instanceof Refused ? err : new Refused("Not a JSON request.");
  }
}

export function serve(trainer, { port = TRAINER_PORT, origin = PAGE_ORIGIN } = {}) {
  const server = http.createServer(async (req, res) => {
    const from = req.headers.origin;
    const send = (code, body, type = "application/json") => {
      res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", Vary: "Origin", ...(from === origin ? { "Access-Control-Allow-Origin": origin } : {}) });
      res.end(type === "application/json" ? JSON.stringify(body) : body);
    };
    try {
      // Any page in the browser can reach this address. Only the studio may use it, and a name that
      // someone points at 127.0.0.1 does not count as this computer.
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? "") || (from !== undefined && from !== origin)) return send(403, { error: "Refused: only Learn Studio on this computer." });
      if (req.method === "OPTIONS") {
        res.writeHead(204, { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" });
        return res.end();
      }
      const url = new URL(req.url, "http://127.0.0.1");
      const at = `${req.method} ${url.pathname}`;
      if (at === "GET /v1/status") return send(200, trainer.status());
      if (at === "POST /v1/stop") return send(200, trainer.stop());
      if (at === "POST /v1/voices") return send(200, trainer.createVoice(await readJson(req)));
      const [, id, rest = ""] = /^\/v1\/voices\/([^/]+)(\/.*)?$/.exec(url.pathname) ?? [];
      if (id) {
        if (req.method === "DELETE" && !rest) return send(200, trainer.removeVoice(id));
        if (req.method === "PUT" && rest.startsWith("/clips/")) return send(200, trainer.addClip(id, rest.slice(7), await readBody(req, MAX_CLIP_BYTES)));
        if (req.method === "POST" && rest === "/train") return send(200, trainer.train(id, await readJson(req)));
        if (req.method === "POST" && rest === "/keep") return send(200, trainer.keepOnly(id, (await readJson(req)).epoch));
        if (req.method === "POST" && rest === "/kind") return send(200, trainer.setKind(id, await readJson(req)));
        if (req.method === "POST" && rest === "/speak") {
          const q = url.searchParams;
          const how = { kind: q.get("kind") ?? "speaking", epoch: Number(q.get("epoch")), pitch: Math.round(between(q.get("pitch"), -24, 24, 0)), index: between(q.get("index"), 0, 1, 0.4), protect: between(q.get("protect"), 0, 0.5, 0.33) };
          return send(200, await trainer.speak(id, how, await readBody(req, MAX_LINE_BYTES)), "audio/wav");
        }
      }
      send(404, { error: "Not a trainer call." });
    } catch (err) {
      if (!(err instanceof Refused)) console.error(err);
      send(err instanceof Refused ? err.status : 500, { error: err.message });
    }
  });
  return new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", () => resolve(server)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const trainer = createTrainer();
  // Closing the window it was started from must not end hours of training.
  process.on("SIGHUP", () => undefined);
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => {
      trainer.close();
      process.exit(0);
    });
  serve(trainer).then(
    () => console.log(`The voice trainer is on http://127.0.0.1:${TRAINER_PORT}. ${trainer.status().problem ?? "Applio is ready."}`),
    (err) => {
      console.error(err.code === "EADDRINUSE" ? "The voice trainer is already running." : err.message);
      process.exit(err.code === "EADDRINUSE" ? 0 : 1);
    }
  );
}
