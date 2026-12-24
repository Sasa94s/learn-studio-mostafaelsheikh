import { describe, expect, it } from "vitest";
import type { AvatarTrackData } from "@/types/cinema";
import { analyzeAudio, levelAt, smoothLevelAt } from "./audioAnalysis";
import { BLINK_MS, avatarStateAt, blinkAt, blinkTime, channelsWithMood, gazeAt, moodsAt } from "./avatar";
import { mouthAt, visemesFromWords } from "./lips";

const data = (over: Partial<AvatarTrackData> = {}): AvatarTrackData => ({
  avatarId: "presenter", audioClipId: "a", audioClipIds: ["a"], lipSyncMode: "viseme", visemes: [], expressions: [], blinkSeed: 42, idleMotionIntensity: 0.6, frame: "none", groundShadow: false, ...over,
});
const quiet = () => 0;

describe("mouth", () => {
  const points = visemesFromWords([{ text: "مبلغ", startMs: 0, endMs: 500 }, { text: "request", startMs: 900, endMs: 1500 }]);
  it("makes shapes from Arabic and English words, and rests between them", () => {
    expect(points[0].shape).toBe("MBP");
    expect(points.some((p) => p.shape === "rest" && p.timeMs >= 480 && p.timeMs < 900)).toBe(true);
    expect(points[points.length - 1].shape).toBe("rest");
    points.slice(1).forEach((p, i) => expect(p.timeMs).toBeGreaterThanOrEqual(points[i].timeMs));
  });
  it("turns one shape into the next in 40 to 80 ms", () => {
    const two = [{ timeMs: 0, shape: "A" as const, weight: 1 }, { timeMs: 500, shape: "U" as const, weight: 1 }];
    const mixed = Array.from({ length: 1000 }, (_, t) => t).filter((t) => mouthAt(two, t).length === 2 && t > 100);
    expect(mixed.length).toBeGreaterThanOrEqual(38);
    expect(mixed.length).toBeLessThanOrEqual(80);
    for (const t of mixed) expect(mouthAt(two, t).reduce((s, m) => s + m.weight, 0)).toBeCloseTo(1);
  });
  it("never jumps", () => {
    let last = avatarStateAt("c", data({ visemes: points }), 0, quiet).channels["face.jawOpen"] ?? 0;
    for (let t = 1; t < 1600; t++) {
      const now = avatarStateAt("c", data({ visemes: points }), t, quiet).channels["face.jawOpen"] ?? 0;
      expect(Math.abs(now - last)).toBeLessThan(0.06);
      last = now;
    }
  });
  it("opens with the loudness when there are no words, and shuts in silence", () => {
    const jaw = (level: number) => avatarStateAt("c", data({ lipSyncMode: "amplitude" }), 700, () => level).channels["face.jawOpen"] ?? 0;
    expect(jaw(0)).toBe(0);
    expect(jaw(0.9)).toBeGreaterThan(jaw(0.4));
    expect(jaw(0.4)).toBeGreaterThan(0.05);
  });
});

describe("small life", () => {
  it("blinks every 2.5 to 5.5 seconds for 120 ms, by its seed", () => {
    for (let n = 0; n < 200; n++) {
      const gap = blinkTime(7, n + 1) - blinkTime(7, n);
      expect(gap).toBeGreaterThanOrEqual(2500);
      expect(gap).toBeLessThanOrEqual(5500);
    }
    const at = blinkTime(7, 3);
    expect(blinkAt(7, at + 50)).toBe(1);
    expect(blinkAt(7, at - 1)).toBe(0);
    expect(blinkAt(7, at + BLINK_MS + 1)).toBe(0);
    expect(blinkTime(7, 3)).not.toBe(blinkTime(8, 3));
  });
  it("breathes and moves its eyes when asked to, and is still at 0", () => {
    const still = avatarStateAt("c", data({ idleMotionIntensity: 0 }), 1000, quiet).channels;
    expect(Object.keys(still).filter((k) => !k.startsWith("face.eyeBlink") && !k.startsWith("arm."))).toEqual([]);
    // The arms hang by the body, and do not move.
    const arms = (t: number) => Object.entries(avatarStateAt("c", data({ idleMotionIntensity: 0 }), t, () => 1).channels).filter(([k]) => k.startsWith("arm."));
    expect(arms(1000)).toHaveLength(12);
    expect(arms(4000)).toEqual(arms(1000));
    expect(avatarStateAt("c", data(), 1000, quiet).channels["body.lean"]).not.toBe(0);
    for (let t = 0; t < 60_000; t += 10) expect(Math.abs(gazeAt(3, t).x)).toBeLessThanOrEqual(1);
  });
});

