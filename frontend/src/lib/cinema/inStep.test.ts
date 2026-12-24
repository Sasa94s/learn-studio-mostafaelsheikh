/**
 * The mouth is shut while nobody speaks and moves with the sound, in every acting style. Measured
 * on real lines: their loudness, and the word times an aligner gave for them.
 */
import { describe, expect, it } from "vitest";
import type { AudioAnalysis } from "@/types/cinema";
import type { Clip } from "@/types/timeline";
import spoken from "./__fixtures__/spoken-lines.json";
import { levelAt } from "./audioAnalysis";
import { avatarStateAt } from "./avatar";
import { compileManifest } from "./compile";
import { voicedSpans, wordsInStep, type TimedText } from "./inStep";
import { visemesFromWords } from "./lips";
import { sampleVideo } from "./sample";
import { TALK_STYLES, posesFromWords, talkPreset } from "./talkStyles";

const FRAME = 1000 / 30;
const LINES = spoken.lines.map(({ name, words, rms }) => ({
  name,
  words: (words as [string, number, number][]).map(([text, startMs, endMs]): TimedText => ({ text, startMs, endMs })),
  sound: { hopMs: spoken.hopMs, rms, low: rms, mid: rms, high: rms } as AudioAnalysis,
}));

/** How much the words open the mouth at each frame, 0 to 1. */
function opening(words: TimedText[], style: (typeof TALK_STYLES)[number], endMs: number): number[] {
  const data = { avatarId: "p", audioClipId: "a", audioClipIds: ["a"], lipSyncMode: "viseme" as const, visemes: visemesFromWords(words), talkStyle: style, poses: posesFromWords(words, style), expressions: [], blinkSeed: 5, idleMotionIntensity: 0.6, frame: "none" as const, groundShadow: false };
  return Array.from({ length: Math.ceil(endMs / FRAME) }, (_, i) =>
    avatarStateAt("c", data, i * FRAME, () => 0).mouth.reduce((sum, m) => sum + (m.shape === "rest" || m.shape === "MBP" ? 0 : m.weight), 0));
}

/** The frames in silence, less the time a mouth needs to shut and to get ready for the next sound. */
const SHUT_MS = 90;
const READY_MS = 100;
function openInSilence(open: number[], sound: AudioAnalysis): number {
  const spans = voicedSpans(sound);
  const silent = open.filter((_, i) => spans.every(([a, b]) => i * FRAME < a - READY_MS || i * FRAME > b + SHUT_MS));
  return silent.length ? Math.max(...silent) : 0;
}

/** By how much the mouth is behind the sound (+) or ahead of it (-), where the two fit best. */
function lagMs(open: number[], sound: AudioAnalysis): number {
  const voice = open.map((_, i) => Math.min(1, levelAt(sound, "rms", i * FRAME) * 3));
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
  const [mo, mv] = [mean(open), mean(voice)];
  let best = 0;
  let top = -Infinity;
  for (let k = -9; k <= 9; k++) {
    const fit = open.reduce((sum, o, i) => sum + (o - mo) * ((voice[i - k] ?? 0) - mv), 0);
    if (fit > top) [top, best] = [fit, k];
  }
  return best * FRAME;
}

describe("the lips in step with the sound", () => {
  it.each(TALK_STYLES)("%s", (style) => {
    // A style drawn in steps can be a step late.
    const { stepMs = 0, mouthStepMs = 0 } = talkPreset(style);
    for (const { name, words, sound } of LINES) {
      const open = opening(wordsInStep(words, sound), style, sound.rms.length * sound.hopMs);
      if (!stepMs && !mouthStepMs) expect(openInSilence(open, sound), `${name}: open in silence`).toBeLessThan(0.05);
      expect(Math.abs(lagMs(open, sound)), `${name}: lag`).toBeLessThanOrEqual(70 + Math.max(stepMs, mouthStepMs) / 2);
      const spoke = voicedSpans(sound).flatMap(([a, b]) => open.slice(Math.ceil(a / FRAME), Math.floor(b / FRAME)));
      expect(spoke.filter((o) => o > 0.3).length / spoke.length, `${name}: speaks`).toBeGreaterThan(0.75);
    }
  });

  it("the check sees the fault: with the aligner's own times the mouth goes on in silence", () => {
    const { words, sound } = LINES[2];
    expect(openInSilence(opening(words, "news", sound.rms.length * sound.hopMs), sound)).toBeGreaterThan(0.5);
  });
});

