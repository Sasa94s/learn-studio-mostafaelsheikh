/**
 * Number beats for picture stories: a counting number, bars that grow, a timer sector that fills,
 * a day and night dial, and a diagram whose boxes and arrows draw themselves.
 *
 * This file holds the data and the maths only: cleaning stored values, and the state of each beat
 * at one moment. It is pure, so a beat at a moment is the same whatever was drawn before. Drawing
 * is in ./drawBeats.ts. Every stored value is clamped, and colours are brand token names, so a beat
 * can never bring in a free colour or neon. See docs/Number-Beats.md.
 */
import { clamp } from "@/lib/cinema/interpolate";
import { ease } from "@/lib/motion/easing";

export const BEAT_KINDS = ["count", "bar", "timer", "dial", "diagram"] as const;
export type BeatKind = (typeof BEAT_KINDS)[number];

/** The colours a beat may use: brand token names only. */
export const BEAT_COLORS = ["accent", "ok", "danger", "ink", "marker"] as const;
export type BeatColor = (typeof BEAT_COLORS)[number];

export const BEAT_DEFAULT_MS = 3000;
const MAX_BARS = 6;
const MAX_NODES = 6;
const MAX_EDGES = 10;

interface BeatBase {
  kind: BeatKind;
  durationMs: number;
  color: BeatColor;
  /** Shown under the beat. Empty: none. */
  label: string;
}

export interface CountBeat extends BeatBase {
  kind: "count";
  from: number;
  to: number;
  decimals: number;
  unit: string;
}

export interface BarBeat extends BeatBase {
  kind: "bar";
  bars: { label: string; value: number }[];
  /** The value that fills a bar fully. */
  max: number;
  unit: string;
}

export interface TimerBeat extends BeatBase {
  kind: "timer";
  /** Written in the middle of the sector, e.g. "15 دقيقة". */
  text: string;
}

export interface DialBeat extends BeatBase {
  kind: "dial";
  /** Degrees from the top, clockwise. */
  startDeg: number;
  endDeg: number;
  /** Shown under the left half (night) and the right half (day). */
  nightLabel: string;
  dayLabel: string;
}

export interface DiagramBeat extends BeatBase {
  kind: "diagram";
  nodes: string[];
  /** Pairs of node positions: an arrow from the first to the second. */
  edges: [number, number][];
}

export type Beat = CountBeat | BarBeat | TimerBeat | DialBeat | DiagramBeat;

/** The stored shape of every kind: a sensible beat a panel can start from. */
export const BEAT_DEFAULTS: Record<BeatKind, Beat> = {
  count: { kind: "count", durationMs: 2500, color: "accent", label: "", from: 0, to: 60, decimals: 0, unit: "%" },
  bar: {
    kind: "bar",
    durationMs: 3000,
    color: "accent",
    label: "",
    bars: [
      { label: "قبل", value: 100 },
      { label: "بعد", value: 40 },
    ],
    max: 100,
    unit: "%",
  },
  timer: { kind: "timer", durationMs: 3000, color: "accent", label: "", text: "15 دقيقة" },
  dial: { kind: "dial", durationMs: 3000, color: "accent", label: "", startDeg: 0, endDeg: 180, nightLabel: "ليل", dayLabel: "نهار" },
  diagram: { kind: "diagram", durationMs: 3000, color: "accent", label: "", nodes: ["A", "B", "C"], edges: [[0, 1], [1, 2]] },
};

// ------------------------------------------------------------------ cleaning

const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, min, max) : fallback);
const text = (v: unknown, max: number, fallback = "") => (typeof v === "string" ? Array.from(v.replace(/[\u0000-\u001f\u007f]/g, "")).slice(0, max).join("") : fallback);
const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/**
 * A beat with every value in its range; a wrong value gets the default. Unknown kinds give
 * undefined, so a stored beat this studio does not know is not drawn.
 */
