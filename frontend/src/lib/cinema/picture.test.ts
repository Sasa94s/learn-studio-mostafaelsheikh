import { describe, expect, it } from "vitest";
import { makePerformer } from "@/lib/avatars/performer";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { reflowForAspect } from "@/lib/export/reflow";
import type { CinemaSource, ExportSource } from "@/lib/export/source";
import { sampleTrack } from "@/lib/motion/keyframes";
import { setKeyEasing, setKeyframe } from "@/lib/motion/layer";
import { mixParts } from "./audio";
import { compileManifest } from "./compile";
import { codeParts } from "./drawEffects";
import { evaluateProjectAtTime } from "./evaluate";
import { applyLut, parseCube } from "./lut";
import { particlesAt } from "./particles";
import { nextPreviewScale } from "./previewMode";
import { sampleAnalysis, sampleVideo } from "./sample";

describe("particles", () => {
  it.each(["confetti", "dust", "sparkles"] as const)("%s are the same at a moment, whatever was drawn before", (type) => {
    const o = { type, seed: 42, count: 60, size: 1, speed: 1 };
    const first = JSON.stringify(particlesAt(o, 1200));
    particlesAt(o, 5000);
    particlesAt(o, 0);
    expect(JSON.stringify(particlesAt(o, 1200))).toBe(first);
    expect(JSON.stringify(particlesAt({ ...o, seed: 43 }, 1200))).not.toBe(first);
    expect(particlesAt(o, 1200).length).toBeGreaterThan(0);
  });
  it("lets confetti fall out of the frame", () => {
    expect(particlesAt({ type: "confetti", seed: 1, count: 80, size: 1, speed: 1 }, 20_000)).toEqual([]);
  });
});

describe("color looks", () => {
  const cube = (swap: boolean) => {
    const lines = ['TITLE "test"', "LUT_3D_SIZE 2"];
    for (const b of [0, 1]) for (const g of [0, 1]) for (const r of [0, 1]) lines.push(swap ? `${b} ${g} ${r}` : `${r} ${g} ${b}`);
    return lines.join("\n");
  };
  it("leaves the picture alone with an even table, and mixes a look in by its amount", () => {
    const same = Uint8ClampedArray.from([200, 100, 50, 255, 0, 255, 13, 128]);
    applyLut(same, parseCube(cube(false)), 1);
    expect([...same]).toEqual([200, 100, 50, 255, 0, 255, 13, 128]);
    const swapped = Uint8ClampedArray.from([200, 100, 50, 255]);
    applyLut(swapped, parseCube(cube(true)), 1);
    expect([...swapped]).toEqual([50, 100, 200, 255]);
    const half = Uint8ClampedArray.from([200, 100, 50, 255]);
    applyLut(half, parseCube(cube(true)), 0.5);
    expect([...half]).toEqual([125, 100, 125, 255]);
  });
  it("refuses files it cannot use", () => {
    expect(() => parseCube("LUT_1D_SIZE 4")).toThrow("1D");
    expect(() => parseCube("LUT_3D_SIZE 2\n0 0 0")).toThrow("not complete");
    expect(() => parseCube("hello")).toThrow("could not be read");
  });
});

describe("code cards", () => {
  it("colors a line without losing a letter", () => {
    for (const line of ['const key = "pay_9481"; // once', "INSERT INTO payments VALUES (1) -- twice", "E = mc^2", "a / b - c # note", ""]) {
      expect(codeParts(line).map((p) => p.text).join("")).toBe(line);
    }
    expect(codeParts('return "x" // y').map((p) => p.kind)).toEqual(["word", "plain", "string", "plain", "comment"]);
  });
});

