"use strict";

/**
 * A stand-in for the voice engine (docs/Voice-Engine.md), for the end-to-end tests. It is off until
 * the app starts it, and says each line as a tone of its own, so a test can tell from what is heard
 * which line is playing. A recording to imitate changes the tone, and so does the trained voice, which
 * says a finished line again a little higher, between the tones the engine uses.
 */

const { ENGINE_URL, TRAINER_URL } = require("../src/voice");

/** The voice Mostafa chose for the narrator (DEFAULT_VOICE in frontend/src/lib/voice/engine.ts). */
const DEFAULT_VOICE = "VoiceTut-Mostafa";

const RATE = 24_000;
const WORD_MS = [260, 340, 420];

/** What the trained voice adds to a line's tone. */
const TRAINED_HZ = 25;

/** The tone a line is said with, from 300 to 1500 Hz. `like`: the words of the recording it imitates. */
function toneOf(text, like = "") {
  let h = 0;
  for (const c of text + like) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return 300 + (h % 25) * 50;
}

const wordsOf = (text) => text.split(/\s+/).filter(Boolean);
const wordMs = (i) => WORD_MS[i % WORD_MS.length];

/** How long a line is. */
const secondsOf = (text) => wordsOf(text).reduce((ms, _, i) => ms + wordMs(i), 0) / 1000;

const speechWav = (text, like) => toneWav(toneOf(text, like), Math.round(secondsOf(text) * RATE));

function toneWav(hz, samples, rate = RATE) {
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) wav.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * 12_000), 44 + i * 2);
  return wav;
}

/** The same line, as long as it was, in the trained voice. */
function trainedWav(bytes) {
  const wav = Buffer.from(bytes);
  const samples = (wav.length - 44) / 2;
  const rate = wav.readUInt32LE(24);
  let rises = 0;
  for (let i = 1; i < samples; i++) if (wav.readInt16LE(42 + i * 2) < 0 && wav.readInt16LE(44 + i * 2) >= 0) rises++;
  return toneWav(Math.round((rises * rate) / samples / 50) * 50 + TRAINED_HZ, samples, rate);
}

/** The owner's trained voices, as the trainer lists them. */
const trained = (id, label, kind) => ({ id, label, kind, setId: "set_test", fingerprint: "0", minutes: 30, medianHz: null, epochs: kind === "speaking" ? [150, 200] : [200], canContinue: false, prepared: true });
const TRAINED = [trained("Test-1234-v1", "Test voice", "speaking"), trained("Song-1234-v1", "Test singer", "singing")];

function createVoice() {
  /**
   * `installed`: whether the app can start it, as LEARN_STUDIO_E2E_NO_ENGINE says.
   * `training`: the voice trainer is running and busy. `trained`: it runs and has two trained voices.
   * With neither there is no trainer.
   * `spoken`: the lines the engine said, and `voices` the voice each was asked in ("recording" for one to imitate).
   * `converted`: the round of each line that the trained voice said.
   * `asked`: how many lines it was given, finished or not.
   * `slow`: it is given lines and does not finish them yet.
   */
  const state = { on: false, training: false, trained: false, slow: false, asked: 0, installed: process.env.LEARN_STUDIO_E2E_NO_ENGINE !== "1", spoken: [], voices: [], converted: [] };
  const json = (body) => new Response(JSON.stringify(body), { status: 200 });
  return {
    state,
    async start() {
      state.on = state.installed;
      return state.on;
    },
    stop() {
      state.on = false;
    },
    async fetch(url, init) {
      const { origin, pathname, searchParams } = new URL(url);
      if (origin === TRAINER_URL && state.training) return json({ ready: true, voices: [], run: { state: "running" } });
      if (origin === TRAINER_URL && state.trained) {
        if (pathname === "/v1/status") return json({ ready: true, problem: null, freeMb: 9000, needMb: 0, voices: TRAINED, run: null });
        // Like the real one, it refuses a voice of the other kind.
        const voice = TRAINED.find((v) => pathname === `/v1/voices/${v.id}/speak`);
        if (voice && voice.kind !== (searchParams.get("kind") ?? "speaking")) return new Response(JSON.stringify({ error: "wrong kind" }), { status: 409 });
        if (voice) state.converted.push(Number(searchParams.get("epoch")));
        if (voice) return new Response(trainedWav(init.body), { status: 200 });
      }
      if (origin !== ENGINE_URL || !state.on) throw new Error("ECONNREFUSED");
      if (pathname === "/v1/models") return json({ data: [{ id: "narrator" }, { id: "aligner" }] });
      if (pathname === "/v1/audio/voices") return json({ voices: ["Ahmed", "Karim", DEFAULT_VOICE] });
      if (pathname === "/v1/audio/speech") {
        const { input, voice, reference_text: like } = JSON.parse(init.body);
        state.asked++;
        while (state.slow) await new Promise((r) => setTimeout(r, 50));
        state.spoken.push(input);
        state.voices.push(like ? "recording" : voice);
        return new Response(speechWav(input, like), { status: 200 });
      }
      if (pathname === "/v1/audio/alignments") {
        let at = 0;
        return json({ words: wordsOf(init.body.get("text")).map((word, i) => ({ word, start: at / 1000, end: (at += wordMs(i)) / 1000 })) });
      }
      if (pathname === "/v1/tasks/unload_all_models") return json({});
      return new Response("{}", { status: 404 });
    },
  };
}

module.exports = { DEFAULT_VOICE, RATE, TRAINED_HZ, createVoice, secondsOf, toneOf, toneWav };
