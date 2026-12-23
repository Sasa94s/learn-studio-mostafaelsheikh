import { describe, expect, it } from "vitest";
import type { PerformanceTrack, VoiceModelVersion } from "@/types/persona";
import { KIT_AVATARS, cloneAvatar, normalizeAvatar, validateAvatar } from "./library";
import {
  avatarsUsingVoice,
  buildScriptPrompt,
  defaultPersona,
  estimateDurationSec,
  lintPerformanceTrack,
  normalizePersona,
  parsePerformanceTrack,
  personaFor,
  sha256OfFile,
  validatePersona,
  validateVoiceModel,
} from "./persona";

const real = defaultPersona("primary-human-3d");
const cartoon = defaultPersona("secondary-cartoon-3d");

const voice = (over: Partial<VoiceModelVersion> = {}): VoiceModelVersion => ({
  id: "voice_1",
  name: "Mostafa",
  versionLabel: "v2",
  engine: "rvc-applio",
  kind: "speaking",
  modelFileName: "mostafa_v2.pth",
  modelSha256: "b".repeat(64),
  consent: { ownVoice: true, confirmedAt: "2026-12-21T12:00:00Z" },
  notes: "",
  createdAt: "2026-12-21T12:00:00Z",
  ...over,
});

describe("persona defaults", () => {
  it("real avatars explain, cartoon avatars ask in a restyled voice", () => {
    expect(real.teaching.dialogueRole).toBe("expert");
    expect(real.delivery.pitchShiftSemitones).toBe(0);
    expect(cartoon.teaching.dialogueRole).toBe("curious-asker");
    expect(cartoon.delivery.pitchShiftSemitones).toBeGreaterThan(0);
    expect(personaFor(KIT_AVATARS[1])).toEqual(cartoon);
  });

  it("normalizes missing and out-of-range values", () => {
    const p = normalizePersona(
      // @ts-expect-error partial, wrong values on purpose
      { speaking: { pacingWpm: 400, englishTermsShare: -1, signaturePhrases: [" يلا بينا ", "", 3] }, delivery: { defaultMood: "angry" } },
      "primary-human-3d"
    );
    expect(p.speaking.pacingWpm).toBe(165);
    expect(p.speaking.englishTermsShare).toBe(0);
    expect(p.speaking.signaturePhrases).toEqual(["يلا بينا"]);
    expect(p.delivery.defaultMood).toBe("neutral");
    expect(p.teaching).toEqual(real.teaching);
  });

  it("a clone keeps the persona and the avatar check runs the persona check", () => {
    const withPersona = { ...cloneAvatar(KIT_AVATARS[0]), persona: { ...real, examples: Array(11).fill({ source: "", text: "x" }) } };
    expect(validateAvatar(withPersona)).toContain("Keep at most 10 examples.");
    const copy = cloneAvatar({ ...withPersona, persona: real });
    expect(normalizeAvatar(copy).persona).toEqual(real);
  });

  it("flags a voice version that left the library", () => {
    const p = { ...cartoon, delivery: { ...cartoon.delivery, voiceModelId: "voice_gone" } };
    expect(validatePersona(p, [voice()])).toContain("The picked voice version is no longer in the voice library.");
    expect(validatePersona({ ...p, delivery: { ...p.delivery, voiceModelId: "voice_1" } }, [voice()])).toEqual([]);
    for (const kind of ["singing", undefined] as const)
      expect(validatePersona({ ...p, delivery: { ...p.delivery, voiceModelId: "voice_1" } }, [voice({ kind })]).join(" ")).toMatch(/not a speaking voice/);
  });
});

