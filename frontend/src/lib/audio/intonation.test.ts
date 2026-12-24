import { describe, expect, it } from "vitest";
import { pitchTrack, withRange } from "./intonation";

const RATE = 24_000;
/** A voice-like sound whose pitch swings 3 semitones around 120 Hz, with a quiet part in the middle. */
function voice(): Float32Array {
  const out = new Float32Array(RATE * 2);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    phase += (2 * Math.PI * 120 * Math.pow(2, (3 * Math.sin(2 * Math.PI * 1.5 * t)) / 12)) / RATE;
    if (t > 0.9 && t < 1.1) continue;
    for (let h = 1; h <= 12; h++) out[i] += (Math.cos(phase * h) / h) * 0.12;
  }
  return out;
}
const swing = (x: Float32Array) => {
  const hz = Array.from(pitchTrack(x, RATE)).filter(Boolean).sort((a, b) => a - b);
  return { middle: hz[hz.length >> 1], width: 12 * Math.log2(hz[Math.floor(hz.length * 0.95)] / hz[Math.floor(hz.length * 0.05)]) };
};

describe("the melody of a line", () => {
  const x = voice();
  it("goes wider around the same middle, with the same length and quiet", () => {
    const y = withRange(x, RATE, 1.5);
    const [a, b] = [swing(x), swing(y)];
    expect(a.width).toBeGreaterThan(5);
    expect(b.width / a.width).toBeGreaterThan(1.35);
    expect(b.width / a.width).toBeLessThan(1.65);
    expect(Math.abs(12 * Math.log2(b.middle / a.middle))).toBeLessThan(0.7);
    expect(y.length).toBe(x.length);
    expect(Math.max(...Array.from(y.subarray(RATE * 0.95, RATE * 1.05)).map(Math.abs))).toBeLessThan(0.01);
    expect(Math.max(...Array.from(y).map(Math.abs))).toBeLessThan(1);
  });
  it("leaves a line alone at 1, and one with no voice in it", () => {
    expect(withRange(x, RATE, 1)).toEqual(x);
    expect(withRange(new Float32Array(500), RATE, 1.5)).toEqual(new Float32Array(500));
    expect(withRange(new Float32Array(0), RATE, 1.5).length).toBe(0);
  });
});
