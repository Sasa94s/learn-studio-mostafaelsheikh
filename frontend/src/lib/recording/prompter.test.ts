import { describe, expect, it } from "vitest";
import { DEFAULT_COURSES } from "@/lib/defaults";
import { createMediaStore, memoryBackend } from "@/lib/media/localStore";
import {
  DEFAULT_PROMPTER,
  ScriptLog,
  VoiceGate,
  advance,
  countWords,
  cuesFromScript,
  cutScript,
  defaultSource,
  lineAt,
  linesFromText,
  loadScriptTrack,
  measureScript,
  parsePrompterSettings,
  parseScriptTrack,
  remainingMs,
  scriptDirection,
  scriptSources,
  stepLine,
} from "./prompter";
import { saveTake } from "./take";

const script = measureScript(linesFromText("one two three four\n\nfive six\nseven eight nine ten"));

describe("script reader", () => {
  it("offers a lesson's scripts, and all of them together when there are several", () => {
    const lesson = DEFAULT_COURSES[0].lessons[0];
    const sources = scriptSources(lesson);
    expect(sources[0].lines[0]).toMatchObject({ segmentId: "seg_1", label: "S02" });
    const concept = lesson.concepts.find((c) => c.videoMeta)!;
    const two = scriptSources({ ...lesson, concepts: [concept, { ...concept, id: "second" }] });
    expect(two.map((s) => s.id)).toEqual([concept.id, "second", "lesson"]);
    expect(two[2].lines).toHaveLength(two[0].lines.length * 2);
    expect(defaultSource(two, { conceptId: "second" } as never)).toBe("second");
    expect(defaultSource(two, null)).toBe(concept.id);
    expect(scriptSources(null)).toEqual([]);
  });

  it("counts Arabic and English words and reads mixed lines right to left", () => {
    expect(countWords("الـ client يعمل retry … !")).toBe(4);
    expect(scriptDirection([{ text: "Idempotency يعني إيه؟" }])).toBe("rtl");
    expect(scriptDirection([{ text: "Hello" }])).toBe("ltr");
  });

  it("moves through the script by words per minute and stops at the end", () => {
    expect(script.offsets).toEqual([0, 4, 6, 10]);
    const p = advance(script, 0, 30_000, 10);
    expect(p).toBe(5);
    expect(lineAt(script, p)).toEqual({ index: 1, fraction: 0.5 });
    expect(advance(script, 0, 3_600_000, 100)).toBe(10);
    expect(lineAt(script, 10)).toEqual({ index: 2, fraction: 1 });
    expect(remainingMs(script, 5, 10)).toBe(30_000);
    expect(lineAt(measureScript([]), 0).index).toBe(-1);
  });

  it("steps by line, going back to the start of the line first", () => {
    expect(stepLine(script, 1, 1)).toBe(4);
    expect(stepLine(script, 9, 1)).toBe(10);
    expect(stepLine(script, 5, -1)).toBe(4);
    expect(stepLine(script, 4, -1)).toBe(0);
  });

  it("logs when each line was read, with skipped lines out and repeated lines in", () => {
    const log = new ScriptLog(script, { wordsPerMinute: 100, conceptId: "c1" });
    log.mark(0, 0);
    log.mark(3, 1500);
    log.mark(4, 2000); // passed over on the way to the last line
    log.mark(6, 2100);
    log.mark(0, 4000); // read the first line again
    log.mark(10, 6000); // the end: silence after this belongs to no line
    expect(log.finish(9000)).toEqual({
      version: 1,
      language: "en",
      conceptId: "c1",
      wordsPerMinute: 100,
      lines: [
        { text: "one two three four", startMs: 0, endMs: 2000 },
        { text: "seven eight nine ten", startMs: 2100, endMs: 4000 },
        { text: "one two three four", startMs: 4000, endMs: 6000 },
      ],
    });
    expect(new ScriptLog(script, { wordsPerMinute: 100 }).finish(1000)).toBeNull();
  });

  it("saves the script track with the take and reads it back", async () => {
    const store = createMediaStore(memoryBackend());
    const log = new ScriptLog(script, { wordsPerMinute: 100 });
    log.mark(0, 0);
    const result = { startedAt: "2026-12-22T08:00:00.000Z", durationMs: 2000, sources: [], cursor: null, warnings: [] };
    const take = await saveTake(store, { ...result, script: log.finish(2000) }, "Take");
    expect((await loadScriptTrack(store, take.script!))?.lines).toHaveLength(1);
    expect((await saveTake(store, result, "Take")).script).toBeUndefined();
    expect(parseScriptTrack({ version: 2, lines: [] })).toBeNull();
  });

  it("lists a line said again once, at the try that is used", () => {
    const script = measureScript(linesFromText("one two three\nfour five six"));
    const log = new ScriptLog(script, { wordsPerMinute: 120 });
    log.mark(0, 0);
    log.mark(3, 2000);
    expect(log.startOf(1)).toBe(2000);
    log.restart(3, 5000);
    expect(log.startOf(1)).toBe(5000);
    const track = log.finish(8000)!;
    expect(track.lines).toHaveLength(3);
    expect(cutScript(track, [{ startMs: 0, endMs: 2000 }, { startMs: 5000, endMs: 8000 }]).lines).toMatchObject([
      { text: "one two three", startMs: 0, endMs: 2000 },
      { text: "four five six", startMs: 2000, endMs: 5000 },
    ]);
  });

  it("makes readable caption cues inside each line's time, moved to the playhead", () => {
    const text = "word ".repeat(40).trim();
    const cues = cuesFromScript(
      { version: 1, language: "en", wordsPerMinute: 100, lines: [{ text, startMs: 1000, endMs: 21_000 }] },
      5000,
      { maxCharsPerLine: 20, maxLines: 2, maxDurationSec: 6, breakOnPauseSec: 0.7 },
      "q"
    );
    expect(cues.length).toBeGreaterThan(3);
    expect(cues[0].startSec).toBe(6);
    expect(cues[cues.length - 1].endSec).toBeCloseTo(26);
    expect(cues.every((c) => c.text.length <= 40 && !("words" in c))).toBe(true);
    expect(new Set(cues.map((c) => c.id)).size).toBe(cues.length);
  });

  it("opens the voice gate on speech, holds it between words and closes it in silence", () => {
    const gate = new VoiceGate();
    let t = 0;
    const feed = (level: number, ms: number) => {
      let open = false;
      for (const end = t + ms; t < end; t += 16) open = gate.feed(level, t);
      return open;
    };
    expect(feed(0.004, 1000)).toBe(false);
    expect(feed(0.1, 5000)).toBe(true);
    expect(feed(0.004, 300)).toBe(true);
    expect(feed(0.004, 500)).toBe(false);
    // A steady fan is not speech once the gate has learned it.
    expect(feed(0.02, 20_000)).toBe(false);
    expect(feed(0.1, 200)).toBe(true);
  });

  it("repairs stored settings", () => {
    expect(parsePrompterSettings("nope")).toEqual(DEFAULT_PROMPTER);
    expect(parsePrompterSettings(JSON.stringify({ wpm: 900, fontPx: 5, follow: "x", ownText: { a: "t", b: 3 } }))).toMatchObject({ wpm: 220, fontPx: 24, follow: "steady", ownText: { a: "t" } });
  });
});
