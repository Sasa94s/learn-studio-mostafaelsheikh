import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { MOTIONS, PLACE_IDS, PROP_IDS, PROPS, STORY_PLACES, STORY_PROPS, drawStoryPlace, drawStoryProp, motionAt, storyCatalogue, type StoryMotionId } from "./index";

/** A canvas stand-in that writes down every call, so a drawing can be compared without a browser. */
function recorder() {
  const log: string[] = [];
  const show = (v: unknown) => (typeof v === "number" ? String(Math.round(v * 100) / 100) : String(v));
  const make = (name: string): unknown => {
    const fn = (() => undefined) as unknown as object;
    return new Proxy(fn, {
      get(_t, k) {
        if (k === Symbol.toPrimitive) return () => 0;
        if (typeof k === "symbol") return undefined;
        return make(`${name}.${k}`);
      },
      set(_t, k, v) {
        log.push(`${name}.${String(k)}=${show(v)}`);
        return true;
      },
      apply(_t, _self, args) {
        log.push(`${name}(${args.map(show).join(",")})`);
        return make(`${name}()`);
      },
    });
  };
  return { ctx: make("ctx") as CanvasRenderingContext2D, log };
}

const BOX = { x: 0, y: 0, w: 720, h: 1280 };
const SIDE = { x: 0, y: 300, w: 360, h: 400 };

describe("motions", () => {
  it("starts where it should and ends at rest", () => {
    expect(motionAt("appear", 0)).toMatchObject({ scale: 0.6, alpha: 0 });
    expect(motionAt("appear", 10_000)).toMatchObject({ scale: 1, alpha: 1 });
    expect(Math.abs(motionAt("turn", 10_000).rot)).toBeLessThan(1e-9);
    expect(motionAt("fly-away", 10_000).alpha).toBe(0);
    expect(motionAt("burst", 10_000).alpha).toBe(0);
  });

  it("moves steadily from 0 to 1 and never past it", () => {
    for (const id of ["unroll", "fill", "grow", "draw"] as const) {
      const key = id === "unroll" ? "reveal" : id === "draw" ? "drawn" : id;
      let last = -1;
      for (let t = 0; t <= 2600; t += 100) {
        const v = motionAt(id, t)[key];
        expect(v).toBeGreaterThanOrEqual(last);
        expect(v).toBeLessThanOrEqual(1);
        last = v;
      }
      expect(last).toBe(1);
    }
  });

  it("gives the same numbers for the same moment, whatever came before", () => {
    const first = JSON.stringify(motionAt("burst", 450));
    motionAt("fly-away", 9000);
    motionAt("unroll", 0);
    expect(JSON.stringify(motionAt("burst", 450))).toBe(first);
  });

  it("gives every motion a time, and every prop only known motions", () => {
    for (const m of MOTIONS) expect(m.ms).toBeGreaterThan(0);
    for (const id of PROP_IDS) for (const m of PROPS[id].motions) expect(MOTIONS.map((x) => x.id)).toContain(m);
  });
});

describe("the library for the rules", () => {
  it("lists every prop with its motions and time, and every place", () => {
    expect(STORY_PROPS.map((p) => p.id)).toEqual([...PROP_IDS]);
    for (const p of STORY_PROPS) for (const m of p.motions) expect(m.ms).toBeGreaterThan(0);
    expect(STORY_PLACES.map((p) => p.id)).toEqual([...PLACE_IDS]);
    for (const p of [...STORY_PROPS, ...STORY_PLACES]) expect(p.words?.length ?? 0).toBeGreaterThan(0);
  });
});

describe("drawing", () => {
  it("draws nothing before the prop starts, and the same drawing at the same time", () => {
    const params = { prop: "stopwatch" as const, motion: "fill", face: true as const };
    const early = recorder();
    drawStoryProp(early.ctx, -1, params, SIDE);
    expect(early.log).toEqual([]);
    const a = recorder();
    drawStoryProp(a.ctx, 1500, params, SIDE);
    const b = recorder();
    drawStoryProp(b.ctx, 1500, params, SIDE);
    expect(a.log.length).toBeGreaterThan(10);
    expect(a.log).toEqual(b.log);
  });

  it("draws every prop with every motion it suits, from its start to after its end", () => {
    for (const prop of PROP_IDS) {
      for (const motion of PROPS[prop].motions as readonly StoryMotionId[]) {
        for (const face of [undefined, true] as const) {
          const r = recorder();
          for (const t of [0, 300, 900, 3000]) drawStoryProp(r.ctx, t, { prop, motion, face }, SIDE);
          expect(r.log.length, `${prop} ${motion}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("makes a character only when asked", () => {
    const plain = recorder();
    const faced = recorder();
    drawStoryProp(plain.ctx, 2000, { prop: "cloud", motion: "appear" }, SIDE);
    drawStoryProp(faced.ctx, 2000, { prop: "cloud", motion: "appear", face: true }, SIDE);
    expect(faced.log.length).toBeGreaterThan(plain.log.length);
  });

  it("draws each place, and each one differently", () => {
    const logs = PLACE_IDS.map((place) => {
      const r = recorder();
      drawStoryPlace(r.ctx, 0, { place }, BOX);
      expect(r.log.length).toBeGreaterThan(5);
      return r.log.join("\n");
    });
    expect(new Set(logs).size).toBe(PLACE_IDS.length);
  });
});

describe("catalogue", () => {
  it("matches the file the other pieces read", () => {
    const file = JSON.parse(readFileSync(resolve(process.cwd(), "public/story/catalogue.json"), "utf8"));
    expect(file).toEqual(JSON.parse(JSON.stringify(storyCatalogue())));
  });
});
