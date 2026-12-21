import { describe, expect, it } from "vitest";
import type { Lesson } from "@/types/course";
import type { Clip } from "@/types/timeline";
import { DEFAULT_COURSES, DEFAULT_PRESETS } from "@/lib/defaults";
import { AI_BADGE_AR, HUMAN_BADGE_AR } from "@/lib/bundle/compile";
import { addClip, createScene, createTrack } from "@/lib/timeline";
import { EXPORT_PRESETS, exportFileName, frameCount, frameSize, videoBitrate } from "./presets";
import {
  captionAt,
  exportSourceFor,
  lessonExportSource,
  sampleExportSource,
  timelineExportSource,
  trimSource,
} from "./source";
import { drawStageFrame, frameBadge, layerMotion, stageGeometry } from "./frame";
import { ALL_TREATMENTS, planBatch, runBatch, type BatchJob } from "./batch";
import { themeDroneSvg } from "./assets";

const preset = DEFAULT_PRESETS[0];
const lessons: Lesson[] = DEFAULT_COURSES.flatMap((c) => c.lessons);
const signed = lessons.find((l) => l.contentSource === "human-supervised" && l.reviewerSignoff)!;
const withVideo = lessons.find((l) => l.concepts.some((c) => c.videoMeta && c.videoMeta.scriptSegments.length))!;

function unsigned(lesson: Lesson): Lesson {
  return { ...lesson, contentSource: "human-supervised", reviewerSignoff: undefined };
}

/** A 2D context that records the text it draws and stubs everything else. */
function recordingContext(width = 1920, height = 1080) {
  const texts: string[] = [];
  const gradient = { addColorStop() {} };
  const ctx = new Proxy(
    {
      canvas: { width, height },
      texts,
      globalAlpha: 1,
      fillText: (t: string) => texts.push(t),
      measureText: (t: string) => ({ width: t.length * 10 }),
      createLinearGradient: () => gradient,
      createRadialGradient: () => gradient,
    } as Record<string, unknown>,
    {
      get(target, key) {
        if (key in target) return target[key as string];
        return () => {};
      },
      set(target, key, value) {
        target[key as string] = value;
        return true;
      },
    }
  );
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts };
}

const noAssets = { presenter: null, presenterIsCutout: false, drone: null };

describe("export presets", () => {
  it("gives even frame sizes for every aspect ratio", () => {
    expect(frameSize("16:9", 1080)).toEqual({ width: 1920, height: 1080 });
    expect(frameSize("9:16", 1080)).toEqual({ width: 1080, height: 1920 });
    expect(frameSize("1:1", 720)).toEqual({ width: 720, height: 720 });
    expect(frameSize("16:9", 481)).toEqual({ width: 856, height: 482 });
  });

  it("counts frames and bitrates", () => {
    expect(frameCount(2, 30)).toBe(60);
    expect(frameCount(0, 30)).toBe(1);
    expect(frameCount(1.01, 30)).toBe(31);
    expect(videoBitrate(1920, 1080, 30, "high")).toBe(6_221_000);
    expect(videoBitrate(1920, 1080, 30, "low")).toBeLessThan(videoBitrate(1920, 1080, 30, "very-high"));
  });

  it("has unique ids and a thumbnail and GIF preset", () => {
    const ids = EXPORT_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(EXPORT_PRESETS.some((p) => p.format === "gif")).toBe(true);
    expect(EXPORT_PRESETS.some((p) => p.format === "png")).toBe(true);
  });

  it("names files without Arabic or spaces", () => {
    const name = exportFileName(
      { presetSlug: "Studio Pilot", presetVersion: 3, lessonSlug: "idempotency", conceptId: null, theme: "dark", presenter: "secondary", exportPresetId: "mp4-1080p30" },
      "mp4"
    );
    expect(name).toBe("studio-pilot_idempotency_v3_dark-secondary_mp4-1080p30.mp4");
    expect(exportFileName({ presetSlug: "عربي", presetVersion: 1, theme: "light", presenter: "primary", exportPresetId: "x" }, "gif")).toBe(
      "preset_stage_v1_light-primary_x.gif"
    );
  });
});