describe("the sound of an export", () => {
  const source = (offsetMs = 0, sceneId: string | null = null): CinemaSource => ({ video: sampleVideo(), sceneId, offsetMs });
  const length = sampleVideo().scenes[0].durationMs / 1000;
  it("lays each scene where its picture starts, and overlaps them in a transition", () => {
    const [a, b] = mixParts(source(), length * 2 - 0.6);
    expect(a).toEqual({ sceneIndex: 0, atSec: 0, fromSec: 0, toSec: length });
    expect(b.atSec).toBeCloseTo(length - 0.6);
    expect(b.toSec).toBeCloseTo(length);
  });
  it("starts inside the scene after a trim, and takes one scene alone", () => {
    expect(mixParts(source(2000), 3)).toEqual([{ sceneIndex: 0, atSec: 0, fromSec: 2, toSec: 5 }]);
    expect(mixParts(source(0, "scene-2"), length).map((p) => [p.sceneIndex, p.atSec])).toEqual([[1, 0]]);
  });
});

describe("a tall export", () => {
  const preset = DEFAULT_PRESETS[0];
  it("moves the stage for a phone and leaves the preset as it was", () => {
    const before = JSON.stringify(preset);
    const tall = reflowForAspect(preset, "9:16");
    expect(JSON.stringify(preset)).toBe(before);
    expect(tall.primaryChar.aspectRatio).toBe("9:16");
    expect(tall.primaryChar.subjectCenterXPercent).toBe(50);
    expect(tall.typography?.captions?.fontSizeScale).toBeGreaterThan(1);
    expect(tall.typography?.badge?.fontSizeScale).toBeGreaterThan(1);
    expect(reflowForAspect(preset, preset.primaryChar.aspectRatio)).toBe(preset);
  });
});

describe("preview size", () => {
  it("shrinks when frames are slow, grows when there is time, and stays in between", () => {
    expect(nextPreviewScale(1, 30)).toBe(0.7);
    expect(nextPreviewScale(0.5, 30)).toBe(0.5);
    expect(nextPreviewScale(0.7, 8)).toBe(0.7);
    expect(nextPreviewScale(0.5, 2)).toBe(0.7);
    expect(nextPreviewScale(1, 2)).toBe(1);
  });
});

describe("live acting without a script", () => {
  it("poses the presenter from the scene alone, and only when it acts", () => {
    const m = compileManifest(sampleVideo(), { id: "l", width: 1920, height: 1080, analysis: new Map([["sample-voice", sampleAnalysis()]]) });
    const scene = evaluateProjectAtTime(m, 1500).scenes[0];
    const parts = { face: true, hands: true, body: true, legs: true } as never;
    const who = makePerformer(new Map(), parts, null);
    const box = { w: 100, h: 100 };
    const pose = who.at({} as ExportSource, 1.5, box, scene);
    expect(pose).toHaveProperty("pose");
    expect(who.at({} as ExportSource, 1.5, box, scene)).toEqual(pose);
    expect(who.at({} as ExportSource, 1.5, box, { ...scene, avatar: null, performance: null } as never)).toBeNull();
    // A picture's own moving arm keeps the video's time while the presenter acts without a script.
    const times: number[] = [];
    makePerformer(new Map(), parts, null, { render: (_, ms) => (times.push(ms), { width: 1, height: 1 }) as never }).at({} as ExportSource, 1.5, box, scene);
    expect(times).toEqual([1500]);
  });
});

describe("a key's own curve", () => {
  it("changes the way between two keys, and is forgotten with another easing", () => {
    let m = setKeyframe(setKeyframe(undefined, "x", { tMs: 0, value: 0 }), "x", { tMs: 1000, value: 100 });
    m = setKeyEasing(m, 0, "bezier", { bezier: [0.9, 0, 1, 0.1] });
    expect(sampleTrack(m!.tracks.x!, 500, 0)).toBeLessThan(20);
    m = setKeyEasing(m, 0, "spring", { spring: { stiffness: 400, damping: 6, mass: 1 } });
    expect(m!.tracks.x![0].bezier).toBeUndefined();
    expect(Math.max(...Array.from({ length: 50 }, (_, i) => sampleTrack(m!.tracks.x!, i * 20, 0)))).toBeGreaterThan(110);
    m = setKeyEasing(m, 0, "linear");
    expect(m!.tracks.x![0]).toEqual({ tMs: 0, value: 0, easing: "linear" });
  });
});
