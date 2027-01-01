import { describe, expect, it } from "vitest";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { isBluePurple } from "@/lib/blueprint/contrast";
import { DEFAULT_STORY_FRAME, STORY_FRAME_LIMITS, STORY_FRAME_LOOKS, cleanStoryFrame, drawStoryFrame, frameForPart, letters, offPalette, quoted, sceneSize, shownColors, storyFrameOf, storyLayout, tileIn, tileTexts, withLook, withStoryFrame } from "./index";
import type { FrameBox, StoryFrameSettings } from "./index";

const PAGE: FrameBox = { x: 0, y: 0, w: 1080, h: 1920 };
const full: StoryFrameSettings = { ...DEFAULT_STORY_FRAME, enabled: true, seriesName: "سلسلة دع القلق", episodeName: "موعد يومي للقلق", partNumber: 4 };
const bottom = (b: FrameBox) => b.y + b.h;
const overlap = (a: FrameBox, b: FrameBox) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < bottom(b) && b.y < bottom(a);

/** A 2D context that records what it is asked to draw. */
function recording(width = 1080, height = 1920) {
  const texts: string[] = [];
  const fills: string[] = [];
  const ctx = new Proxy(
    { canvas: { width, height }, texts, globalAlpha: 1, fillStyle: "", fillText: (t: string) => texts.push(t), fillRect: () => fills.push(String(ctx.fillStyle)), measureText: (t: string) => ({ width: t.length * 20 }), createLinearGradient: () => ({ addColorStop() {} }) } as Record<string, unknown>,
    {
      get: (target, key) => (key in target ? target[key as string] : () => {}),
      set: (target, key, value) => ((target[key as string] = value), true),
    }
  ) as unknown as CanvasRenderingContext2D;
  return { ctx, texts, fills };
}

describe("story frame settings", () => {
  it("is off until it is turned on, and stays with the project", () => {
    const preset = DEFAULT_PRESETS[0];
    expect(storyFrameOf(preset)).toBeNull();
    const on = withStoryFrame(preset, { enabled: true, seriesName: "  سلسلة\n", partNumber: 7 });
    expect(storyFrameOf(on)).toMatchObject({ enabled: true, seriesName: "سلسلة", partNumber: 7 });
    expect(storyFrameOf(JSON.parse(JSON.stringify(on)))).toEqual(storyFrameOf(on));
    expect(preset.storyFrame).toBeUndefined();
  });

  it("brings every value from a file into range", () => {
    const s = cleanStoryFrame({ enabled: "yes", seriesName: "x".repeat(200), partNumber: -4, tileStyle: "star", windowWidthPercent: 400, softEdges: Number.NaN, colors: { page: "red", tile: "#ABCDEF" }, seriesFont: 'x"; } body {', intro: 5 });
    expect(s.enabled).toBe(false);
    expect(s.seriesName).toHaveLength(60);
    expect(s.partNumber).toBe(1);
    expect(s.tileStyle).toBe(DEFAULT_STORY_FRAME.tileStyle);
    expect(s.windowWidthPercent).toBe(STORY_FRAME_LIMITS.windowWidthPercent.max);
    expect(s.softEdges).toBe(DEFAULT_STORY_FRAME.softEdges);
    expect(s.colors.page).toBe(DEFAULT_STORY_FRAME.colors.page);
    expect(s.colors.tile).toBe("#abcdef");
    expect(s.lookId).toBe("custom");
    expect(s.seriesFont).toBe(DEFAULT_STORY_FRAME.seriesFont);
    expect(s.intro).toBe("none");
    expect(cleanStoryFrame(null)).toEqual(DEFAULT_STORY_FRAME);
    expect(cleanStoryFrame(cleanStoryFrame(s))).toEqual(s);
  });

  it("has no blue or purple in any ready look, and never draws one in the Studio theme", () => {
    for (const look of STORY_FRAME_LOOKS) expect(Object.values(look.colors).filter(isBluePurple)).toEqual([]);
    const neon = cleanStoryFrame({ ...full, colors: { ...full.colors, number: "#7c3aed", page: "#1d4ed8" } });
    expect(offPalette(neon, false)).toEqual(["page", "number"]);
    expect(shownColors(neon, false)).toEqual(DEFAULT_STORY_FRAME.colors);
    // A theme whose owner allows neon keeps the pick.
    expect(shownColors(neon, true).number).toBe("#7c3aed");
    expect(offPalette(neon, true)).toEqual([]);
  });

  it("takes a ready look, and gives a series' frame to each part", () => {
    const paper = withLook(full, "paper");
    expect(paper.colors).toEqual(STORY_FRAME_LOOKS[1].colors);
    expect(cleanStoryFrame(paper).lookId).toBe("paper");
    const five = frameForPart(paper, { episodeName: "الحلقة الخامسة", partNumber: 5 });
    expect(five).toEqual({ ...paper, episodeName: "الحلقة الخامسة", partNumber: 5 });
  });
});

