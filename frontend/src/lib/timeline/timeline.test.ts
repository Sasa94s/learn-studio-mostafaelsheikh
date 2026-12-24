import { describe, expect, it } from "vitest";
import type { Clip, Scene } from "@/types/timeline";
import {
  addClip, appendClip, clipsAt, duplicateClip, createHistory, createScene, createTrack, insertFreezeFrame, lessonDuration, moveClip,
  normalizeLessonVideo, pushHistory, redo, rippleDeleteClip, rippleDeleteRange, sceneStarts, setClipSpeed, slipClip, snapTime,
  sourceTimeAt, splitClip, trimClip, undo, updateTrack,
} from "@/lib/timeline";

const SHA = "a".repeat(64);
const media = (durationMs = 20_000) => ({ mediaId: "m1", sha256: SHA, durationMs, mimeType: "video/webm" });

function videoClip(id: string, startMs: number, durationMs: number, extra: Partial<Clip> = {}): Clip {
  return { id, kind: "media", payload: { media: media(), mediaType: "video" }, startMs, durationMs, sourceInMs: 0, speed: 1, ...extra } as Clip;
}

function sceneWithVideo(...clips: Clip[]): { scene: Scene; trackId: string } {
  const track = createTrack("video");
  let scene: Scene = { ...createScene({ durationMs: 10_000 }), tracks: [track] };
  for (const c of clips) scene = addClip(scene, track.id, c);
  return { scene, trackId: track.id };
}

describe("timeline model", () => {
  it("creates a scene with a full-length clip per stage layer", () => {
    const s = createScene({ durationMs: 5000 });
    expect(s.tracks.map((t) => t.kind)).toEqual(["stage-layer", "stage-layer", "stage-layer", "stage-layer"]);
    expect(s.tracks.every((t) => t.clips[0].durationMs === 5000)).toBe(true);
    expect(clipsAt(s, 4999)).toHaveLength(4);
    expect(clipsAt(s, 5000)).toHaveLength(0);
  });

  it("normalizes stored data: drops bad clips and overlaps, keeps unknown kinds and extra fields", () => {
    const v = normalizeLessonVideo({
      scenes: [
        {
          id: "s1",
          durationMs: 1000,
          tracks: [
            {
              id: "t1",
              kind: "video",
              clips: [
                videoClip("a", 0, 3000, { effects: [{ id: "e" }] } as never),
                videoClip("b", 1000, 1000),
                { id: "c", kind: "media", payload: { media: { mediaId: "x", sha256: "bad" } } },
                { id: "d", kind: "annotation", payload: { shape: "arrow" }, startMs: 5000, durationMs: 100 },
              ],
            },
          ],
          markers: [{ id: "m", kind: "quiz", timeMs: 2500, payload: { quizId: "q1" } }],
          transitionIn: { type: "fade", durationMs: 99999, scope: "layers", layerIds: ["drone", "nope"] },
        },
        { id: "s1" },
      ],
    });
    expect(v.scenes).toHaveLength(1);
    const s = v.scenes[0];
    expect(s.tracks[0].clips.map((c) => c.id)).toEqual(["a", "d"]);
    expect((s.tracks[0].clips[0] as unknown as { effects: unknown[] }).effects).toHaveLength(1);
    expect(s.markers[0].kind).toBe("quiz");
    expect(s.durationMs).toBe(5100);
    expect(s.transitionIn).toEqual({ type: "fade", durationMs: 5000, scope: "layers", layerIds: ["drone"] });
  });

  it("counts transitions as overlaps between scenes", () => {
    const a = createScene({ durationMs: 4000 });
    const b = { ...createScene({ durationMs: 3000 }), transitionIn: { type: "fade" as const, durationMs: 500, scope: "scene" as const } };
    const v = { version: 1 as const, scenes: [a, b] };
    expect(sceneStarts(v)).toEqual([0, 3500]);
    expect(lessonDuration(v)).toBe(6500);
  });
});

