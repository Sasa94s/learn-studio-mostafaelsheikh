import { describe, expect, it } from "vitest";
import type { Effect, EffectStack } from "@/types/effects";
import type { Clip, Scene } from "@/types/timeline";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import {
  SAFE_COLORS,
  addEffect,
  cleanEffect,
  cleanEffects,
  cleanStack,
  colorizeMatrix,
  defaultEffect,
  effectCounts,
  effectWarnings,
  layerEffects,
  layerEffectsCss,
  moveEffect,
  removeEffect,
  setLayerEffects,
  temperatureMatrix,
  updateEffect,
} from "./effects";
import { backgroundColor, backgroundLayers, backgroundWarnings, cleanBackground } from "./backgrounds";
import { applyMask, chromaKey } from "./chromaKey";
import { removalKey } from "./removeBackground";
import { clipEffects, effectiveClipEffects, layerClipAt, sceneLayerEffects, setClipEffects, setSceneClipEffects } from "./timeline";
import { createScene, createTrack } from "@/lib/timeline";

const opts = { allowNeon: false, scope: "t" };

describe("effect cleaning", () => {
  it("clamps numbers, uppercases colors and drops unknown keys", () => {
    const e = cleanEffect({ id: "s1", kind: "shadow", offsetXPx: 999, blurPx: -5, opacity: 0.333, colorHex: "#abcdef", evil: "x" });
    expect(e).toMatchObject({ id: "s1", kind: "shadow", offsetXPx: 40, blurPx: 0, opacity: 0.35, colorHex: "#ABCDEF", enabled: true });
    expect(e).not.toHaveProperty("evil");
  });

  it("rejects unknown kinds, bad ids and bad enum values", () => {
    expect(cleanEffect({ id: "x", kind: "glitter" })).toBeNull();
    expect(cleanEffect({ id: "bad id!", kind: "blur" })).toBeNull();
    expect(cleanEffect({ id: "f", kind: "filter", look: "neon" })).toMatchObject({ look: "grayscale" });
    expect(cleanEffect({ id: "d", kind: "device-frame", device: "watch" })).toMatchObject({ device: "laptop" });
  });

  it("keeps one of each single kind, no duplicate ids, and background removal on the presenter only", () => {
    const raw = [
      defaultEffect("corners", "a"),
      defaultEffect("corners", "b"),
      defaultEffect("blur", "a"),
      defaultEffect("background-removal", "r"),
    ];
    expect(cleanStack(raw, "presenter").map((e) => e.id)).toEqual(["a", "r"]);
    expect(cleanStack(raw, "diagram").map((e) => e.id)).toEqual(["a"]);
  });

  it("writes and removes a layer's stack on the preset", () => {
    const p = DEFAULT_PRESETS[0];
    const withFx = setLayerEffects(p, "diagram", [defaultEffect("shadow", "shadow-1")]);
    expect(layerEffects(withFx, "diagram")).toHaveLength(1);
    expect(effectCounts(withFx)).toEqual({ diagram: 1 });
    const cleared = setLayerEffects(withFx, "diagram", []);
    expect(cleared.effects).toBeUndefined();
    expect(cleanEffects({ layers: { diagram: [{ kind: "nope" } as unknown as Effect] } })).toEqual({});
    // Imported assets carry effects too, but not background removal; bad layer keys are dropped.
    const assets = cleanEffects({
      layers: { "asset:logo_1": [defaultEffect("shadow", "s"), defaultEffect("background-removal", "r")], "asset:bad id": [defaultEffect("blur", "b")] },
    } as never);
    expect(Object.keys(assets.layers ?? {})).toEqual(["asset:logo_1"]);
    expect(assets.layers?.["asset:logo_1"]?.map((e) => e.kind)).toEqual(["shadow"]);
  });
});

describe("stack editing", () => {
  it("adds with fresh ids, refuses a second single kind, moves and removes", () => {
    let s: EffectStack = [];
    s = addEffect(s, "shadow", "drone");
    s = addEffect(s, "shadow", "drone");
    s = addEffect(s, "corners", "drone");
    s = addEffect(s, "corners", "drone");
    s = addEffect(s, "background-removal", "drone");
    expect(s.map((e) => e.id)).toEqual(["shadow-1", "shadow-2", "corners-1"]);
    s = moveEffect(s, "corners-1", -1);
    expect(s.map((e) => e.id)).toEqual(["shadow-1", "corners-1", "shadow-2"]);
    expect(moveEffect(s, "shadow-1", -1)).toBe(s);
    s = updateEffect(s, "shadow-2", { blurPx: 500 } as Partial<Effect>);
    expect((s[2] as { blurPx: number }).blurPx).toBe(60);
    expect(removeEffect(s, "shadow-1").map((e) => e.id)).toEqual(["corners-1", "shadow-2"]);
  });
});