describe("export sources", () => {
  it("labels a stage-only export AI-generated", () => {
    const s = sampleExportSource();
    expect(s.badgeAr).toBe(AI_BADGE_AR);
    expect(captionAt(s, 1)?.text).toContain("payments");
  });

  it("takes the badge from governance: unsigned human-supervised lessons ship as AI-generated", () => {
    expect(lessonExportSource(signed).badgeAr).toBe(HUMAN_BADGE_AR);
    const s = lessonExportSource(unsigned(signed));
    expect(s.badgeAr).toBe(AI_BADGE_AR);
    expect(s.contentSource).toBe("ai-generated");
  });

  it("lays video concepts back to back and finds the caption at a time", () => {
    const s = lessonExportSource(withVideo);
    expect(s.durationSec).toBeGreaterThan(0);
    const first = s.captions[0];
    expect(captionAt(s, first.startSec)?.text).toBe(first.text);
    expect(captionAt(s, s.durationSec + 1)).toBeNull();
    const concept = withVideo.concepts.find((c) => c.videoMeta)!;
    expect(lessonExportSource(withVideo, concept.id).conceptId).toBe(concept.id);
    expect(() => lessonExportSource(withVideo, "nope")).toThrow();
  });

  it("trims captions and audio to a range", () => {
    const s = { ...sampleExportSource(), audio: [{ url: "a.wav", startSec: 0, durationSec: 6 }] };
    const t = trimSource(s, 2, 4);
    expect(t.durationSec).toBe(2);
    expect(t.captions[0]).toMatchObject({ startSec: 0, endSec: 2 });
    expect(t.audio[0].startSec).toBe(-2);
  });

  it("reads the shared timeline: captions, audio, layer clips; skips hidden and muted tracks", () => {
    const captions = createTrack("caption");
    const audio = createTrack("audio");
    const mutedAudio = { ...createTrack("audio"), muted: true };
    const hiddenCaptions = { ...createTrack("caption"), hidden: true };
    let scene = { ...createScene({ durationMs: 4000 }), tracks: [...createScene({ durationMs: 4000 }).tracks, captions, audio, mutedAudio, hiddenCaptions] };
    const media = { mediaId: "m1", sha256: "a".repeat(64), durationMs: 4000, mimeType: "audio/wav" };
    scene = addClip(scene, captions.id, { id: "c1", kind: "caption", payload: { text: "أهلًا", lang: "ar" }, startMs: 500, durationMs: 1000, sourceInMs: 0, speed: 1 } as Clip);
    scene = addClip(scene, hiddenCaptions.id, { id: "c2", kind: "caption", payload: { text: "hidden", lang: "en" }, startMs: 0, durationMs: 1000, sourceInMs: 0, speed: 1 } as Clip);
    const audioClip = { kind: "audio", payload: { media, volume: 0.8, fadeInMs: 200, fadeOutMs: 0 }, startMs: 0, durationMs: 3000, sourceInMs: 250, speed: 1 };
    scene = addClip(scene, audio.id, { id: "a1", ...audioClip } as Clip);
    scene = addClip(scene, mutedAudio.id, { id: "a2", ...audioClip } as Clip);
    const lesson: Lesson = { ...signed, video: { version: 1, scenes: [scene] } };
    const s = exportSourceFor(lesson);
    expect(s).toEqual(timelineExportSource(lesson));
    expect(s.durationSec).toBe(4);
    expect(s.captions.map((c) => c.text)).toEqual(["أهلًا"]);
    expect(captionAt(s, 0.6)?.text).toBe("أهلًا");
    expect(s.audio).toHaveLength(1);
    expect(s.audio[0]).toMatchObject({ media, startSec: 0, sourceInSec: 0.25, gain: 0.8, fadeInSec: 0.2 });
    expect(s.layerClips).toHaveLength(4);
    expect(s.badgeAr).toBe(HUMAN_BADGE_AR);
  });
});

