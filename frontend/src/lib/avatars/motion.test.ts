import { describe, expect, it } from "vitest";
import type { PerformanceTrack } from "@/types/persona";
import { visemesForWords, wordToVisemes } from "./arabicVisemes";
import { estimateWordTimings, frameAt, planMotion, seededRandom } from "./motionPlanner";
import {
  MOTION_PRESETS,
  defaultMotionStyle,
  matchingPreset,
  motionStyleFromPreset,
  normalizeMotionStyle,
  updateMotionStyle,
  validateMotionStyle,
} from "./motionStyles";
import { defaultPersona, lintPerformanceTrack, normalizePersona, parsePerformanceTrack, validatePersona } from "./persona";
import { toTalkingHeadSpeech } from "./talkingHead";

const track: PerformanceTrack = {
  version: 1,
  beats: [
    { speaker: "secondary", text: "طب ليه الطلب بيتنفّذ مرتين؟", mood: "curious", gesture: "thinking", pauseAfterMs: 400 },
    {
      speaker: "primary",
      text: "بص على الـ diagram ده، الـ client بيعمل retry لما الـ timeout يخلص.",
      mood: "serious",
      gesture: "point-at-target",
      pointAt: "diagram",
      gestureOnWord: "diagram",
      pauseAfterMs: 0,
    },
  ],
};

const pacing = { primary: 138, secondary: 145 };

describe("motion styles", () => {
  it("defaults to calm for Real and lively for Cartoon", () => {
    expect(defaultMotionStyle(true).preset).toBe("calm-teacher");
    expect(defaultMotionStyle(false).preset).toBe("lively-asker");
  });

  it("clamps values and keeps the preset when it is known", () => {
    const s = normalizeMotionStyle({ preset: "formal", blinkPerMinute: 99, idleEnergy: -2, eyeContact: 3 }, true);
    expect(s.preset).toBe("formal");
    expect(s.blinkPerMinute).toBe(30);
    expect(s.idleEnergy).toBe(0);
    expect(s.eyeContact).toBe(1);
    expect(s.gestureSize).toBe(MOTION_PRESETS.formal.gestureSize);
  });

  it("turns an unknown preset into custom", () => {
    expect(normalizeMotionStyle({ preset: "wild" as never }, false).preset).toBe("custom");
  });

  it("becomes custom when a value changes and returns to the preset when it matches again", () => {
    const s = motionStyleFromPreset("energetic");
    const changed = updateMotionStyle(s, { gestureSize: 0.1 });
    expect(changed.preset).toBe("custom");
    expect(updateMotionStyle(changed, { gestureSize: MOTION_PRESETS.energetic.gestureSize }).preset).toBe("energetic");
    expect(matchingPreset(MOTION_PRESETS.formal)).toBe("formal");
  });

  it("refuses values out of range and a long movement note", () => {
    const bad = { ...motionStyleFromPreset("formal"), blinkPerMinute: 2, lipStrength: 2, prompt: "x".repeat(201) };
    expect(validateMotionStyle(bad)).toHaveLength(3);
    expect(validateMotionStyle(motionStyleFromPreset("formal"))).toEqual([]);
  });

  it("is part of the persona and is checked with it", () => {
    const p = normalizePersona({ delivery: { ...defaultPersona("secondary-cartoon-3d").delivery, motion: { ...motionStyleFromPreset("formal"), lipSmoothing: 5 } } }, "secondary-cartoon-3d");
    expect(p.delivery.motion.lipSmoothing).toBe(1);
    expect(normalizePersona(undefined, "primary-human-3d").delivery.motion.preset).toBe("calm-teacher");
    const broken = { ...p, delivery: { ...p.delivery, motion: { ...p.delivery.motion, blinkPerMinute: 50 } } };
    expect(validatePersona(broken)[0]).toMatch(/^Motion style:/);
  });
});

