import { describe, expect, it } from "vitest";
import type { StudioProject } from "@/types/project";
import { PRIVATE_AVATAR_PREFIX } from "@/lib/avatars/privateId";
import { PrivateAvatarError } from "@/lib/avatars/privateAvatars";
import { DEFAULT_STORY_FRAME } from "@/lib/storyFrame/settings";
import type { BlueprintPreset } from "@/types/blueprint";
import { addPart, createSeries, movePart, parseHashtags, parseSeriesList, partFrame, partHandoff, partPostText, presetWithPartFrame, removePart, renumber, serializeSeriesList, setSeriesFrame, updatePart } from "./series";
import { loadSeries, saveSeries, seriesKey } from "./store";

const NOW = "2027-01-01T12:00:00.000Z";
const project = (id: string, name: string, avatarId = "kit-primary") => ({ id, name, preset: { avatars: { primaryId: avatarId, secondaryId: "kit-secondary" } } }) as unknown as StudioProject;

describe("parseHashtags", () => {
  it("makes each word a #tag once, without repeats, from spaces, commas or new lines", () => {
    expect(parseHashtags("#Kafka, kafka  ##idempotency\nتعليم،تعليم")).toEqual(["#Kafka", "#idempotency", "#تعليم"]);
  });
  it("drops symbols and empty words", () => {
    expect(parseHashtags("  ! # ?? ")).toEqual([]);
  });
});

describe("parts and numbers", () => {
  it("numbers parts 1, 2, 3 in the order they were added", () => {
    let s = createSeries("Learn SQL", NOW);
    s = addPart(s, { title: "First", project: { id: "p1", name: "Intro" } }, NOW);
    s = addPart(s, { title: "Second", project: null }, NOW);
    expect(s.parts.map((p) => [p.number, p.title, p.projectName])).toEqual([
      [1, "First", "Intro"],
      [2, "Second", ""],
    ]);
  });

  it("renumbers without gaps after a part is removed", () => {
    let s = createSeries("A", NOW);
    for (const t of ["a", "b", "c"]) s = addPart(s, { title: t, project: null }, NOW);
    const middle = s.parts[1].id;
    s = removePart(s, middle, NOW);
    expect(s.parts.map((p) => [p.number, p.title])).toEqual([
      [1, "a"],
      [2, "c"],
    ]);
  });

  it("moves a part and its number follows the place", () => {
    let s = createSeries("A", NOW);
    for (const t of ["a", "b", "c"]) s = addPart(s, { title: t, project: null }, NOW);
    s = movePart(s, s.parts[2].id, -1, NOW);
    expect(s.parts.map((p) => p.title)).toEqual(["a", "c", "b"]);
    expect(s.parts.map((p) => p.number)).toEqual([1, 2, 3]);
    // The first part cannot move up, nor the last down.
    expect(movePart(s, s.parts[0].id, -1, NOW)).toBe(s);
    expect(movePart(s, s.parts[2].id, 1, NOW)).toBe(s);
  });

  it("renumber sorts by the stored number and fills gaps", () => {
    const parts = [
      { id: "x", number: 5, title: "", projectId: null, projectName: "", caption: "", hashtags: [], createdAt: NOW },
      { id: "y", number: 2, title: "", projectId: null, projectName: "", caption: "", hashtags: [], createdAt: NOW },
    ];
    expect(renumber(parts).map((p) => [p.id, p.number])).toEqual([
      ["y", 1],
      ["x", 2],
    ]);
  });
});

describe("caption and post text", () => {
  it("writes the header, the caption and the hashtags of a part", () => {
    let s = createSeries("Learn SQL", NOW);
    s = addPart(s, { title: "Joins", project: null }, NOW);
    const part = s.parts[0];
    s = updatePart(s, part.id, { caption: "  Why a LEFT JOIN keeps rows.  ", hashtags: parseHashtags("#sql #joins") }, NOW);
    expect(partPostText(s, s.parts[0])).toBe("Learn SQL · Part 1: Joins\n\nWhy a LEFT JOIN keeps rows.\n\n#sql #joins");
  });

  it("leaves out the empty caption and hashtags", () => {
    const s = addPart(createSeries("Series"), { title: "", project: null }, NOW);
    expect(partPostText(s, s.parts[0])).toBe("Series · Part 1");
  });
});

