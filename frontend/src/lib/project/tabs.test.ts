import { describe, expect, it } from "vitest";
import { DEFAULT_COURSES, DEFAULT_PRESETS } from "@/lib/defaults";
import { createHistory, createScene, normalizeLessonVideo, pushHistory } from "@/lib/timeline";
import "@/lib/timeline/kinds";
import { resumeTimeline } from "./canvasMemory";
import { newProject } from "./project";
import { parseSession } from "./store";
import { NO_TABS, activateTab, activeTab, closeTab, fromSession, moveTab, neighbourTab, openTab, replaceTab, toSession, updateTab, type TabsState } from "./tabs";

const make = (id: string) => ({ ...newProject({ name: id, templateId: "blank", aspectRatio: "16:9", base: DEFAULT_PRESETS[0] }), id });
const [a, b, c, d] = ["a", "b", "c", "d"].map(make);
const ids = (s: TabsState) => s.tabs.map((t) => t.project.id).join("");
const abc = [a, b, c].reduce(openTab, NO_TABS);

describe("project tabs", () => {
  it("opens next to the current tab, and shows a project that is already open", () => {
    expect([ids(abc), abc.activeId]).toEqual(["abc", "c"]);
    expect(ids(openTab(activateTab(abc, "a"), d))).toBe("adbc");
    const edited = updateTab(abc, "a", (t) => ({ ...t, dirty: true }));
    const again = openTab(edited, a);
    expect([ids(again), again.activeId, activeTab(again)?.dirty]).toEqual(["abc", "a", true]);
  });

  it("shows the tab that takes a closed one's place, and leaves the shown tab alone otherwise", () => {
    expect(closeTab(activateTab(abc, "b"), "b").activeId).toBe("c");
    expect(closeTab(abc, "c").activeId).toBe("b");
    expect(closeTab(abc, "a").activeId).toBe("c");
    expect(closeTab(activateTab(abc, null), "a").activeId).toBeNull();
    expect(closeTab(openTab(NO_TABS, a), "a")).toEqual(NO_TABS);
  });

  it("goes round at the ends, and from the start screen to the first or last tab", () => {
    expect(neighbourTab(abc, 1)).toBe("a");
    expect(neighbourTab(abc, -1)).toBe("b");
    expect(neighbourTab(activateTab(abc, null), 1)).toBe("a");
    expect(neighbourTab(openTab(NO_TABS, a), 1)).toBeNull();
  });

  it("moves tabs within the row", () => {
    expect(ids(moveTab(abc, "a", 2))).toBe("bca");
    expect(ids(moveTab(abc, "c", -5))).toBe("cab");
    expect(moveTab(abc, "a", 0)).toBe(abc);
  });

  it("replaces a project in place with a fresh canvas", () => {
    const s = replaceTab(updateTab(abc, "c", (t) => ({ ...t, dirty: true })), "c", d);
    expect([ids(s), s.activeId, activeTab(s)?.dirty, activeTab(s)?.revision]).toEqual(["abd", "d", false, 1]);
  });

  it("ignores edits for a tab that was closed", () => {
    expect(updateTab(abc, "zz", (t) => ({ ...t, dirty: true }))).toBe(abc);
  });
});

describe("the stored session", () => {
  it("brings back every tab with its unsaved mark", () => {
    const s = updateTab(activateTab(abc, "b"), "a", (t) => ({ ...t, dirty: true }));
    expect(fromSession(parseSession(JSON.parse(JSON.stringify(toSession(s))))!)).toEqual(JSON.parse(JSON.stringify(s)));
  });

  it("reads a session from before tabs", () => {
    expect(parseSession({ project: a, dirty: true })).toEqual({ tabs: [{ project: a, dirty: true }], activeId: "a" });
    expect(parseSession({ project: null, dirty: false })).toEqual({ tabs: [], activeId: null });
  });

  it("drops damaged and repeated projects", () => {
    const r = parseSession({ tabs: [{ project: { id: "x" } }, null, { project: a }, { project: a }], activeId: "x" });
    expect(r).toEqual({ tabs: [{ project: a, dirty: false }], activeId: "a" });
    expect(parseSession({ tabs: [null], activeId: null })).toBeNull();
  });
});

describe("the timeline of a tab that is shown again", () => {
  const lesson = { ...DEFAULT_COURSES[0].lessons[0], video: undefined };
  const video = normalizeLessonVideo({ version: 1, scenes: [createScene({ title: "One" })] });
  const edited = pushHistory(createHistory(normalizeLessonVideo(undefined)), video);
  const memory = { lessonId: lesson.id, history: edited, sceneId: null, timeMs: 400 };

  it("keeps undo while the lesson is as the tab left it", () => {
    expect(resumeTimeline(memory, { ...lesson, video: JSON.parse(JSON.stringify(video)) })).toBe(memory);
    expect(resumeTimeline({ ...memory, history: createHistory(video) }, lesson)).not.toBeNull();
  });

  it("starts fresh when the lesson changed meanwhile or is another one", () => {
    expect(resumeTimeline(memory, { ...lesson, video: { version: 1, scenes: [createScene({ title: "Two" })] } })).toBeNull();
    expect(resumeTimeline(memory, lesson)).toBeNull();
    expect(resumeTimeline(memory, { ...lesson, id: "other", video })).toBeNull();
  });
});