describe("Arabic visemes", () => {
  it("closes the lips on ب and م and opens on long vowels", () => {
    expect(wordToVisemes("بص")).toEqual(["PP", "E", "SS"]);
    expect(wordToVisemes("سلام")).toEqual(["SS", "E", "nn", "aa", "PP"]);
  });

  it("uses written vowels and doubles a consonant with shadda", () => {
    expect(wordToVisemes("مُحَمَّد")).toEqual(["PP", "U", "kk", "aa", "PP", "PP", "aa", "DD"]);
  });

  it("reads ج as g in Egyptian and as j in MSA", () => {
    expect(wordToVisemes("جميل")[0]).toBe("kk");
    expect(wordToVisemes("جميل", "msa")[0]).toBe("CH");
  });

  it("handles English tech terms and digits", () => {
    expect(wordToVisemes("code")).toEqual(["kk", "O", "DD"]);
    expect(wordToVisemes("3")).toEqual(wordToVisemes("تلاتة"));
    expect(wordToVisemes("٣")).toEqual(wordToVisemes("3"));
  });

  it("spreads a word's shapes over its time", () => {
    const keys = visemesForWords([{ word: "سلام", startMs: 1000, durationMs: 500, beat: 0 }], { lipStrength: 0.5 });
    expect(keys).toHaveLength(5);
    expect(keys[0].startMs).toBe(1000);
    const end = keys[keys.length - 1].startMs + keys[keys.length - 1].durationMs;
    expect(end).toBeLessThanOrEqual(1501);
    expect(keys.find((k) => k.viseme === "PP")!.weight).toBe(0.9);
    expect(keys[0].weight).toBeCloseTo(0.68, 2);
  });
});

