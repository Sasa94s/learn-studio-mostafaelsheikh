import { describe, expect, it } from "vitest";
import type { Clip, Scene } from "@/types/timeline";
import type { ClipMotion } from "@/types/motion";
import "@/lib/timeline/kinds";
import { createScene, normalizeScene, splitClip, trimClip } from "@/lib/timeline";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { cubicBezier, ease } from "./easing";
import { sampleTrack, splitTrack, upsertKey } from "./keyframes";
import { applyBehavior } from "./behaviors";
import { pathPolyline, samplePath, templatePath } from "./motionPath";
import { cameraTransform, clampCamera, sampleCamera, viewToStage } from "./camera";
import { focusSpans, mapTrackToRect, SAMPLE_CURSOR_TRACK, smartFocusClips } from "./smartFocus";
import {
  captureKeyframes,
  cleanClipMotion,
  keyTimes,
  layerFrameStyle,
  removeKeyframesAt,
  REST_FRAME,
  sampleLayer,
  setKeyframe,
  shiftClipMotion,
  splitClipMotion,
} from "./layer";
import { deliverTarget } from "./anchors";
import {
  addCameraClip,
  applySmartFocus,
  cameraTrack,
  cleanCameraPayload,
  layerClipAt,
  sampleSceneMotion,
  setCameraPayload,
  setClipMotion,
} from "./timeline";

const close = (a: number, b: number, d = 3) => expect(a).toBeCloseTo(b, d);

describe("easing", () => {
  it("solves cubic beziers and keeps the ends fixed", () => {
    const linear = cubicBezier(0, 0, 1, 1);
    close(linear(0.3), 0.3);
    for (const e of ["linear", "ease-in", "ease-out", "ease-in-out", "brand"] as const) {
      expect(ease(e, 0)).toBe(0);
      expect(ease(e, 1)).toBe(1);
    }
    expect(ease("brand", 0.3)).toBeGreaterThan(0.6); // the Role Lens curve front-loads the move
    expect(ease("hold", 0.99)).toBe(0);
  });
});

describe("keyframes", () => {
  const keys = [
    { tMs: 0, value: 0, easing: "linear" as const },
    { tMs: 1000, value: 10 },
  ];
  it("samples between keys and holds outside them", () => {
    close(sampleTrack(keys, 500, 0), 5);
    expect(sampleTrack(keys, -10, 0)).toBe(0);
    expect(sampleTrack(keys, 5000, 0)).toBe(10);
    expect(sampleTrack([], 5, 7)).toBe(7);
  });
  it("replaces a key at the same time", () => {
    expect(upsertKey(keys, { tMs: 1005, value: 3 })).toEqual([keys[0], { tMs: 1005, value: 3 }]);
  });
  it("splits a track so both halves look the same", () => {
    const [l, r] = splitTrack(keys, 400, 0);
    close(sampleTrack(l, 400, 0), 4);
    close(sampleTrack(r, 0, 0), 4);
    close(sampleTrack(r, 600, 0), 10);
  });
});

describe("behaviors", () => {
  it("fades in and out over their phases", () => {
    const b = { in: "fade-in", during: "none", out: "fade-out", inMs: 1000, outMs: 1000 } as const;
    expect(applyBehavior(REST_FRAME, b, 0, 5000).opacity).toBe(0);
    expect(applyBehavior(REST_FRAME, b, 2500, 5000).opacity).toBe(1);
    expect(applyBehavior(REST_FRAME, b, 5000, 5000).opacity).toBe(0);
  });
  it("flies in from the side", () => {
    const b = { in: "fly-in", during: "none", out: "none", inMs: 600, outMs: 600 } as const;
    expect(applyBehavior(REST_FRAME, b, 0, 5000).x).toBe(40);
    expect(applyBehavior(REST_FRAME, b, 600, 5000).x).toBe(0);
  });
});

