import { describe, expect, it } from "vitest";
import { createScene } from "@/lib/timeline";
import { createMediaStore, memoryBackend } from "@/lib/media/localStore";
import { CursorRecorder } from "./cursorTrack";
import { LAYOUT_PRESETS, defaultLayoutFor, mirrorRect } from "./layouts";
import { CURSOR_SCHEMA, recordedClipsAt, applyLayout, loadCursorTrack, parseTakes, placeTake, saveTake, takeEnd, takeName } from "./take";
import type { RecordingResult } from "./session";

function result(): RecordingResult {
  const cursor = new CursorRecorder(1440, 900);
  cursor.move(0, 10, 10);
  cursor.press(500, 20, 20, "left");
  return {
    startedAt: "2026-12-21T14:05:00.000Z",
    durationMs: 4000,
    sources: [
      { kind: "screen", blob: new Blob(["s"], { type: "video/webm" }), mimeType: "video/webm", durationMs: 4000, width: 1920, height: 1080 },
      { kind: "camera", blob: new Blob(["c"], { type: "video/webm" }), mimeType: "video/webm", durationMs: 4000, width: 1280, height: 720 },
      { kind: "mic", blob: new Blob(["m"], { type: "audio/webm" }), mimeType: "audio/webm", durationMs: 4000 },
    ],
    cursor: cursor.finish(4000),
    warnings: [],
  };
}