describe("voice library", () => {
  it("needs own-voice consent and a hashed .pth", () => {
    expect(validateVoiceModel(voice())).toEqual([]);
    expect(validateVoiceModel(voice({ kind: "singing" }))).toEqual([]);
    expect(validateVoiceModel(voice({ kind: undefined })).join(" ")).toMatch(/speaking or for singing/);
    expect(validateVoiceModel(voice({ consent: { ownVoice: false as true, confirmedAt: "" } })).join(" ")).toMatch(/own voice/);
    expect(validateVoiceModel(voice({ modelFileName: "clip.wav" })).join(" ")).toMatch(/\.pth/);
    expect(validateVoiceModel(voice({ indexFileName: "a.index" })).join(" ")).toMatch(/\.index/);
  });

  it("hashes a file in the browser", async () => {
    const hash = await sha256OfFile(new Blob(["abc"]));
    expect(hash).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("lists the avatars that speak with a version", () => {
    const a = { ...cloneAvatar(KIT_AVATARS[1]), persona: { ...cartoon, delivery: { ...cartoon.delivery, voiceModelId: "voice_1" } } };
    expect(avatarsUsingVoice([KIT_AVATARS[0], a], "voice_1")).toEqual([a]);
  });
});

describe("performance track", () => {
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

  it("passes a clean track and estimates its length", () => {
    expect(lintPerformanceTrack(track, real, cartoon)).toEqual([]);
    expect(estimateDurationSec(track, real, cartoon)).toBeGreaterThan(4);
  });

  it("stops pointing at nothing or at a hidden panel", () => {
    const noTarget = { ...track, beats: [{ ...track.beats[1], pointAt: undefined }] };
    expect(lintPerformanceTrack(noTarget, real, cartoon)[0].message).toMatch(/needs a target/);
    expect(lintPerformanceTrack(track, real, cartoon, ["diagram"])[0].message).toMatch(/hidden/);
    const badWord = { ...track, beats: [{ ...track.beats[1], gestureOnWord: "panel" }] };
    expect(lintPerformanceTrack(badWord, real, cartoon)[0].severity).toBe("error");
  });

  it("warns when a line drifts from the persona", () => {
    const strict = { ...real, speaking: { ...real.speaking, avoidPhrases: ["اشترك دلوقتي"], englishTermsShare: 0.1 } };
    const drift: PerformanceTrack = {
      version: 1,
      beats: [
        { speaker: "primary", text: "اشترك دلوقتي in the course to learn idempotency keys and retries today", mood: "excited", gesture: "open-hands", pauseAfterMs: 0 },
      ],
    };
    const msgs = lintPerformanceTrack(drift, strict, cartoon).map((i) => i.message);
    expect(msgs.some((m) => m.includes("avoids"))).toBe(true);
    expect(msgs.some((m) => m.includes("English words"))).toBe(true);
  });

  it("reads the LLM's answer and builds a prompt with the examples", () => {
    const parsed = parsePerformanceTrack("Here you go:\n```json\n" + JSON.stringify(track) + "\n```");
    expect(parsed).toEqual(track);
    expect(() => parsePerformanceTrack("no json")).toThrow();
    const prompt = buildScriptPrompt({
      lessonNotes: "Idempotency keys",
      primary: { name: "Mostafa", persona: { ...real, examples: [{ source: "Lesson 1", text: "خلّينا نبدأ بالمشكلة" }] } },
      secondary: { name: "AI Mostafa", persona: cartoon },
      forbidSalesFiller: true,
    });
    expect(prompt).toContain("خلّينا نبدأ بالمشكلة");
    expect(prompt).toContain("curious learner");
    expect(prompt).toContain("point-at-target");
    expect(prompt).toContain("No sales filler");
  });
});

describe("voice preview clip", () => {
  const sample = { dataUrl: "data:audio/wav;base64,UklGRg==", durationSec: 4.2, text: "أهلاً بيكم", sha256: "d".repeat(64) };
  it("accepts a stored WAV clip and refuses other audio", () => {
    expect(validateVoiceModel(voice({ previewSample: sample }))).toEqual([]);
    expect(validateVoiceModel(voice({ previewSample: { ...sample, dataUrl: "data:audio/mpeg;base64,AAAA" } })).join(" ")).toMatch(/stored WAV/);
    expect(validateVoiceModel(voice({ previewSample: { ...sample, durationSec: 30 } })).join(" ")).toMatch(/10 seconds/);
  });
});
