import { describe, expect, it } from "vitest";
import { BRAND_TOKENS } from "@/lib/bundle/compile";
import { MARKER_HEX } from "@/lib/annotations/annotations";
import { BEAT_DEFAULTS, BEAT_KINDS, beatStateAt, cleanBeat, type Beat } from "./beats";
import { drawBeat } from "./drawBeats";

/** A canvas stand-in that records every colour it is given and accepts any call. */
function recorder() {
  const colours: string[] = [];
  const store: Record<string, unknown> = {};
  const ctx = new Proxy(
    {},
    {
      get: (_t, k) => {
        if (k === "measureText") return (t: string) => ({ width: t.length * 10 });
        if (typeof k === "string" && k in store) return store[k];
        return () => undefined;
      },
      set: (_t, k, v) => {
        if (typeof k === "string") store[k] = v;
        if ((k === "fillStyle" || k === "strokeStyle") && typeof v === "string") colours.push(v);
        return true;
      },
    },
  );
  return { ctx: ctx as unknown as CanvasRenderingContext2D, colours };
}

const font = () => "700 10px sans-serif";
const box = { x: 0, y: 0, w: 720, h: 1280 };

describe("cleaning stored beats", () => {
  it("knows each kind and gives the default for a wrong value", () => {
    for (const kind of BEAT_KINDS) {
      const b = cleanBeat({ kind, durationMs: "nope" });
      expect(b?.kind).toBe(kind);
      expect(b?.durationMs).toBe(3000);
    }
  });
  it("refuses an unknown kind and a diagram with fewer than two boxes", () => {
    expect(cleanBeat({ kind: "pie" })).toBeUndefined();
    expect(cleanBeat({ kind: "diagram", nodes: ["only"] })).toBeUndefined();
  });
  it("clamps numbers into range and drops colours it does not know", () => {
    const b = cleanBeat({ kind: "count", durationMs: 99999, decimals: 9, color: "#00f", unit: "x".repeat(40), to: 1e12 });
    expect(b?.durationMs).toBe(12000);
    expect(b?.kind === "count" && b.decimals).toBe(2);
    expect(b?.color).toBe("accent");
    expect(b?.kind === "count" && b.unit.length).toBe(12);
  });
  it("keeps only edges between two real boxes, and never a box to itself", () => {
    const b = cleanBeat({ kind: "diagram", nodes: ["a", "b", "c"], edges: [[0, 1], [1, 1], [2, 9], [2, 0], "x"] });
    expect(b?.kind === "diagram" && b.edges).toEqual([[0, 1], [2, 0]]);
  });
  it("limits a bar chart to six bars", () => {
    const bars = Array.from({ length: 10 }, (_, i) => ({ label: String(i), value: i }));
    const b = cleanBeat({ kind: "bar", bars });
    expect(b?.kind === "bar" && b.bars.length).toBe(6);
  });
});

describe("the state at a moment", () => {
  it("counts from the first number to the last and holds the last one", () => {
    const b = cleanBeat({ kind: "count", from: 0, to: 60, decimals: 0, durationMs: 2000 }) as Beat;
    expect(beatStateAt(b, 0)).toMatchObject({ kind: "count", value: 0 });
    expect(beatStateAt(b, 2000)).toMatchObject({ value: 60, text: "60 %" });
    expect(beatStateAt(b, 9000)).toMatchObject({ value: 60 });
    const mid = beatStateAt(b, 1000);
    expect(mid.kind === "count" && mid.value).toBeGreaterThan(0);
    expect(mid.kind === "count" && mid.value).toBeLessThan(60);
  });
  it("grows each bar to its share of the maximum, one after another", () => {
    const b = cleanBeat({ kind: "bar", bars: [{ label: "a", value: 100 }, { label: "b", value: 40 }], max: 100, durationMs: 3000 }) as Beat;
    const end = beatStateAt(b, 3000);
    expect(end.kind === "bar" && end.fills).toEqual([1, 0.4]);
    const early = beatStateAt(b, 300);
    expect(early.kind === "bar" && early.fills[1]).toBeLessThanOrEqual(early.kind === "bar" ? early.fills[0] : 0);
  });
  it("fills the timer sector in step with time", () => {
    const b = cleanBeat({ kind: "timer", durationMs: 4000 }) as Beat;
    expect(beatStateAt(b, 1000)).toEqual({ kind: "timer", fraction: 0.25 });
    expect(beatStateAt(b, 8000)).toEqual({ kind: "timer", fraction: 1 });
  });
  it("turns the dial from the start angle to the end angle", () => {
    const b = cleanBeat({ kind: "dial", startDeg: 0, endDeg: 180, durationMs: 3000 }) as Beat;
    expect(beatStateAt(b, 0)).toMatchObject({ angleDeg: 0 });
    expect(beatStateAt(b, 3000)).toMatchObject({ angleDeg: 180 });
  });
  it("draws the boxes first and the arrows after them", () => {
    const b = cleanBeat({ kind: "diagram", nodes: ["a", "b", "c"], edges: [[0, 1]], durationMs: 3000 }) as Beat;
    const early = beatStateAt(b, 400);
    expect(early.kind === "diagram" && early.edges[0]).toBe(0);
    const late = beatStateAt(b, 3000);
    expect(late.kind === "diagram" && late.nodes.every((n) => n === 1) && late.edges[0] === 1).toBe(true);
  });
  it("is the same at a moment, however the playhead got there", () => {
    for (const kind of BEAT_KINDS) {
      const b = BEAT_DEFAULTS[kind];
      const first = JSON.stringify(beatStateAt(b, 1200));
      beatStateAt(b, 2900);
      beatStateAt(b, 0);
      expect(JSON.stringify(beatStateAt(b, 1200))).toBe(first);
    }
  });
});

