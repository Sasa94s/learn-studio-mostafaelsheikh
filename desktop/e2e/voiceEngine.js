"use strict";

/**
 * A stand-in for the voice engine (docs/Voice-Engine.md), for the end-to-end tests. It is off until
 * the app starts it, and says each line as a tone of its own, so a test can tell from what is heard
 * which line is playing.
 */

const { ENGINE_URL, TRAINER_URL } = require("../src/voice");

const RATE = 24_000;
const WORD_MS = [260, 340, 420];

/** The tone a line is said with, from 300 to 1500 Hz. */
function toneOf(text) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return 300 + (h % 25) * 50;
}

const wordsOf = (text) => text.split(/\s+/).filter(Boolean);
const wordMs = (i) => WORD_MS[i % WORD_MS.length];

function toneWav(text) {
  const samples = Math.round((wordsOf(text).reduce((ms, _, i) => ms + wordMs(i), 0) / 1000) * RATE);
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples * 2, 40);
  const hz = toneOf(text);
  for (let i = 0; i < samples; i++) wav.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / RATE) * 12_000), 44 + i * 2);
  return wav;
}

function createVoice() {
  /**
   * `installed`: whether the app can start it, as LEARN_STUDIO_E2E_NO_ENGINE says.
   * `training`: the voice trainer is running and busy; otherwise there is no trainer.
   * `slow`: it is given lines and does not finish them yet.
   */
  const state = { on: false, training: false, slow: false, installed: process.env.LEARN_STUDIO_E2E_NO_ENGINE !== "1", spoken: [] };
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
      const { origin, pathname } = new URL(url);
      if (origin === TRAINER_URL && state.training) return json({ ready: true, voices: [], run: { state: "running" } });
      if (origin !== ENGINE_URL || !state.on) throw new Error("ECONNREFUSED");
      if (pathname === "/v1/models") return json({ data: [{ id: "narrator" }, { id: "aligner" }] });
      if (pathname === "/v1/audio/voices") return json({ voices: ["Ahmed", "Karim"] });
      if (pathname === "/v1/audio/speech") {
        const { input } = JSON.parse(init.body);
        while (state.slow) await new Promise((r) => setTimeout(r, 50));
        state.spoken.push(input);
        return new Response(toneWav(input), { status: 200 });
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

module.exports = { createVoice, toneOf };
