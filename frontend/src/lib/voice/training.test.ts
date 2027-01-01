import { beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { decodeWav, encodeWav } from "@/lib/audio/voicePreview";
import { getMediaStore, resetMediaStoreForTests } from "@/lib/media/localStore";
import { CONSENT_LINE, DELIVERIES, deliveryOf, lineLanguage, trainingLines } from "./readingLines";
import { checkTake, cutClips, levelled, trimEnds, type Pcm } from "./takes";
import { narratorOf } from "./narrator";
import type { OwnVoice } from "./ownVoices";
import { NATURAL } from "./speaking";
import { VoiceTrainerOffError, modelsFor, pitchShift, startTraining, trainedFinish, trainerStatus, versionName, versionsFor, type TrainedModel, type TrainerRequest, type TrainerStatus } from "./trainer";
import { TRAINING_SAMPLE_RATE, addTrainingAudio, createTrainingSet, exportTrainingSet, linesRead, loadTrainingSets, parseTrainingSets, removeTrainingClip, removeTrainingSet, trainingMs } from "./trainingSet";

const RATE = 16000;
const RANGE = { minSec: 3, maxSec: 15 };

/** Speech-like sound: a tone whose level rises and falls as syllables do. Numbers are seconds, negative for a pause. */
function voice(parts: number[], { level = 0.2, noise = 0.0005, rate = RATE, tone = 180 } = {}): Pcm {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const samples = new Float32Array(parts.reduce((n, p) => n + Math.round(Math.abs(p) * rate), 0));
  let at = 0;
  for (const p of parts) {
    const n = Math.round(Math.abs(p) * rate);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      const syllable = 0.55 + 0.45 * Math.sin(2 * Math.PI * 4 * t);
      samples[at + i] = (p > 0 ? level * syllable * Math.sin(2 * Math.PI * tone * t) : 0) + noise * random();
    }
    at += n;
  }
  return { samples, sampleRate: rate };
}
const seconds = (p: Pcm) => p.samples.length / p.sampleRate;

describe("checking a take", () => {
  it("accepts a clear line and measures only its speech", () => {
    const check = checkTake(voice([-1, 5, -1]), RANGE);
    expect(check.problems).toEqual([]);
    expect(check.seconds).toBeCloseTo(5.3, 1);
    expect(check.snrDb).toBeGreaterThan(35);
  });

  it("says what is wrong", () => {
    expect(checkTake(voice([-4]), RANGE).problems).toEqual(["silent"]);
    expect(checkTake({ samples: new Float32Array(RATE * 4), sampleRate: RATE }, RANGE).problems).toEqual(["silent"]);
    expect(checkTake(voice([-1, 1, -1]), RANGE).problems).toEqual(["short"]);
    expect(checkTake(voice([-1, 17, -1]), RANGE).problems).toEqual(["long"]);
    expect(checkTake(voice([-1, 5, -1], { noise: 0.05 }), RANGE).problems).toEqual(["noisy"]);
    const loud = voice([-1, 5, -1], { level: 3 });
    expect(checkTake({ ...loud, samples: loud.samples.map((s) => Math.max(-1, Math.min(1, s))) }, RANGE).problems).toEqual(["clipped"]);
  });

  it("cuts the quiet ends and brings takes to one level", () => {
    const quiet = levelled(trimEnds(voice([-2, 5, -2], { level: 0.03, noise: 0.00005 })));
    const loud = levelled(trimEnds(voice([-2, 5, -2], { level: 0.5 })));
    expect(seconds(quiet)).toBeCloseTo(5.3, 1);
    const peak = (p: Pcm) => p.samples.reduce((m, s) => Math.max(m, Math.abs(s)), 0);
    expect(peak(quiet) / peak(loud)).toBeCloseTo(1, 1);
    expect(peak(loud)).toBeLessThanOrEqual(10 ** (-3 / 20) + 0.01);
  });
});

