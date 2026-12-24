import { describe, expect, it } from "vitest";
import type { SubtitleSegment } from "@/types/cinema";
import { exportCaptions, parseCaptions } from "@/lib/captions/format";
import {
  SUBTITLE_PRESETS,
  distributeWords,
  layoutSubtitle,
  lineRules,
  paginate,
  parseWordTranscript,
  placeSubtitle,
  resolveOverlaps,
  resolveSubtitleStyle,
  safeRect,
  visualOrder,
  wordStates,
  wordWeight,
  wordsFromSpeech,
  wrapWords,
} from "./subtitles";

const seg = (id: string, text: string, startMs: number, endMs: number): SubtitleSegment => ({ id, startMs, endMs, text, words: distributeWords(text, startMs, endMs), stylePresetId: "karaoke" });

describe("word times", () => {
  it("fills the caption exactly, in order, with longer words lasting longer", () => {
    const w = distributeWords("لو الـ idempotency key اتكررت", 1000, 4000);
    expect(w[0].startMs).toBe(1000);
    expect(w[w.length - 1].endMs).toBe(4000);
    w.slice(1).forEach((x, i) => expect(x.startMs).toBe(w[i].endMs));
    const len = (i: number) => w[i].endMs - w[i].startMs;
    expect(len(2)).toBeGreaterThan(len(3));
    expect(len(2)).toBeGreaterThan(len(0));
  });
  it("counts letters without the short vowels, and a pause after a full stop", () => {
    expect(wordWeight("مُحَمَّد")).toBe(wordWeight("محمد"));
    expect(wordWeight("خلاص.")).toBeGreaterThan(wordWeight("خلاص"));
    expect(distributeWords("", 0, 100)).toEqual([]);
    expect(distributeWords("one two", 500, 500).every((w) => w.startMs === 500 && w.endMs === 500)).toBe(true);
  });
  it("takes the voice's times only when it says the same words", () => {
    const spoken = [{ text: "نفس", startMs: 100, endMs: 300 }, { text: "الطلب", startMs: 320, endMs: 800 }];
    expect(wordsFromSpeech("نفس الطلب.", 0, 1000, spoken)).toEqual([{ text: "نفس", startMs: 100, endMs: 300 }, { text: "الطلب.", startMs: 320, endMs: 800 }]);
    expect(wordsFromSpeech("نفس المبلغ", 0, 1000, spoken)).toBeNull();
    expect(wordsFromSpeech("نفس الطلب", 2000, 3000, spoken)).toBeNull();
  });
});

describe("lines and pages", () => {
  const long = seg("a", "this caption is far too long to be read in two short lines so it has to be shown as several pages one after the other", 0, 8000);
  it("keeps two lines of at most 42 letters, and loses no word", () => {
    const pages = paginate(long, lineRules(16 / 9));
    expect(pages.length).toBeGreaterThan(1);
    for (const p of pages) {
      const lines = wrapWords(p.words, 42);
      expect(lines.length).toBeLessThanOrEqual(2);
      for (const l of lines) expect(l.map((i) => p.words[i].text).join(" ").length).toBeLessThanOrEqual(42);
    }
    expect(pages.flatMap((p) => p.words)).toEqual(long.words);
    expect(pages[0].startMs).toBe(0);
    expect(pages[pages.length - 1].endMs).toBe(8000);
    pages.slice(1).forEach((p, i) => expect(p.startMs).toBe(pages[i].endMs));
  });
  it("uses shorter lines on a tall frame", () => {
    expect(lineRules(9 / 16).maxChars).toBeLessThan(lineRules(16 / 9).maxChars);
    expect(paginate(long, lineRules(9 / 16)).length).toBeGreaterThan(paginate(long, lineRules(16 / 9)).length);
  });
  it("cuts an overlapping caption, and moves one that starts at the same time", () => {
    const out = resolveOverlaps([seg("b", "two words", 1000, 3000), seg("a", "first one here", 0, 2000), seg("c", "same start", 1000, 4000), seg("zero", "nothing", 500, 500)]);
    expect(out.map((s) => [s.id, s.startMs, s.endMs])).toEqual([["a", 0, 1000], ["b", 1000, 3000], ["c", 3000, 4000]]);
    for (const s of out) for (const w of s.words) expect(w.startMs >= s.startMs && w.endMs <= s.endMs).toBe(true);
  });
});

describe("how words look", () => {
  const s = seg("a", "one two three", 0, 3000);
  it.each(SUBTITLE_PRESETS.map((p) => p.id))("%s stays in range at every moment", (id) => {
    const style = resolveSubtitleStyle({ presetId: id });
    for (let t = 0; t <= 3000; t += 33)
      for (const w of wordStates(s, style, t)) {
        for (const v of [w.highlight, w.opacity, w.reveal, w.progress]) expect(v >= 0 && v <= 1).toBe(true);
        expect(w.scale).toBeLessThan(1.4);
      }
  });
  it("fills, pops, types and boxes the word being said", () => {
    const at = (id: string, t: number) => wordStates(s, resolveSubtitleStyle({ presetId: id }), t);
    const [one, two] = s.words;
    const mid = (two.startMs + two.endMs) / 2;
    expect(at("karaoke", mid).map((w) => w.highlight)).toEqual([1, expect.closeTo(0.5, 2), 0]);
    expect(Math.max(...Array.from({ length: 20 }, (_, i) => at("pop", one.startMs + i * 20)[0].scale))).toBeGreaterThan(1.16);
    expect(at("typewriter", mid).map((w) => w.reveal > 0)).toEqual([true, true, false]);
    expect(at("highlight-box", mid)[1].highlight).toBeCloseTo(1, 1);
  });
  it("keeps only values in range from a stored look", () => {
    const st = resolveSubtitleStyle({ presetId: "pop", sizeScale: 99, textColor: "#00f" as never, fontFamily: 'Bad"; x', strokeWidth: NaN });
    expect(st).toMatchObject({ sizeScale: 2.5, textColor: "white", fontFamily: "Bad x", strokeWidth: 0.12 });
    expect(resolveSubtitleStyle({ presetId: "gone" }).motion).toBe("none");
  });
});

