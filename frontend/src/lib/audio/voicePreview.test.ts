import { describe, expect, it } from "vitest";
import {
  MAX_PREVIEW_SECONDS,
  PREVIEW_DATA_URL,
  PREVIEW_SAMPLE_RATE,
  base64ToBytes,
  bytesToBase64,
  decodeWav,
  encodeWav,
  pitchShift,
  prepareSample,
  resample,
  timeStretch,
} from "./voicePreview";

const SR = PREVIEW_SAMPLE_RATE;
const sine = (hz: number, sec: number, sr = SR) => Float32Array.from({ length: Math.round(sr * sec) }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / sr));

/** Frequency from upward zero crossings in the middle of the signal. */
function freq(x: Float32Array, sr = SR): number {
  const a = Math.floor(x.length * 0.2);
  const b = Math.floor(x.length * 0.8);
  let n = 0;
  for (let i = a + 1; i < b; i++) if (x[i - 1] < 0 && x[i] >= 0) n++;
  return n / ((b - a) / sr);
}

describe("voice preview audio", () => {
  it("time stretch keeps the pitch and changes the length", () => {
    const out = timeStretch(sine(220, 1), 1.5);
    expect(out.length).toBe(Math.round(SR * 1.5));
    expect(freq(out)).toBeGreaterThan(210);
    expect(freq(out)).toBeLessThan(230);
  });

  it("pitch shift changes the pitch and keeps the length", () => {
    const x = sine(220, 1);
    const up = pitchShift(x, 12);
    expect(up.length).toBe(x.length);
    expect(freq(up)).toBeGreaterThan(420);
    expect(freq(up)).toBeLessThan(460);
    const three = freq(pitchShift(x, 3));
    expect(three).toBeGreaterThan(250);
    expect(three).toBeLessThan(272);
    expect(pitchShift(x, 0)).toEqual(x);
  });

  it("resamples to the stored rate, mixes to mono, trims and normalizes", () => {
    const l = sine(220, 12, 44100);
    const s = prepareSample([l, l], 44100);
    expect(s.length).toBe(SR * MAX_PREVIEW_SECONDS);
    expect(Math.max(...s.subarray(0, 5000))).toBeCloseTo(0.9, 1);
    expect(resample(new Float32Array([0, 1, 2, 3]), 2)).toEqual(new Float32Array([0, 2]));
  });

  it("round-trips a 16-bit mono WAV through base64 within the stored size", () => {
    const x = sine(330, MAX_PREVIEW_SECONDS);
    const wav = encodeWav(x, SR);
    const url = `data:audio/wav;base64,${bytesToBase64(wav)}`;
    expect(PREVIEW_DATA_URL.test(url)).toBe(true);
    expect(url.length).toBeLessThan(700_000);
    const back = decodeWav(base64ToBytes(url.split(",")[1]));
    expect(back.sampleRate).toBe(SR);
    expect(back.samples.length).toBe(x.length);
    expect(Math.abs(back.samples[1000] - x[1000])).toBeLessThan(1e-3);
    expect(() => decodeWav(new Uint8Array(44))).toThrow();
  });
});