describe("cutting a long recording", () => {
  it("joins short phrases, breaks at long pauses and drops scraps", () => {
    const clips = cutClips(voice([-1, 2, -0.6, 2, -3, 6, -3, 1, -3, 4, -1]), RANGE);
    expect(clips.map((c) => Math.round(seconds(c)))).toEqual([5, 6, 4]);
  });

  it("splits speech without pauses into clips that fit, and loses none of it", () => {
    const clips = cutClips(voice([-1, 40, -1]), RANGE);
    for (const c of clips) {
      expect(seconds(c)).toBeGreaterThanOrEqual(3);
      expect(seconds(c)).toBeLessThanOrEqual(15.4);
    }
    expect(clips.reduce((n, c) => n + seconds(c), 0)).toBeCloseTo(40.3, 0);
  });
});

describe("lines to read", () => {
  it("starts with every way of speaking, then the lesson, without repeats", () => {
    const lines = trainingLines(["  سطر من   الدرس ", DELIVERIES[0].lines[0], ""]);
    expect(lines.slice(0, DELIVERIES.length)).toEqual(DELIVERIES.map((d) => d.lines[0]));
    expect(lines).toContain("سطر من الدرس");
    expect(new Set(lines).size).toBe(lines.length);
  });

  it("knows a line's language and way of speaking", () => {
    expect(deliveryOf(DELIVERIES[1].lines[2])?.id).toBe(DELIVERIES[1].id);
    expect(deliveryOf(null)).toBeNull();
    expect(["افتح الملف ده وشغل الـ test", "افتح الـ terminal وشغل الـ test", "Open the file"].map(lineLanguage)).toEqual(["ar", "mixed", "en"]);
  });
});

