import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { isBluePurple } from "@/lib/blueprint/contrast";
import { avatarPicture } from "@/lib/avatars/avatarPicture";
import { createDesignedAvatar, readRecipe, writeRecipe } from "@/lib/avatars/designer/designedAvatar";
import { designPicture } from "@/lib/avatars/designer/draw";
import { cleanDesign, designOf, designProblems, isShown, randomDesign, settingById, settingsOf, type DesignValue, type Setting } from "@/lib/avatars/designer/settings";
import { seeded } from "@/lib/avatars/designer/shapes";
import { normalizeAvatar, validateAvatar } from "@/lib/avatars/library";
import { faceBox, faceMapFor, faceMotion, partAngle, warpFace } from "@/lib/avatars/pictureFace";
import type { FigureParams } from "@/types/story";
import { boundsOf } from "./build";
import { FIGURE_FEELINGS, FIGURE_MOVE_MS, FIGURE_POSES, FIGURE_STARTERS, STORY_FIGURES, drawFigure, figureFrame, figureLook, figureLookOf, figureReach, placeFigure, shapesSvg, type Box, type FigureState } from "./index";

const SETTINGS = settingsOf("figure");
const figure = (values: Record<string, DesignValue> = {}) => designOf(values, "figure");
const others = (s: Setting): DesignValue[] => (s.type === "choice" ? s.options.slice(1).map((o) => o.id) : s.type === "color" ? [s.swatches[1]] : s.type === "slider" ? [s.min, s.max].filter((v) => v !== s.default) : [true]);
function needed(s: Setting): Record<string, DesignValue> {
  if (!s.when) return {};
  const on = settingById(s.when.id, "figure")!;
  return { ...needed(on), [on.id]: s.when.is?.[0] ?? others(on).find((v) => !s.when!.not!.includes(v))! };
}
/** Settings that show only on a figure that has what they are about. */
const WITH: Record<string, Record<string, DesignValue>> = {
  hairColor: { hair: "short" },
  clothColorTwo: { outfit: "shirt" },
  outline: { style: "flat" },
};
/** Looks at the edges of what can be picked: the tallest, widest and most covered figures. */
const EXTREMES: Record<string, DesignValue>[] = [
  {},
  { height: 100, build: 100, limbs: 100, headSize: 100, hair: "long", outfit: "robe", style: "outlined", groundShadow: true },
  { height: -100, build: -100, headSize: 100, hair: "curly", cover: "none", outfit: "dress", marks: 100 },
  { cover: "turban", beard: "beard", style: "silhouette", outfit: "lab-coat", head: "wide", headSize: 100 },
  { cover: "cap", hair: "bun", head: "soft-square", bottom: "skirt", outfit: "t-shirt", mirrored: true },
];
const looks = [...FIGURE_STARTERS.map((s) => s.design), ...EXTREMES.map(figure)];
const BOXES: Box[] = [
  { x: 40, y: 30, w: 200, h: 260 },
  { x: 10, y: 10, w: 60, h: 300 },
  { x: 25, y: 40, w: 320, h: 90 },
];