describe("timeline edits", () => {
  it("refuses overlapping clips and clips of the wrong kind", () => {
    const { scene, trackId } = sceneWithVideo(videoClip("a", 0, 2000));
    expect(addClip(scene, trackId, videoClip("b", 1000, 2000))).toBe(scene);
    const caption = { id: "c", kind: "caption", payload: { text: "hi", lang: "ar" }, startMs: 5000, durationMs: 500, sourceInMs: 0, speed: 1 } as Clip;
    expect(addClip(scene, trackId, caption)).toBe(scene);
  });

  it("appends clips one after another", () => {
    const built = sceneWithVideo(videoClip("a", 0, 2000));
    const trackId = built.trackId;
    let scene = built.scene;
    scene = appendClip(scene, trackId, videoClip("b", 0, 1000), 100);
    expect(scene.tracks[0].clips.map((c) => [c.id, c.startMs])).toEqual([["a", 0], ["b", 2100]]);
  });

  it("splits a clip and carries the source position", () => {
    const { scene } = sceneWithVideo(videoClip("a", 1000, 4000, { sourceInMs: 500, speed: 2 }));
    const { scene: s, rightId } = splitClip(scene, "a", 2000);
    const [l, r] = s.tracks[0].clips;
    expect([l.durationMs, r.id, r.startMs, r.durationMs, r.sourceInMs]).toEqual([1000, rightId, 2000, 3000, 2500]);
    expect(sourceTimeAt(r, 2000)).toBe(2500);
    expect(splitClip(scene, "a", 1010).rightId).toBeNull();
  });

  it("trims edges within the media and next to neighbours", () => {
    const { scene } = sceneWithVideo(videoClip("a", 1000, 2000, { sourceInMs: 1000 }), videoClip("b", 4000, 1000));
    const s1 = trimClip(scene, "a", "start", 500);
    expect(s1.tracks[0].clips[0]).toMatchObject({ startMs: 500, durationMs: 2500, sourceInMs: 500 });
    expect(trimClip(scene, "a", "start", 0).tracks[0].clips[0].sourceInMs).toBe(0);
    const { scene: s0 } = sceneWithVideo(videoClip("x", 1000, 1000));
    expect(trimClip(s0, "x", "start", 500)).toBe(s0); // would need source before 0
    expect(trimClip(scene, "a", "end", 4500)).toBe(scene); // overlaps b
    expect(trimClip(scene, "a", "end", 3900, 2500)).toBe(scene); // past the media end
  });

  it("moves clips between tracks and respects locks", () => {
    const built = sceneWithVideo(videoClip("a", 0, 1000));
    const trackId = built.trackId;
    let scene = built.scene;
    const t2 = createTrack("video");
    scene = { ...scene, tracks: [...scene.tracks, t2] };
    const moved = moveClip(scene, "a", 300, t2.id);
    expect(moved.tracks[0].clips).toHaveLength(0);
    expect(moved.tracks[1].clips[0].startMs).toBe(300);
    const locked = updateTrack(scene, trackId, { locked: true });
    expect(moveClip(locked, "a", 500)).toBe(locked);
  });

  it("ripple deletes a range across tracks and moves markers", () => {
    let { scene } = sceneWithVideo(videoClip("a", 0, 4000), videoClip("b", 5000, 1000));
    scene = { ...scene, markers: [{ id: "m1", kind: "marker", timeMs: 2500, label: "", payload: {} }, { id: "m2", kind: "marker", timeMs: 5500, label: "", payload: {} }] };
    const s = rippleDeleteRange(scene, 1000, 3000);
    const clips = s.tracks[0].clips;
    expect(clips.map((c) => [c.startMs, c.durationMs, c.sourceInMs])).toEqual([[0, 1000, 0], [1000, 1000, 3000], [3000, 1000, 0]]);
    expect(s.markers.map((m) => m.timeMs)).toEqual([3500]);
  });

  it("ripple deletes one clip", () => {
    const { scene } = sceneWithVideo(videoClip("a", 0, 1000), videoClip("b", 1000, 1000));
    expect(rippleDeleteClip(scene, "a").tracks[0].clips[0]).toMatchObject({ id: "b", startMs: 0 });
  });

  it("changes speed and inserts freeze frames", () => {
    const { scene } = sceneWithVideo(videoClip("a", 0, 2000));
    expect(setClipSpeed(scene, "a", 2).tracks[0].clips[0].durationMs).toBe(1000);
    const f = insertFreezeFrame(scene, "a", 500, 1000).tracks[0].clips;
    expect(f.map((c) => [c.startMs, c.durationMs, c.sourceInMs, c.freeze ?? false])).toEqual([
      [0, 500, 0, false], [500, 1000, 500, true], [1500, 1500, 500, false],
    ]);
  });

  it("snaps to edges, markers and the playhead", () => {
    const { scene } = sceneWithVideo(videoClip("a", 1000, 1000));
    expect(snapTime(scene, 1960, 50)).toBe(2000);
    expect(snapTime(scene, 1500, 50, { playheadMs: 1520 })).toBe(1520);
    expect(snapTime(scene, 1500, 50)).toBe(1500);
  });
});

describe("history", () => {
  it("undoes and redoes, ignoring no-op edits", () => {
    let h = createHistory(1);
    h = pushHistory(h, 2);
    h = pushHistory(h, h.present);
    expect(h.past).toEqual([1]);
    h = undo(h);
    expect(h.present).toBe(1);
    h = redo(h);
    expect(h.present).toBe(2);
  });
});

