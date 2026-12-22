import { afterEach, describe, expect, it, vi } from "vitest";
import { resetMediaStoreForTests } from "@/lib/media/localStore";
import { makeNarration, type NarrationLine } from "./narration";
import { addOwnVoice, addTunedStyle, loadOwnVoices, removeVoiceStyle, voiceReference, type VoiceStyle } from "./ownVoices";
import { NATURAL } from "./speaking";
import { kindOfEnergy, nearestStyle, rankStyles, speakingForEnergy } from "./tunedStyle";
import type { MannerMeasure } from "./manner";

const measured = (name: string, wordsPerSec: number, pauseShare: number, pitchSpread: number) => ({
  style: { id: `style:${name}`, name } as VoiceStyle,
  measure: { seconds: 7, pitchHz: 100, endRise: 0, wordsPerSec, pauseShare, pitchSpread } satisfies MannerMeasure,
});

afterEach(() => void vi.unstubAllGlobals());

describe("a way of speaking from the settings", () => {
  it("picks the owner's nearest recording, and pace and pauses that go with it", () => {
    const ranked = rankStyles([measured("Lively", 3.3, 0.06, 1.45), measured("Explaining", 2.56, 0.222, 1.85), measured("Calm", 2.58, 0.236, 1.37)]);
    expect(ranked.map((r) => r.style.name)).toEqual(["Calm", "Explaining", "Lively"]);
    expect([0, 1].map((e) => nearestStyle(ranked, e).name)).toEqual(["Calm", "Lively"]);
    expect(rankStyles([measured("Only", 3, 0.1, 1.5)])[0].energy).toBe(0.5);
    expect(speakingForEnergy(0.5)).toEqual(NATURAL);
    expect([speakingForEnergy(0), speakingForEnergy(1)]).toEqual([{ pace: 0.9, pauses: 1.75 }, { pace: 1.1, pauses: 0.75 }]);
    expect([0, 0.5, 1].map(kindOfEnergy)).toEqual(["calm", "explain", "lively"]);
  });

  it("shares the recording until the last way of speaking that uses it is gone, and speaks with its own pace", async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    resetMediaStoreForTests();
    const tone = async () => ({ channels: [Float32Array.from({ length: 5 * 24000 }, (_, i) => Math.sin(i / 20) / 2)], sampleRate: 24000 });
    const first = await addOwnVoice({ name: "صوتي", style: "Explaining", text: "أهلاً", ownVoice: true, file: new File(["x"], "a.wav") }, tone);
    const voice = addTunedStyle(first.id, first.styles[0].id, { style: "Calm", speaking: { pace: 0.9, pauses: 1.75 } });
    expect(loadOwnVoices()).toEqual([voice]);
    expect(() => addTunedStyle(first.id, first.styles[0].id, { style: "calm", speaking: NATURAL })).toThrow(/already has/);
    const [base, calm] = voice.styles;
    await removeVoiceStyle(voice.id, base.id);
    expect((await voiceReference(loadOwnVoices()[0], calm.id)).text).toBe("أهلاً");

    const line = { segmentId: "s1", shotCode: "A", written: "أهلاً", words: [], spoken: "أهلاً" } satisfies NarrationLine;
    let speed: unknown;
    await makeNarration([line], {
      voice: voice.id,
      speaking: NATURAL,
      styleOf: () => calm.id,
      speakingFor: () => calm.speaking,
      canAlign: false,
      transport: async (r) => ((speed = (r.json as Record<string, unknown>).speed), { status: 500, body: new ArrayBuffer(0) }),
      save: async () => {
        throw new Error("not reached");
      },
    });
    expect(speed).toBe(0.9);
  });
});