describe("handing a part to the Publish tab", () => {
  it("passes the text and the part's project", () => {
    const s = addPart(createSeries("S"), { title: "T", project: { id: "p1", name: "Video" } }, NOW);
    const out = partHandoff(s, s.parts[0], [project("p1", "Video")]);
    expect(out.text).toBe("S · Part 1: T");
    expect(out.project?.id).toBe("p1");
  });

  it("refuses a part whose project uses a private avatar", () => {
    const s = addPart(createSeries("S"), { title: "T", project: { id: "p2", name: "Private" } }, NOW);
    expect(() => partHandoff(s, s.parts[0], [project("p2", "Private", `${PRIVATE_AVATAR_PREFIX}cartoon`)])).toThrow(PrivateAvatarError);
  });

  it("works when the project was removed, with the name kept on the part", () => {
    const s = addPart(createSeries("S"), { title: "T", project: { id: "gone", name: "Old name" } }, NOW);
    expect(partHandoff(s, s.parts[0], []).project).toBeNull();
    expect(s.parts[0].projectName).toBe("Old name");
  });
});

describe("saving on this device", () => {
  it("keeps the series and their parts as they were", () => {
    let s = createSeries("Keep me", NOW);
    s = addPart(s, { title: "One", project: { id: "p", name: "P" } }, NOW);
    s = updatePart(s, s.parts[0].id, { caption: "cap", hashtags: ["#a"] }, NOW);
    expect(parseSeriesList(serializeSeriesList([s]))).toEqual([s]);
  });

  it("drops damaged entries and unknown versions instead of failing", () => {
    expect(parseSeriesList("not json")).toEqual([]);
    expect(parseSeriesList(JSON.stringify({ version: 9, series: [] }))).toEqual([]);
    const good = createSeries("Good", NOW);
    const raw = JSON.stringify({ version: 1, series: [good, { id: 5 }, { id: "x", name: "bad parts", parts: [{ id: "p", number: "one" }] }] });
    expect(parseSeriesList(raw).map((x) => x.name)).toEqual(["Good"]);
  });

  it("keeps each user's list apart", () => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    try {
      expect(saveSeries("user-a", [createSeries("A", NOW)])).toBe(true);
      expect(loadSeries("user-a").map((s) => s.name)).toEqual(["A"]);
      expect(loadSeries("user-b")).toEqual([]);
      expect(store.has(seriesKey("user-a"))).toBe(true);
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});

describe("shared frame", () => {
  const frameOn = { ...DEFAULT_STORY_FRAME, enabled: true };

  it("a part gets the series' frame with its own title and number, and the series name", () => {
    let s = createSeries("Learn SQL", NOW);
    s = setSeriesFrame(s, frameOn, NOW);
    s = addPart(s, { title: "Joins", project: null }, NOW);
    s = addPart(s, { title: "Indexes", project: null }, NOW);
    const f1 = partFrame(s, s.parts[0])!;
    const f2 = partFrame(s, s.parts[1])!;
    expect([f1.seriesName, f1.episodeName, f1.partNumber]).toEqual(["Learn SQL", "Joins", 1]);
    expect([f2.episodeName, f2.partNumber]).toEqual(["Indexes", 2]);
    expect(f1.enabled).toBe(true);
  });

  it("a series without a frame gives its parts none", () => {
    const s = addPart(createSeries("No frame"), { title: "x", project: null }, NOW);
    expect(partFrame(s, s.parts[0])).toBeNull();
    expect(setSeriesFrame(setSeriesFrame(s, frameOn), null).frame).toBeNull();
  });

  it("the preset of a project gets the part's frame, and a private-avatar project is refused", () => {
    let s = createSeries("S");
    s = setSeriesFrame(s, frameOn, NOW);
    s = addPart(s, { title: "T", project: { id: "p1", name: "V" } }, NOW);
    const part = s.parts[0];
    const preset = { avatars: { primaryId: "kit-primary", secondaryId: "kit-secondary" } } as unknown as BlueprintPreset;
    const out = presetWithPartFrame(s, part, { preset });
    expect(out.storyFrame?.enabled).toBe(true);
    expect(out.storyFrame?.episodeName).toBe("T");
    const priv = { avatars: { primaryId: `${PRIVATE_AVATAR_PREFIX}c`, secondaryId: "kit-secondary" } } as unknown as BlueprintPreset;
    expect(() => presetWithPartFrame(s, part, { preset: priv })).toThrow(PrivateAvatarError);
  });

  it("keeps a series' frame when the list is read back, and drops a damaged one", () => {
    let s = setSeriesFrame(createSeries("Keep frame", NOW), frameOn, NOW);
    s = addPart(s, { title: "one", project: null }, NOW);
    const back = parseSeriesList(serializeSeriesList([s]));
    expect(back[0].frame?.enabled).toBe(true);
    expect(back[0].frame?.seriesName).toBe("Keep frame");
    const bad = JSON.stringify({ version: 1, series: [{ ...s, frame: "broken" }] });
    expect(parseSeriesList(bad)[0].frame).toBeNull();
  });
});
