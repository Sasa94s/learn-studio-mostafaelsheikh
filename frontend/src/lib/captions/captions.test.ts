import { describe, expect, it } from "vitest";
import type { CaptionTrack, CaptionWord } from "@/types/captions";
import { DEMO_USERS } from "@/lib/auth";
import { createScene, createTrack, addClip } from "@/lib/timeline";
import { exportCaptions, parseCaptions, parseTimestamp } from "./format";
import { activeWordIndex, cueAt, cuesFromWords, markFillers, normalizeWord } from "./words";
import { extractJson, m2mCode, onnxFiles, defaultModel, whisperLanguage, wordsFromChunks } from "./localModels";
import {
  deleteWords,
  fillerWordIds,
  insertCue,
  mergeRanges,
  mergeWithNext,
  rippleTime,
  setCueText,
  setCueTiming,
  splitCue,
} from "./edit";
import { applyTrackGovernance, applyTranslation, directionFor, newCaptionTrack, parseSummary, transcriptText } from "./track";
import { applyCutsToScene, captionTracks, writeCaptionTrack } from "./timeline";

function w(id: string, text: string, startSec: number, endSec: number): CaptionWord {
  return { id, text, startSec, endSec };
}

const WORDS: CaptionWord[] = [
  w("w1", "خلّينا", 0, 0.4),
  w("w2", "نفترض", 0.45, 0.9),
  w("w3", "اممم", 1.0, 1.4),
  w("w4", "إن", 1.5, 1.6),
  w("w5", "عندنا", 1.65, 2.0),
  w("w6", "payments.", 2.05, 2.6),
  w("w7", "لو", 3.6, 3.8),
  w("w8", "اتبعت", 3.85, 4.3),
];

function track(words = WORDS): CaptionTrack {
  return newCaptionTrack({
    id: "cap-ar",
    language: "ar-EG",
    label: "العربية",
    origin: "whisper",
    cues: cuesFromWords(words, { maxCharsPerLine: 42, maxLines: 2, maxDurationSec: 6, breakOnPauseSec: 0.7 }),
  });
}

describe("caption files", () => {
  it("reads VTT and SRT times", () => {
    expect(parseTimestamp("00:01:02.500")).toBe(62.5);
    expect(parseTimestamp("01:02,05")).toBe(62.05);
    expect(parseTimestamp("1:00:00.000")).toBe(3600);
  });

  it("round-trips VTT, strips tags and skips broken blocks", () => {
    const vtt = "WEBVTT\n\nNOTE hi\n\n1\n00:00:00.000 --> 00:00:02.000 align:start\n<v Mostafa>خلّينا</v> نفترض\n\nbroken\n\n00:00:03.000 --> 00:00:02.000\nbackwards\n";
    const { cues, skipped } = parseCaptions(vtt);
    expect(cues).toHaveLength(1);
    expect(cues[0]).toMatchObject({ startSec: 0, endSec: 2, text: "خلّينا نفترض" });
    expect(skipped).toBe(2);
    expect(exportCaptions(cues, "vtt", 42)).toBe("WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nخلّينا نفترض\n");
  });

  it("reads SRT with Windows line ends", () => {
    const srt = "1\r\n00:00:01,000 --> 00:00:02,500\r\nhello\r\nworld\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nagain\r\n";
    const { cues } = parseCaptions(srt);
    expect(cues.map((c) => c.text)).toEqual(["hello world", "again"]);
    expect(exportCaptions(cues, "srt", 42)).toContain("2\n00:00:03,000 --> 00:00:04,000\nagain");
  });
});

describe("whisper words", () => {
  it("reads Whisper's word chunks and fills a missing end", () => {
    const words = wordsFromChunks(
      {
        chunks: [
          { text: " خلّينا", timestamp: [0, 0.4] },
          { text: " ", timestamp: [0.4, 0.5] },
          { text: "نفترض", timestamp: [0.5, null] },
          { text: "إن", timestamp: [1.1, null] },
        ],
      },
      10
    );
    expect(words.map((x) => [x.text, x.startSec, x.endSec])).toEqual([
      ["خلّينا", 10, 10.4],
      ["نفترض", 10.5, 11.1],
      ["إن", 11.1, 11.35],
    ]);
  });

  it("groups words into cues at pauses and sentence ends", () => {
    const cues = track().cues;
    expect(cues.map((c) => c.text)).toEqual(["خلّينا نفترض اممم إن عندنا payments.", "لو اتبعت"]);
    expect(cues[0]).toMatchObject({ startSec: 0, endSec: 2.6 });
  });

  it("splits long text by length", () => {
    const many = Array.from({ length: 20 }, (_, i) => w(`m${i}`, "word", i * 0.2, i * 0.2 + 0.15));
    const cues = cuesFromWords(many, { maxCharsPerLine: 10, maxLines: 2, maxDurationSec: 60, breakOnPauseSec: 5 });
    expect(cues.every((c) => c.text.length <= 20)).toBe(true);
    expect(cues.flatMap((c) => c.words ?? [])).toHaveLength(20);
  });

  it("finds fillers, but keeps يعني inside a sentence", () => {
    expect(normalizeWord("اممممم،")).toBe("امم");
    const marked = markFillers([
      w("a", "هو", 0, 0.2),
      w("b", "يعني", 0.21, 0.4),
      w("c", "كده", 0.41, 0.6),
      w("d", "um", 1.5, 1.7),
      w("e", "يعني", 2.5, 2.8),
    ]);
    expect(marked.map((x) => x.filler)).toEqual([false, false, false, true, true]);
  });

  it("finds the word to highlight", () => {
    const cue = track().cues[0];
    expect(activeWordIndex(cue, 0.1)).toBe(0);
    expect(activeWordIndex(cue, 0.42)).toBe(0);
    expect(activeWordIndex(cue, 2.1)).toBe(5);
    expect(cueAt(track().cues, 3)).toBeUndefined();
  });
});