describe("motion paths", () => {
  it("passes through every point", () => {
    const pts = [{ x: 0, y: 0 }, { x: 10, y: -5 }, { x: 20, y: 0 }];
    const poly = pathPolyline(pts);
    expect(poly[0]).toEqual(pts[0]);
    expect(poly[poly.length - 1]).toEqual(pts[2]);
    expect(poly).toContainEqual(pts[1]);
  });
  it("walks the path over its time and faces along it", () => {
    const path = { points: [{ x: 0, y: 0 }, { x: 20, y: 0 }], startMs: 1000, endMs: 2000, easing: "linear" as const, orient: true };
    expect(samplePath(path, 0).x).toBe(0);
    close(samplePath(path, 1500).x, 10, 1);
    expect(samplePath(path, 3000).x).toBe(20);
    close(samplePath(path, 1500).rotate, 0);
  });
  it("builds the drone delivery towards the card and back home", () => {
    const target = deliverTarget(DEFAULT_PRESETS[0]);
    expect(target.x).toBeLessThan(0); // the card is left of the drone
    const p = templatePath("drone-deliver", 0, 3600, target)!;
    expect(p.points[2]).toEqual(target);
    expect(p.points[p.points.length - 1]).toEqual({ x: 0, y: 0 });
    expect(templatePath("nope", 0, 1)).toBeNull();
  });
});

describe("layer motion", () => {
  it("keys, samples and removes keyframes", () => {
    let m: ClipMotion | undefined = setKeyframe(undefined, "x", { tMs: 0, value: 0, easing: "linear" });
    m = setKeyframe(m, "x", { tMs: 1000, value: 20 });
    close(sampleLayer(m, 500, 2000).x, 10);
    m = captureKeyframes(m, 500);
    expect(keyTimes(m)).toEqual([0, 500, 1000]);
    m = removeKeyframesAt(removeKeyframesAt(removeKeyframesAt(m, 0), 500), 1000);
    expect(m).toBeUndefined();
  });
  it("clamps stored values and drops junk", () => {
    const m = cleanClipMotion({ tracks: { scale: [{ tMs: -5, value: 99 }, "x"], opacity: [{ tMs: 10, value: -1 }] }, path: { points: [{ x: 1, y: 1 }] } });
    expect(m).toEqual({ tracks: { scale: [{ tMs: 0, value: 4 }], opacity: [{ tMs: 10, value: 0 }] } });
    expect(cleanClipMotion({ tracks: {} })).toBeUndefined();
  });
  it("splits and trims with the clip", () => {
    const m: ClipMotion = {
      tracks: { x: [{ tMs: 0, value: 0, easing: "linear" }, { tMs: 2000, value: 20 }] },
      behavior: { in: "fade-in", during: "none", out: "fade-out", inMs: 500, outMs: 500 },
    };
    const [l, r] = splitClipMotion(m, 1000);
    close(sampleLayer(r, 0, 1000).x, 10);
    expect(l?.behavior?.out).toBe("none");
    expect(r?.behavior?.in).toBe("none");
    close(sampleLayer(shiftClipMotion(m, 500), 0, 1500).x, 5);
  });
  it("writes moves in container units so they compose with placement", () => {
    expect(layerFrameStyle({ ...REST_FRAME, x: 10, y: 18 }, 16 / 9)).toEqual({ translate: "10.000cqw 10.125cqw" });
    expect(layerFrameStyle(REST_FRAME)).toBeUndefined();
  });
});

describe("camera", () => {
  it("keeps the view inside the stage", () => {
    expect(clampCamera({ x: 0, y: 100, zoom: 2 })).toEqual({ x: 25, y: 75, zoom: 2 });
    expect(clampCamera({ x: 10, y: 10, zoom: 0.2 }).zoom).toBe(1);
    expect(cameraTransform({ x: 50, y: 50, zoom: 1 })).toBeUndefined();
    expect(cameraTransform({ x: 25, y: 25, zoom: 2 })).toBe("translate(0.000%, 0.000%) scale(2.0000)");
    expect(viewToStage({ x: 25, y: 25, zoom: 2 }, 50, 50)).toEqual({ x: 25, y: 25 });
  });
  it("zooms in, holds, zooms out, and pans on when a clip holds", () => {
    const payload = { x: 30, y: 40, zoom: 2, inMs: 500, outMs: 500, easing: "linear" as const, source: "manual" as const };
    const clips = [{ startMs: 1000, durationMs: 2000, payload }];
    expect(sampleCamera(clips, 500).zoom).toBe(1);
    expect(sampleCamera(clips, 2000)).toEqual({ x: 30, y: 40, zoom: 2 });
    expect(sampleCamera(clips, 3500).zoom).toBe(1);
    const held = [{ ...clips[0], payload: { ...payload, outMs: 0 } }, { startMs: 3000, durationMs: 1000, payload: { ...payload, x: 70, inMs: 1000 } }];
    expect(sampleCamera(held, 3000).x).toBe(30);
    close(sampleCamera(held, 3500).x, 50);
  });
});