describe("effects to CSS", () => {
  it("applies picture effects in stack order and puts frame effects on the outside", () => {
    const stack: EffectStack = [
      { ...defaultEffect("color", "c"), brightness: 120, saturation: 50 } as Effect,
      { ...defaultEffect("filter", "f"), look: "sepia", amount: 0.5 } as Effect,
      { ...defaultEffect("blur", "b"), radiusPx: 2 } as Effect,
      defaultEffect("corners", "r"),
      defaultEffect("shadow", "s"),
      defaultEffect("device-frame", "d"),
    ];
    const css = layerEffectsCss(stack, opts);
    expect(css.picture.filter).toBe("brightness(1.2) saturate(0.5) sepia(0.5) blur(2px)");
    expect(css.edge.filter).toBe("drop-shadow(0px 10px 18px rgba(0, 0, 0, 0.35))");
    expect(css.edge.borderRadius).toBe("8%");
    expect(css.edge.overflow).toBe("hidden");
    expect(css.frame?.device).toBe("laptop");
    expect(css.active).toBe(true);
  });

  it("skips switched-off and neutral effects", () => {
    const css = layerEffectsCss([{ ...defaultEffect("blur", "b"), enabled: false } as Effect, defaultEffect("color", "c")], opts);
    expect(css.picture).toEqual({});
    expect(css.matrices).toEqual([]);
  });

  it("points temperature and colorize at SVG color matrices with scoped ids", () => {
    const css = layerEffectsCss(
      [{ ...defaultEffect("color", "c"), temperature: 50 } as Effect, defaultEffect("colorize", "z")],
      { allowNeon: false, scope: "stage1" }
    );
    expect(css.picture.filter).toBe("url(#fx-stage1-c) url(#fx-stage1-z)");
    expect(css.matrices.map((m) => m.id)).toEqual(["fx-stage1-c", "fx-stage1-z"]);
    expect(temperatureMatrix(0)).toBeNull();
    expect(temperatureMatrix(100)?.startsWith("1.18 0 0 0 0")).toBe(true);
    // Amount 0 is the identity matrix.
    expect(colorizeMatrix("#E4B15A", 0)).toBe("1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0");
  });

  it("never draws blue or purple where neon is not allowed, and says so", () => {
    const blue = { ...defaultEffect("shadow", "s"), colorHex: "#3355FF" } as Effect;
    const border = { ...defaultEffect("border", "b"), colorHex: "#8A2BE2" } as Effect;
    const studio = layerEffectsCss([blue, border], opts);
    expect(studio.edge.filter).toContain("rgba(0, 0, 0,");
    expect(studio.edge.border).toBe(`3px solid ${SAFE_COLORS.border}`);
    expect(effectWarnings([blue, border], false)).toHaveLength(2);
    const concept = layerEffectsCss([blue], { allowNeon: true, scope: "t" });
    expect(concept.edge.filter).toContain("rgba(51, 85, 255,");
    expect(effectWarnings([blue], true)).toEqual([]);
  });
});

describe("animated backgrounds", () => {
  it("cleans to undefined for none and clamps speed and intensity", () => {
    expect(cleanBackground({ motion: "none" })).toBeUndefined();
    expect(cleanBackground({ motion: "lava" })).toBeUndefined();
    expect(cleanBackground({ motion: "aurora", speed: 9, intensity: -1, colorHex: "#00ff00" })).toEqual({
      motion: "aurora",
      speed: 2,
      intensity: 0,
      colorHex: "#00FF00",
    });
  });

  it("falls back to the accent for blue or purple unless neon is allowed", () => {
    const bg = cleanBackground({ motion: "drift", colorHex: "#6A3DFF" })!;
    expect(backgroundColor(bg, "#7a4e0d", false)).toBe("#7a4e0d");
    expect(backgroundColor(bg, "#7a4e0d", true)).toBe("#6A3DFF");
    expect(backgroundWarnings(bg, false)).toHaveLength(1);
  });

  it("draws layers with a period from the speed", () => {
    const layers = backgroundLayers(cleanBackground({ motion: "grid", speed: 2 }), { accent: "#7a4e0d", allowNeon: false });
    expect(layers).toHaveLength(1);
    expect(layers[0].className).toContain("fx-bg-grid");
    expect((layers[0].style as Record<string, string>)["--fx-bg-period"]).toBe("8s");
    expect(backgroundLayers(undefined, { accent: "#000000", allowNeon: false })).toEqual([]);
  });
});