describe("caption editing", () => {
  it("keeps word timings only when the words are unchanged", () => {
    const t = track();
    const id = t.cues[1].id;
    expect(setCueText(t, id, " لو  اتبعت ").cues[1].words).toHaveLength(2);
    expect(setCueText(t, id, "لو اتبعت مرتين").cues[1].words).toBeUndefined();
  });

  it("never lets a cue overlap its neighbours", () => {
    const t = track();
    const moved = setCueTiming(t, t.cues[1].id, 1, 3.7);
    expect(moved.cues[1].startSec).toBe(2.6);
    const tiny = setCueTiming(t, t.cues[1].id, 4, 4);
    expect(tiny.cues[1].endSec - tiny.cues[1].startSec).toBeCloseTo(0.3);
  });

  it("splits between words and merges back", () => {
    const t = track();
    const split = splitCue(t, t.cues[0].id, 1.5);
    expect(split.cues.map((c) => c.text)).toEqual(["خلّينا نفترض اممم", "إن عندنا payments.", "لو اتبعت"]);
    const merged = mergeWithNext(split, split.cues[0].id);
    expect(merged.cues[0].text).toBe(t.cues[0].text);
    expect(merged.cues[0].words).toHaveLength(6);
  });

  it("inserts a cue in a free gap only", () => {
    const t = track();
    const added = insertCue(t, 1, "hi", 2);
    expect(added.cues[1]).toMatchObject({ startSec: 2.6, endSec: 3.6, text: "hi" });
  });

  it("merges and ripples time ranges", () => {
    const cuts = mergeRanges([{ startSec: 5, endSec: 6 }, { startSec: 1, endSec: 2 }, { startSec: 1.5, endSec: 3 }]);
    expect(cuts).toEqual([{ startSec: 1, endSec: 3 }, { startSec: 5, endSec: 6 }]);
    expect(rippleTime(0.5, cuts)).toBe(0.5);
    expect(rippleTime(2, cuts)).toBe(1);
    expect(rippleTime(4, cuts)).toBe(2);
    expect(rippleTime(7, cuts)).toBe(4);
  });

  it("text-based editing cuts deleted words and closes the gap", () => {
    const t = { ...track(), cues: track().cues.map((c) => ({ ...c, words: markFillers(c.words ?? []) })) };
    const ids = fillerWordIds(t);
    expect([...ids]).toEqual(["w3"]);
    const { track: edited, cuts } = deleteWords(t, ids);
    expect(cuts).toEqual([{ startSec: 1, endSec: 1.4 }]);
    expect(edited.cues[0].text).toBe("خلّينا نفترض إن عندنا payments.");
    expect(edited.cues[0].endSec).toBeCloseTo(2.2);
    expect(edited.cues[1].startSec).toBeCloseTo(3.2);
  });

  it("deleting neighbouring words also removes the silence between them", () => {
    const { cuts } = deleteWords(track(), new Set(["w7", "w8"]));
    expect(cuts).toEqual([{ startSec: 3.6, endSec: 4.3 }]);
    const { cuts: two } = deleteWords(track(), new Set(["w4", "w5"]));
    expect(two).toEqual([{ startSec: 1.5, endSec: 2 }]);
  });
});

describe("on-device models", () => {
  it("lists the files each device needs", () => {
    expect(onnxFiles(defaultModel("transcribe"), "webgpu")).toEqual([
      "onnx/encoder_model_fp16.onnx",
      "onnx/decoder_model_merged_q4.onnx",
    ]);
    expect(onnxFiles(defaultModel("translate"), "wasm")).toEqual([
      "onnx/encoder_model_quantized.onnx",
      "onnx/decoder_model_merged_quantized.onnx",
    ]);
    expect(onnxFiles(defaultModel("summarize"), "wasm")).toEqual(["onnx/model_q4.onnx"]);
  });

  it("maps language tags", () => {
    expect(whisperLanguage("ar-EG")).toBe("arabic");
    expect(m2mCode("ar-EG")).toBe("ar");
    expect(m2mCode("xx")).toBeUndefined();
  });

  it("pulls JSON out of a chatty answer", () => {
    expect(extractJson('Sure!\n```json\n{"title": "a {b}", "chapters": []}\n```')).toEqual({ title: "a {b}", chapters: [] });
    expect(extractJson("no json")).toBeNull();
    expect(extractJson('{"broken": ')).toBeNull();
  });
});

