import { describe, expect, it } from "vitest";
import type { AvatarTrackData } from "@/types/cinema";
import { makePerformer } from "@/lib/avatars/performer";
import { avatarStateAt } from "./avatar";
import { TALK_PRESETS, TALK_STYLES, cartoonActing, gestureIndex, posesBySeed, posesFromWords, settledMs, snap } from "./talkStyles";

const word = (startMs: number, endMs: number) => ({ text: "كلمة", startMs, endMs });
const words = Array.from({ length: 12 }, (_, i) => word(i * 300, i * 300 + 280)).concat([word(5000, 5300), word(5900, 6300)]);
const poses = posesFromWords(words);
const data = (over: Partial<AvatarTrackData> = {}): AvatarTrackData => ({
  avatarId: "presenter", audioClipId: "a", audioClipIds: ["a"], lipSyncMode: "viseme", visemes: [{ timeMs: 0, shape: "A", weight: 1 }], talkStyle: "cartoon", poses,
  expressions: [], blinkSeed: 42, idleMotionIntensity: 0.6, frame: "none", groundShadow: false, ...over,
});

describe("cartoon poses", () => {
  it("strikes a pose on a word about every second, and rests in a long pause and at the end", () => {
    expect(poses.filter((p) => !p.rest).every((p) => words.some((w) => w.startMs === p.timeMs))).toBe(true);
    expect(poses.map((p) => p.rest)).toEqual([false, false, false, true, false, false, true]);
    expect(posesFromWords([])).toEqual([]);
  });
  it("leaves time for each move, even around very short words", () => {
    for (const style of TALK_STYLES.filter((x) => x !== "natural"))
      for (const list of [posesFromWords(words, style), posesFromWords(words.slice(0, 1).concat(word(760, 800), word(1500, 1520), word(2600, 2610), word(3270, 3300)), style), posesFromWords([word(0, 100), word(760, 800), word(1500, 1520), word(2600, 2610)], style), posesBySeed(9, 0, 60_000, style)])
        list.slice(1).forEach((p, i) => expect(p.timeMs - list[i].timeMs, style).toBeGreaterThanOrEqual(settledMs(style)));
  });
  it("never makes the same gesture twice in a row, for any seed", () => {
    for (const seed of [0, 1, 42, 0x7fffffff, 0xfedcba98, 0xffffffff]) for (let n = 0; n < 30; n++) {
      expect(gestureIndex(seed, n)).toBeGreaterThanOrEqual(0);
      expect(gestureIndex(seed, n)).not.toBe(gestureIndex(seed, n + 1));
    }
  });
  it("goes back a touch, too far, then settles", () => {
    const path = Array.from({ length: 101 }, (_, i) => snap(i / 100));
    expect(Math.min(...path)).toBeLessThan(-0.05);
    expect(Math.max(...path)).toBeGreaterThan(1.05);
    expect([path[0], path[100]]).toEqual([0, 1]);
  });
  it.each(TALK_STYLES.filter((x) => x !== "natural"))("%s moves without a jump, and is the same after a seek", (style) => {
    const by = posesFromWords(words, style);
    const at = (t: number) => cartoonActing(by, 42, t, 0.6, () => 1, 0.06, style);
    let last = at(-500);
    let worst = 0;
    for (let t = -500; t < 7500; t += 4) {
      const now = at(t);
      for (const [k, v] of Object.entries(now)) worst = Math.max(worst, Math.abs(v - (last[k] ?? 0)));
      last = now;
    }
    expect(worst).toBeLessThan(0.17);
    expect(at(1300)).toEqual(at(1300));
  });
  it("holds a pose between moves, and stands still when asked to", () => {
    const at = (t: number, live = 0.6) => cartoonActing(poses, 42, t, live, () => 1, 0.06);
    expect(Math.abs(at(700)["arm.R.foreDown"] - at(600)["arm.R.foreDown"])).toBeLessThan(0.04);
    expect(at(700, 0)["head.yaw"]).toBeCloseTo(0);
  });
  it("keeps the hands down in silence when there are no words", () => {
    const by = posesBySeed(42, 0, 5000);
    const arm = (loud: number) => cartoonActing(by, 42, by[1].timeMs + 400, 0.6, () => loud, 0.06);
    expect(arm(0)["arm.R.foreDown"]).toBeCloseTo(0.72, 1);
    expect(arm(0.5)).not.toEqual(arm(0));
  });
});