describe("story frame layout", () => {
  it("puts the names over a wide window and the tiles under it, and keeps the lower third empty", () => {
    const l = storyLayout(full, PAGE);
    expect(l.window.w / l.window.h).toBeCloseTo(16 / 9, 5);
    expect(l.window.w).toBeCloseTo(1080 * 0.94, 5);
    expect(bottom(l.series!)).toBeLessThanOrEqual(l.episode!.y);
    expect(bottom(l.episode!)).toBeLessThan(l.window.y);
    for (const t of l.tiles) {
      expect(t.box.y).toBeGreaterThan(bottom(l.window));
      expect(bottom(t.box)).toBeLessThanOrEqual(l.safe.y + 1e-6);
    }
    expect(l.safe.y).toBeCloseTo(1920 * 0.7, 5);
    expect(l.series!.y).toBeGreaterThanOrEqual(1920 * 0.07 - 1e-6);
  });

  it("keeps every part on the page and apart, whatever the settings", () => {
    const L = STORY_FRAME_LIMITS;
    const ends = <K extends keyof typeof L>(k: K) => [L[k].min, L[k].max];
    for (const ratio of [16 / 9, 1, 9 / 16])
      for (const windowWidthPercent of ends("windowWidthPercent"))
        for (const windowCenterPercent of ends("windowCenterPercent"))
          for (const scale of [0.6, 1.6])
            for (const lowerSafePercent of ends("lowerSafePercent"))
              for (const tileMode of ["letters", "word"] as const) {
                const s = cleanStoryFrame({ ...full, windowWidthPercent, windowCenterPercent, lowerSafePercent, seriesScale: scale, episodeScale: scale, tileScale: scale, tileMode, partLabel: "EPISODE", partNumber: 128 });
                const l = storyLayout(s, PAGE, ratio);
                const boxes = [l.series!, l.episode!, l.window, ...l.tiles.map((t) => t.box)];
                for (const b of boxes) {
                  expect(b.x).toBeGreaterThanOrEqual(-1e-6);
                  expect(b.x + b.w).toBeLessThanOrEqual(1080 + 1e-6);
                  expect(b.y).toBeGreaterThanOrEqual(1920 * 0.07 - 1e-6);
                  expect(bottom(b)).toBeLessThanOrEqual(l.safe.y + 1e-6);
                  expect(b.w).toBeGreaterThan(0);
                  expect(b.h).toBeGreaterThan(0);
                }
                for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j])).toBe(false);
                expect(l.window.w / l.window.h).toBeCloseTo(ratio, 5);
              }
  });

  it("follows another page size in proportion", () => {
    const a = storyLayout(full, PAGE);
    const b = storyLayout(full, { x: 0, y: 0, w: 540, h: 960 });
    expect(b.window.w).toBeCloseTo(a.window.w / 2, 5);
    expect(b.tiles[0].box.y).toBeCloseTo(a.tiles[0].box.y / 2, 5);
    const moved = storyLayout(full, { x: 100, y: 50, w: 1080, h: 1920 });
    expect(moved.window.x).toBeCloseTo(a.window.x + 100, 5);
    expect(moved.window.y).toBeCloseTo(a.window.y + 50, 5);
  });

  it("writes Arabic tiles from the right, with the number last", () => {
    expect(tileTexts(full).map((t) => t.text)).toEqual(["ج", "ز", "ء", "4"]);
    const l = storyLayout(full, PAGE);
    expect(l.rtl).toBe(true);
    const xs = l.tiles.map((t) => t.box.x);
    expect([...xs].sort((a, b) => b - a)).toEqual(xs);
    expect(l.tiles.at(-1)!.number).toBe(true);
    const en = storyLayout({ ...full, seriesName: "Series", episodeName: "Episode", partLabel: "PART" }, PAGE);
    const ex = en.tiles.map((t) => t.box.x);
    expect([...ex].sort((a, b) => a - b)).toEqual(ex);
    expect(en.tiles.map((t) => t.text).join("")).toBe("PART4");
  });

  it("keeps a mark on its letter, and a whole word on one tile when asked", () => {
    expect(letters("جُزْء ٤")).toEqual(["جُ", "زْ", "ء", "٤"]);
    expect(tileTexts({ ...full, tileMode: "word", partLabel: "الجزء" }).map((t) => t.text)).toEqual(["الجزء", "4"]);
    expect(tileTexts({ ...full, partLabel: "" }).map((t) => t.text)).toEqual(["4"]);
    expect(tileTexts({ ...full, showPart: false })).toEqual([]);
  });

  it("gives the window to the scene when there are no names or tiles", () => {
    const bare = storyLayout({ ...full, seriesName: "", episodeName: "", showPart: false }, PAGE);
    expect(bare.series).toBeNull();
    expect(bare.episode).toBeNull();
    expect(bare.tiles).toEqual([]);
    expect(bare.window.w).toBeCloseTo(1080 * 0.94, 5);
  });

  it("draws the scene at the window's own size, in even px", () => {
    const size = sceneSize(full, { width: 1080, height: 1920 });
    expect(size).toEqual({ width: 1016, height: 572 });
    expect(sceneSize(full, { width: 2160, height: 3840 }).width).toBe(2030);
  });
});

