import { describe, expect, it } from "vitest";
import vm from "node:vm";
import JSZip from "jszip";
import type { Lesson } from "@/types/course";
import { DEFAULT_COURSES } from "@/lib/defaults";
import { checkpointToStopAt, normalizeForSearch, searchTranscript, seekLimit } from "@/lib/interactive/player";
import { buildImsManifest, buildLessonScript, buildScormZip, compileScormFiles, escapeXml, manifestId, scormLessonData } from "./package";
import { SCORM_PLAYER_JS } from "./playerScript";

function sampleLesson(): Lesson {
  const base = DEFAULT_COURSES[0].lessons[0];
  const concepts = base.concepts.map((c) =>
    c.videoMeta
      ? {
          ...c,
          videoMeta: {
            ...c.videoMeta,
            interactions: {
              chapters: [{ id: "ch1", atSec: 0, title: "البداية" }],
              quizzes: [
                {
                  id: "cp1",
                  atSec: 5,
                  title: "Check <one>",
                  required: true,
                  questions: [{ id: "q1", prompt: "</script><b>x</b>", multiSelect: false, correctOptionIds: ["o1"], options: [{ id: "o1", text: "نعم", explanation: "" }, { id: "o2", text: "لا", explanation: "" }] }],
                },
              ],
              hotspots: [],
            },
          },
        }
      : c
  );
  return { ...base, titleAr: "درس & <تجربة>", concepts };
}

function loadPlayer(): Record<string, (...args: unknown[]) => unknown> {
  const ctx: Record<string, unknown> = { URL };
  ctx.globalThis = ctx;
  vm.runInNewContext(SCORM_PLAYER_JS, ctx);
  return ctx.LS as Record<string, (...args: unknown[]) => unknown>;
}

describe("SCORM 1.2 package", () => {
  it("writes a manifest with escaped titles, the SCO and every file", () => {
    const lesson = sampleLesson();
    const xml = buildImsManifest(scormLessonData(lesson, { masteryScore: 80 }));
    expect(xml).toContain("<schemaversion>1.2</schemaversion>");
    expect(xml).toContain('adlcp:scormtype="sco" href="index.html"');
    expect(xml).toContain("درس &amp; &lt;تجربة&gt;");
    expect(xml).toContain("<adlcp:masteryscore>80</adlcp:masteryscore>");
    for (const f of ["index.html", "player.js", "lesson.js", "styles.css"]) expect(xml).toContain(`<file href="${f}"/>`);
    expect(buildImsManifest(scormLessonData(lesson))).not.toContain("masteryscore");
  });

  it("keeps the content-source badge", () => {
    const lesson = sampleLesson();
    expect(scormLessonData({ ...lesson, contentSource: "ai-generated" }).badgeAr).toBe("مولّد بالذكاء الاصطناعي");
    expect(scormLessonData({ ...lesson, contentSource: "human-supervised" }).badgeAr).toBe("بإشراف مصطفى");
  });

  it("inlines lesson data that cannot close the script tag", () => {
    const script = buildLessonScript(scormLessonData(sampleLesson()));
    expect(script).not.toContain("</script>");
    const ctx: Record<string, unknown> = { window: {} };
    vm.runInNewContext(script, ctx);
    const data = (ctx.window as { LS_LESSON: ReturnType<typeof scormLessonData> }).LS_LESSON;
    const video = data.concepts.find((c) => c.video)?.video;
    expect(video?.quizzes[0].questions[0].prompt).toBe("</script><b>x</b>");
  });

  it("builds the same bytes every time with the manifest at the root", async () => {
    const lesson = sampleLesson();
    const a = await buildScormZip(lesson);
    const b = await buildScormZip(lesson);
    expect(Buffer.from(a.bytes).equals(Buffer.from(b.bytes))).toBe(true);
    const zip = await JSZip.loadAsync(a.bytes);
    expect(Object.keys(zip.files).sort()).toEqual(["imsmanifest.xml", "index.html", "lesson.js", "player.js", "styles.css"]);
    expect(compileScormFiles(lesson)["index.html"]).toContain("Content-Security-Policy");
  });

  it("makes safe identifiers and XML", () => {
    expect(manifestId("1 lesson/ä")).toBe("_1_lesson__");
    expect(escapeXml("a\u0001\"'")).toBe("a&quot;&apos;");
  });
});

describe("SCORM player rules match the studio player", () => {
  const LS = loadPlayer();
  it("normalizes and searches the same way", () => {
    for (const text of ["المُدخَلاتُ", "أحمد إلى مدرسة", "ـــطويل  Hello"]) expect(LS.normalize(text)).toBe(normalizeForSearch(text));
    const segs = [
      { id: "s1", startSec: 0, endSec: 5, spokenText: "أول حاجة نفهم الدّالة" },
      { id: "s2", startSec: 5, endSec: 9, spokenText: "نكتب الداله" },
    ];
    const studio = searchTranscript(segs as never, "الدالة").map((h) => h.segmentId);
    const player = LS.search(segs.map((s) => ({ id: s.id, startSec: s.startSec, text: s.spokenText })), "الدالة");
    expect(player).toEqual(studio);
  });
  it("stops at checkpoints and limits seeking the same way", () => {
    const quizzes = [
      { id: "a", atSec: 10, required: true, title: "", questions: [] },
      { id: "b", atSec: 0, required: false, title: "", questions: [] },
    ];
    const cases: [number, number, string[]][] = [
      [0, 0.25, []],
      [0, 25, ["b"]],
      [9.75, 10, ["b"]],
      [25, 5, []],
    ];
    for (const [prev, next, done] of cases) {
      const answered = Object.fromEntries(done.map((d) => [d, true]));
      expect(LS.stopAt(quizzes, prev, next, answered)).toBe(checkpointToStopAt(quizzes, prev, next, new Set(done))?.id ?? null);
      expect(LS.seekLimit(quizzes, 30, answered)).toBe(seekLimit(quizzes, 30, new Set(done)));
    }
  });
  it("refuses unsafe links", () => {
    expect(LS.safeUrl("javascript:alert(1)")).toBeNull();
    expect(LS.safeUrl("https://example.com")).toBe("https://example.com/");
  });
});
