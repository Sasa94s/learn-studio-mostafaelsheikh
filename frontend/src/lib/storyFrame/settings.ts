/** The story frame's settings: defaults, ready looks, and cleaning of anything read from a file. */
import type { BlueprintPreset } from "@/types/blueprint";
import { isBluePurple } from "@/lib/blueprint/contrast";
import type { StoryFrameColors, StoryFrameIntro, StoryFrameSettings, TileMode, TileStyle } from "./types";

export interface StoryFrameLook {
  id: string;
  label: string;
  colors: StoryFrameColors;
}

/** Colour sets made of the brand's own tokens. None of them is blue or purple. */
export const STORY_FRAME_LOOKS: StoryFrameLook[] = [
  { id: "night", label: "Night and gold", colors: { page: "#0e0f0c", series: "#f8f8f4", episode: "#e4b15a", tile: "#f8f8f4", tileText: "#0e0f0c", number: "#e4b15a", numberText: "#1a140c" } },
  { id: "paper", label: "Paper", colors: { page: "#f3f2eb", series: "#161713", episode: "#7a4e0d", tile: "#161713", tileText: "#fbfbf7", number: "#7a4e0d", numberText: "#fffaf3" } },
  { id: "night-red", label: "Night, red number", colors: { page: "#0e0f0c", series: "#f8f8f4", episode: "#e4b15a", tile: "#f8f8f4", tileText: "#0e0f0c", number: "#b3261e", numberText: "#fffaf3" } },
  { id: "forest", label: "Forest", colors: { page: "#0f1f19", series: "#f2f3ee", episode: "#b7e0c8", tile: "#b7e0c8", tileText: "#0f1f19", number: "#e4b15a", numberText: "#1a140c" } },
];

export const TILE_STYLES: { id: TileStyle; label: string }[] = [
  { id: "rounded", label: "Soft corners" },
  { id: "square", label: "Sharp corners" },
  { id: "circle", label: "Round" },
  { id: "outline", label: "Outline only" },
];

export const TILE_MODES: { id: TileMode; label: string }[] = [
  { id: "letters", label: "A tile for each letter" },
  { id: "word", label: "One tile for the word" },
];

export const STORY_INTROS: { id: StoryFrameIntro; label: string }[] = [
  { id: "none", label: "There from the start" },
  { id: "tiles", label: "Tiles pop in one by one" },
];

/** The fonts the frame offers: the brand's and the catalog's, which all ship inside the app. */
export const STORY_FONTS = ["Noto Kufi Arabic", "Noto Naskh Arabic", "IBM Plex Sans Arabic", "Cairo", "Tajawal", "Almarai", "Readex Pro", "Plus Jakarta Sans", "Inter", "Manrope", "IBM Plex Sans"] as const;

export const STORY_FRAME_LIMITS = {
  seriesScale: { min: 0.6, max: 1.6 },
  episodeScale: { min: 0.6, max: 1.6 },
  tileScale: { min: 0.6, max: 1.6 },
  windowWidthPercent: { min: 60, max: 100 },
  windowCenterPercent: { min: 25, max: 60 },
  windowRadiusPercent: { min: 0, max: 6 },
  softEdges: { min: 0, max: 1 },
  lowerSafePercent: { min: 15, max: 40 },
  partNumber: { min: 1, max: 999 },
} as const;

export const MAX_SERIES_NAME = 60;
export const MAX_EPISODE_NAME = 80;
export const MAX_PART_LABEL = 12;

export const DEFAULT_STORY_FRAME: StoryFrameSettings = {
  enabled: false,
  seriesName: "",
  episodeName: "",
  episodeQuotes: true,
  showPart: true,
  partLabel: "جزء",
  partNumber: 1,
  tileMode: "letters",
  tileStyle: "rounded",
  lookId: "night",
  colors: STORY_FRAME_LOOKS[0].colors,
  seriesFont: "Noto Kufi Arabic",
  episodeFont: "Noto Naskh Arabic",
  tileFont: "IBM Plex Sans Arabic",
  seriesScale: 1,
  episodeScale: 1,
  tileScale: 1,
  windowWidthPercent: 94,
  windowCenterPercent: 42,
  windowRadiusPercent: 2.5,
  softEdges: 0.5,
  lowerSafePercent: 30,
  intro: "none",
};

const HEX = /^#[0-9a-f]{6}$/i;

function num(v: unknown, lim: { min: number; max: number }, fallback: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.round(Math.min(lim.max, Math.max(lim.min, n)) * 100) / 100;
}

/** One line of text with no control characters, cut to a length by whole letters. */
function line(v: unknown, max: number, fallback: string): string {
  if (typeof v !== "string") return fallback;
  return Array.from(v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim()).slice(0, max).join("");
}

function pick<T extends string>(v: unknown, list: readonly { id: T }[], fallback: T): T {
  return list.some((x) => x.id === v) ? (v as T) : fallback;
}

function font(v: unknown, fallback: string): string {
  return (STORY_FONTS as readonly string[]).includes(v as string) ? (v as string) : fallback;
}