describe("tracks, governance and translation", () => {
  it("sets right-to-left for Arabic and starts AI-generated", () => {
    expect(directionFor("ar-EG")).toBe("rtl");
    expect(directionFor("en")).toBe("ltr");
    const t = track();
    expect(t.contentSource).toBe("ai-generated");
    expect(t.style.highlightWords).toBe(true);
  });

  it("only owner or reviewer can approve, and edits send it back", () => {
    const t = { ...track(), contentSource: "human-supervised" as const };
    const byAuthor = applyTrackGovernance(null, t, DEMO_USERS.author);
    expect(byAuthor.track.contentSource).toBe("ai-generated");
    const byOwner = applyTrackGovernance(null, t, DEMO_USERS.owner, "2026-12-21T00:00:00Z");
    expect(byOwner.track.reviewerSignoff?.reviewerName).toBe("Mostafa ElSheikh");
    const edited = applyTrackGovernance(byOwner.track, { ...byOwner.track, cues: [] }, DEMO_USERS.author);
    expect(edited.track.contentSource).toBe("ai-generated");
    expect(edited.track.reviewerSignoff).toBeUndefined();
    expect(edited.notice).toContain("Edited after review");
    const pipeline = applyTrackGovernance(null, t, DEMO_USERS.ai_pipeline);
    expect(pipeline.track.contentSource).toBe("ai-generated");
  });

  it("translation keeps cue times, drops words and is AI-generated", () => {
    const src = { ...track(), contentSource: "human-supervised" as const };
    const { track: en, missing } = applyTranslation(src, "en", "English", { [src.cues[0].id]: "Let's assume we have payments." });
    expect(en.direction).toBe("ltr");
    expect(en.contentSource).toBe("ai-generated");
    expect(en.sourceTrackId).toBe(src.id);
    expect(en.cues[0]).toEqual({ id: src.cues[0].id, startSec: 0, endSec: 2.6, text: "Let's assume we have payments." });
    expect(missing).toEqual([src.cues[1].id]);
    expect(en.cues[1].text).toBe(src.cues[1].text);
  });

  it("checks the drafted chapters", () => {
    expect(transcriptText(track())).toBe("[0] خلّينا نفترض اممم إن عندنا payments.\n[3] لو اتبعت");
    const s = parseSummary(
      {
        title: " Idempotency ",
        description: "d",
        chapters: [
          { startSec: 40, title: "B" },
          { startSec: 5, title: "A" },
          { startSec: 45, title: "too close" },
          { startSec: 999, title: "past the end" },
          { title: "no time" },
        ],
      },
      120
    );
    expect(s).toEqual({
      title: "Idempotency",
      description: "d",
      chapters: [
        { startSec: 0, title: "A" },
        { startSec: 40, title: "B" },
      ],
      contentSource: "ai-generated",
    });
    expect(parseSummary({ description: "no title" }, 10)).toBeNull();
  });
});

describe("captions on the timeline", () => {
  it("writes and reads a caption track with word timings", () => {
    const scene = writeCaptionTrack(createScene({ durationMs: 1000 }), track());
    const timelineTrack = scene.tracks.find((t) => t.id === "cap-ar");
    expect(timelineTrack?.kind).toBe("caption");
    expect(timelineTrack?.captions?.direction).toBe("rtl");
    expect(scene.durationMs).toBe(4300);
    const [read] = captionTracks(scene);
    expect(read.cues.map((c) => c.text)).toEqual(track().cues.map((c) => c.text));
    expect(read.cues[1].words?.[1]).toMatchObject({ text: "اتبعت", startSec: 3.85, endSec: 4.3 });
  });

  it("text-based editing ripples every track, captions included", () => {
    let scene = writeCaptionTrack(createScene({ durationMs: 6000 }), track());
    const audio = { ...createTrack("audio"), id: "aud" };
    scene = { ...scene, tracks: [audio, ...scene.tracks] };
    scene = addClip(scene, "aud", {
      id: "a1",
      kind: "audio",
      startMs: 0,
      durationMs: 5000,
      sourceInMs: 0,
      speed: 1,
      payload: { media: { mediaId: "m", sha256: "a".repeat(64), durationMs: 5000, mimeType: "audio/wav" }, volume: 1, fadeInMs: 0, fadeOutMs: 0 },
    });
    const [captions] = captionTracks(scene);
    const { cuts } = deleteWords(captions, new Set(["w3", "w7"]));
    const edited = applyCutsToScene(scene, cuts);
    const audioClips = edited.tracks.find((t) => t.id === "aud")!.clips;
    expect(audioClips.reduce((sum, c) => sum + c.durationMs, 0)).toBe(5000 - 400 - 200);
    const [after] = captionTracks(edited);
    expect(after.cues.map((c) => c.text)).toEqual(["خلّينا نفترض", "إن عندنا payments.", "اتبعت"]);
  });
});
