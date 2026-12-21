import { describe, expect, it } from "vitest";
import { createScene, normalizeScene } from "@/lib/timeline";
import { activeTitles, appendItem, applyStepPlan, clipForItem, dropItem, mediaRefFor, transitionInStyle } from "./timelineClips";
import { itemFromStoredFile, titleItem } from "./bin";
import { planStepCapture } from "./stepCapture";
import type { MediaItem } from "@/types/media";

const NOW = "2026-12-21T12:00:00.000Z";
const img = (c: string, name: string): MediaItem =>
  itemFromStoredFile({ sha256: c.repeat(64), bytes: 10, mime: "image/png", name, width: 1920, height: 1080 }, { projectId: "p1", now: NOW });

describe("media bin items on the timeline", () => {
  it("points clips at the device store's file", () => {
    const ref = mediaRefFor(img("a", "a.png"));
    expect(ref).toEqual({ mediaId: `med_${"a".repeat(24)}`, sha256: "a".repeat(64), durationMs: 0, mimeType: "image/png", width: 1920, height: 1080 });
    const video = itemFromStoredFile({ sha256: "b".repeat(64), bytes: 10, mime: "video/webm", name: "rec", durationMs: 12_000 }, { projectId: "p1" });
    expect(clipForItem(video)).toMatchObject({ kind: "media", durationMs: 12_000, payload: { mediaType: "video" } });
    const audio = itemFromStoredFile({ sha256: "c".repeat(64), bytes: 10, mime: "audio/mpeg", name: "music", durationMs: 30_000 }, { projectId: "p1" });
    expect(clipForItem(audio)).toMatchObject({ kind: "audio", payload: { volume: 1 } });
  });

  it("appends items to matching tracks, adding a titles track when needed", () => {
    let scene = createScene({ durationMs: 1000 });
    const title = titleItem("lower-third", "مصطفى", { projectId: "p1", id: "title-1", now: NOW });
    scene = appendItem(scene, title);
    scene = appendItem(scene, title);
    const titles = scene.tracks.find((t) => t.kind === "title")!;
    expect(titles.name).toBe("Titles");
    expect(titles.clips.map((c) => c.startMs)).toEqual([0, 5000]);
    expect(titles.clips[0].payload).toMatchObject({ itemId: "title-1", templateId: "lower-third", heading: "مصطفى" });
    expect(scene.durationMs).toBe(10_000);
  });

  it("puts a step capture on its own track and keeps the title clips after a save", () => {
    const shots = [img("1", "Step 1"), img("2", "Step 2")];
    const title = titleItem("intro-card", "خطوات التسجيل", { projectId: "p1", id: "title-intro", now: NOW });
    const plan = planStepCapture(shots, { titleId: title.id, titleMs: 2000, holdMs: 3000, transition: "fade", transitionMs: 400 });
    const scene = applyStepPlan(createScene({ durationMs: 1000 }), plan, [...shots, title]);
    const steps = scene.tracks.find((t) => t.name === "Step capture")!;
    expect(steps.clips.map((c) => [c.startMs, c.durationMs])).toEqual([
      [2000, 3000],
      [5000, 3000],
    ]);
    expect(steps.clips[0].transitionIn).toEqual({ type: "fade", durationMs: 400 });
    expect(scene.durationMs).toBe(8000);

    const again = normalizeScene(JSON.parse(JSON.stringify(scene)))!;
    expect(again.tracks.find((t) => t.kind === "title")!.clips).toHaveLength(1);
    const bad = JSON.parse(JSON.stringify(scene));
    bad.tracks.find((t: { kind: string }) => t.kind === "title").clips[0].payload.templateId = "nope";
    expect(normalizeScene(bad)!.tracks.find((t) => t.kind === "title")!.clips).toHaveLength(0);
  });

  it("drops an item where it lands, or on a matching track when that track cannot take it", () => {
    let scene = createScene({ durationMs: 1000 });
    const layerTrack = scene.tracks[0].id;
    const shot = img("9", "Step 9");
    scene = dropItem(scene, layerTrack, shot, 1200);
    const media = scene.tracks.find((t) => t.kind === "video")!;
    expect(media.clips[0]).toMatchObject({ startMs: 1200, kind: "media" });
    scene = dropItem(scene, media.id, shot, 2000); // taken: goes to another video track
    expect(scene.tracks.filter((t) => t.kind === "video")).toHaveLength(2);
    scene = dropItem(scene, media.id, shot, 7000);
    expect(scene.tracks.find((t) => t.id === media.id)!.clips.map((c) => c.startMs)).toEqual([1200, 7000]);
  });

  it("finds the titles playing at a time and eases their transition in", () => {
    const title = titleItem("lower-third", "مصطفى", { projectId: "p1", id: "title-lt", now: NOW });
    let scene = appendItem(createScene({ durationMs: 1000 }), title);
    const track = scene.tracks.find((t) => t.kind === "title")!;
    scene = { ...scene, tracks: scene.tracks.map((t) => (t.id === track.id ? { ...t, clips: [{ ...t.clips[0], transitionIn: { type: "slide", durationMs: 1000 } }] } : t)) };
    expect(activeTitles(scene, 500)[0]).toMatchObject({ enter: 0.5, payload: { heading: "مصطفى" } });
    expect(activeTitles(scene, 5000)).toEqual([]);
    expect(activeTitles({ ...scene, tracks: scene.tracks.map((t) => ({ ...t, hidden: true })) }, 500)).toEqual([]);
    expect(transitionInStyle({ type: "fade", durationMs: 400 }, 0).opacity).toBe(0);
    expect(transitionInStyle({ type: "zoom", durationMs: 400 }, 1)).toEqual({ opacity: 1 });
    expect(transitionInStyle({ type: "slide", durationMs: 400 }, 0).transform).toBe("translateX(8.00%)");
  });
});
