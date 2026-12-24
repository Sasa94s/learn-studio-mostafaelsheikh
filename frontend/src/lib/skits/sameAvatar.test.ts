/**
 * A person in an acted scene is one avatar from the first frame to the last: the same one in every
 * scene, shot and frame size, in the same place and size whatever their hands do.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { LessonVideo } from "@/types/timeline";
import type { Skit } from "@/types/skit";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import type { Seen } from "@/lib/avatars/handsInFrame";
import { drawStageFrame, type PresenterPerformer, type StageAssets } from "@/lib/export/frame";
import { reflowForAspect } from "@/lib/export/reflow";
import { timelineExportSource } from "@/lib/export/source";
import { skitData } from "@/lib/cinema/compile";
import { handsIn, spotsOf } from "./draw";
import { sceneFromSkit } from "./scene";
import { SKIT_TEMPLATES, skitFromTemplate } from "./templates";
import { bodyOf, skitStateAt } from "./acting";
import { faceUp } from "./stagePlan";

type M = [number, number, number, number, number, number];
const times = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const matrix = (m: M) => {
  const [a, b, c, d, e, f] = m;
  const k = a * d - b * c;
  return { a, b, c, d, e, f, m, inverse: () => matrix([d / k, -b / k, -c / k, a / k, (c * f - d * e) / k, (b * e - a * f) / k]) };
};

/** Every picture drawn on any canvas. */
let drawn: unknown[] = [];
class FakeCanvas {
  ctx: unknown;
  constructor(
    public width: number,
    public height: number
  ) {}
  getContext() {
    return (this.ctx ??= context(this));
  }
}
/** A canvas that draws nothing, but knows where it would. */
function context(canvas: { width: number; height: number }) {
  let now: M = [1, 0, 0, 1, 0, 0];
  const kept: M[] = [];
  const own: Record<string, unknown> = {
    canvas,
    globalAlpha: 1,
    save: () => kept.push(now),
    restore: () => (now = kept.pop() ?? now),
    translate: (x: number, y: number) => (now = times(now, [1, 0, 0, 1, x, y])),
    scale: (x: number, y: number) => (now = times(now, [x, 0, 0, y, 0, 0])),
    rotate: (r: number) => (now = times(now, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0])),
    getTransform: () => matrix(now),
    setTransform: (...a: unknown[]) => (now = a.length === 6 ? (a as M) : (a[0] as { m: M }).m),
    measureText: (t: string) => ({ width: t.length * 10 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    drawImage: (image: unknown) => drawn.push(image),
  };
  return new Proxy(own, { get: (o, k) => (k in o ? o[k as string] : () => {}), set: (o, k, v) => ((o[k as string] = v), true) });
}

const FRAMES = { "16:9": [1280, 720], "1:1": [720, 720], "9:16": [720, 1280] } as const;
const PICTURES = { cartoon: { width: 700, height: 1000 }, stage: { width: 700, height: 1000 } };

/** An avatar with a 3D model, which writes down where it is asked to act. */
function avatar(name: keyof typeof PICTURES, calls: { name: string; w: number; h: number; seen?: Seen }[]): Pick<StageAssets, "presenter" | "presenterIsCutout"> & { performer: PresenterPerformer } {
  const picture = PICTURES[name] as unknown as HTMLCanvasElement;
  return {
    presenter: { image: picture, width: 700, height: 1000 } as StageAssets["presenter"],
    presenterIsCutout: true,
    performer: { at: (_s, _t, box) => (calls.push({ name, w: box.w, h: box.h, seen: box.seen }), { image: picture, width: 700, height: 1000 }) },
  };
}

/** Each template with a part for the presenter, which the avatar on the stage plays when `asOnStage`. */
const skits = (asOnStage?: true): Skit[] =>
  SKIT_TEMPLATES.map((t) => {
    const skit = skitFromTemplate(t);
    const who = Math.max(0, skit.cast.findIndex((m) => !m.look));
    return { ...skit, cast: skit.cast.map((m, i) => (i === who ? { ...m, look: undefined, asOnStage } : m)) };
  });

describe("one person, one avatar", () => {
  beforeAll(() => void vi.stubGlobal("OffscreenCanvas", FakeCanvas));
  afterAll(() => void vi.unstubAllGlobals());

  const play = (skit: Skit[], frame: keyof typeof FRAMES, actor = true) => {
    const [W, H] = FRAMES[frame];
    const scenes = skit.map((s) => sceneFromSkit(s, { title: "" }));
    const source = timelineExportSource({ id: "l", title: "x", beats: [], video: { version: 1, scenes } as unknown as LessonVideo } as unknown as Parameters<typeof timelineExportSource>[0]);
    const calls: Parameters<typeof avatar>[1] = [];
    const assets = { ...avatar("stage", calls), drone: null, actor: actor ? avatar("cartoon", calls) : null } as StageAssets;
    const preset = reflowForAspect(DEFAULT_PRESETS[0], frame);
    const ctx = new FakeCanvas(W, H).getContext() as CanvasRenderingContext2D;
    drawn = [];
    const total = scenes.reduce((sum, s) => sum + s.durationMs, 0) / 1000;
    for (let t = 0.05; t < total; t += 0.4) drawStageFrame(ctx, preset, source, assets, t, { theme: "light", presenter: "primary", reducedMotion: false });
    return { names: new Set(calls.map((c) => c.name)), pictures: new Set(drawn.filter((d) => Object.values(PICTURES).includes(d as never))), calls };
  };

  const frames = Object.keys(FRAMES) as (keyof typeof FRAMES)[];
  it.each(frames)("the Cartoon version plays its part in every scene and shot (%s)", (frame) => {
    const { names, pictures } = play(skits(), frame);
    expect([...names]).toEqual(["cartoon"]);
    expect([...pictures]).toEqual([PICTURES.cartoon]);
  });

  it.each(frames)("the avatar on the stage plays every scene when the author chose it, or when there is no other (%s)", (frame) => {
    for (const played of [play(skits(true), frame), play(skits(), frame, false)]) {
      expect([...played.names]).toEqual(["stage"]);
      expect([...played.pictures]).toEqual([PICTURES.stage]);
    }
  });

  it.each(frames)("is one size through the shots of a scene (%s)", (frame) => {
    for (const skit of skits().filter((s) => s.layout !== "split")) {
      const { calls } = play([skit], frame);
      expect(new Set(calls.map((c) => `${c.w.toFixed(3)}x${c.h.toFixed(3)}`)).size).toBe(1);
      // Close shots show less of them, and the model is told how much.
      if (skit.camera === "cuts" && frame === "16:9") expect(new Set(calls.map((c) => c.seen!.bottom.toFixed(2))).size).toBeGreaterThan(1);
    }
  });
});

describe("a drawn person's hands", () => {
  /** The palm and fingers around the hand's place. */
  const HAND = 5;
  it.each([[1600, 900], [900, 900], [900, 1600]])("are whole in every shot of a %sx%s frame", (W, H) => {
    for (const template of SKIT_TEMPLATES)
      for (const camera of ["wide", "follow", "cuts"] as const) {
        const skit = { ...skitFromTemplate(template), camera };
        const data = skitData(sceneFromSkit(skit, { title: "" }), skit, 0, []);
        for (let t = 0; t < data.endMs; t += 150) {
          const s = skitStateAt(data, t, W / H);
          const split = data.layout === "split";
          const c = s.camera;
          const [cx, cy] = [(c.x / 100) * W, (c.y / 100) * H];
          spotsOf(data, s, W, H).forEach((at, i) => {
            const m = data.cast[i];
            if (!m.look || s.members[i].opacity < 0.5) return;
            const r = split ? at.region : { x: cx - W / 2 / c.zoom, y: cy - H / 2 / c.zoom, w: W / c.zoom, h: H / c.zoom };
            const seen: Seen = { left: (r.x - at.x) / at.unit, right: (r.x + r.w - at.x) / at.unit, top: (r.y - at.y) / at.unit, bottom: (r.y + r.h - at.y) / at.unit };
            // Somebody the frame is moving past goes out as they are.
            if (seen.left > -20 || seen.right < 20) return;
            const body = bodyOf(m);
            const { pose } = s.members[i];
            const tall = faceUp(body.size, body.head);
            // A half that closes while the other person has the card shows a face only: the arms hang out of it.
            if (split && -seen.bottom > 0.68 * tall) return;
            const kept = handsIn(pose, seen, tall);
            for (const h of [kept.left, kept.right]) {
              expect(h.y - HAND, `${template.id} ${camera} ${t}`).toBeGreaterThanOrEqual(-seen.bottom);
              expect(h.x - HAND).toBeGreaterThanOrEqual(seen.left);
              expect(h.x + HAND).toBeLessThanOrEqual(seen.right);
            }
            expect({ ...kept, left: 0, right: 0 }).toEqual({ ...pose, left: 0, right: 0 });
          });
        }
      }
  });
});
