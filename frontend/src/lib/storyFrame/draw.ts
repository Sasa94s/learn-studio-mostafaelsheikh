/**
 * Draws the story frame. Like every drawing of a picture story it is a function of the time,
 * `draw(ctx, t, params, box)` with `t` in ms from the start of the video, with no clock and
 * nothing kept from the frame before, so the export and the panel's picture show the same thing.
 */
import { scratch, type Ctx } from "@/lib/cinema/canvas";
import { isRtl, storyLayout } from "./layout";
import { shownColors } from "./settings";
import type { FrameBox, StoryFrameSettings, StoryLayout, StoryTile } from "./types";

export interface StoryDrawOptions {
  /** The theme lets blue and purple through. Left out: it does not. */
  allowNeon?: boolean;
  /** Nothing moves: the tiles are there from the first frame. */
  reducedMotion?: boolean;
  /** Width over height of the scene in the window. Left out: 16:9. */
  sceneRatio?: number;
}

const FALLBACK = '"IBM Plex Sans Arabic", "Plus Jakarta Sans", system-ui, sans-serif';
const fontOf = (family: string, weight: number, px: number) => `${weight} ${px.toFixed(2)}px "${family}", ${FALLBACK}`;

/** The font at the largest size, up to `px`, at which the text fits the width. */
function fitted(ctx: Ctx, text: string, family: string, weight: number, px: number, maxWidth: number): number {
  let size = px;
  for (let i = 0; i < 24; i++) {
    ctx.font = fontOf(family, weight, size);
    if (ctx.measureText(text).width <= maxWidth || size <= px * 0.35) break;
    size *= 0.94;
  }
  return size;
}

function rounded(ctx: Ctx, b: FrameBox, r: number) {
  const rr = Math.max(0, Math.min(r, b.w / 2, b.h / 2));
  ctx.beginPath();
  ctx.moveTo(b.x + rr, b.y);
  ctx.arcTo(b.x + b.w, b.y, b.x + b.w, b.y + b.h, rr);
  ctx.arcTo(b.x + b.w, b.y + b.h, b.x, b.y + b.h, rr);
  ctx.arcTo(b.x, b.y + b.h, b.x, b.y, rr);
  ctx.arcTo(b.x, b.y, b.x + b.w, b.y, rr);
  ctx.closePath();
}

/** The episode's name as it is written: in the quotes of its own script. */
export function quoted(name: string, quotes: boolean): string {
  if (!quotes || !name) return name;
  return isRtl(name) ? `«${name}»` : `“${name}”`;
}

const INTRO_START = 250;
const INTRO_STEP = 90;
const INTRO_LENGTH = 280;

/** How far tile `i` has come in at `t` ms: 0 not there yet, 1 in place; a little over 1 on the way. */
export function tileIn(s: Pick<StoryFrameSettings, "intro">, i: number, t: number, reducedMotion = false): number {
  if (s.intro !== "tiles" || reducedMotion) return 1;
  const x = (t - INTRO_START - i * INTRO_STEP) / INTRO_LENGTH;
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  // Overshoots once, like a tile pressed into place.
  const c = 1.70158;
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
}

function drawLine(ctx: Ctx, text: string, box: FrameBox, family: string, weight: number, px: number, color: string) {
  const size = fitted(ctx, text, family, weight, px, box.w);
  ctx.font = fontOf(family, weight, size);
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = isRtl(text) ? "rtl" : "ltr";
  ctx.fillText(text, box.x + box.w / 2, box.y + box.h / 2);
}

function drawTile(ctx: Ctx, s: StoryFrameSettings, tile: StoryTile, px: number, fill: string, ink: string, k: number) {
  if (k <= 0) return;
  const b = tile.box;
  const r = s.tileStyle === "square" ? b.h * 0.06 : s.tileStyle === "circle" ? b.h / 2 : b.h * 0.24;
  ctx.save();
  ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
  ctx.scale(k, k);
  ctx.translate(-(b.x + b.w / 2), -(b.y + b.h / 2));
  ctx.globalAlpha *= Math.min(1, k);
  if (s.tileStyle === "outline") {
    const line = Math.max(1.5, b.h * 0.055);
    ctx.strokeStyle = fill;
    ctx.lineWidth = line;
    rounded(ctx, { x: b.x + line / 2, y: b.y + line / 2, w: b.w - line, h: b.h - line }, b.h * 0.24);
    ctx.stroke();
  } else {
    ctx.fillStyle = fill;
    rounded(ctx, b, r);
    ctx.fill();
  }
  const size = fitted(ctx, tile.text, s.tileFont, 700, px, b.w * 0.82);
  ctx.font = fontOf(s.tileFont, 700, size);
  ctx.fillStyle = s.tileStyle === "outline" ? fill : ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = isRtl(tile.text) ? "rtl" : "ltr";
  ctx.fillText(tile.text, b.x + b.w / 2, b.y + b.h / 2 + size * 0.04);
  ctx.restore();
}

