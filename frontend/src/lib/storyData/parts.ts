/**
 * Piece E's list for picture stories: the number beats a shot can show, and how each is drawn
 * from a shot's number field. The shape is the one in frontend/src/types/story.ts (StoryNumbers).
 * While that file is not in main, the same shape is written here; when it lands, import the type
 * from there instead and delete the copy below. See docs/Number-Beats.md.
 */
import { BRAND_TOKENS } from "@/lib/bundle/compile";
import { clamp } from "@/lib/cinema/interpolate";
import { BEAT_KINDS, cleanBeat, type Beat, type BeatKind } from "./beats";
import { drawBeat, type BeatPaint } from "./drawBeats";

// Copy of the contract types (frontend/src/types/story.ts), kept to the fields this piece uses.
interface StoryBox {
  x: number;
  y: number;
  w: number;
  h: number;
}
type StoryDraw<P> = (ctx: CanvasRenderingContext2D, t: number, params: P, box: StoryBox) => void;
interface StoryMotion {
  id: string;
  label: string;
  words?: readonly string[];
  ms: number;
  loops?: true;
}
interface NumberParams {
  kind: string;
  value: number;
  unit: string;
  label: string;
  showMs: number;
  /** The font families of the open preset, as CSS. */
  font: string;
  /** What is behind the number: the shot's place, not the app's theme. */
  ground: "light" | "dark";
}
interface StoryNumbers {
  kinds: readonly StoryMotion[];
  draw: StoryDraw<NumberParams>;
}

/** The kinds, with the words of a sentence that make the rules pick each one. */
const KINDS: readonly StoryMotion[] = [
  { id: "count", label: "Counting number", words: ["نسبة", "معدل", "مرة", "بالمية", "٪"], ms: 1100 },
  { id: "bar", label: "Growing bar", words: ["أكتر", "أقل", "قارن", "زيادة", "نقص"], ms: 900 },
  { id: "timer", label: "Filling timer", words: ["دقيقة", "دقايق", "ساعة", "ثانية"], ms: 1500 },
  { id: "dial", label: "Day and night dial", words: ["ليل", "نهار", "يوم", "بليل"], ms: 1200 },
  { id: "diagram", label: "Drawn diagram", words: ["خطوات", "خطوة", "مراحل", "بيوصل", "يربط"], ms: 1400 },
];

/** The paint for a shot: brand tokens of the ground it stands on, and the preset's font families. */
export function paintFor(p: Pick<NumberParams, "ground" | "font">): BeatPaint {
  const fams = p.font.trim() || "system-ui, sans-serif";
  return { tok: BRAND_TOKENS[p.ground === "light" ? "light" : "dark"], font: (px, weight) => `${weight} ${px.toFixed(2)}px ${fams}` };
}

/**
 * The beat a shot's number asks for. The shot gives the value, its unit and its label; the kind
 * gives the drawing. A diagram's boxes are the label split at "|", joined in order by arrows.
 */
export function beatFromNumber(p: NumberParams): Beat | undefined {
  const durationMs = clamp(Math.round(p.showMs), 300, 12000);
  const kind = p.kind as BeatKind;
  if (!BEAT_KINDS.includes(kind)) return undefined;
  switch (kind) {
    case "count":
      return cleanBeat({ kind, durationMs, from: 0, to: p.value, decimals: Number.isInteger(p.value) ? 0 : 1, unit: p.unit, label: p.label });
    case "bar":
      return cleanBeat({ kind, durationMs, bars: [{ label: "قبل", value: 100 }, { label: p.label, value: p.value }], max: Math.max(100, p.value), unit: p.unit });
    case "timer":
      return cleanBeat({ kind, durationMs, text: `${p.value} ${p.unit}`.trim(), label: p.label });
    case "dial":
      return cleanBeat({ kind, durationMs, startDeg: 0, endDeg: p.value, label: p.label });
    case "diagram": {
      const nodes = p.label.split("|").map((s) => s.trim()).filter(Boolean);
      const edges = nodes.slice(1).map((_, i) => [i, i + 1]);
      return cleanBeat({ kind, durationMs, nodes, edges });
    }
  }
}

const draw: StoryDraw<NumberParams> = (ctx, t, params, box) => {
  const beat = beatFromNumber(params);
  if (beat) drawBeat(ctx, beat, t, box, paintFor(params));
};

/** Piece E's number beats, as a shot's number field draws them. */
export const storyNumbers: StoryNumbers = { kinds: KINDS, draw };
