import { describe, expect, it } from "vitest";
import type { Clip, Scene } from "@/types/timeline";
import { sampleSceneMotion } from "@/lib/motion/timeline";
import { sampleTrack, splitTrack } from "@/lib/motion/keyframes";
import { springBetween, springValue } from "@/lib/motion/spring";
import { canUndo, createHistory, pushHistory, redo, sceneStarts, undo } from "@/lib/timeline";
import { compileManifest } from "./compile";
import { cleanVfxParams, VFX } from "./effects";
import { evaluateProjectAtTime } from "./evaluate";
import { sampleKeyframes } from "./interpolate";
import { manifestProblems, migrateManifest, parseManifest, serializeManifest } from "./manifest";
import { hashSeed, noise1, randomAt } from "./random";
import { sampleAnalysis, sampleVideo } from "./sample";
import { DEFAULT_ACTING, actingClip, addVfx, moodsFromScript, setActing, setMoodAt, setTalkStyle, vfxClips } from "./timeline";

const compile = (video = sampleVideo()) => compileManifest(video, { id: "lesson-1", width: 1920, height: 1080, analysis: new Map([["sample-voice", sampleAnalysis()]]) });

describe("seeded random", () => {
  it("gives the same number for the same seed and place, and covers 0 to 1 evenly", () => {
    const seed = hashSeed("clip-a");
    expect(randomAt(seed, 7)).toBe(randomAt(seed, 7));
    expect(hashSeed("clip-b")).not.toBe(seed);
    const all = Array.from({ length: 5000 }, (_, i) => randomAt(seed, i));
    expect(Math.min(...all)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...all)).toBeLessThan(1);
    expect(all.reduce((a, b) => a + b) / all.length).toBeCloseTo(0.5, 1);
  });
  it("makes noise with no jumps", () => {
    for (let x = 0; x < 20; x += 0.01) expect(Math.abs(noise1(5, x + 0.01) - noise1(5, x))).toBeLessThan(0.05);
  });
});

describe("springs and keyframes", () => {
  it("starts at 0, passes 1 when loose, and settles at 1", () => {
    const loose = { stiffness: 200, damping: 10, mass: 1 };
    expect(springValue(0, loose)).toBeCloseTo(0);
    expect(Math.max(...Array.from({ length: 100 }, (_, i) => springValue(i * 20, loose)))).toBeGreaterThan(1.1);
    expect(springValue(5000, loose)).toBeCloseTo(1, 3);
  });
  it.each([5, 28.284271, 80])("solves damping %d without overflow", (damping) => {
    for (const t of [0, 100, 1000, 30_000]) expect(Number.isFinite(springValue(t, { stiffness: 200, damping, mass: 1 }))).toBe(true);
  });
  it("lands exactly on the next key", () => {
    expect(springBetween(500, 500)).toBeCloseTo(1, 6);
  });
  it("steps, runs straight, bends and springs between points", () => {
    const at = (interpolation: "step" | "linear" | "bezier" | "spring", t: number) =>
      sampleKeyframes({ propertyPath: "opacity", interpolation, points: [{ timeMs: 100, value: 0 }, { timeMs: 1100, value: 10 }] }, t);
    expect(at("step", 1099)).toBe(0);
    expect(at("linear", 600)).toBeCloseTo(5);
    expect(at("bezier", 600)).toBeCloseTo(5, 3);
    expect(at("bezier", 200)).toBeLessThan(at("linear", 200));
    for (const how of ["step", "linear", "bezier", "spring"] as const) {
      expect(at(how, 0)).toBe(0);
      expect(at(how, 1100)).toBe(10);
    }
  });
  it("keeps a key's own spring on both sides of a cut", () => {
    const spring = { stiffness: 90, damping: 12, mass: 1 };
    const [, right] = splitTrack([{ tMs: 0, value: 0, easing: "spring", spring }, { tMs: 1000, value: 1 }], 400, 0);
    expect(right![0]).toMatchObject({ easing: "spring", spring });
  });
});