describe("frame renderer", () => {
  it("draws the governance badge, not the presenter choice", () => {
    const { ctx, texts } = recordingContext();
    drawStageFrame(ctx, preset, lessonExportSource(unsigned(signed)), noAssets, 0, { theme: "light", presenter: "primary", reducedMotion: false });
    expect(texts).toContain(AI_BADGE_AR);
    expect(texts).not.toContain(HUMAN_BADGE_AR);
    expect(frameBadge(lessonExportSource(signed))).toEqual({ text: HUMAN_BADGE_AR, ai: false });
  });

  it("draws the caption of the moment and the lockup", () => {
    const { ctx, texts } = recordingContext();
    const s = sampleExportSource();
    drawStageFrame(ctx, preset, s, noAssets, 1, { theme: "dark", presenter: "secondary", reducedMotion: true });
    expect(texts.some((t) => s.captions[0].text.startsWith(t.slice(0, 10)))).toBe(true);
    expect(texts).toContain("Learn");
  });

  it("hides a layer while its timeline clip is off", () => {
    const s = { ...sampleExportSource(), layerClips: [{ layerId: "captions" as const, startSec: 3, endSec: 6 }] };
    const before = recordingContext();
    drawStageFrame(before.ctx, preset, s, noAssets, 1, { theme: "light", presenter: "primary", reducedMotion: true });
    const after = recordingContext();
    drawStageFrame(after.ctx, preset, s, noAssets, 4, { theme: "light", presenter: "primary", reducedMotion: true });
    expect(after.texts.length).toBeGreaterThan(before.texts.length);
  });

  it("scales geometry with the frame and keeps the drone where the preset puts it", () => {
    const small = stageGeometry(preset, { width: 1280, height: 720 }, { presenter: "primary" }, noAssets);
    const big = stageGeometry(preset, { width: 2560, height: 1440 }, { presenter: "primary" }, noAssets);
    expect(big.drone.w).toBeCloseTo(small.drone.w * 2, 5);
    expect(small.drone.x + small.drone.w / 2).toBeCloseTo((preset.droneDesign.anchorXPercent / 100) * 1280, 5);
    expect(big.captionFontPx).toBeCloseTo(small.captionFontPx * 2, 5);
  });

  it("moves layers on the video clock, deterministically", () => {
    const opts = { reducedMotion: false, unit: 1, hoverAmpPx: 6, hoverPeriodSec: 4 };
    expect(layerMotion("drone", "idle", 0, opts).dy).toBeCloseTo(0, 6);
    expect(layerMotion("drone", "idle", 2, opts).dy).toBeCloseTo(-6, 6);
    expect(layerMotion("drone", "idle", 2, { ...opts, reducedMotion: true })).toEqual({ dx: 0, dy: 0, scale: 1, alpha: 1 });
    expect(layerMotion("captions", "fade-in", 0.35, opts).alpha).toBeCloseTo(0.5, 6);
    expect(layerMotion("captions", "slide-in", 1, opts)).toMatchObject({ alpha: 1, dy: 0 });
    expect(layerMotion("diagram", "pulse", 0.84, opts).scale).toBeCloseTo(1.03, 3);
  });
});

describe("batch export", () => {
  it("plans every part x treatment x preset with unique file names", () => {
    const jobs = planBatch({ preset, lesson: withVideo, exportPresetIds: ["mp4-1080p30", "gif-480p10", "mp4-1080p30"], treatments: ALL_TREATMENTS, split: "parts" });
    const parts = withVideo.concepts.filter((c) => c.videoMeta).length;
    expect(jobs).toHaveLength(parts * 4 * 2);
    expect(new Set(jobs.map((j) => j.filename)).size).toBe(jobs.length);
    expect(jobs.every((j) => j.source.badgeAr === lessonExportSource(withVideo).badgeAr)).toBe(true);
  });

  it("runs jobs one at a time, keeps going after a failure, and stops on cancel", async () => {
    const jobs = planBatch({ preset, lesson: null, exportPresetIds: ["mp4-720p30"], treatments: ALL_TREATMENTS, split: "lesson" });
    const controller = new AbortController();
    const files: string[] = [];
    let running = 0;
    const status = await runBatch(
      jobs,
      async (job: BatchJob, onProgress) => {
        running++;
        expect(running).toBe(1);
        onProgress(0.5);
        await Promise.resolve();
        running--;
        if (job === jobs[1]) throw new Error("no encoder");
        if (job === jobs[2]) controller.abort();
        return new Blob(["x"]);
      },
      { signal: controller.signal, onStatus: () => {}, onFile: (j) => files.push(j.filename) }
    );
    expect(status.map((s) => s.state)).toEqual(["done", "failed", "cancelled", "cancelled"]);
    expect(status[1].error).toBe("no encoder");
    expect(files).toEqual([jobs[0].filename]);
  });
});

describe("drone SVG theming", () => {
  it("switches the dark media query and stops the SVG's own float", () => {
    const svg = '<svg><style>@media (prefers-color-scheme: dark){.a{}}</style></svg>';
    const dark = themeDroneSvg(svg, "dark", "#123456", true);
    expect(dark).toContain("@media all");
    expect(dark).toContain("--shell:#123456");
    expect(themeDroneSvg(svg, "light", "#fff", false)).toContain("@media not all");
  });
});