describe("ways of speaking", () => {
  it("gives each preset its own look at one moment", () => {
    const looks = TALK_STYLES.map((talkStyle) => JSON.stringify(avatarStateAt("c", data({ talkStyle, poses: posesFromWords(words, talkStyle) }), 1500, () => 0.5).channels));
    expect(new Set(looks).size).toBe(TALK_STYLES.length);
    expect(new Set(TALK_STYLES.map((s) => TALK_PRESETS[s].label)).size).toBe(TALK_STYLES.length);
  });
  it("builds a slow burn up to a burst that is quicker than its other moves", () => {
    const by = [0, 2000, 4000, 6000].map((timeMs) => ({ timeMs, rest: false }));
    const out = (t: number) => cartoonActing(by, 7, t, 0.6, () => 1, 0.06, "slow-burn")["arm.R.foreOut"];
    const done = (from: number) => (out(from + 150) - out(from - 500)) / (out(from + 1200) - out(from - 500));
    expect(out(3200) - out(1500)).toBeGreaterThan(0.7);
    expect(done(2000)).toBeGreaterThan(0.9);
    expect(done(4000)).toBeLessThan(0.85);
  });
  it("swaps the mouth of a cut-out cartoon with no blend, by the words and by the voice", () => {
    const visemes = [{ timeMs: 0, shape: "A" as const, weight: 1 }, { timeMs: 400, shape: "MBP" as const, weight: 1 }, { timeMs: 800, shape: "O" as const, weight: 0.6 }];
    for (let t = 0; t < 1200; t += 7) expect(avatarStateAt("c", data({ talkStyle: "cutout", visemes }), t, () => 0.5).mouth).toMatchObject([{ weight: 1 }]);
    const heard = (loud: number) => avatarStateAt("c", data({ talkStyle: "cutout", lipSyncMode: "amplitude" }), 500, () => loud).mouth.length;
    expect([heard(0), heard(0.8)]).toEqual([0, 1]);
  });
  it("moves a puppet in steps and opens only its jaw", () => {
    const at = (t: number) => avatarStateAt("c", data({ talkStyle: "puppet" }), t, () => 0.5).channels;
    expect(at(1000)).toEqual(at(1070));
    expect(at(1000)).not.toEqual(at(1090));
    expect(at(1000)["face.mouthUpperUpLeft"]).toBeUndefined();
    expect(at(1000)["face.jawOpen"]).toBeGreaterThan(0.3);
  });
  it("opens the mouth wider than the natural way, which stays as it was", () => {
    const jaw = (d: AvatarTrackData) => avatarStateAt("c", d, 500, () => 0.5).channels["face.jawOpen"];
    expect(jaw(data())).toBeGreaterThan(jaw(data({ talkStyle: undefined })));
    expect(avatarStateAt("c", data({ talkStyle: "natural" }), 500, () => 0.5).flat).toBeUndefined();
  });
  it("gives a plain picture, such as a real person's, only the natural moves", () => {
    const pose = (d: AvatarTrackData) => makePerformer(new Map(), "full-body", null).at({} as never, 0, { w: 1, h: 1 }, { avatar: avatarStateAt("c", d, 500, () => 0.5) } as never);
    expect(pose(data())).toEqual(pose(data({ talkStyle: "natural" })));
    expect(pose(data())).toHaveProperty("pose");
  });
});