describe("where subtitles go", () => {
  const frame = { width: 1920, height: 1080 };
  const safe = safeRect(1920, 1080);
  const inside = (r: { x: number; y: number; w: number; h: number }) => r.x >= safe.x - 0.01 && r.y >= safe.y - 0.01 && r.x + r.w <= safe.x + safe.w + 0.01 && r.y + r.h <= safe.y + safe.h + 0.01;
  it("stays in the safe area", () => {
    expect(inside(placeSubtitle({ x: 1700, y: 1050, w: 600, h: 120 }, frame, []))).toBe(true);
    expect(inside(placeSubtitle({ x: -50, y: -50, w: 600, h: 120 }, frame, []))).toBe(true);
  });
  it("moves off the presenter and a lower third to the nearest free place", () => {
    const third = { x: 100, y: 840, w: 900, h: 140 };
    const face = { x: 700, y: 300, w: 500, h: 380 };
    const got = placeSubtitle({ x: 600, y: 860, w: 700, h: 120 }, frame, [third, face]);
    for (const a of [third, face]) expect(got.x < a.x + a.w && got.x + got.w > a.x && got.y < a.y + a.h && got.y + got.h > a.y).toBe(false);
    expect(inside(got)).toBe(true);
    expect(got.y).toBeGreaterThan(face.y + face.h - 1);
  });
  it("takes the least covered place when nothing is free", () => {
    const got = placeSubtitle({ x: 600, y: 860, w: 700, h: 120 }, frame, [{ x: 0, y: 0, w: 1920, h: 1080 }]);
    expect(inside(got)).toBe(true);
  });
  it("keeps English words in their own order inside an Arabic line", () => {
    const at = (text: string, dir: "rtl" | "ltr") => {
      const words = text.split(" ").map((t) => ({ text: t }));
      return visualOrder(words.map((_, i) => i), words, dir).map((i) => words[i].text).join(" ");
    };
    expect(at("لو idempotency key اتكررت", "rtl")).toBe("اتكررت idempotency key لو");
    expect(at("version 2 key", "rtl")).toBe("version 2 key");
    expect(at("say أهلا بيك now", "ltr")).toBe("say بيك أهلا now");
  });
  it("reads right to left, and shrinks to fit", () => {
    const words = [{ text: "أأ" }, { text: "بببب" }];
    const measure = (t: string, px: number) => t.length * px * 0.5;
    const base = { fontPx: 40, maxWidth: 1000, padX: 10, padY: 5, rules: { maxLines: 2, maxChars: 42 }, measure };
    const rtl = layoutSubtitle(words, { ...base, direction: "rtl" });
    expect(rtl.words[0].x).toBeGreaterThan(rtl.words[1].x);
    const small = layoutSubtitle(words, { ...base, maxWidth: 100, direction: "ltr" });
    expect(small.fontPx).toBeLessThan(40);
    expect(small.width).toBeLessThanOrEqual(100.01);
  });
});

describe("subtitle files", () => {
  const vtt = "WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.500\nنفس الـ request مرتين\n\n2\n00:00:04.000 --> 00:00:06.250\nline one\nline two\n";
  it.each(["srt", "vtt"] as const)("writes %s that reads back the same", (format) => {
    const cues = parseCaptions(vtt).cues;
    const again = parseCaptions(exportCaptions(cues, format, 42)).cues;
    expect(again.map((c) => [c.startSec, c.endSec, c.text])).toEqual(cues.map((c) => [c.startSec, c.endSec, c.text]));
  });
  it("reads word lists from Whisper and from millisecond services", () => {
    const whisper = parseWordTranscript(JSON.stringify({ segments: [{ start: 0, end: 1.2, text: " نفس الطلب", words: [{ word: " نفس", start: 0, end: 0.5 }, { word: " الطلب", start: 0.5, end: 1.2 }] }, { start: 2, end: 4, text: "no word times" }] }));
    expect(whisper.cues.map((c) => c.words!.length)).toEqual([2, 3]);
    expect(whisper.cues[0].words![1]).toMatchObject({ text: "الطلب", startSec: 0.5, endSec: 1.2 });
    const flat = parseWordTranscript('[{"text":"b","startMs":900,"endMs":1200},{"text":"a","startMs":0,"endMs":800},{"text":"bad"}]');
    expect(flat.words.map((w) => [w.text, w.startSec])).toEqual([["a", 0], ["b", 0.9]]);
    expect(flat.skipped).toBe(1);
    expect(() => parseWordTranscript("nope")).toThrow(/readable JSON/);
    expect(parseWordTranscript("null").words).toEqual([]);
  });
});
