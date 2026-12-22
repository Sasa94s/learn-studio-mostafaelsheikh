import { describe, expect, it } from "vitest";
import "@/lib/timeline/kinds";
import { DEFAULT_COURSES, DEFAULT_PRESETS } from "@/lib/defaults";
import { seedProjectVideo, videoFromScript } from "./scriptScenes";
import { resolveStageLayout } from "./layout";
import { clipEnd, normalizeLessonVideo } from "@/lib/timeline";
import type { Lesson } from "@/types/course";
import type { Clip } from "@/types/timeline";

const sample = DEFAULT_COURSES.flatMap((c) => c.lessons).find((l) => l.concepts.some((c) => c.videoMeta?.scriptSegments.length)) as Lesson;
const preset = DEFAULT_PRESETS[0];

describe("timeline from the script", () => {
  it("makes a scene per video concept with layer, subtitle and marker tracks", () => {
    const video = seedProjectVideo(preset, { ...sample, video: undefined });
    const concepts = sample.concepts.filter((c) => c.videoMeta?.scriptSegments.length);
    expect(video.scenes).toHaveLength(concepts.length);
    const scene = video.scenes[0];
    const segments = concepts[0].videoMeta!.scriptSegments;
    expect(scene.conceptId).toBe(concepts[0].id);
    expect(scene.markers).toHaveLength(segments.length);
    const subs = scene.tracks.find((t) => t.kind === "caption")!;
    expect(subs.clips.map((c) => (c as Clip<"caption">).payload.text)).toEqual(segments.filter((s) => s.spokenText.trim()).map((s) => s.spokenText));
    expect(subs.captions?.contentSource).toBe("ai-generated");
    // every layer track covers the whole scene without gaps
    for (const track of scene.tracks.filter((t) => t.kind === "stage-layer")) {
      expect(track.clips[0].startMs).toBe(0);
      expect(clipEnd(track.clips[track.clips.length - 1])).toBe(scene.durationMs);
      for (let i = 1; i < track.clips.length; i++) expect(track.clips[i].startMs).toBe(clipEnd(track.clips[i - 1]));
    }
    // the drone carries its cue per segment
    const drone = scene.tracks.find((t) => t.kind === "stage-layer" && (t.clips[0] as Clip<"stage-layer">).payload.layerId === "drone")!;
    expect(drone.clips.every((c) => c.label)).toBe(true);
    // the result survives the timeline's own cleaning, as it would after a save
    expect(normalizeLessonVideo(JSON.parse(JSON.stringify(video))).scenes[0].tracks).toHaveLength(scene.tracks.length);
  });

  it("puts the script's animation changes on clips", () => {
    const layout = resolveStageLayout(preset);
    const video = videoFromScript(sample, layout);
    const animated = video.scenes.flatMap((s) => s.tracks).flatMap((t) => t.clips).filter((c) => c.kind === "stage-layer" && (c as Clip<"stage-layer">).payload.animation);
    expect(animated.length).toBeGreaterThan(0);
  });

  it("keeps a video that already has scenes, and seeds nothing for a blank lesson", () => {
    const seeded = seedProjectVideo(preset, { ...sample, video: undefined });
    expect(seedProjectVideo(preset, { ...sample, video: seeded }).scenes.map((s) => s.id)).toEqual(seeded.scenes.map((s) => s.id));
    expect(seedProjectVideo(preset, { ...sample, concepts: [], video: undefined }).scenes).toEqual([]);
    expect(seedProjectVideo(preset, null).scenes).toEqual([]);
  });
});
