"use strict";

/** Measures a line of speech before and after the trained voice said it, for real-voice.e2e.js. */

const FRAME = 0.02;

function readWav(bytes) {
  let format = null;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const name = bytes.toString("latin1", at, at + 4);
    const size = bytes.readUInt32LE(at + 4);
    const from = at + 8;
    if (name === "fmt ") format = { kind: bytes.readUInt16LE(from), channels: bytes.readUInt16LE(from + 2), rate: bytes.readUInt32LE(from + 4), bits: bytes.readUInt16LE(from + 14) };
    if (name === "data") {
      const { kind, channels, rate, bits } = format;
      const step = (bits / 8) * channels;
      const read = kind === 3 || (bits === 32 && kind !== 1) ? (i) => bytes.readFloatLE(i) : (i) => bytes.readIntLE(i, bits / 8) / 2 ** (bits - 1);
      const count = Math.floor(Math.min(size, bytes.length - from) / step);
      return { rate, samples: Float32Array.from({ length: count }, (_, i) => read(from + i * step)) };
    }
    at = from + size + (size % 2);
  }
  throw new Error("Not a WAV recording.");
}

const rms = (v) => Math.sqrt(v.reduce((sum, x) => sum + x * x, 0) / (v.length || 1));

/** The loudness of each 20 ms. */
function envelope({ samples, rate }) {
  const n = Math.round(rate * FRAME);
  return Array.from({ length: Math.floor(samples.length / n) }, (_, i) => rms(samples.subarray(i * n, (i + 1) * n)));
}

/** How alike two curves are, from -1 to 1. */
function likeness(a, b) {
  const n = Math.min(a.length, b.length);
  const mean = (v) => v.slice(0, n).reduce((s, x) => s + x, 0) / n;
  const [ma, mb] = [mean(a), mean(b)];
  let [ab, aa, bb] = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    ab += (a[i] - ma) * (b[i] - mb);
    aa += (a[i] - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

/** The middle pitch of the voiced parts, in Hz, or 0. */
function pitchOf({ samples, rate }) {
  const size = Math.round(rate * 0.04);
  const loud = rms(samples) * 0.7;
  const found = [];
  for (let at = 0; at + size * 2 < samples.length; at += size) {
    const frame = samples.subarray(at, at + size * 2);
    if (rms(frame) < loud) continue;
    const alike = (lag) => {
      let [ab, aa, bb] = [0, 0, 0];
      for (let i = 0; i < size; i++) {
        ab += frame[i] * frame[i + lag];
        aa += frame[i] ** 2;
        bb += frame[i + lag] ** 2;
      }
      return ab / Math.sqrt(aa * bb || 1);
    };
    const scores = [];
    for (let lag = Math.floor(rate / 400); lag <= Math.ceil(rate / 65); lag++) scores.push([lag, alike(lag)]);
    const best = Math.max(...scores.map((s) => s[1]));
    if (best < 0.6) continue;
    // Two periods are as alike as one: the first peak that is nearly the best is one period.
    const i = scores.findIndex(([, s], k) => s > best * 0.93 && s >= (scores[k - 1]?.[1] ?? 2) && s >= (scores[k + 1]?.[1] ?? 2));
    if (i >= 0) found.push(rate / scores[i][0]);
  }
  return found.sort((a, b) => a - b)[Math.floor(found.length / 2)] ?? 0;
}

function compare(beforeBytes, afterBytes) {
  const [a, b] = [readWav(beforeBytes), readWav(afterBytes)];
  const [ea, eb] = [envelope(a), envelope(b)];
  // The waveform itself, at the first one's rate: 1 when nothing was done to it.
  const same = Float32Array.from(a.samples, (_, i) => b.samples[Math.round((i * b.rate) / a.rate)] ?? 0);
  return {
    secondsBefore: a.samples.length / a.rate,
    seconds: b.samples.length / b.rate,
    level: rms(b.samples),
    clipped: b.samples.reduce((n, x) => n + (Math.abs(x) >= 0.999 ? 1 : 0), 0) / b.samples.length,
    inStep: likeness(ea, eb),
    changed: 1 - Math.abs(likeness(a.samples, same)),
    pitchBefore: pitchOf(a),
    pitchAfter: pitchOf(b),
  };
}

module.exports = { compare };
