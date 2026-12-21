import { describe, expect, it } from "vitest";
import type { ScriptSegment, VideoHotspot, VideoInteractions, VideoQuizCheckpoint } from "@/types/course";
import {
  activeHotspots,
  chapterAt,
  checkpointToStopAt,
  gradeQuiz,
  interactionProblems,
  normalizeForSearch,
  overallPercent,
  resolveHotspot,
  safeHotspotUrl,
  searchTranscript,
  seekLimit,
} from "./player";

const q = (id: string, correct: string[], multi = false) => ({
  id,
  prompt: "سؤال",
  multiSelect: multi,
  correctOptionIds: correct,
  options: [
    { id: "a", text: "A", explanation: "" },
    { id: "b", text: "B", explanation: "" },
  ],
});

const cp = (id: string, atSec: number, required = true): VideoQuizCheckpoint => ({ id, atSec, title: id, required, questions: [q(`${id}q`, ["a"])] });

const hotspot = (patch: Partial<VideoHotspot> = {}): VideoHotspot => ({
  id: "h1",
  startSec: 2,
  endSec: 5,
  label: "Open the docs",
  x: 0.1,
  y: 0.1,
  w: 0.3,
  h: 0.2,
  pauseUntilClicked: false,
  action: { kind: "seek", toSec: 8 },
  ...patch,
});

describe("checkpointToStopAt", () => {
  const quizzes = [cp("late", 20), cp("early", 10)];
  it("stops at the first checkpoint crossed while playing forward", () => {
    expect(checkpointToStopAt(quizzes, 9.75, 10, new Set())?.id).toBe("early");
    expect(checkpointToStopAt(quizzes, 9, 9.75, new Set())).toBeNull();
  });
  it("stops at the earliest unanswered checkpoint on a long seek forward", () => {
    expect(checkpointToStopAt(quizzes, 0, 25, new Set())?.id).toBe("early");
    expect(checkpointToStopAt(quizzes, 0, 25, new Set(["early"]))?.id).toBe("late");
  });
  it("never stops when going back or for answered checkpoints", () => {
    expect(checkpointToStopAt(quizzes, 25, 5, new Set())).toBeNull();
    expect(checkpointToStopAt(quizzes, 9, 11, new Set(["early"]))).toBeNull();
  });
  it("asks a checkpoint at 0s when playback starts", () => {
    expect(checkpointToStopAt([cp("start", 0)], 0, 0.25, new Set())?.id).toBe("start");
  });
});

describe("seekLimit", () => {
  it("blocks seeking past an unanswered required checkpoint only", () => {
    const quizzes = [cp("a", 10), cp("b", 5, false)];
    expect(seekLimit(quizzes, 30, new Set())).toBe(10);
    expect(seekLimit(quizzes, 30, new Set(["a"]))).toBe(30);
  });
});

describe("grading", () => {
  it("grades single and multi select, and averages checkpoints", () => {
    const g = gradeQuiz([q("1", ["a"]), q("2", ["a", "b"], true)], { "1": ["a"], "2": ["b"] });
    expect(g).toMatchObject({ score: 1, total: 2, percent: 50 });
    const quizzes = [cp("a", 1), cp("b", 2)];
    expect(overallPercent(quizzes, { a: { checkpointId: "a", score: 1, total: 1, answeredAt: "" } })).toBe(50);
    expect(overallPercent([], {})).toBe(100);
  });
});

describe("hotspots", () => {
  it("shows from start to end", () => {
    expect(activeHotspots([hotspot()], 1.9)).toHaveLength(0);
    expect(activeHotspots([hotspot()], 2)).toHaveLength(1);
    expect(activeHotspots([hotspot()], 5)).toHaveLength(0);
  });
  it("only opens http and https links", () => {
    expect(safeHotspotUrl("https://mostafaelsheikh.com/x")).toBe("https://mostafaelsheikh.com/x");
    expect(safeHotspotUrl("javascript:alert(1)")).toBeNull();
    expect(safeHotspotUrl("data:text/html,hi")).toBeNull();
    expect(resolveHotspot(hotspot({ action: { kind: "link", url: "javascript:alert(1)" } }), [])).toBeNull();
  });
  it("jumps to a chapter or a time", () => {
    const chapters = [{ id: "c1", atSec: 12, title: "Two" }];
    expect(resolveHotspot(hotspot({ action: { kind: "chapter", chapterId: "c1" } }), chapters)).toEqual({ seekTo: 12 });
    expect(resolveHotspot(hotspot(), chapters)).toEqual({ seekTo: 8 });
  });
});