describe("stage at a time", () => {
  it("hides layers with no clip and uses the clip's animation", async () => {
    const { stagePresetAt } = await import("@/lib/timeline/stage");
    const { DEFAULT_PRESETS } = await import("@/lib/defaults");
    let scene = createScene({ durationMs: 4000 });
    const drone = scene.tracks.find((t) => (t.clips[0] as Clip<"stage-layer">).payload.layerId === "drone")!;
    scene = trimClip(scene, drone.clips[0].id, "end", 2000);
    const presenter = scene.tracks.find((t) => (t.clips[0] as Clip<"stage-layer">).payload.layerId === "presenter")!;
    scene = { ...scene, tracks: scene.tracks.map((t) => (t.id === presenter.id ? { ...t, clips: [{ ...t.clips[0], payload: { layerId: "presenter", animation: "pulse" } } as Clip] } : t)) };
    const at1 = stagePresetAt(DEFAULT_PRESETS[0], scene, 1000).stageLayout!;
    const at3 = stagePresetAt(DEFAULT_PRESETS[0], scene, 3000).stageLayout!;
    expect(at1.hiddenLayers).not.toContain("drone");
    expect(at3.hiddenLayers).toContain("drone");
    expect(at1.animations.presenter).toBe("pulse");
    expect(stagePresetAt(DEFAULT_PRESETS[0], null, 0)).toBe(DEFAULT_PRESETS[0]);
  });
});

describe("edit hooks", () => {
  it("lets settings with their own times follow splits and trims", async () => {
    const { registerClipEditHook } = await import("@/lib/timeline");
    type K = { keys?: number[] };
    registerClipEditHook("test-keys", {
      split: (l, r, off) => [
        { ...l, keys: ((l as K).keys ?? []).filter((k) => k < off) } as unknown as Clip,
        { ...r, keys: ((r as K).keys ?? []).filter((k) => k >= off).map((k) => k - off) } as unknown as Clip,
      ],
      trimStart: (c, d) => ({ ...c, keys: ((c as K).keys ?? []).map((k) => k - d).filter((k) => k >= 0) }) as unknown as Clip,
    });
    const { scene } = sceneWithVideo(videoClip("a", 0, 4000, { keys: [500, 2500] } as never));
    const [l, r] = splitClip(scene, "a", 2000).scene.tracks[0].clips as (Clip & K)[];
    expect([l.keys, r.keys]).toEqual([[500], [500]]);
    expect((trimClip(scene, "a", "start", 1000).tracks[0].clips[0] as Clip & K).keys).toEqual([1500]);
    const rip = rippleDeleteRange(scene, 1000, 2000).tracks[0].clips as (Clip & K)[];
    expect(rip.map((c) => c.keys)).toEqual([[500], [500]]);
    registerClipEditHook("test-keys", {});
  });
});

describe("slip, duplicate and the grid", () => {
  it("slips what a clip shows without moving it, and stops at the ends of its file", () => {
    const { scene } = sceneWithVideo(videoClip("a", 1000, 4000, { sourceInMs: 2000, speed: 2 }));
    const clip = (s: Scene) => s.tracks[0].clips[0];
    expect(clip(slipClip(scene, "a", 500))).toMatchObject({ startMs: 1000, durationMs: 4000, sourceInMs: 3000 });
    expect(clip(slipClip(scene, "a", -5000)).sourceInMs).toBe(0);
    // The file is 20 s and the clip plays 8 s of it.
    expect(clip(slipClip(scene, "a", 60_000)).sourceInMs).toBe(12_000);
    expect(slipClip(scene, "a", 0)).toBe(scene);
    const layers = createScene({ durationMs: 4000 });
    expect(slipClip(layers, layers.tracks[0].clips[0].id, 500)).toBe(layers);
  });

  it("puts a copy in the next free place", () => {
    const { scene } = sceneWithVideo(videoClip("a", 0, 1000), videoClip("b", 1500, 1000));
    const { scene: next, copyId } = duplicateClip(scene, "a");
    expect(next.tracks[0].clips.map((c) => [c.id === copyId ? "copy" : c.id, c.startMs])).toEqual([["a", 0], ["b", 1500], ["copy", 2500]]);
    expect(undo(pushHistory(createHistory(scene), next)).present).toBe(scene);
  });

  it("snaps to an even grid when it is on", () => {
    const { scene } = sceneWithVideo(videoClip("a", 0, 1000));
    expect(snapTime(scene, 2240, 30)).toBe(2240);
    expect(snapTime(scene, 2240, 30, { gridMs: 250 })).toBe(2250);
  });
});
