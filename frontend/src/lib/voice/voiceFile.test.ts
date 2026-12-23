import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetMediaStoreForTests } from "@/lib/media/localStore";
import { addOwnVoice, addTunedStyle, addVoiceStyle, loadOwnVoices, removeOwnVoice, removeVoiceStyle, voiceReference } from "./ownVoices";
import { openVoiceFile, saveVoiceFile } from "./voiceFile";

const tone = (hz: number) => async () => ({ channels: [Float32Array.from({ length: 4 * 24000 }, (_, i) => Math.sin((i * hz) / 4000) / 2)], sampleRate: 24000 });
const clip = (style: string, text: string) => ({ style, text, ownVoice: true, file: new File(["x"], "a.wav") });

async function sample() {
  const first = await addOwnVoice({ name: "صوتي", ...clip("Explaining", "أهلاً") }, tone(200));
  await addVoiceStyle(first.id, { ...clip("Storytelling", "كان فيه"), kind: "singing" }, tone(300));
  return addTunedStyle(first.id, first.styles[0].id, { style: "Calm", speaking: { pace: 0.9, pauses: 1.75 } });
}

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  resetMediaStoreForTests();
});

describe("voice file", () => {
  it("brings back the voice with every way of speaking, and asks for consent again", async () => {
    const voice = await sample();
    const file = await saveVoiceFile(voice);
    const data = JSON.parse(await file.text());
    expect(Object.keys(data.clips)).toHaveLength(2);
    expect(JSON.stringify(data)).not.toContain("consent");
    const before = await voiceReference(voice, voice.styles[1].id);
    await removeOwnVoice(voice.id);

    await expect(openVoiceFile(file, false)).rejects.toThrow(/your own voice/);
    const { voice: back, added } = await openVoiceFile(file, true);
    expect(added).toBe(3);
    const plain = (v: typeof voice) => v.styles.map((s) => ({ ...s, consent: null }));
    expect(plain(back)).toEqual(plain(voice));
    expect(back.styles.map((s) => s.kind)).toEqual([undefined, "singing", undefined]);
    expect(loadOwnVoices()).toEqual([back]);
    expect(await voiceReference(back, back.styles[1].id)).toEqual(before);
  });

  it("adds only what is missing to a voice that is already here, without two of one name", async () => {
    const voice = await sample();
    const file = await saveVoiceFile(voice);
    expect((await openVoiceFile(file, true)).added).toBe(0);
    await removeVoiceStyle(voice.id, voice.styles[1].id);
    await addVoiceStyle(voice.id, clip("storytelling", "تاني"), tone(400));
    const { voice: merged, added } = await openVoiceFile(file, true);
    expect(added).toBe(1);
    expect(merged.styles.map((s) => s.name)).toEqual(["Explaining", "Calm", "storytelling", "Storytelling 2"]);
  });

  it("refuses other, damaged and newer files, and saves nothing from them", async () => {
    const voice = await sample();
    const data = JSON.parse(await (await saveVoiceFile(voice)).text());
    await removeOwnVoice(voice.id);
    const open = (d: unknown) => openVoiceFile(new Blob([typeof d === "string" ? d : JSON.stringify(d)]), true);
    await expect(open("hello")).rejects.toThrow(/not a Learn Studio voice file/);
    await expect(open({ ...data, clips: {} })).rejects.toThrow(/damaged/);
    await expect(open({ ...data, id: "x" })).rejects.toThrow(/damaged/);
    await expect(open({ ...data, clips: { ...data.clips, [Object.keys(data.clips)[0]]: "AAAA" } })).rejects.toThrow(/damaged/);
    await expect(open({ ...data, version: 2 })).rejects.toThrow(/newer/);
    expect(loadOwnVoices()).toEqual([]);
  });
});