/**
 * The frame itself at `t` ms: the page, the two names and the tiles, with the window left
 * as a dark hole for the scene. Gives back where everything is.
 */
export function drawStoryFrame(ctx: Ctx, t: number, s: StoryFrameSettings, page: FrameBox, opts: StoryDrawOptions = {}): StoryLayout {
  const layout = storyLayout(s, page, opts.sceneRatio);
  const c = shownColors(s, !!opts.allowNeon);
  ctx.save();
  ctx.fillStyle = c.page;
  ctx.fillRect(page.x, page.y, page.w, page.h);
  if (layout.series) drawLine(ctx, s.seriesName, layout.series, s.seriesFont, 700, layout.fontPx.series, c.series);
  if (layout.episode) drawLine(ctx, quoted(s.episodeName, s.episodeQuotes), layout.episode, s.episodeFont, 600, layout.fontPx.episode, c.episode);
  layout.tiles.forEach((tile, i) => drawTile(ctx, s, tile, layout.fontPx.tile, tile.number ? c.number : c.tile, tile.number ? c.numberText : c.tileText, tileIn(s, i, t, opts.reducedMotion)));
  ctx.fillStyle = "#000000";
  rounded(ctx, layout.window, (s.windowRadiusPercent / 100) * layout.window.w);
  ctx.fill();
  ctx.restore();
  return layout;
}

/** `#rrggbb` with an opacity. */
function faded(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${Math.round(a * 1000) / 1000})`;
}

/** The page's colour creeping in over the window's four edges. */
function drawSoftEdges(ctx: Ctx, s: StoryFrameSettings, w: FrameBox, page: string) {
  if (s.softEdges <= 0) return;
  const depth = Math.min(w.w, w.h) * 0.16;
  const strength = 0.7 * s.softEdges;
  const sides: [number, number, number, number, FrameBox][] = [
    [w.x, 0, w.x + depth, 0, { x: w.x, y: w.y, w: depth, h: w.h }],
    [w.x + w.w, 0, w.x + w.w - depth, 0, { x: w.x + w.w - depth, y: w.y, w: depth, h: w.h }],
    [0, w.y, 0, w.y + depth, { x: w.x, y: w.y, w: w.w, h: depth }],
    [0, w.y + w.h, 0, w.y + w.h - depth, { x: w.x, y: w.y + w.h - depth, w: w.w, h: depth }],
  ];
  for (const [x0, y0, x1, y1, b] of sides) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, faded(page, strength));
    g.addColorStop(1, faded(page, 0));
    ctx.fillStyle = g;
    ctx.fillRect(b.x, b.y, b.w, b.h);
  }
}

/** Puts a finished picture of the scene in the window, under the soft edges. */
export function drawInWindow(ctx: Ctx, s: StoryFrameSettings, layout: StoryLayout, scene: CanvasImageSource, opts: StoryDrawOptions = {}): void {
  const w = layout.window;
  ctx.save();
  rounded(ctx, w, (s.windowRadiusPercent / 100) * w.w);
  ctx.clip();
  ctx.drawImage(scene, w.x, w.y, w.w, w.h);
  drawSoftEdges(ctx, s, w, shownColors(s, !!opts.allowNeon).page);
  ctx.restore();
}

/**
 * A whole framed picture on `ctx`: the frame over the full canvas, and in its window whatever
 * `drawScene` draws. The scene gets a canvas of its own in the window's size, so any scene of the
 * studio plays there unchanged and whole; the window never cuts into it.
 */
export function drawFramedScene(ctx: Ctx, t: number, s: StoryFrameSettings, drawScene: (scene: Ctx) => void, opts: StoryDrawOptions = {}): StoryLayout {
  const page = { x: 0, y: 0, w: ctx.canvas.width, h: ctx.canvas.height };
  const layout = drawStoryFrame(ctx, t, s, page, opts);
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  const scene = scratch("story-scene", even(layout.window.w), even(layout.window.h));
  drawScene(scene);
  drawInWindow(ctx, s, layout, scene.canvas, opts);
  return layout;
}

/** The frame as the picture-story pieces draw: `(ctx, t, params, box)`, `t` in ms, the canvas left as it was found. */
export const storyFrameDraw = (ctx: Ctx, t: number, params: StoryFrameSettings, box: FrameBox): void => void drawStoryFrame(ctx, t, params, box);