describe("manifest", () => {
  it("is valid, survives a round trip and never holds undefined", () => {
    const m = compile();
    expect(manifestProblems(m)).toEqual([]);
    expect(parseManifest(serializeManifest(m))).toEqual(m);
  });
  it("is the same for the same lesson", () => {
    expect(serializeManifest(compile())).toBe(serializeManifest(compile()));
  });
  it("says where a wrong value is", () => {
    const m = JSON.parse(serializeManifest(compile()));
    m.tracks[4].clips[0].volume = "loud";
    m.tracks[4].clips[0].assetId = "gone";
    m.fps = 0;
    const problems = manifestProblems(m);
    expect(problems.some((p) => p.startsWith("fps:"))).toBe(true);
    expect(problems.some((p) => p.startsWith("tracks[4].clips[0].volume:"))).toBe(true);
    expect(problems.some((p) => p.includes("no such asset"))).toBe(true);
    expect(() => parseManifest(JSON.stringify(m))).toThrow(/not valid/);
    expect(() => parseManifest("{")).toThrow(/readable JSON/);
    for (const bad of [null, 3, [], {}, { tracks: [null], scenes: [{}], assets: [1] }]) expect(manifestProblems(bad).length).toBeGreaterThan(0);
  });
  it("brings older versions up one step at a time and refuses newer ones", () => {
    const steps = { 1: (o: object) => ({ ...o, a: 1 }), 2: (o: object) => ({ ...o, b: 2 }) };
    expect(migrateManifest({ schemaVersion: 1 }, steps, 3)).toEqual({ schemaVersion: 3, a: 1, b: 2 });
    expect(() => migrateManifest({ schemaVersion: 9 })).toThrow(/newer version/);
    expect(() => migrateManifest({ schemaVersion: 0 })).toThrow(/too old/);
    expect(() => migrateManifest({})).toThrow(/no version/);
  });
});

describe("evaluateProjectAtTime", () => {
  const m = compile();
  it("gives byte-identical graphs however the playhead got there", () => {
    const at = (t: number) => JSON.stringify(evaluateProjectAtTime(m, t));
    const seen = new Map<number, string>();
    for (const t of [0, 5000, 1200, 5000, 5700, 11_000, 0, 1200, 5700, 11_000]) {
      const got = at(t);
      if (seen.has(t)) expect(got).toBe(seen.get(t));
      seen.set(t, got);
    }
    // A fresh manifest from the same lesson says the same, too.
    expect(JSON.stringify(evaluateProjectAtTime(compile(), 5000))).toBe(seen.get(5000));
  });
  it("resolves the parts of a moment", () => {
    const s = evaluateProjectAtTime(m, 3500).scenes[0];
    expect(Object.keys(s.layers).sort()).toEqual(["captions", "diagram", "drone", "presenter"]);
    expect(s.subtitles[0].words.some((w) => w.state === "active")).toBe(true);
    expect(s.avatar!.channels["face.jawOpen"]).toBeDefined();
    expect(s.avatar!.moods.map((x) => x.mood)).toContain("focused");
    expect(s.effects.map((e) => e.type)).toContain("punch-in");
    expect(s.camera.zoom).toBeGreaterThan(1.2);
  });
  it("overlaps two scenes during a transition, and only then", () => {
    const start = sceneStarts(sampleVideo())[1];
    expect(start).toBe(5400);
    expect(evaluateProjectAtTime(m, start - 1).scenes).toHaveLength(1);
    const g = evaluateProjectAtTime(m, start + 300);
    expect(g.scenes.map((s) => s.sceneId)).toEqual(["scene-1", "scene-2"]);
    expect(g.transition).toMatchObject({ type: "whip-pan", progress: 0.5 });
    expect(evaluateProjectAtTime(m, start + 600)).toMatchObject({ transition: null, scenes: [{ sceneId: "scene-2" }] });
  });
  it("holds its ends and takes an empty project", () => {
    expect(evaluateProjectAtTime(m, 1e9).timeMs).toBe(m.durationMs - 1);
    expect(evaluateProjectAtTime(m, NaN).timeMs).toBe(0);
    expect(evaluateProjectAtTime(compileManifest({ version: 1, scenes: [] }, { id: "x", width: 10, height: 10 }), 0).scenes).toEqual([]);
  });
  it("moves layers and the camera exactly as the stage does", () => {
    const v = sampleVideo();
    const scene = v.scenes[0];
    const motion = {
      tracks: {
        x: [{ tMs: 0, value: -20, easing: "brand" as const }, { tMs: 900, value: 5 }],
        scale: [{ tMs: 100, value: 0.5, easing: "spring" as const }, { tMs: 1500, value: 1.2, easing: "hold" as const }, { tMs: 2500, value: 1 }],
        opacity: [{ tMs: 0, value: 0, easing: "bezier" as const, bezier: [0.1, 0.9, 0.2, 1] as [number, number, number, number] }, { tMs: 700, value: 1 }],
      },
      behavior: { in: "pop-in" as const, during: "sway" as const, out: "fly-out" as const, inMs: 600, outMs: 600 },
      path: { points: [{ x: 0, y: 0 }, { x: 10, y: -8 }, { x: 0, y: 4 }], startMs: 500, endMs: 3000, easing: "ease-in-out" as const, orient: true },
    };
    const moved = { ...scene, tracks: scene.tracks.map((t) => (t.id === "track-drone" ? { ...t, clips: t.clips.map((c) => ({ ...c, motion }) as Clip) } : t)) } as Scene;
    const own = compile({ version: 1, scenes: [moved] });
    for (let t = 0; t < 6000; t += 137) {
      const stage = sampleSceneMotion(moved, t).layers.drone!;
      const got = evaluateProjectAtTime(own, t).scenes[0].layers.drone!;
      for (const k of ["x", "y", "scale", "rotate", "opacity"] as const) expect(got[k]).toBeCloseTo(stage[k], 6);
    }
    expect(sampleTrack(motion.tracks.x, 0, 0)).toBe(-20);
  });
  it("leaves out hidden tracks and lets the sound move an effect", () => {
    const v = sampleVideo();
    let s = addVfx(v.scenes[0], "bloom", 0).scene;
    const id = vfxClips(s).find((c) => c.payload.type === "bloom")!.id;
    s = { ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === id && c.kind === "vfx" ? { ...c, payload: { ...c.payload, react: { band: "rms", amount: 1 } } } : c) as Clip) })) } as Scene;
    const strength = (scene: Scene, t: number) => evaluateProjectAtTime(compile({ version: 1, scenes: [scene] }), t).scenes[0].effects.find((e) => e.id === id)?.strength;
    const over = Array.from({ length: 30 }, (_, i) => strength(s, 1000 + i * 40)!);
    expect(Math.max(...over) - Math.min(...over)).toBeGreaterThan(0.4);
    const muted = { ...s, tracks: s.tracks.map((t) => (t.kind === "audio" ? { ...t, muted: true } : t)) };
    expect(strength(muted, 1500)).toBe(0);
    expect(strength({ ...s, tracks: s.tracks.map((t) => (t.kind === "vfx" ? { ...t, hidden: true } : t)) }, 1500)).toBeUndefined();
  });
});