export function cleanBeat(raw: unknown): Beat | undefined {
  const o = obj(raw);
  const kind = pick(o.kind, BEAT_KINDS, "" as BeatKind);
  if (!kind) return undefined;
  const d = BEAT_DEFAULTS[kind];
  const base = {
    kind,
    durationMs: Math.round(num(o.durationMs, 300, 12000, BEAT_DEFAULT_MS)),
    color: pick(o.color, BEAT_COLORS, "accent" as BeatColor),
    label: text(o.label, 60),
  };
  switch (kind) {
    case "count": {
      const c = d as CountBeat;
      return { ...base, kind, from: num(o.from, -1e9, 1e9, c.from), to: num(o.to, -1e9, 1e9, c.to), decimals: Math.round(num(o.decimals, 0, 2, c.decimals)), unit: text(o.unit, 12, c.unit) };
    }
    case "bar": {
      const c = d as BarBeat;
      const bars = Array.isArray(o.bars)
        ? o.bars.slice(0, MAX_BARS).map((b) => ({ label: text(obj(b).label, 30), value: num(obj(b).value, 0, 1e9, 0) }))
        : c.bars;
      if (!bars.length) return undefined;
      return { ...base, kind, bars, max: num(o.max, 0.01, 1e9, c.max), unit: text(o.unit, 12, c.unit) };
    }
    case "timer":
      return { ...base, kind, text: text(o.text, 40, (d as TimerBeat).text) };
    case "dial": {
      const c = d as DialBeat;
      return { ...base, kind, startDeg: num(o.startDeg, -3600, 3600, c.startDeg), endDeg: num(o.endDeg, -3600, 3600, c.endDeg), nightLabel: text(o.nightLabel, 20, c.nightLabel), dayLabel: text(o.dayLabel, 20, c.dayLabel) };
    }
    case "diagram": {
      const c = d as DiagramBeat;
      const nodes = Array.isArray(o.nodes) ? o.nodes.slice(0, MAX_NODES).map((n) => text(n, 30)) : c.nodes;
      if (nodes.length < 2) return undefined;
      const inRange = (i: unknown): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < nodes.length;
      const edges = (Array.isArray(o.edges) ? o.edges : c.edges)
        .slice(0, MAX_EDGES)
        .filter((e): e is [number, number] => Array.isArray(e) && e.length === 2 && inRange(e[0]) && inRange(e[1]) && e[0] !== e[1]);
      return { ...base, kind, nodes, edges };
    }
  }
}

// ------------------------------------------------------------------ state at a moment

/** 0 at the start of the beat, 1 from its end on; it holds the last picture after that. */
export const beatProgress = (beat: Beat, localMs: number) => clamp(localMs / beat.durationMs, 0, 1);

export type BeatState =
  | { kind: "count"; value: number; text: string }
  | { kind: "bar"; fills: number[]; shown: number[] }
  | { kind: "timer"; fraction: number }
  | { kind: "dial"; angleDeg: number }
  | { kind: "diagram"; nodes: number[]; edges: number[] };

/** What the beat shows at `localMs` from its start. Pure: the same moment always gives the same state. */
export function beatStateAt(beat: Beat, localMs: number): BeatState {
  const p = beatProgress(beat, localMs);
  switch (beat.kind) {
    case "count": {
      const value = beat.from + (beat.to - beat.from) * ease("brand", p);
      return { kind: "count", value, text: `${value.toFixed(beat.decimals)}${beat.unit ? ` ${beat.unit}` : ""}` };
    }
    case "bar": {
      // Each bar starts a little after the one before it, and grows on the same curve.
      const grow = beat.bars.map((_, i) => ease("brand", clamp((p - i * 0.1) / 0.75, 0, 1)));
      const fills = beat.bars.map((b, i) => grow[i] * clamp(b.value / beat.max, 0, 1));
      // The number over each bar counts up with it.
      const shown = beat.bars.map((b, i) => Math.round(b.value * grow[i]));
      return { kind: "bar", fills, shown };
    }
    case "timer":
      return { kind: "timer", fraction: ease("linear", p) };
    case "dial":
      return { kind: "dial", angleDeg: beat.startDeg + (beat.endDeg - beat.startDeg) * ease("ease-in-out", p) };
    case "diagram": {
      // The boxes come one after another, then each arrow draws from its first box to its second.
      const nodes = beat.nodes.map((_, i) => ease("brand", clamp((p - i * 0.1) / 0.35, 0, 1)));
      const edges = beat.edges.map((_, j) => ease("ease-out", clamp((p - 0.5 - j * 0.07) / 0.35, 0, 1)));
      return { kind: "diagram", nodes, edges };
    }
  }
}

/** The kinds the studio can draw, for a panel or a shot's number field. */
export const beatKindIds = (): readonly BeatKind[] => BEAT_KINDS;