/** Which pixels of a picture are drawn on, around a box. */
async function inkOutside(art: string, box: Box): Promise<number> {
  const [w, h] = [Math.ceil(box.x * 2 + box.w), Math.ceil(box.y * 2 + box.h)];
  const { data } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${art}</svg>`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let out = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 24 && (x < box.x - 1 || x > box.x + box.w || y < box.y - 1 || y > box.y + box.h)) out++;
  return out;
}

/** The figure at a time in a box, as it is placed and drawn. */
function placed(t: number, state: FigureState, box: Box) {
  const frame = figureFrame(t, state);
  const at = placeFigure(state.look, frame.shapes, box, (state.mirrored ?? false) !== state.look.mirrored);
  const b = boundsOf(frame.shapes);
  const [xa, xb] = at.mirrored ? [-b.x1, -b.x0] : [b.x0, b.x1];
  return { frame, at, x0: at.x + xa * at.scale, x1: at.x + xb * at.scale, y0: at.y + b.y0 * at.scale, y1: at.y + b.y1 * at.scale };
}

/** A canvas that only remembers what was drawn on it. */
function fakeCanvas() {
  const calls: string[] = [];
  const note = (name: string) => (...args: number[]) => void calls.push(`${name} ${args.map((a) => Math.round(a * 100) / 100).join(" ")}`);
  const ctx = { save: note("save"), restore: note("restore"), translate: note("translate"), scale: note("scale"), beginPath: note("begin"), moveTo: note("M"), lineTo: note("L"), closePath: note("Z"), fill: note("fill"), stroke: note("stroke"), fillStyle: "", strokeStyle: "", lineWidth: 1, lineCap: "butt", lineJoin: "miter" };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

describe("the settings of a simple figure", () => {
  it("each has its own id, a default it allows, and a condition on a setting before it", () => {
    expect(new Set(SETTINGS.map((s) => s.id)).size).toBe(SETTINGS.length);
    expect(designProblems(figure())).toEqual([]);
    SETTINGS.forEach((s, i) => {
      if (s.type === "choice") expect(new Set(s.options.map((o) => o.id)).size, s.id).toBe(s.options.length);
      if (s.when) expect(SETTINGS.findIndex((x) => x.id === s.when!.id), s.id).toBeLessThan(i);
      if (s.when) expect(SETTINGS.findIndex((x) => x.id === s.when!.id), s.id).toBeGreaterThanOrEqual(0);
    });
  });

  it("offers no blue or purple", () => {
    for (const s of SETTINGS) if (s.type === "color") expect(s.swatches.filter(isBluePurple), s.id).toEqual([]);
  });

  it("a stored figure stays a figure, is repaired, and a wrong value is named", () => {
    const raw = { version: 1, base: "figure", values: { pose: "<script>", clothColor: 'red" onload="x', build: 900, mirrored: "yes", jaw: 3 } };
    const clean = cleanDesign(raw);
    expect([clean.base, clean.values.pose, clean.values.build, clean.values.mirrored]).toEqual(["figure", "stand", 100, false]);
    expect(clean.values).not.toHaveProperty("jaw");
    expect(designProblems(raw)).toHaveLength(5);
    expect(designPicture(raw as never).whole).not.toMatch(/script|onload/);
    // A detailed face is still read as before.
    expect(cleanDesign({ version: 1, base: "drawn", values: { jaw: 3 } }).values.jaw).toBe(3);
    expect(cleanDesign({ values: {} }).base).toBe("drawn");
  });

  it("the ready figures and figures by chance are right, and allowed in the brand palette", () => {
    const chance = Array.from({ length: 8 }, (_, i) => randomDesign(seeded(i + 1), {}, "figure"));
    for (const design of [...FIGURE_STARTERS.map((s) => s.design), ...chance]) {
      expect(design.base).toBe("figure");
      expect(designProblems(design)).toEqual([]);
      expect(validateAvatar(createDesignedAvatar(design, "Someone"))).toEqual([]);
    }
    expect(new Set(FIGURE_STARTERS.map((s) => s.id)).size).toBe(FIGURE_STARTERS.length);
  });

  it("every option of every setting changes the picture", () => {
    // Brows and a mouth that follow the feeling differ from "always" on a calm face, and from "never" on an angry one.
    const pictures = (values: Record<string, DesignValue>) => ["calm", "angry"].map((feeling) => designPicture(figure({ feeling, ...values })).whole).join("|");
    for (const s of SETTINGS) {
      const base = { ...needed(s), ...WITH[s.id] };
      expect(isShown(s, figure(base)), s.id).toBe(true);
      const seen = new Set([pictures(base)]);
      for (const v of others(s)) {
        const whole = pictures({ ...base, [s.id]: v });
        expect(whole, `${s.id}=${v}`).not.toMatch(/NaN|undefined|Infinity/);
        expect(seen.has(whole), `${s.id}=${v} looks like another option`).toBe(false);
        seen.add(whole);
      }
    }
  });
});

describe("the poses", () => {
  it("each pose and feeling has its own id and a different picture", () => {
    const look = figureLook("figure");
    const seen = new Set<string>();
    for (const p of FIGURE_POSES) {
      const art = JSON.stringify(figureFrame(0, { look, pose: p.id, still: true }).shapes);
      expect(seen.has(art), p.id).toBe(false);
      seen.add(art);
      expect(p.use.length, p.id).toBeGreaterThan(5);
    }
    seen.clear();
    for (const f of FIGURE_FEELINGS) {
      const art = JSON.stringify(figureFrame(0, { look, pose: "stand", feeling: f.id, still: true }).shapes);
      expect(seen.has(art), f.id).toBe(false);
      seen.add(art);
    }
    expect(new Set(FIGURE_POSES.map((p) => p.id)).size).toBe(FIGURE_POSES.length);
    // The poses the plan asks for.
    for (const id of ["stand", "sit", "point", "push", "hold-head", "hands-on-chest", "at-desk", "walk"]) expect(FIGURE_POSES.some((p) => p.id === id), id).toBe(true);
  });

  it("the figure stands on the ground in every pose, and keeps one size", () => {
    for (const design of looks) {
      const look = figureLookOf(design);
      const scales = new Set<number>();
      for (const p of FIGURE_POSES) {
        for (const t of [0, 310, 620, 1400]) {
          const frame = figureFrame(t, { look, pose: p.id });
          const shoes = Math.max(...frame.shapes.filter((s) => s.fill === look.shoes || look.style === "silhouette").flatMap((s) => s.pts.map((q) => q[1])));
          // A foot in the air belongs to a step; the other one is down.
          expect(Math.abs(shoes), `${p.id} at ${t}`).toBeLessThan(0.75);
          scales.add(Math.round(placeFigure(look, frame.shapes, BOXES[0]).scale * 1000));
        }
      }
      expect(scales.size, JSON.stringify(design.values)).toBe(1);
    }
  });

  it("the same time gives the same picture, and the canvas draws what the library shows", () => {
    const state: FigureState = { look: figureLook("figure-student"), pose: "push", from: { pose: "sit" }, feeling: "angry", seed: "a" };
    const [a, b] = [fakeCanvas(), fakeCanvas()];
    const where = drawFigure(a.ctx, 230, state, BOXES[0]);
    drawFigure(b.ctx, 230, state, BOXES[0]);
    expect(a.calls).toEqual(b.calls);
    const frame = figureFrame(230, state);
    expect(a.calls.filter((c) => c.startsWith("M ")).length).toBe(frame.shapes.length);
    expect(a.calls.filter((c) => c.startsWith("L ")).length).toBe(frame.shapes.reduce((n, s) => n + s.pts.length - 1, 0));
    expect([a.calls[0], a.calls.at(-1)]).toEqual(["save ", "restore "]);
    // Another moment is another picture, and the head is above the feet, inside the box.
    const c = fakeCanvas();
    drawFigure(c.ctx, 260, state, BOXES[0]);
    expect(c.calls).not.toEqual(a.calls);
    expect(where.head[1]).toBeLessThan(where.footL[1]);
    expect(where.handR[0]).toBeGreaterThan(BOXES[0].x);
    // Turned around, its hands are on the other side.
    const turned = drawFigure(fakeCanvas().ctx, 230, { ...state, mirrored: true }, BOXES[0]);
    expect(turned.handR[0] + where.handR[0]).toBeCloseTo(2 * (BOXES[0].x + BOXES[0].w / 2), 3);
  });

  it("a move has no jump: hands, feet and head go a little at a time", () => {
    const look = figureLook("figure");
    for (const from of FIGURE_POSES) {
      for (const to of FIGURE_POSES) {
        let last = placed(-20, { look, pose: to.id, from: { pose: from.id } }, BOXES[0]);
        for (let t = -10; t <= FIGURE_MOVE_MS + 120; t += 10) {
          const now = placed(t, { look, pose: to.id, from: { pose: from.id } }, BOXES[0]);
          for (const k of ["handL", "handR", "head", "footL", "footR"] as const) {
            const [a, b] = [last.frame.points[k], now.frame.points[k]];
            // Lengths are hundredths of the figure's height: under 6 in 10 ms, with no stop and start.
            expect(Math.hypot(a[0] - b[0], a[1] - b[1]), `${from.id} to ${to.id} at ${t}: ${k}`).toBeLessThan(6);
          }
          last = now;
        }
      }
    }
  });
});

// Mostafa: no avatar may ever show with a part missing, still or moving, wherever it stands.
describe("a figure is never cut", () => {
  it("every look stays inside its box in every pose, at every moment, facing either way", () => {
    for (const design of looks) {
      const look = figureLookOf(design);
      for (const box of BOXES) {
        for (const p of FIGURE_POSES) {
          for (let t = 0; t < 3300; t += 130) {
            for (const mirrored of [false, true]) {
              const f = placed(t, { look, pose: p.id, feeling: "dizzy", mirrored, talk: 1 }, box);
              const where = `${JSON.stringify(design.values)} ${p.id} at ${t} in ${box.w}x${box.h}`;
              expect(f.x0, where).toBeGreaterThanOrEqual(box.x - 0.01);
              expect(f.y0, where).toBeGreaterThanOrEqual(box.y - 0.01);
              expect(f.x1, where).toBeLessThanOrEqual(box.x + box.w + 0.01);
              expect(f.y1, where).toBeLessThanOrEqual(box.y + box.h + 0.01);
            }
          }
        }
      }
    }
  });

  it("nor on the way from any pose to any other", () => {
    for (const design of [looks[0], looks[looks.length - 4], looks[looks.length - 3]]) {
      const look = figureLookOf(design);
      const box = BOXES[0];
      for (const from of FIGURE_POSES) {
        for (const to of FIGURE_POSES) {
          for (let t = 0; t <= FIGURE_MOVE_MS + 60; t += 40) {
            const f = placed(t, { look, pose: to.id, from: { pose: from.id, feeling: "happy" }, feeling: "dizzy" }, box);
            const where = `${from.id} to ${to.id} at ${t}`;
            expect(f.x0 >= box.x - 0.01 && f.y0 >= box.y - 0.01 && f.x1 <= box.x + box.w + 0.01 && f.y1 <= box.y + box.h + 0.01, where).toBe(true);
          }
        }
      }
    }
  });

  it("measured on the drawn picture itself: nothing is painted outside the box", async () => {
    // The checks above trust the edges worked out from the shapes; this one looks at the pixels.
    for (const [i, design] of looks.entries()) {
      const look = figureLookOf(design);
      const box = BOXES[i % BOXES.length];
      for (const [k, p] of FIGURE_POSES.entries()) {
        const state: FigureState = { look, pose: p.id, from: { pose: FIGURE_POSES[(k + 5) % FIGURE_POSES.length].id }, feeling: "dizzy", mirrored: k % 2 === 1, talk: 1 };
        for (const t of [120, 300, 1850]) {
          const f = placed(t, state, box);
          expect(await inkOutside(shapesSvg(f.frame.shapes, f.at), box), `${JSON.stringify(design.values)} ${p.id} at ${t}`).toBe(0);
        }
      }
    }
  }, 120_000);

  it("a look's reach holds every pose of the library, the same on both sides", () => {
    const r = figureReach(figureLook("figure"));
    expect(r.x0).toBeCloseTo(-r.x1, 6);
    // A standing adult is 100 tall; raised hands and rings over the head go a little above.
    expect(-r.y0).toBeGreaterThan(100);
    expect(-r.y0).toBeLessThan(135);
  });
});

describe("a simple figure in the avatar library", () => {
  const raster = async (svg: string, width?: number) => {
    const { data, info } = await sharp(Buffer.from(svg)).resize(width ? { width } : undefined).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  };

  it("is drawn from its design wherever a picture is asked for, and goes through a recipe file", () => {
    const design = FIGURE_STARTERS[1].design;
    const a = normalizeAvatar(JSON.parse(JSON.stringify(createDesignedAvatar(design, "Professor"))));
    expect(a.design).toEqual(design);
    expect(avatarPicture(a).cutout).toBe(true);
    expect(avatarPicture(a).src).toContain("data:image/svg+xml");
    expect(faceMapFor(a)?.planted).toBe(true);
    expect([a.noGlassesEnforced, a.garmentLabel, a.garmentColorHex]).toEqual([false, "Jacket and tie", "#6F4A2F"]);
    expect(a.lookDescription).toContain("outfit: jacket and tie");
    expect(readRecipe(writeRecipe("Professor", design))).toEqual({ name: "Professor", design });
    expect(() => readRecipe(JSON.stringify({ kind: "learn-studio-avatar", design: { version: 1, base: "figure", values: { pose: "fly" } } }))).toThrow(/"pose" cannot be "fly"/);
  });

  it("the still picture and the arms that sway show the same figure", async () => {
    for (const { design, name } of FIGURE_STARTERS) {
      const p = designPicture(design);
      const layers = await Promise.all([p.body, ...p.map.moving!.map((m) => p.parts[m.part])].map((svg) => sharp(Buffer.from(svg)).png().toBuffer()));
      const together = await sharp(layers[0]).composite(layers.slice(1).map((input) => ({ input }))).ensureAlpha().raw().toBuffer();
      const { data } = await raster(p.whole);
      let off = 0;
      for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - together[i]) + Math.abs(data[i + 1] - together[i + 1]) + Math.abs(data[i + 3] - together[i + 3]) > 60) off++;
      expect(off / (data.length / 4), name).toBeLessThan(0.004);
    }
  }, 60_000);

  it("no hand, foot or hat is cut by the picture's edge, while the arms sway", async () => {
    const S = 3;
    for (const design of looks) {
      for (const pose of ["stand", "cheer", "point", "push", "walk"]) {
        const p = designPicture({ ...design, values: { ...design.values, pose } });
        const all = await raster(p.whole);
        const alpha = (x: number, y: number) => all.data[(y * all.width + x) * 4 + 3];
        for (let x = 0; x < all.width; x++) expect(alpha(x, 1), "top").toBeLessThan(20);
        for (let y = 0; y < all.height; y++) expect(alpha(1, y) + alpha(all.width - 2, y), "sides").toBeLessThan(20);
        for (const m of p.map.moving!) {
          const arm = await raster(p.parts[m.part], p.map.width / S);
          const angles = [...Array(60).keys()].map((i) => partAngle(m, i * 210));
          for (const a of [Math.min(...angles), Math.max(...angles)]) {
            const [cos, sin] = [Math.cos(a), Math.sin(a)];
            let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
            for (let y = 0; y < arm.height; y++)
              for (let x = 0; x < arm.width; x++) {
                if (arm.data[(y * arm.width + x) * 4 + 3] < 40) continue;
                const [dx, dy] = [x * S - m.pivot[0], y * S - m.pivot[1]];
                const [px, py] = [m.pivot[0] + dx * cos - dy * sin, m.pivot[1] + dx * sin + dy * cos];
                [x0, x1, y0, y1] = [Math.min(x0, px), Math.max(x1, px), Math.min(y0, py), Math.max(y1, py)];
              }
            expect(x0 > S && y0 > S && x1 < p.map.width - S && y1 < p.map.height - S, `${pose} ${m.part}: ${[x0, x1, y0, y1].map(Math.round)}`).toBe(true);
          }
        }
      }
    }
  }, 120_000);

  it("speaks and blinks with the studio's own player, and its body stays still", async () => {
    for (const { design, name } of FIGURE_STARTERS.filter((s) => s.design.values.style !== "silhouette")) {
      const p = designPicture(design);
      const src = await raster(p.body);
      const pixels = { data: new Uint8ClampedArray(src.data), width: src.width, height: src.height };
      const box = faceBox(p.map);
      expect(box.x >= 0 && box.y >= 0 && box.x + box.w <= src.width && box.y + box.h <= src.height, name).toBe(true);
      const warp = (frame: Record<string, number>) => {
        const out = new Uint8ClampedArray(box.w * box.h * 4);
        warpFace(pixels, p.map, faceMotion(frame), out);
        return out;
      };
      const rest = warp({});
      const differs = (a: Uint8ClampedArray, x0: number, x1: number, y0: number, y1: number) => {
        let sum = 0;
        for (let y = Math.max(box.y, Math.round(y0)); y < Math.min(box.y + box.h, y1); y++) for (let x = Math.max(box.x, Math.round(x0)); x < Math.min(box.x + box.w, x1); x++) {
          const i = ((y - box.y) * box.w + x - box.x) * 4;
          if (Math.abs(a[i] - rest[i]) + Math.abs(a[i + 1] - rest[i + 1]) + Math.abs(a[i + 2] - rest[i + 2]) > 60) sum++;
        }
        return sum;
      };
      const { mouthUpper, eyeRight, eyeLeft } = p.map;
      expect(eyeRight.upper[0][0], name).toBeLessThan(eyeLeft.upper[0][0]);
      expect(mouthUpper[0][0], name).toBeLessThan(mouthUpper[mouthUpper.length - 1][0]);
      expect(differs(warp({ "face.jawOpen": 0.7 }), mouthUpper[0][0], mouthUpper[mouthUpper.length - 1][0], mouthUpper[0][1] - 12, mouthUpper[0][1] + 40), `mouth of ${name}`).toBeGreaterThan(60);
      const shut = warp({ "face.eyeBlinkLeft": 1, "face.eyeBlinkRight": 1 });
      for (const eye of [eyeRight, eyeLeft]) {
        const xs = eye.upper.map((q) => q[0]);
        const ys = [...eye.upper, ...eye.lower].map((q) => q[1]);
        expect(differs(shut, Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)), `eye of ${name}`).toBeGreaterThan(25);
      }
      const below = Math.ceil(Math.max(...p.map.body!.map((q) => q[1]))) + 4;
      const turned = warp({ "face.jawOpen": 0.8, "head.yaw": 0.3, "head.roll": 0.2 });
      if (design.values.cover === "none" && design.values.beard === "none") expect(differs(turned, box.x, box.x + box.w, below, box.y + box.h), `shoulders of ${name}`).toBe(0);
      expect(differs(turned, box.x, box.x + box.w, box.y, below), `head of ${name}`).toBeGreaterThan(100);
    }
  }, 60_000);
});

describe("figures for picture stories", () => {
  const params: FigureParams = { look: "figure-professor", pose: "point", feeling: "happy", side: "left", speaking: false, ground: "light" };

  it("lists looks, poses and feelings a shot can name, with the words that pick them", () => {
    expect(STORY_FIGURES.looks.map((l) => l.id)).toEqual(FIGURE_STARTERS.map((s) => s.id));
    expect(STORY_FIGURES.poses.map((p) => p.id)).toEqual(FIGURE_POSES.map((p) => p.id));
    expect(STORY_FIGURES.moveMs).toBe(FIGURE_MOVE_MS);
    for (const id of ["calm", "happy", "surprised", "worried", "sad", "angry", "thinking", "proud", "dizzy"]) expect(FIGURE_FEELINGS.some((f) => f.id === id), id).toBe(true);
    for (const o of [...STORY_FIGURES.looks, ...STORY_FIGURES.poses].filter((x) => x.id !== "figure" && x.id !== "stand")) {
      expect(o.words?.length, o.id).toBeGreaterThan(2);
      expect(o.words!.some((w) => /[ء-ي]/.test(w)), `${o.id} has an Arabic word`).toBe(true);
    }
  });

  it("draws the figure: it faces the middle, speaks, moves from the pose before and reads on a dark ground", () => {
    const shot = (over: Partial<FigureParams>, t = 900) => {
      const c = fakeCanvas();
      STORY_FIGURES.draw(c.ctx, t, { ...params, ...over }, BOXES[0]);
      return c;
    };
    const base = shot({});
    expect(base.calls.length).toBeGreaterThan(200);
    expect(base.calls).toEqual(shot({}).calls);
    expect(shot({ side: "right" }).calls.find((c) => c.startsWith("scale"))).toMatch(/^scale -/);
    expect(shot({ side: "middle" }).calls.find((c) => c.startsWith("scale"))).not.toMatch(/^scale -/);
    expect(shot({ speaking: true }, 140).calls).not.toEqual(shot({}, 140).calls);
    expect(shot({ from: "sit" }, 100).calls).not.toEqual(shot({}, 100).calls);
    expect(shot({ from: "sit" }, 2000).calls).toEqual(shot({}, 2000).calls);
    // A time just before the shot, a look and a pose nobody knows: still a whole picture.
    expect(shot({ look: "nobody", pose: "nothing" }, -40).calls.length).toBeGreaterThan(200);
    const look = figureLook("figure-professor");
    const dark = fakeCanvas();
    const styles: string[] = [];
    Object.defineProperty(dark.ctx, "strokeStyle", { set: (v: string) => styles.push(v), get: () => "" });
    STORY_FIGURES.draw(dark.ctx, 900, { ...params, ground: "dark" }, BOXES[0]);
    expect(styles).toContain("#e9e4d6");
    expect(look.edge).toBeUndefined();
  });
});