describe("cinematic edits on the timeline", () => {
  it("sets an acting style, turning the acting on, and keeps the other choices", () => {
    const off = setActing(sampleVideo().scenes[0], null);
    expect(actingClip(setTalkStyle(off, "news"))?.payload).toMatchObject({ style: "news", lipSync: "auto" });
    const framed = setActing(off, { ...DEFAULT_ACTING, frame: "circle" });
    expect(actingClip(setTalkStyle(framed, "robot"))?.payload).toEqual({ ...DEFAULT_ACTING, frame: "circle", style: "robot" });
  });
  it("undoes and redoes to the very same scene", () => {
    const start = sampleVideo().scenes[0];
    let h = createHistory(start);
    const steps = [(s: Scene) => addVfx(s, "vignette", 0).scene, (s: Scene) => setMoodAt(s, 1500, "surprised"), (s: Scene) => setActing(s, null)];
    for (const f of steps) h = pushHistory(h, f(h.present));
    const end = h.present;
    for (const s of steps) {
      expect(s).toBeDefined();
      h = undo(h);
    }
    expect(h.present).toBe(start);
    expect(canUndo(h)).toBe(false);
    for (let i = 0; i < steps.length; i++) h = redo(h);
    expect(h.present).toBe(end);
  });
  it("keeps every effect's values in range", () => {
    for (const v of VFX) {
      const clean = cleanVfxParams(v.id, Object.fromEntries(Object.entries(v.params).map(([k]) => [k, 1e9])));
      for (const [k, p] of Object.entries(v.params)) expect(clean[k]).toBe(p.kind === "number" ? p.max : p.value);
    }
  });
  it("turns the script's expressions into moods, once each", () => {
    const s = moodsFromScript(sampleVideo().scenes[0], [
      { startSec: 0, expression: "warm_explaining" },
      { startSec: 2, expression: "warm_explaining" },
      { startSec: 3, expression: "confident_solution" },
    ]);
    expect(s.markers.filter((m) => m.kind === "mood").map((m) => [m.timeMs, m.label])).toEqual([[0, "Happy"], [3000, "Emphatic"]]);
  });
});