describe("story frame drawing", () => {
  it("writes the two names and every tile, over the page's colour", () => {
    const { ctx, texts, fills } = recording();
    const layout = drawStoryFrame(ctx, 0, full, PAGE);
    expect(texts).toEqual(["سلسلة دع القلق", "«موعد يومي للقلق»", "ج", "ز", "ء", "4"]);
    expect(fills[0]).toBe(full.colors.page);
    expect(layout).toEqual(storyLayout(full, PAGE));
  });

  it("quotes a name in its own script", () => {
    expect(quoted("Worry time", true)).toBe("“Worry time”");
    expect(quoted("موعد", true)).toBe("«موعد»");
    expect(quoted("موعد", false)).toBe("موعد");
    expect(quoted("", true)).toBe("");
  });

  it("is the same picture for the same time, and brings the tiles in one by one when asked", () => {
    const pop: StoryFrameSettings = { ...full, intro: "tiles" };
    const at = (t: number) => {
      const r = recording();
      drawStoryFrame(r.ctx, t, pop, PAGE);
      return r.texts.slice(2);
    };
    expect(at(0)).toEqual([]);
    expect(at(300)).toEqual(["ج"]);
    expect(at(5000)).toEqual(["ج", "ز", "ء", "4"]);
    expect(at(300)).toEqual(at(300));
    expect(tileIn(pop, 0, 400)).toBeGreaterThan(1);
    expect(tileIn(pop, 0, 531)).toBe(1);
    // With reduced motion, and with the setting off, they are there from the first frame.
    expect(tileIn(pop, 3, 0, true)).toBe(1);
    expect(tileIn(full, 3, 0)).toBe(1);
  });
});

describe("story frame in the export", () => {
  it("makes the file upright whatever the export preset, and leaves it alone when off", async () => {
    const { exportAspect } = await import("@/lib/export/encode");
    const { exportPreset, frameSize } = await import("@/lib/export/presets");
    const preset = DEFAULT_PRESETS[0];
    const wide = exportPreset("mp4-1080p30");
    expect(exportAspect({ preset, exportPreset: wide })).toBe("16:9");
    expect(exportAspect({ preset, exportPreset: exportPreset("mp4-vertical") })).toBe("9:16");
    const framed = withStoryFrame(preset, { enabled: true });
    expect(exportAspect({ preset: framed, exportPreset: wide })).toBe("9:16");
    expect(frameSize(exportAspect({ preset: framed, exportPreset: wide }), wide.shortSide)).toEqual({ width: 1080, height: 1920 });
  });
});
