import { describe, expect, it } from "vitest";
import type { EmotionMoment, EmotionSettings } from "@/types/animationScript";
import { AUTO_EMOTIONS, EMOTION_IDS, allowedEmotion, emotionLevel, emotionMomentProblems, sanitizeEmotionSettings, withEmotions } from "./emotions";
import { visibleFrame } from "./performance";
import { normalizePersona } from "./persona";

const one = (emotion: EmotionMoment["emotion"]): EmotionMoment[] => [{ startMs: 0, endMs: 4000, emotion }];
const custom = (levels: EmotionSettings["levels"], strength = 1): EmotionSettings => ({ mode: "custom", strength, levels });

describe("emotions of a performance", () => {
  it("never looks sad in auto: sadness plays as serious", () => {
    for (const e of EMOTION_IDS) expect(withEmotions({}, one(e), 2000)["face.mouthFrownLeft"]).toBeUndefined();
    expect(withEmotions({}, one("concerned"), 2000)).toEqual(withEmotions({}, one("serious"), 2000));
  });

  it("custom starts from the auto levels and can turn sadness on", () => {
    for (const e of EMOTION_IDS) expect(emotionLevel(e, custom({}))).toBe(emotionLevel(e, AUTO_EMOTIONS));
    expect(withEmotions({}, one("concerned"), 2000, custom({ concerned: 1 }))["face.mouthFrownLeft"]).toBeGreaterThan(0.6);
  });

  it("keeps custom levels while auto is picked, without using them", () => {
    expect(emotionLevel("concerned", { mode: "auto", strength: 1, levels: { concerned: 1 } })).toBe(0);
  });

  it("replaces an emotion that is off by the nearest one that is on", () => {
    expect(allowedEmotion("excited", custom({ excited: 0 }))).toBe("happy");
    expect(allowedEmotion("excited", custom({ excited: 0, happy: 0 }))).toBe("warm");
    expect(allowedEmotion("concerned", custom({ serious: 0 }))).toBe("neutral");
  });

  it("scales with the level and the overall strength, and adds to what the lips do", () => {
    const smile = (s: EmotionSettings) => withEmotions({ "face.mouthSmileLeft": 0.1 }, one("happy"), 2000, s)["face.mouthSmileLeft"];
    expect(smile(custom({ happy: 0.5 }))).toBeCloseTo(0.1 + 0.8 * 0.5 * 0.85, 5);
    expect(smile({ ...AUTO_EMOTIONS, strength: 0 })).toBe(0.1);
    expect(smile(custom({ happy: 1.5 }, 1.5))).toBe(1);
  });

  it("fades from one phrase to the next and leaves a captured script alone", () => {
    const two: EmotionMoment[] = [{ startMs: 0, endMs: 2000, emotion: "happy" }, { startMs: 2000, endMs: 4000, emotion: "serious" }];
    const at = (t: number) => withEmotions({}, two, t);
    expect(at(1500)["face.browDownLeft"]).toBeUndefined();
    expect(at(2000)["face.browDownLeft"]).toBeGreaterThan(0.2);
    expect(at(2000)["face.mouthSmileLeft"]).toBeGreaterThan(0.2);
    expect(at(3000)["face.mouthSmileLeft"]).toBeUndefined();
    const frame = { "head.yaw": 0.2 };
    expect(withEmotions(frame, undefined, 0)).toBe(frame);
  });

  it("adds only the parts an avatar shows", () => {
    const script = { channels: { "head.pitch": { t: [0], v: [0] } }, emotions: one("happy") };
    expect(Object.keys(visibleFrame(script, 2000, "face")).every((k) => k.startsWith("face.") || k.startsWith("head."))).toBe(true);
  });

  it("cleans settings and refuses unknown emotions in a script", () => {
    expect(sanitizeEmotionSettings({ mode: "sad" })).toBeNull();
    expect(sanitizeEmotionSettings({ mode: "custom", strength: 9, levels: { happy: -1, angry: 1, warm: "x" } })).toEqual(custom({ happy: 0 }, 1.5));
    expect(normalizePersona({ delivery: { emotions: custom({ curious: 0.4 }) } as never }, "secondary-cartoon-3d").delivery.emotions).toEqual(custom({ curious: 0.4 }));
    expect(emotionMomentProblems(one("warm"))).toEqual([]);
    expect(emotionMomentProblems([{ startMs: 0, endMs: 1, emotion: "angry" }])).toHaveLength(1);
  });
});