/** Settings from a project, a file or the panel, with every value in range. Anything wrong falls back to the default. */
export function cleanStoryFrame(value: unknown): StoryFrameSettings {
  const v = (value && typeof value === "object" ? value : {}) as Partial<Record<keyof StoryFrameSettings, unknown>>;
  const d = DEFAULT_STORY_FRAME;
  const L = STORY_FRAME_LIMITS;
  const given = (v.colors && typeof v.colors === "object" ? v.colors : {}) as Partial<Record<keyof StoryFrameColors, unknown>>;
  const look = STORY_FRAME_LOOKS.find((l) => l.id === v.lookId);
  const base = look?.colors ?? d.colors;
  const colors = Object.fromEntries((Object.keys(d.colors) as (keyof StoryFrameColors)[]).map((k) => [k, typeof given[k] === "string" && HEX.test(given[k] as string) ? (given[k] as string).toLowerCase() : base[k]])) as unknown as StoryFrameColors;
  // The look is known by its colours, so a set that matches none is the author's own.
  const match = STORY_FRAME_LOOKS.find((l) => (Object.keys(colors) as (keyof StoryFrameColors)[]).every((k) => colors[k] === l.colors[k]));
  return {
    enabled: v.enabled === true,
    seriesName: line(v.seriesName, MAX_SERIES_NAME, d.seriesName),
    episodeName: line(v.episodeName, MAX_EPISODE_NAME, d.episodeName),
    episodeQuotes: v.episodeQuotes !== false,
    showPart: v.showPart !== false,
    partLabel: line(v.partLabel, MAX_PART_LABEL, d.partLabel),
    partNumber: Math.round(num(v.partNumber, L.partNumber, d.partNumber)),
    tileMode: pick(v.tileMode, TILE_MODES, d.tileMode),
    tileStyle: pick(v.tileStyle, TILE_STYLES, d.tileStyle),
    lookId: match?.id ?? "custom",
    colors,
    seriesFont: font(v.seriesFont, d.seriesFont),
    episodeFont: font(v.episodeFont, d.episodeFont),
    tileFont: font(v.tileFont, d.tileFont),
    seriesScale: num(v.seriesScale, L.seriesScale, d.seriesScale),
    episodeScale: num(v.episodeScale, L.episodeScale, d.episodeScale),
    tileScale: num(v.tileScale, L.tileScale, d.tileScale),
    windowWidthPercent: num(v.windowWidthPercent, L.windowWidthPercent, d.windowWidthPercent),
    windowCenterPercent: num(v.windowCenterPercent, L.windowCenterPercent, d.windowCenterPercent),
    windowRadiusPercent: num(v.windowRadiusPercent, L.windowRadiusPercent, d.windowRadiusPercent),
    softEdges: num(v.softEdges, L.softEdges, d.softEdges),
    lowerSafePercent: num(v.lowerSafePercent, L.lowerSafePercent, d.lowerSafePercent),
    intro: pick(v.intro, STORY_INTROS, d.intro),
  };
}

/** The project's frame as it is kept, whether it is on or not. */
export function storyFrameSettings(preset: Pick<BlueprintPreset, "storyFrame">): StoryFrameSettings {
  return cleanStoryFrame(preset.storyFrame);
}

/** The frame a project's videos come out in, or null when it is off. */
export function storyFrameOf(preset: Pick<BlueprintPreset, "storyFrame">): StoryFrameSettings | null {
  if (preset.storyFrame?.enabled !== true) return null;
  return cleanStoryFrame(preset.storyFrame);
}

/** The preset with a change to its frame. */
export function withStoryFrame<P extends Pick<BlueprintPreset, "storyFrame">>(preset: P, change: Partial<StoryFrameSettings>): P {
  return { ...preset, storyFrame: cleanStoryFrame({ ...storyFrameSettings(preset), ...change }) };
}

/** The settings with a ready look's colours. */
export function withLook(settings: StoryFrameSettings, lookId: string): StoryFrameSettings {
  const look = STORY_FRAME_LOOKS.find((l) => l.id === lookId);
  return look ? { ...settings, lookId: look.id, colors: { ...look.colors } } : settings;
}

/** One part of a series in the series' own frame: only the names and the number change. */
export function frameForPart(frame: StoryFrameSettings, part: { seriesName?: string; episodeName?: string; partNumber?: number }): StoryFrameSettings {
  return cleanStoryFrame({ ...frame, ...part });
}

/** Whether the preset lets blue and purple neon through (a theme's own palette setting). */
export function allowsNeon(preset: Pick<BlueprintPreset, "background">): boolean {
  return !preset.background.forbidBluePurpleNeon;
}

/** The colours that are drawn: a blue or purple pick becomes the default look's colour unless the theme allows neon. */
export function shownColors(settings: StoryFrameSettings, allowNeon: boolean): StoryFrameColors {
  if (allowNeon) return settings.colors;
  const safe = DEFAULT_STORY_FRAME.colors;
  return Object.fromEntries((Object.keys(safe) as (keyof StoryFrameColors)[]).map((k) => [k, isBluePurple(settings.colors[k]) ? safe[k] : settings.colors[k]])) as unknown as StoryFrameColors;
}

/** The colours the theme will not draw as picked, by name, for a note in the panel. */
export function offPalette(settings: StoryFrameSettings, allowNeon: boolean): (keyof StoryFrameColors)[] {
  if (allowNeon) return [];
  return (Object.keys(settings.colors) as (keyof StoryFrameColors)[]).filter((k) => isBluePurple(settings.colors[k]));
}