function pixels(...rgb: [number, number, number][]): Uint8ClampedArray {
  return new Uint8ClampedArray(rgb.flatMap(([r, g, b]) => [r, g, b, 255]));
}

describe("background removal on pixels", () => {
  const key = { keyColorHex: "#00B140", tolerance: 0.3, softness: 0.1, spillSuppression: 0.5 };

  it("keys out the screen color, including its shadows, and keeps skin and grey", () => {
    const out = chromaKey(pixels([0, 177, 64], [0, 90, 32], [224, 172, 140], [128, 128, 128]), key);
    expect(out[3]).toBe(0);
    expect(out[7]).toBe(0);
    expect(out[11]).toBe(255);
    expect(out[15]).toBe(255);
  });

  it("softens the edge and pulls green spill out of edge pixels", () => {
    const out = chromaKey(pixels([90, 170, 100]), { ...key, tolerance: 0.1, softness: 0.6, spillSuppression: 1 });
    expect(out[3]).toBeGreaterThan(0);
    expect(out[3]).toBeLessThan(255);
    expect(out[1]).toBeLessThan(170);
  });

  it("applies a segmentation mask with a soft ramp", () => {
    const out = applyMask(pixels([1, 1, 1], [2, 2, 2], [3, 3, 3]), [0, 0.5, 1], 0.2);
    expect([out[3], out[7], out[11]]).toEqual([0, 128, 255]);
  });

  it("caches by the settings that change the result", () => {
    const a = defaultEffect("background-removal", "r") as Extract<Effect, { kind: "background-removal" }>;
    expect(removalKey("data:x", a)).toBe(removalKey("data:x", { ...a, id: "other" }));
    expect(removalKey("data:x", a)).not.toBe(removalKey("data:x", { ...a, tolerance: 0.5 }));
  });
});

describe("effects on timeline clips", () => {
  function sceneWithPresenterClip(): { scene: Scene; clip: Clip } {
    const scene = createScene({ durationMs: 10_000 });
    const track = createTrack("stage-layer", "Presenter");
    const clip = {
      id: "clip-p",
      kind: "stage-layer",
      payload: { layerId: "presenter" },
      startMs: 0,
      durationMs: 5000,
      sourceInMs: 0,
      speed: 1,
      effects: [defaultEffect("filter", "filter-1"), defaultEffect("background-removal", "r")],
    } as Clip;
    return { scene: { ...scene, tracks: [{ ...track, clips: [clip] }] } as Scene, clip };
  }

  it("cleans a clip's effects and removes the field when empty", () => {
    const { clip } = sceneWithPresenterClip();
    expect(clipEffects(clip).map((e) => e.kind)).toEqual(["filter", "background-removal"]);
    expect(setClipEffects(clip, []).effects).toBeUndefined();
  });

  it("draws the preset's layer effects first, then the clip's", () => {
    const { clip } = sceneWithPresenterClip();
    const preset = setLayerEffects(DEFAULT_PRESETS[0], "presenter", [defaultEffect("filter", "filter-1")]);
    expect(effectiveClipEffects(clip, preset).map((e) => e.id)).toEqual(["filter-1", "clip-filter-1", "r"]);
  });

  it("finds the clip at the playhead and edits it as a scene edit", () => {
    const { scene } = sceneWithPresenterClip();
    expect(layerClipAt(scene, "presenter", 1000)?.id).toBe("clip-p");
    expect(layerClipAt(scene, "presenter", 6000)).toBeNull();
    expect(Object.keys(sceneLayerEffects(scene, 1000))).toEqual(["presenter"]);
    expect(sceneLayerEffects(scene, 6000)).toEqual({});
    const edited = setSceneClipEffects(scene, "clip-p", [defaultEffect("blur", "blur-1")]);
    expect(clipEffects(layerClipAt(edited, "presenter", 0)!).map((e) => e.id)).toEqual(["blur-1"]);
  });
});
