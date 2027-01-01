/**
 * Where each part of the story frame sits, in px of the page. Pure: the same settings and page
 * always give the same boxes, so the panel's picture, the export and the tests agree.
 */
import type { FrameBox, StoryFrameSettings, StoryLayout, StoryTile } from "./types";

/** The story frame is always an upright page. */
export const STORY_ASPECT = "9:16" as const;

const SCENE_RATIO: Record<string, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };

/** Width over height of a project's scene. */
export function sceneRatio(aspect: string | undefined): number {
  return SCENE_RATIO[aspect ?? "16:9"] ?? 16 / 9;
}

const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
export const isRtl = (text: string) => RTL.test(text);

/** The letters of a word as a reader counts them: a mark stays on its letter, spaces are dropped. */
export function letters(word: string): string[] {
  const out: string[] = [];
  for (const ch of Array.from(word.normalize("NFC"))) {
    if (/\s/.test(ch)) continue;
    if (/\p{M}|\u0640/u.test(ch) && out.length) out[out.length - 1] += ch;
    else out.push(ch);
  }
  return out;
}

/** What is written on the tiles, in reading order: the word (whole or by letter), then the number. */
export function tileTexts(s: Pick<StoryFrameSettings, "showPart" | "partLabel" | "partNumber" | "tileMode">): { text: string; number: boolean }[] {
  if (!s.showPart) return [];
  const word = s.partLabel.trim();
  const parts = !word ? [] : s.tileMode === "word" ? [word] : letters(word);
  return [...parts.map((text) => ({ text, number: false })), { text: String(s.partNumber), number: true }];
}

/** Share of the page's height kept clear at the top, under the phone's own bar. */
const TOP_SAFE = 0.07;
const SIDE_MARGIN = 0.06;

export function storyLayout(s: StoryFrameSettings, page: FrameBox, ratio = 16 / 9): StoryLayout {
  const { w: W, h: H } = page;
  const top = page.y + TOP_SAFE * H;
  const floor = page.y + H * (1 - s.lowerSafePercent / 100);
  const gap = 0.028 * H;
  const seriesPx = s.seriesName ? 0.075 * W * s.seriesScale : 0;
  const episodePx = s.episodeName ? 0.05 * W * s.episodeScale : 0;
  const seriesH = seriesPx * 1.3;
  const episodeH = episodePx * 1.4;
  const between = seriesH && episodeH ? 0.008 * H : 0;
  const headerH = seriesH + between + episodeH;

  // The tiles: a row in the middle under the window, made smaller when it would be too wide.
  const texts = tileTexts(s);
  let tile = texts.length ? 0.085 * W * s.tileScale : 0;
  const unitsOf = (t: { text: string; number: boolean }) => (t.number ? 1 + 0.55 * (t.text.length - 1) : s.tileMode === "word" ? Math.max(1, 0.62 * letters(t.text).length + 0.7) : 1);
  const units = texts.map(unitsOf);
  const SPACE = 0.16;
  /** The number stands a little apart from the word. */
  const APART = 0.3;
  const rowUnits = units.reduce((a, b) => a + b, 0) + SPACE * Math.max(0, texts.length - 1) + (texts.length > 1 ? APART : 0);
  const maxRow = W * (1 - SIDE_MARGIN * 2);
  if (rowUnits * tile > maxRow) tile = maxRow / rowUnits;
  const tilesH = tile;

  const room = floor - top - headerH - tilesH - (headerH ? gap : 0) - (tilesH ? gap : 0);
  let w = (W * s.windowWidthPercent) / 100;
  let h = w / ratio;
  if (h > room) {
    h = Math.max(1, room);
    w = h * ratio;
  }
  const minTop = top + headerH + (headerH ? gap : 0);
  const maxTop = floor - tilesH - (tilesH ? gap : 0) - h;
  const wanted = page.y + (H * s.windowCenterPercent) / 100 - h / 2;
  const y = Math.min(Math.max(wanted, minTop), Math.max(minTop, maxTop));
  const window: FrameBox = { x: page.x + (W - w) / 2, y, w, h };

  const lineX = page.x + SIDE_MARGIN * W;
  const lineW = W * (1 - SIDE_MARGIN * 2);
  const headerTop = y - (headerH ? gap : 0) - headerH;
  const series = seriesH ? { x: lineX, y: headerTop, w: lineW, h: seriesH } : null;
  const episode = episodeH ? { x: lineX, y: headerTop + seriesH + between, w: lineW, h: episodeH } : null;

  const rtl = isRtl(s.partLabel || s.seriesName || s.episodeName);
  const rowW = rowUnits * tile;
  const tilesTop = y + h + gap;
  const tiles: StoryTile[] = [];
  // Reading order runs from the right in Arabic, so the first tile is the rightmost.
  let at = rtl ? page.x + (W + rowW) / 2 : page.x + (W - rowW) / 2;
  texts.forEach((t, i) => {
    const tw = units[i] * tile;
    if (t.number && i > 0) at += (rtl ? -1 : 1) * APART * tile;
    tiles.push({ box: { x: rtl ? at - tw : at, y: tilesTop, w: tw, h: tile }, text: t.text, number: t.number });
    at += (rtl ? -1 : 1) * (tw + SPACE * tile);
  });

  return { series, episode, window, tiles, safe: { x: page.x, y: floor, w: W, h: page.y + H - floor }, fontPx: { series: seriesPx, episode: episodePx, tile: tile * 0.62 }, rtl };
}

/** The size the scene is drawn at before it is put in the window: the window's own, in whole even px. */
export function sceneSize(s: StoryFrameSettings, page: { width: number; height: number }, ratio = 16 / 9): { width: number; height: number } {
  const { window } = storyLayout(s, { x: 0, y: 0, w: page.width, h: page.height }, ratio);
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return { width: even(window.w), height: even(window.h) };
}