describe("each word is said when it is heard, also inside a line", () => {
  // Seen on 24 December: the last word was timed on a gasp after the sentence, so the lips said it 0.7 s late.
  const { words, rms } = spoken.gasp;
  const heard = (words as [string, number, number][]).map(([text, startMs, endMs]): TimedText => ({ text, startMs, endMs }));
  const sound: AudioAnalysis = { hopMs: spoken.hopMs, rms, low: rms, mid: rms, high: rms };
  const lateWords = (list: TimedText[]) => list.filter((w, i) => Math.abs(w.startMs - heard[i].startMs) > 100).map((w) => w.text);
  const onTheGasp = heard.map((w, i, all) => (i === all.length - 1 ? { ...w, startMs: 4420, endMs: 4720 } : i === all.length - 2 ? { ...w, endMs: 4140 } : w));
  const inGasp = (list: TimedText[]) => Math.max(...opening(list, "news", rms.length * spoken.hopMs).filter((_, i) => i * FRAME > 4420 - 20 && i * FRAME < 4720));

  it("a word timed on a sound after the sentence goes back to where it is said", () => {
    expect(lateWords(onTheGasp), "the check sees the fault").toEqual(["حلوة!"]);
    expect(inGasp(onTheGasp), "the check sees the fault").toBeGreaterThan(0.5);
    expect(lateWords(wordsInStep(onTheGasp, sound))).toEqual([]);
    expect(inGasp(wordsInStep(onTheGasp, sound))).toBeLessThan(0.05);
  });

  it("words timed well stay where they are, and the gasp moves no lips", () => {
    expect(lateWords(wordsInStep(heard, sound))).toEqual([]);
    expect(inGasp(wordsInStep(heard, sound))).toBeLessThan(0.05);
  });

  it("a real last word after a pause keeps its place", () => {
    const loud = rms.map((v, i) => (i * spoken.hopMs >= 4420 && i * spoken.hopMs < 4720 ? 0.9 : v));
    const last = wordsInStep(onTheGasp, { ...sound, rms: loud }).at(-1)!;
    expect(last.startMs).toBe(4420);
  });
});

describe("wordsInStep", () => {
  const sound = (...loud: [number, number][]): AudioAnalysis => {
    const rms = Array.from({ length: 150 }, (_, i) => (loud.some(([a, b]) => i * 20 >= a && i * 20 < b) ? 0.8 : 0.01));
    return { hopMs: 20, rms, low: rms, mid: rms, high: rms };
  };
  const word = (text: string, startMs: number, endMs: number) => ({ text, startMs, endMs });

  it("cuts a word that runs on into the silence, and starts one with its sound", () => {
    expect(wordsInStep([word("محطات", 200, 1200), word("لسه", 1500, 1900)], sound([200, 800], [1400, 2000]))).toEqual([word("محطات", 200, 800), word("لسه", 1400, 2000)]);
  });

  it("keeps a silence inside a word as a gap, with the mouth shut in it", () => {
    const [w] = wordsInStep([word("لحد", 200, 1400)], sound([200, 500], [1000, 1400]));
    expect(w).toEqual({ ...word("لحد", 200, 1400), gaps: [[500, 1000]] });
    const mouth = visemesFromWords([w]);
    expect(mouth.filter((v) => v.timeMs > 560 && v.timeMs < 940)).toEqual([]);
    expect(mouth.filter((v) => v.timeMs <= 560).at(-1)!.shape).toBe("rest");
  });

  it("brings a word that was timed in the silence back to the speech", () => {
    const [, b] = wordsInStep([word("أول", 200, 700), word("محطة", 1000, 1200)], sound([200, 900], [2000, 2400]));
    expect(b.endMs).toBeLessThanOrEqual(900);
    expect(b.endMs - b.startMs).toBeGreaterThanOrEqual(60);
  });

  it("leaves a short closure of the lips and a silent sound alone", () => {
    expect(wordsInStep([word("بابا", 200, 800)], sound([200, 460], [520, 800]))).toEqual([word("بابا", 200, 800)]);
    expect(wordsInStep([word("بابا", 200, 800)], sound())).toEqual([word("بابا", 200, 800)]);
  });
});

describe("speech made before the times were put in step", () => {
  const film = (inStep?: true) => {
    const video = structuredClone(sampleVideo());
    const sound = video.scenes[0].tracks.flatMap((t) => t.clips).find((c): c is Clip<"audio"> => c.kind === "audio")!;
    sound.narration = { segmentId: "s", spoken: "محطات", voice: null, contentSource: "ai-generated", words: [{ text: "محطات", startMs: 200, endMs: 1800 }], ...(inStep ? { inStep } : {}) };
    const rms = Array.from({ length: 300 }, (_, i) => (i >= 10 && i < 40 ? 0.8 : 0));
    const manifest = compileManifest(video, { id: "l", width: 1920, height: 1080, analysis: new Map([[sound.payload.media.mediaId, { hopMs: 20, rms, low: rms, mid: rms, high: rms }]]) });
    const acting = manifest.tracks.flatMap((t) => t.clips).flatMap((c) => (c.type === "avatar" && c.avatar ? [c.avatar] : []))[0];
    return acting.visemes.map((v) => v.timeMs - sound.startMs);
  };

  it("is corrected when it is drawn, and newer speech is left as it is", () => {
    expect(Math.max(...film())).toBeLessThan(900);
    expect(Math.max(...film(true))).toBeGreaterThan(1500);
  });
});
