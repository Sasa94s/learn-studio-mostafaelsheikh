import { describe, expect, it } from "vitest";
import { DEFAULT_COURSES, DEFAULT_PRESETS } from "@/lib/defaults";
import { applyStagePatch, resolveStageLayout } from "./layout";
import { droneCueStyle, formatClock, lessonTimelines, playbackStyles, sampleTimeline, segmentIndexAt } from "./playback";

describe("lesson preview", () => {
  const lesson = DEFAULT_COURSES[0].lessons.find((l) => lessonTimelines(l).length)!;
  const timeline = lessonTimelines(lesson)[0];

  it("reads a lesson's video segments in time order", () => {
    expect(timeline.segments.length).toBeGreaterThan(1);
    expect(timeline.durationSec).toBeGreaterThanOrEqual(timeline.segments.at(-1)!.endSec);
    expect(sampleTimeline()?.title).toMatch(/sample lesson/);
  });

  it("finds the segment playing at a time", () => {
    const s = timeline.segments;
    expect(segmentIndexAt(s, s[1].startSec + 0.1)).toBe(1);
    expect(segmentIndexAt(s, 0)).toBe(s[0].startSec > 0 ? -1 : 0);
  });

  it("plays one-shot styles once, and the drone presents its box on a concept cue", () => {
    const preset = applyStagePatch(DEFAULT_PRESETS[0], { stageLayout: { droneLink: "diagram", animations: { captions: "fade-in" } } });
    const layout = resolveStageLayout(preset);
    const s = timeline.segments;
    expect(playbackStyles(layout, s, 0).captions).toBe("fade-in");
    expect(playbackStyles(layout, s, 1).captions).toBe("none");
    const cue = s.findIndex((x) => x.droneCue === "concept_cue");
    expect(playbackStyles(layout, s, cue).diagram).toBe("drone-presents");
    expect(droneCueStyle("intro_lens_pulse")).toBe("pulse");
    expect(formatClock(75.25)).toBe("1:15.3");
  });
});