describe("a training set", () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    resetMediaStoreForTests();
    return () => vi.unstubAllGlobals();
  });
  const rate = TRAINING_SAMPLE_RATE;
  const agreement = () => voice([-0.5, 5, -0.5], { rate, tone: 150 });

  it("opens with a spoken agreement", async () => {
    await expect(createTrainingSet("Me", voice([-4], { rate }), CONSENT_LINE)).rejects.toThrow(/agreement/);
    await expect(createTrainingSet("  ", agreement(), CONSENT_LINE)).rejects.toThrow(/name/);
    const set = await createTrainingSet("Me", agreement(), CONSENT_LINE);
    expect(loadTrainingSets()).toEqual([set]);
    expect(parseTrainingSets([{ ...set, consent: undefined }])).toEqual([]);
  });

  it("keeps good clips, leaves bad ones out and does not take the same audio twice", async () => {
    const { id } = await createTrainingSet("Me", agreement(), CONSENT_LINE);
    const read = await addTrainingAudio(id, voice([-0.5, 5, -0.5], { rate }), "read", "سطر");
    expect([read.added, read.refused]).toEqual([1, []]);
    expect(linesRead(read.set).has("سطر")).toBe(true);
    const talk = voice([-0.5, 4, -2, 5, -0.5], { rate, tone: 210 });
    expect((await addTrainingAudio(id, talk, "talk")).added).toBe(2);
    expect((await addTrainingAudio(id, talk, "file")).added).toBe(0);
    expect(await addTrainingAudio(id, voice([-0.5, 5, -0.5], { rate, noise: 0.05 }), "read", "x")).toMatchObject({ added: 0, refused: ["noisy"] });
    const [set] = loadTrainingSets();
    expect(set.clips.map((c) => c.source)).toEqual(["read", "talk", "talk"]);
    expect(trainingMs(set) / 1000).toBeCloseTo(14.9, 0);
  });

  it("saves the speech, its text and the agreement as files for a trainer", async () => {
    const { id } = await createTrainingSet("Me", agreement(), CONSENT_LINE);
    const { set } = await addTrainingAudio(id, voice([-0.5, 5, -0.5], { rate }), "read", 'قال "أهلاً"، ومشي');
    const zip = await JSZip.loadAsync(await (await exportTrainingSet(set)).arrayBuffer());
    expect(Object.keys(zip.files).filter((f) => !f.endsWith("/")).sort()).toEqual(["about.json", "agreement.wav", "clips/0001.wav", "metadata.csv"]);
    expect(decodeWav(await zip.file("clips/0001.wav")!.async("uint8array")).sampleRate).toBe(rate);
    expect((await zip.file("metadata.csv")!.async("string")).split("\n")[1]).toMatch(/^clips\/0001\.wav,"قال ""أهلاً""، ومشي",ar,,5\.\d\d,read,/);
  });

  it("removes one clip, or all of them with the agreement", async () => {
    const { id } = await createTrainingSet("Me", agreement(), CONSENT_LINE);
    const { set } = await addTrainingAudio(id, voice([-0.5, 4, -2, 5, -0.5], { rate }), "talk");
    expect((await removeTrainingClip(id, set.clips[0].mediaId)).clips).toHaveLength(1);
    expect(await getMediaStore().listMedia()).toHaveLength(2);
    await removeTrainingSet(id);
    expect(loadTrainingSets()).toEqual([]);
    expect(await getMediaStore().listMedia()).toEqual([]);
  });

  it("is handed to the trainer once, and new recordings make a new voice", async () => {
    const { id } = await createTrainingSet("صوتي My voice", agreement(), CONSENT_LINE);
    const { set } = await addTrainingAudio(id, voice([-0.5, 4, -2, 5, -0.5], { rate, tone: 120 }), "talk");
    let calls: TrainerRequest[] = [];
    const transport = async (r: TrainerRequest) => (calls.push(r), { status: 200, body: new TextEncoder().encode("{}").buffer as ArrayBuffer });
    const first = await startTraining(set, 200, [], undefined, transport);
    expect(first).toMatch(/^My-voice-[a-z0-9]{4}-v1$/);
    expect(calls.map((c) => `${c.method} ${c.path.replace(first, "ID")}`)).toEqual(["POST /v1/voices", "PUT /v1/voices/ID/clips/0001.wav", "PUT /v1/voices/ID/clips/0002.wav", "POST /v1/voices/ID/train"]);
    const sent = calls[0].json as { ownVoice: boolean; fingerprint: string; medianHz: number };
    expect(sent).toMatchObject({ ownVoice: true, kind: "speaking" });
    expect(sent.medianHz).toBeGreaterThan(110);
    expect(sent.medianHz).toBeLessThan(130);

    const made: TrainedModel = { id: first, label: "x", setId: id, fingerprint: sent.fingerprint, minutes: 1, medianHz: 120, epochs: [100], canContinue: true, prepared: true };
    calls = [];
    expect(await startTraining(set, 200, [made], undefined, transport)).toBe(first);
    expect(calls.map((c) => c.path)).toEqual([`/v1/voices/${first}/train`]);

    const more = await addTrainingAudio(id, voice([-0.5, 6, -0.5], { rate, tone: 130 }), "talk");
    expect(await startTraining(more.set, 200, [made], undefined, transport)).toBe(first.replace("-v1", "-v2"));
  });
});