describe("hands", () => {
  it("travel from one place to another, and never seem to skip frames, while the voice comes and goes", () => {
    // Syllables of uneven strength five times a second, with a pause every few seconds.
    const voice = Float32Array.from({ length: 16000 * 20 }, (_, i) => {
      const t = i / 16000;
      const loud = t % 4 > 3.4 ? 0 : Math.abs(Math.sin(2 * Math.PI * 2.5 * t)) * (0.6 + 0.4 * Math.abs(Math.sin(t * 2.3)));
      return Math.sin(2 * Math.PI * 180 * t) * loud * 0.5;
    });
    const analysis = analyzeAudio([voice], 16000);
    const level = (t: number, windowMs: number) => smoothLevelAt(analysis, "rms", t, windowMs);
    const degrees = (name: string) => Array.from({ length: 600 }, (_, i) => ((avatarStateAt("c", data({ lipSyncMode: "amplitude" }), (i * 1000) / 30, level).channels[name] ?? 0) * 180) / Math.PI);
    for (const name of ["arm.L.foreDown", "arm.R.foreDown"]) {
      const at = degrees(name);
      const steps = at.slice(1).map((v, i) => Math.abs(v - at[i]));
      expect(Math.max(...at) - Math.min(...at)).toBeGreaterThan(10);
      expect(Math.max(...steps)).toBeLessThan(1.6);
      // It also gathers speed and slows down little by little, so it neither shakes nor stops dead.
      const changes = steps.slice(1).map((v, i) => Math.abs(v - steps[i]));
      expect(Math.max(...changes)).toBeLessThan(0.6);
    }
  });
});

describe("moods", () => {
  const spans = [{ startMs: 0, endMs: 3000, mood: "happy" as const, intensity: 1 }, { startMs: 3000, endMs: 6000, mood: "surprised" as const, intensity: 0.5 }];
  it("eases one mood into the next", () => {
    expect(moodsAt(spans, 1500)).toEqual([{ mood: "happy", weight: 1 }]);
    const mid = moodsAt(spans, 3000);
    expect(mid).toHaveLength(2);
    expect(mid[0].weight).toBeCloseTo(0.5);
    expect(moodsAt(spans, 4500)).toEqual([{ mood: "surprised", weight: 0.5 }]);
  });
  it("adds the mood to the face by its weight, and leaves the state as it was", () => {
    const channels = { "face.jawOpen": 0.2 };
    const smile = (weight: number) => channelsWithMood({ channels, moods: [{ mood: "happy", weight }] })["face.mouthSmileLeft"] ?? 0;
    expect(smile(1)).toBeGreaterThan(smile(0.4));
    expect(smile(0.4)).toBeGreaterThan(0);
    expect(channels).toEqual({ "face.jawOpen": 0.2 });
    expect(channelsWithMood({ channels, moods: [] })).toBe(channels);
  });
});

describe("loudness", () => {
  const rate = 16_000;
  const tone = (hz: number, sec = 1) => Float32Array.from({ length: rate * sec }, (_, i) => (i < (rate * sec) / 2 ? 0 : 0.5 * Math.sin((2 * Math.PI * hz * i) / rate)));
  it("follows the level, and silence stays at 0", () => {
    const a = analyzeAudio([tone(440)], rate);
    expect(levelAt(a, "rms", 200)).toBe(0);
    expect(levelAt(a, "rms", 800)).toBeCloseTo(1, 1);
    expect(levelAt(a, "rms", 5000)).toBe(0);
    expect(smoothLevelAt(a, "rms", 500, 200)).toBeGreaterThan(0.2);
    expect(analyzeAudio([new Float32Array(rate)], rate).rms.every((v) => v === 0)).toBe(true);
    expect(analyzeAudio([], rate).rms).toEqual([]);
  });
});