describe("recorded takes", () => {
  it("names takes by their start time", () => {
    expect(takeName("2026-12-21T14:05:00.000Z", "Africa/Cairo")).toBe("Take 2026-12-21 16:05");
    expect(takeName("nope")).toBe("Take");
  });

  it("saves each source and the cursor track to the local store", async () => {
    const store = createMediaStore(memoryBackend());
    const take = await saveTake(store, result(), "Take A");
    expect(take.media.map((m) => m.kind)).toEqual(["screen", "camera", "mic"]);
    expect(take.media[0].ref).toMatchObject({ mimeType: "video/webm", durationMs: 4000, width: 1920, height: 1080 });
    const files = await store.listMedia();
    expect(files).toHaveLength(4);
    expect(files.every((f) => f.source === "recording")).toBe(true);
    expect(files.map((f) => f.name).sort()).toContain("Take A - Cursor.json");
    const cursor = await loadCursorTrack(store, take.cursor!);
    expect(cursor?.clicks).toHaveLength(1);
  });

  it("places a take on its own tracks, grouped and with a layout", async () => {
    const take = await saveTake(createMediaStore(memoryBackend()), result(), "Take A");
    const scene = placeTake(createScene({ durationMs: 1000 }), take, { atMs: 2000 });
    expect(scene.durationMs).toBe(6000);
    const added = scene.tracks.slice(-4);
    expect(added.map((t) => t.kind)).toEqual(["video", "video", "audio", "data"]);
    const clips = added.map((t) => t.clips[0]);
    expect(clips.every((c) => c.startMs === 2000 && c.durationMs === 4000 && c.groupId === take.id)).toBe(true);
    expect(clips[0].recordingLayout?.preset).toBe("screen-focused");
    expect(clips[1].recordingLayout?.rect).toEqual({ x: 77, y: 73, w: 20, h: 20 });
    expect(clips[3]).toMatchObject({ kind: "data", payload: { schema: CURSOR_SCHEMA } });
    expect(takeEnd(scene, take.id)).toBe(6000);
  });

  it("places a take without what was said again, as joined clips of the same files, with its marks", async () => {
    const edit = { redos: [{ id: "redo-1", tries: [{ startMs: 1000, endMs: 1500 }, { startMs: 2000, endMs: null }], use: 1, dead: [{ startMs: 1500, endMs: 2000 }] }], marks: [{ atMs: 3000 }, { atMs: 1200 }], trimEnds: false, maxPauseMs: null };
    const take = await saveTake(createMediaStore(memoryBackend()), { ...result(), edit }, "Take A");
    expect(parseTakes(JSON.stringify([take]))[0].edit).toEqual(edit);
    const scene = placeTake(createScene({ durationMs: 1000 }), take, { atMs: 500 });
    expect(scene.durationMs).toBe(3500);
    const audio = scene.tracks.find((t) => t.kind === "audio")!;
    expect(audio.clips.map((c) => [c.startMs, c.durationMs, c.sourceInMs])).toEqual([[500, 1000, 0], [1500, 2000, 2000]]);
    expect(audio.clips.map((c) => (c.payload as { fadeInMs: number; fadeOutMs: number }).fadeInMs)).toEqual([0, 10]);
    expect(scene.markers.map((m) => m.timeMs)).toEqual([2500]);
    expect(takeEnd(scene, take.id)).toBe(3500);
    const wide = applyLayout(scene, "camera-only", { groupId: take.id });
    expect(wide.tracks.flatMap((t) => t.clips).filter((c) => c.recordingLayout?.preset === "camera-only")).toHaveLength(4);
  });

  it("finds the recorded clips playing at a time", async () => {
    const take = await saveTake(createMediaStore(memoryBackend()), result());
    const scene = placeTake(createScene({ durationMs: 1000 }), take, { atMs: 1000 });
    expect(recordedClipsAt(scene.tracks, 500)).toEqual([]);
    const at = recordedClipsAt(scene.tracks, 2500);
    expect(at.map((a) => a.clip.recordingSource)).toEqual(["screen", "camera", "mic"]);
    expect(at[0].sourceMs).toBe(1500);
    const hidden = scene.tracks.map((t) => (t.clips[0]?.recordingSource === "camera" ? { ...t, hidden: true } : t));
    expect(recordedClipsAt(hidden, 2500).map((a) => a.clip.recordingSource)).toEqual(["screen", "mic"]);
  });

  it("switches layouts and mirrors them for right-to-left lessons", async () => {
    const take = await saveTake(createMediaStore(memoryBackend()), result());
    const scene = placeTake(createScene(), take);
    const balanced = applyLayout(scene, "balanced", { mirror: true });
    const cam = balanced.tracks.slice(-3)[0].clips[0];
    expect(cam.recordingLayout).toEqual({ preset: "balanced", rect: { x: 2, y: 34, w: 32, h: 32 }, radius: 6 });
    expect(applyLayout(scene, "balanced", { groupId: "other" })).toBe(scene);
  });

  it("keeps every layout on the stage", () => {
    for (const p of LAYOUT_PRESETS) {
      for (const r of [p.screen, p.camera, mirrorRect(p.screen), mirrorRect(p.camera)]) {
        if (!r) continue;
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w).toBeLessThanOrEqual(100);
        expect(r.y + r.h).toBeLessThanOrEqual(100);
      }
    }
    expect(defaultLayoutFor(true, false)).toBe("screen-only");
    expect(defaultLayoutFor(false, true)).toBe("camera-only");
  });

  it("reads stored take lists defensively", () => {
    expect(parseTakes("{")).toEqual([]);
    expect(parseTakes(JSON.stringify([{ id: "t", name: "n", durationMs: 1, media: [] }, { id: 5 }]))).toHaveLength(1);
  });

  it("keeps the stage layers to the new end and takes the presenter off while the take plays", async () => {
    const take = await saveTake(createMediaStore(memoryBackend()), result(), "Take A");
    const spans = (s: ReturnType<typeof createScene>, layer: string) =>
      s.tracks.flatMap((t) => t.clips.filter((c) => c.kind === "stage-layer" && (c.payload as { layerId: string }).layerId === layer).map((c) => [c.startMs, c.startMs + c.durationMs]));
    const base = createScene({ durationMs: 3000 });
    const plain = placeTake(base, take, { atMs: 1000 });
    expect(spans(plain, "drone")).toEqual([[0, 3000]]);
    const longer = placeTake(base, take, { atMs: 1000, keepLayers: true });
    expect(spans(longer, "drone")).toEqual([[0, 5000]]);
    expect(spans(longer, "presenter")).toEqual([[0, 5000]]);
    expect(spans(placeTake(base, take, { atMs: 1000, keepLayers: true, hidePresenter: true }), "presenter")).toEqual([[0, 1000]]);
    expect(spans(placeTake(base, take, { keepLayers: true, hidePresenter: true }), "presenter")).toEqual([]);
    expect(spans(placeTake(createScene({ durationMs: 9000 }), take, { atMs: 1000, hidePresenter: true }), "presenter")).toEqual([[0, 1000], [5000, 9000]]);
  });
});