describe("drawing", () => {
  const allowed = new Set<string>();
  for (const tok of [BRAND_TOKENS.light, BRAND_TOKENS.dark]) for (const v of Object.values(tok)) allowed.add(v.toLowerCase());
  allowed.add(MARKER_HEX.toLowerCase());
  const hexRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(",");
  const allowedRgb = new Set([...allowed].map(hexRgb));

  it.each(BEAT_KINDS)("draws a %s beat in brand colours only, in both themes", (kind) => {
    for (const tok of [BRAND_TOKENS.light, BRAND_TOKENS.dark]) {
      const { ctx, colours } = recorder();
      drawBeat(ctx, BEAT_DEFAULTS[kind], 2000, box, { tok, font });
      expect(colours.length).toBeGreaterThan(0);
      for (const c of colours) {
        if (c.startsWith("#")) expect(allowed.has(c.toLowerCase()), c).toBe(true);
        else {
          const m = c.match(/^rgba?\((\d+), (\d+), (\d+)/);
          expect(m, c).not.toBeNull();
          expect(allowedRgb.has(`${m![1]},${m![2]},${m![3]}`), c).toBe(true);
        }
      }
    }
  });
  it("draws a diagram before its first box appears without a crash", () => {
    const { ctx } = recorder();
    expect(() => drawBeat(ctx, BEAT_DEFAULTS.diagram, 0, box, { tok: BRAND_TOKENS.light, font })).not.toThrow();
  });
});

describe("the list for picture stories", () => {
  it("lists the kinds in the same order as the beats, each with its own motion time", async () => {
    const { storyNumbers } = await import("./parts");
    expect(storyNumbers.kinds.map((k) => k.id)).toEqual([...BEAT_KINDS]);
    for (const k of storyNumbers.kinds) expect(k.ms).toBeGreaterThan(0);
  });
  it("draws in the ink of the shot's ground, with the preset's fonts", async () => {
    const { paintFor } = await import("./parts");
    expect(paintFor({ ground: "light", font: "Amiri" }).tok).toBe(BRAND_TOKENS.light);
    expect(paintFor({ ground: "dark", font: "Amiri" }).tok).toBe(BRAND_TOKENS.dark);
    expect(paintFor({ ground: "dark", font: "Amiri, serif" }).font(20, 700)).toBe("700 20.00px Amiri, serif");
  });
  it("builds a beat from a shot's number and draws it without a crash, before and after its time", async () => {
    const { storyNumbers, beatFromNumber } = await import("./parts");
    const shot = { kind: "count", value: 60, unit: "%", label: "انخفض", showMs: 2000, font: "system-ui, sans-serif", ground: "dark" as const };
    expect(beatFromNumber(shot)).toMatchObject({ kind: "count", to: 60, durationMs: 2000 });
    expect(beatFromNumber({ ...shot, kind: "pie" })).toBeUndefined();
    const { ctx } = recorder();
    for (const t of [-500, 0, 900, 5000]) expect(() => storyNumbers.draw(ctx, t, shot, box)).not.toThrow();
  });
  it("draws a diagram from the label, with one arrow between each two boxes", async () => {
    const { beatFromNumber } = await import("./parts");
    const b = beatFromNumber({ kind: "diagram", value: 0, unit: "", label: "خطوة ١|خطوة ٢|خطوة ٣", showMs: 3000, font: "", ground: "light" });
    expect(b).toMatchObject({ kind: "diagram", nodes: ["خطوة ١", "خطوة ٢", "خطوة ٣"], edges: [[0, 1], [1, 2]] });
  });
});