describe("chapters and transcript", () => {
  it("finds the current chapter", () => {
    const chapters = [
      { id: "b", atSec: 10, title: "B" },
      { id: "a", atSec: 0, title: "A" },
    ];
    expect(chapterAt(chapters, 5)?.id).toBe("a");
    expect(chapterAt(chapters, 10)?.id).toBe("b");
  });
  it("folds Arabic letters and tashkeel for search", () => {
    expect(normalizeForSearch("المُدخَلاتُ")).toBe("المدخلات");
    expect(normalizeForSearch("أحمد إلى مدرسة")).toBe(normalizeForSearch("احمد الي مدرسه"));
    const segs = [
      { id: "s2", startSec: 10, spokenText: "نكتب الدالة بعد كده" },
      { id: "s1", startSec: 0, spokenText: "أول حاجة نفهم الدّالة" },
    ] as ScriptSegment[];
    expect(searchTranscript(segs, "الدالة").map((h) => h.segmentId)).toEqual(["s1", "s2"]);
    expect(searchTranscript(segs, "اول الداله").map((h) => h.segmentId)).toEqual(["s1"]);
    expect(searchTranscript(segs, "  ")).toEqual([]);
  });
});

describe("interactionProblems", () => {
  it("accepts a valid setup and reports each problem", () => {
    const ok: VideoInteractions = { chapters: [{ id: "c1", atSec: 0, title: "Intro" }], quizzes: [cp("a", 10)], hotspots: [hotspot()] };
    expect(interactionProblems(ok, 30)).toEqual([]);
    const bad: VideoInteractions = {
      chapters: [{ id: "c1", atSec: 40, title: "" }],
      quizzes: [{ ...cp("a", 50), questions: [] }],
      hotspots: [hotspot({ label: "", x: 0.9, w: 0.3, action: { kind: "link", url: "ftp://x" } })],
    };
    const problems = interactionProblems(bad, 30);
    expect(problems.join("\n")).toMatch(/needs a title/);
    expect(problems.join("\n")).toMatch(/no questions/);
    expect(problems.join("\n")).toMatch(/inside the stage/);
    expect(problems.join("\n")).toMatch(/https:\/\//);
  });
});

describe("interactions on the timeline", async () => {
  const { createScene, normalizeScene } = await import("@/lib/timeline");
  const { interactionsForConcept, interactionsFromScene, sceneWithInteractions } = await import("./timeline");
  const interactions: VideoInteractions = {
    chapters: [{ id: "ch1", atSec: 0, title: "Intro" }],
    quizzes: [cp("cp1", 4.5)],
    hotspots: [hotspot({ id: "h1" }), hotspot({ id: "h2", startSec: 3, endSec: 6, action: { kind: "chapter", chapterId: "ch1" } })],
  };

  it("round-trips through a scene, with overlapping hotspots on separate tracks", () => {
    const scene = sceneWithInteractions(createScene({ conceptId: "c1", durationMs: 10_000 }), interactions);
    expect(scene.tracks.filter((t) => t.kind === "interaction")).toHaveLength(2);
    expect(scene.markers.map((m) => m.kind)).toEqual(["chapter", "quiz"]);
    const back = interactionsFromScene(normalizeScene(JSON.parse(JSON.stringify(scene)))!);
    expect(back).toEqual(interactions);
  });

  it("keeps other markers and tracks when rewriting", () => {
    const base = createScene({ durationMs: 10_000 });
    base.markers.push({ id: "m1", timeMs: 100, label: "note", kind: "marker", payload: {} });
    const scene = sceneWithInteractions(sceneWithInteractions(base, interactions), { chapters: [], quizzes: [], hotspots: [] });
    expect(scene.markers.map((m) => m.id)).toEqual(["m1"]);
    expect(scene.tracks).toHaveLength(base.tracks.length);
  });

  it("prefers the concept's scene once it holds interactions", () => {
    const concept = { id: "c1", title: "", type: "video-reading", estimatedMinutes: 1, readingMarkdown: "", videoMeta: { durationSec: 10, audioPath: "path-a-human-recording", scriptSegments: [], diagramSnippet: "", interactions: { chapters: [], quizzes: [cp("own", 1)], hotspots: [] } } } as const;
    expect(interactionsForConcept({}, concept as never).quizzes[0].id).toBe("own");
    const scene = sceneWithInteractions(createScene({ conceptId: "c1" }), interactions);
    expect(interactionsForConcept({ video: { version: 1, scenes: [scene] } }, concept as never).quizzes[0].id).toBe("cp1");
  });
});