describe("SmartFocus", () => {
  it("groups clicks and typing, ignoring moves", () => {
    const spans = focusSpans(SAMPLE_CURSOR_TRACK);
    expect(spans).toHaveLength(2);
    expect(spans[0]).toMatchObject({ startMs: 1600, endMs: 2900, events: 4 });
  });
  it("makes camera clips that never overlap", () => {
    const clips = smartFocusClips(SAMPLE_CURSOR_TRACK, 10_000);
    expect(clips).toHaveLength(2);
    expect(clips[0].startMs + clips[0].durationMs).toBeLessThanOrEqual(clips[1].startMs);
    expect(clips.every((c) => c.payload.source === "smartfocus")).toBe(true);
  });
  it("maps a screen recording's cursor into the stage", () => {
    expect(mapTrackToRect([{ t: 0, x: 50, y: 50, kind: "click" }], { x: 10, y: 20, width: 60, height: 40 })[0]).toMatchObject({ x: 40, y: 40 });
  });
});

describe("motion on the timeline", () => {
  const presenter = (scene: Scene) => layerClipAt(scene, "presenter", 0)!;

  it("stores motion on a stage-layer clip and samples the scene", () => {
    let scene = createScene({ durationMs: 4000 });
    const motion = setKeyframe(setKeyframe(undefined, "y", { tMs: 0, value: 0, easing: "linear" }), "y", { tMs: 2000, value: 10 });
    scene = setClipMotion(scene, presenter(scene).id, motion);
    close(sampleSceneMotion(scene, 1000).layers.presenter!.y, 5);
    expect(sampleSceneMotion(scene, 1000).layers.drone).toBeUndefined();
    // Survives a save and load.
    const again = normalizeScene(JSON.parse(JSON.stringify(scene)))!;
    expect(presenter(again).motion).toEqual(presenter(scene).motion);
  });

  it("keeps keyframes in step through split and trim (edit hooks)", () => {
    let scene = createScene({ durationMs: 4000 });
    const id = presenter(scene).id;
    scene = setClipMotion(scene, id, { tracks: { x: [{ tMs: 0, value: 0, easing: "linear" }, { tMs: 4000, value: 40 }] } });
    const split = splitClip(scene, id, 2000).scene;
    close(sampleSceneMotion(split, 3000).layers.presenter!.x, 30);
    const trimmed = trimClip(scene, id, "start", 1000);
    close(sampleSceneMotion(trimmed, 2000).layers.presenter!.x, 20);
  });

  it("adds zoom clips on a camera track and runs SmartFocus", () => {
    let scene = createScene({ durationMs: 10_000 });
    const res = addCameraClip(scene, 1000, 3000, { x: 30, y: 30 });
    scene = res.scene;
    expect(cameraTrack(scene)?.clips).toHaveLength(1);
    expect(addCameraClip(scene, 2000, 1000).clipId).toBeNull(); // no room
    scene = setCameraPayload(scene, res.clipId!, { zoom: 3 });
    expect(sampleSceneMotion(scene, 2500).camera.zoom).toBe(3);
    const sf = applySmartFocus(scene, SAMPLE_CURSOR_TRACK);
    // The first focus overlaps the manual zoom and is left out; the second is added.
    expect(sf.added).toBe(1);
    const again = applySmartFocus(sf.scene, SAMPLE_CURSOR_TRACK);
    expect(cameraTrack(again.scene)!.clips).toHaveLength(2);
    const loaded = normalizeScene(JSON.parse(JSON.stringify(again.scene)))!;
    expect((cameraTrack(loaded)!.clips as Clip[]).map((c) => c.kind)).toEqual(["camera", "camera"]);
  });

  it("cleans camera payloads", () => {
    expect(cleanCameraPayload({ zoom: 9, x: -4, easing: "wobble", source: "x" })).toMatchObject({ zoom: 4, x: 0, easing: "brand", source: "manual" });
    expect(cleanCameraPayload(null)).toBeNull();
  });
});
