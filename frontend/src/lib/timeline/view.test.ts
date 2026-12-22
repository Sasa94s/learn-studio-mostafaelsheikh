import { describe, expect, it } from "vitest";
import { fitZoom, followScroll, formatTimecode, rulerStep, rulerTicks, stepFrames, zoomStep } from "./view";

describe("timeline view", () => {
  it("formats timecode in minutes, seconds and frames", () => {
    expect(formatTimecode(0)).toBe("00:00:00");
    expect(formatTimecode(1040)).toBe("00:01:01");
    expect(formatTimecode(61_960)).toBe("01:01:24");
    expect(formatTimecode(3_600_000)).toBe("01:00:00:00");
  });

  it("steps by frames and seconds within the scene", () => {
    expect(stepFrames(0, -1, 5000)).toBe(0);
    expect(stepFrames(1000, 1, 5000)).toBe(1040);
    expect(stepFrames(4990, 1, 5000, true)).toBe(5000);
  });

  it("fits, zooms and keeps ruler labels apart", () => {
    expect(fitZoom(10_000, 800)).toBe(80);
    expect(zoomStep(80, 1)).toBe(120);
    expect(zoomStep(5, -1)).toBe(4);
    expect(rulerStep(80)).toBe(1000);
    expect(rulerStep(10)).toBe(10_000);
    const ticks = rulerTicks(2000, 80);
    expect(ticks.filter((t) => t.major).map((t) => t.ms)).toEqual([0, 1000, 2000]);
  });
});

describe("followScroll", () => {
  it("turns a page when the playhead reaches the right edge while playing", () => {
    expect(followScroll("page", true, 500, 0, 1000)).toBeNull();
    expect(followScroll("page", true, 980, 0, 1000)).toBe(980 - 32);
    expect(followScroll("page", true, 100, 400, 1000)).toBe(68);
  });
  it("keeps the playhead centred in smooth mode", () => {
    expect(followScroll("smooth", true, 1500, 0, 1000)).toBe(1000);
    expect(followScroll("smooth", true, 200, 0, 1000)).toBeNull();
  });
  it("only brings it back into view while paused, and never scrolls when off", () => {
    expect(followScroll("smooth", false, 500, 0, 1000)).toBeNull();
    expect(followScroll("page", false, 3000, 0, 1000)).toBe(2500);
    expect(followScroll("off", true, 3000, 0, 1000)).toBeNull();
  });
});
