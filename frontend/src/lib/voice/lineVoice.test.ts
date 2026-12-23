import { afterEach, describe, expect, it, vi } from "vitest";
import { encodeWav } from "@/lib/audio/voicePreview";
import { normalizeScene } from "@/lib/timeline/model";
import type { LocalMediaRef, Scene } from "@/types/timeline";
import { DEFAULT_VOICE, type EngineTransport } from "./engine";
import { lineLacks, withLineVoice, type LineVoice } from "./lineVoice";
import { makeNarration, sayLine, type NarrationLine } from "./narration";
import { narratorOf, voiceOptions } from "./narrator";
import type { OwnVoice } from "./ownVoices";
import { NATURAL } from "./speaking";
import type { TrainedChoice } from "./trainer";

const scene: Scene = { id: "scene_1", title: "Scene", durationMs: 10_000, tracks: [], markers: [] };
const line = (segmentId: string): NarrationLine => ({ segmentId, shotCode: "S01", written: "كلام", words: [], spoken: "كلام" });
const mine = [
  {
    id: "own:me",
    name: "صوتي",
    styles: [
      { id: "style:calm", name: "شرح" },
      { id: "style:song", name: "غنا", kind: "singing" },
    ],
  },
] as OwnVoice[];
const speaks: TrainedChoice = { id: "Talk-v1", epoch: 100, label: "Talk", medianHz: 120 };
const sings: TrainedChoice = { id: "Song-v1", epoch: 200, label: "Song", medianHz: 120, kind: "singing" };
const sung: LocalMediaRef = { mediaId: "med_sung", sha256: "a".repeat(64), mimeType: "audio/wav", durationMs: 3000 };
const narrator = (owner = true) => narratorOf({ picked: null, pickedStyle: null, speaking: NATURAL, voices: [DEFAULT_VOICE], mine: owner ? mine : [], trained: owner ? speaks : null, owner });
const said = (set: LineVoice, owner = true) => narrator(owner).lineVoice(withLineVoice(scene, "s1", set), line("s1"));

afterEach(() => vi.unstubAllGlobals());

describe("one caption's own voice settings", () => {
  it("puts a style and its trained voice on that line alone, over the default voice", () => {
    const s = withLineVoice(scene, "s1", { kind: "speaking", style: { voice: "own:me", id: "style:calm" } });
    expect(narrator().lineVoice(s, line("s1"))).toMatchObject({ voice: "own:me", style: { id: "style:calm" }, trained: speaks });
    expect(narrator().lineVoice(s, line("s2"))).toMatchObject({ voice: DEFAULT_VOICE, style: null, trained: speaks, sung: null });
    expect(said({ kind: "speaking", trained: null })).toMatchObject({ voice: DEFAULT_VOICE, trained: null });
  });

  it("never finishes a style with a trained voice of the other kind", () => {
    const style = { voice: "own:me", id: "style:song" };
    expect(said({ kind: "singing", style }).trained).toBeNull();
    expect(said({ kind: "singing", style, trained: speaks }).trained).toBeNull();
    expect(said({ kind: "singing", style, trained: sings }).trained).toEqual(sings);
    expect(said({ kind: "speaking", style: { voice: "own:me", id: "style:calm" }, trained: sings }).trained).toBeNull();
  });

  it("sings a line only from a sung recording with a singing voice, and speaks it until it has both", () => {
    expect(lineLacks({ kind: "singing" })).toMatch(/recording.*and.*singing voice/);
    expect(said({ kind: "singing", trained: sings })).toMatchObject({ voice: DEFAULT_VOICE, trained: speaks, sung: null });
    expect(said({ kind: "singing", sung })).toMatchObject({ trained: speaks, sung: null });
    expect(said({ kind: "singing", sung, trained: sings })).toMatchObject({ trained: sings, sung });
  });

  it("is used for nobody but the owner", () => {
    expect(said({ kind: "singing", sung, trained: sings }, false)).toMatchObject({ voice: DEFAULT_VOICE, style: null, trained: null, sung: null });
  });

  it("is saved with the lesson, and only what is valid", () => {
    const set: LineVoice = { kind: "singing", trained: sings, sung };
    const saved = normalizeScene(JSON.parse(JSON.stringify({ ...withLineVoice(scene, "s1", set), lineVoices: { s1: set, s2: { kind: "shouting" }, s3: { kind: "speaking", trained: null, sung } } })));
    expect(saved?.lineVoices).toEqual({ s1: set, s3: { kind: "speaking", trained: null } });
    expect(withLineVoice(withLineVoice(scene, "s1", set), "s1", null)).toEqual(scene);
  });

  it("gives the trained voice the sung recording itself, and tries it as it will play", async () => {
    const wav = encodeWav(new Float32Array(2400).fill(0.1), 24_000).buffer as ArrayBuffer;
    const engine = vi.fn<EngineTransport>(async () => ({ status: 200, body: wav }));
    const finish = vi.fn(async (input: ArrayBuffer) => input);
    const readSung = vi.fn(async () => wav);
    const s = withLineVoice(scene, "s1", { kind: "singing", trained: sings, sung });
    const opts = { ...voiceOptions(narrator(), s), transport: engine, finish, readSung };
    const { takes } = await makeNarration([line("s1"), line("s2")], { ...opts, canAlign: false, save: async () => sung });
    expect(readSung).toHaveBeenCalledTimes(1);
    expect(engine).toHaveBeenCalledTimes(1);
    expect(takes.map((t) => [t.trained, t.sung])).toEqual([["Song-v1@200", sung.sha256], ["Talk-v1@100", undefined]]);
    await sayLine(line("s1"), opts);
    expect(readSung).toHaveBeenCalledTimes(2);
    expect(engine).toHaveBeenCalledTimes(1);
  });
});