describe("motion planner", () => {
  const words = estimateWordTimings(track, pacing);
  const persona = defaultPersona("primary-human-3d");
  const plan = (seed: number, style = persona.delivery.motion) =>
    planMotion({ track, speaker: "primary", style, defaultMood: "neutral", pointAtPanels: true, words, seed });

  it("estimates word timings in order, with the beat's pause", () => {
    expect(words.filter((w) => w.beat === 0)).toHaveLength(5);
    const lastOfFirst = words.filter((w) => w.beat === 0).at(-1)!;
    const firstOfSecond = words.find((w) => w.beat === 1)!;
    expect(firstOfSecond.startMs).toBeGreaterThanOrEqual(lastOfFirst.startMs + lastOfFirst.durationMs + 400);
  });

  it("gives the same plan for the same seed and another take for another seed", () => {
    expect(plan(7)).toEqual(plan(7));
    expect(JSON.stringify(plan(7).blinks)).not.toEqual(JSON.stringify(plan(8).blinks));
  });

  it("speaks only its own lines and listens with its default mood", () => {
    const p = plan(1);
    const firstOwn = words.find((w) => w.beat === 1)!.startMs;
    expect(p.visemes.every((v) => v.startMs >= firstOwn)).toBe(true);
    expect(p.moods[0].mood).toBe("neutral");
    expect(p.moods.some((m) => m.mood === "serious")).toBe(true);
    expect(p.looks.some((l) => l.target === "other-avatar")).toBe(true);
  });

  it("points at the diagram just before the word and looks at it", () => {
    const p = plan(1);
    const point = p.gestures.find((g) => g.fromTrack)!;
    const word = words.find((w) => w.word === "diagram")!;
    expect(point.gesture).toBe("point-at-target");
    expect(point.pointAt).toBe("diagram");
    expect(point.startMs).toBe(word.startMs - 150);
    expect(p.looks.some((l) => l.target === "diagram")).toBe(true);
  });

  it("does not point when the persona never points", () => {
    const p = planMotion({ track, speaker: "primary", style: persona.delivery.motion, defaultMood: "neutral", pointAtPanels: false, words, seed: 1 });
    expect(p.gestures.some((g) => g.gesture === "point-at-target")).toBe(false);
  });

  it("blinks about as often as the style asks and never while the lips close", () => {
    const long: PerformanceTrack = { version: 1, beats: Array.from({ length: 30 }, () => ({ ...track.beats[1], gesture: "idle" as const })) };
    const w = estimateWordTimings(long, pacing);
    const style = { ...persona.delivery.motion, blinkPerMinute: 20 };
    const p = planMotion({ track: long, speaker: "primary", style, defaultMood: "neutral", pointAtPanels: true, words: w, seed: 3 });
    const perMinute = (p.blinks.length / p.durationMs) * 60000;
    expect(perMinute).toBeGreaterThan(12);
    expect(perMinute).toBeLessThan(40);
    const closed = p.visemes.filter((v) => v.viseme === "PP" || v.viseme === "FF");
    const overlaps = p.blinks.filter((b) => closed.some((v) => b.startMs < v.startMs + v.durationMs && b.startMs + b.durationMs > v.startMs));
    expect(overlaps.length / p.blinks.length).toBeLessThan(0.2);
  });

  it("adds more beat gestures for a livelier style", () => {
    const long: PerformanceTrack = { version: 1, beats: Array.from({ length: 20 }, () => ({ ...track.beats[1], gesture: "idle" as const })) };
    const w = estimateWordTimings(long, pacing);
    const count = (style: typeof persona.delivery.motion) =>
      planMotion({ track: long, speaker: "primary", style, defaultMood: "neutral", pointAtPanels: true, words: w, seed: 5 }).gestures.filter((g) => g.gesture === "beat").length;
    expect(count(motionStyleFromPreset("energetic"))).toBeGreaterThan(count(motionStyleFromPreset("formal")));
  });

  it("uses a beat's own motion style", () => {
    const t: PerformanceTrack = { version: 1, beats: [{ ...track.beats[1], motionPreset: "energetic" }] };
    const p = planMotion({ track: t, speaker: "primary", style: motionStyleFromPreset("formal"), defaultMood: "neutral", pointAtPanels: true, words: estimateWordTimings(t, pacing), seed: 1 });
    expect(p.gestures.find((g) => g.fromTrack)!.size).toBe(MOTION_PRESETS.energetic.gestureSize);
  });

  it("gives a frame at any time", () => {
    const p = plan(2);
    const point = p.gestures.find((g) => g.fromTrack)!;
    const f = frameAt(p, point.startMs + point.durationMs / 2);
    expect(f.gesture?.gesture).toBe("point-at-target");
    expect(f.gestureAmount).toBe(1);
    expect(frameAt(p, 0).viseme).toBe("sil");
  });

  it("has a deterministic random generator", () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe("performance track motion style", () => {
  it("lints and parses a beat's motionPreset", () => {
    const p = defaultPersona("primary-human-3d");
    const bad: PerformanceTrack = { version: 1, beats: [{ ...track.beats[1], motionPreset: "wild" as never }] };
    expect(lintPerformanceTrack(bad, p, p).some((i) => i.message.includes("motion style"))).toBe(true);
    const parsed = parsePerformanceTrack(JSON.stringify({ version: 1, beats: [{ ...track.beats[1], motionPreset: "energetic" }] }));
    expect(parsed.beats[0].motionPreset).toBe("energetic");
  });
});

describe("TalkingHead adapter", () => {
  it("turns a plan into speakAudio arrays and timed gestures", () => {
    const words = estimateWordTimings(track, pacing);
    const p = planMotion({ track, speaker: "primary", style: defaultMotionStyle(true), defaultMood: "neutral", pointAtPanels: true, words, seed: 1 });
    const speech = toTalkingHeadSpeech(p, words.filter((w) => w.beat === 1));
    expect(speech.words).toHaveLength(words.filter((w) => w.beat === 1).length);
    expect(speech.visemes).toHaveLength(p.visemes.length);
    expect(speech.vtimes).toEqual(p.visemes.map((v) => v.startMs));
    const point = speech.cues.find((c) => c.kind === "gesture" && c.gesture === "index");
    expect(point).toBeDefined();
    expect(speech.cues.some((c) => c.kind === "mood" && c.mood === "neutral")).toBe(true);
  });
});
