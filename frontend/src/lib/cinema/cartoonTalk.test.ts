import { describe, expect, it } from "vitest";
import type { AvatarTrackData } from "@/types/cinema";
import { makePerformer } from "@/lib/avatars/performer";
import { avatarStateAt } from "./avatar";
import { cartoonActing, gestureIndex, posesBySeed, posesFromWords, snap } from "./cartoonTalk";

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
    const short = posesFromWords([word(0, 100), word(760, 800), word(1500, 1520), word(2600, 2610), word(3270, 3300)]);
    for (const list of [poses, short, posesBySeed(9, 0, 60_000)]) list.slice(1).forEach((p, i) => expect(p.timeMs - list[i].timeMs).toBeGreaterThanOrEqual(450));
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
  it("moves without a jump, holds between moves, and is the same after a seek", () => {
    const at = (t: number, live = 0.6) => cartoonActing(poses, 42, t, live, () => 1, 0.06);
    let last = at(-500);
    for (let t = -500; t < 7500; t += 2) {
      const now = at(t);
      for (const [k, v] of Object.entries(now)) expect(Math.abs(v - (last[k] ?? 0)), `${k} at ${t}`).toBeLessThan(0.08);
      last = now;
    }
    expect(at(1300)).toEqual(at(1300));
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

describe("speaking the cartoon way", () => {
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