describe("speaking with a trained voice", () => {
  const choice = { id: "Me-v1", epoch: 150, label: "Me", medianHz: 120 };
  const line = (tone: number) => {
    const { samples, sampleRate } = voice([4], { tone });
    return new Uint8Array(encodeWav(samples, sampleRate)).buffer;
  };

  it("asks for each version of Mostafa's voice the way he heard it and called it good", async () => {
    const paths: string[] = [];
    const transport = async (r: TrainerRequest) => (paths.push(r.path), { status: 200, body: r.wav! });
    for (const epoch of [150, 200]) await trainedFinish({ id: "MostafaV2", epoch, label: "MostafaV2", medianHz: null }, false, transport)(line(200));
    expect(paths).toEqual(["/v1/voices/MostafaV2/speak?epoch=150&pitch=4&index=0", "/v1/voices/MostafaV2/speak?epoch=200&pitch=0&index=0.4"]);
  });

  it("moves another voice to the owner's pitch, the same for every line", async () => {
    const paths: string[] = [];
    const transport = async (r: TrainerRequest) => (paths.push(r.path), { status: 200, body: r.wav! });
    const finish = trainedFinish(choice, false, transport);
    await finish(line(240));
    await finish(line(200));
    await trainedFinish(choice, true, transport)(line(240));
    expect(paths).toEqual(["/v1/voices/Me-v1/speak?epoch=150&pitch=-12", "/v1/voices/Me-v1/speak?epoch=150&pitch=-12", "/v1/voices/Me-v1/speak?epoch=150&pitch=0"]);
    expect([pitchShift(130, 120), pitchShift(null, 120), pitchShift(120, null)]).toEqual([0, 0, 0]);
  });

  it("keeps speaking and singing voices apart", async () => {
    const model = (id: string, kind?: "speaking" | "singing"): TrainedModel => ({ id, kind, label: id, setId: "s", fingerprint: "f", minutes: 1, medianHz: 120, epochs: [100], canContinue: false, prepared: true });
    const status = { voices: [model("old"), model("song", "singing")], others: [{ id: "MostafaV1", kind: "singing", epochs: [200] }, { id: "MostafaV2", kind: "speaking", epochs: [200] }, { id: "unsorted", kind: null, epochs: [10] }] } as unknown as TrainerStatus;
    expect(modelsFor(status, "speaking").map((v) => v.id)).toEqual(["old", "MostafaV2"]);
    const rounds = { ...status, others: [{ id: "MostafaV2", kind: "speaking", epochs: [140, 150, 190, 200, 210] }] } as TrainerStatus;
    expect(versionsFor(rounds, "speaking").map(versionName)).toEqual(["MostafaV2, 150 rounds (preferred)", "MostafaV2, 200 rounds", "old, 100 rounds", "MostafaV2, 210 rounds", "MostafaV2, 190 rounds", "MostafaV2, 140 rounds"]);
    expect(modelsFor(status, "singing").map((v) => v.id)).toEqual(["song", "MostafaV1"]);
    expect(modelsFor({ voices: [] } as unknown as TrainerStatus, "speaking")).toEqual([]);

    const paths: string[] = [];
    await trainedFinish({ ...choice, kind: "singing" }, true, async (r) => (paths.push(r.path), { status: 200, body: r.wav! }))(line(200));
    expect(paths).toEqual(["/v1/voices/Me-v1/speak?epoch=150&pitch=0&kind=singing"]);

    const mine = [{ id: "own:1", name: "x", styles: [{ id: "style:1", name: "شرح" }, { id: "style:2", name: "غنا", kind: "singing" }] }] as OwnVoice[];
    const using = (pickedStyle: string | null, kind?: "singing") => narratorOf({ picked: "own:1", pickedStyle, speaking: NATURAL, voices: [], mine, trained: { ...choice, kind } }).trained;
    expect([using(null), using("شرح"), using("غنا", "singing")].every(Boolean)).toBe(true);
    expect([using("غنا"), using(null, "singing"), using("شرح", "singing")]).toEqual([null, null, null]);
  });

  it("says when the trainer is off, and passes on why it refused", async () => {
    const off = async () => {
      throw new VoiceTrainerOffError();
    };
    expect(await trainerStatus(off)).toBeNull();
    const refused = async () => ({ status: 409, body: new TextEncoder().encode('{"error":"Not enough free disk space."}').buffer as ArrayBuffer });
    await expect(trainedFinish(choice, true, refused)(line(120))).rejects.toThrow("Not enough free disk space.");
  });
});
