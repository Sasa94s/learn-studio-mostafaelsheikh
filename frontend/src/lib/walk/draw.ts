/**
 * Draws a page walkthrough: the title and the numbers of its parts, the window with its address bar
 * and pages, the frame around a part, the pointer, the explainer cards, the words that are said and
 * the line that fills. Colors are brand tokens and the marker only.
 */
import type { BlueprintPreset } from "@/types/blueprint";
import type { ManifestWalk, TimedWalkStep, WalkBox, WalkCard, WalkPage, WalkState, WalkView } from "@/types/pageWalk";
import { BRAND_TOKENS } from "@/lib/bundle/compile";
import { cinemaColor, isRtl, scratch, withAlpha, type Ctx, type Tokens } from "@/lib/cinema/canvas";
import { roundRect, type Box, type FrameAsset } from "@/lib/export/painters";
import { backOut, ease } from "@/lib/motion/easing";
import { PAGE_SIZE, walkPlaces, type Share } from "./layout";

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const through = (ms: number, from: number, span: number) => clamp((ms - from) / span, 0, 1);

export interface WalkDrawing {
  /** A page's picture: undefined while it loads, null when there is none. */
  picture: (page: WalkPage) => FrameAsset | null | undefined;
  /** Draws whoever presents, whole, in this box. */
  presenter?: (ctx: Ctx, box: Box) => void;
}

const sans = (preset: BlueprintPreset, weight: number, px: number) => `${weight} ${px.toFixed(2)}px "${preset.dialogueTheme.arabicFont}", "${preset.dialogueTheme.latinFont}", system-ui, sans-serif`;
const mono = (preset: BlueprintPreset, weight: number, px: number) => `${weight} ${px.toFixed(2)}px "${preset.dialogueTheme.monoFont}", ui-monospace, monospace`;
const boxOf = (s: Share, W: number, H: number): Box => ({ x: s.x * W, y: s.y * H, w: s.w * W, h: s.h * H });

/** The color of frames and key words, and a text color that reads on it. */
function inks(walk: Pick<ManifestWalk, "color">, tok: Tokens): { main: string; on: string } {
  const main = cinemaColor(walk.color, tok);
  return { main, on: walk.color === "marker" ? "#0e0f0c" : walk.color === "accent" ? tok["accent-ink"] : tok.surface };
}

function shadowed(ctx: Ctx, unit: number, draw: () => void) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.28)";
  ctx.shadowBlur = unit * 2.4;
  ctx.shadowOffsetY = unit * 0.7;
  draw();
  ctx.restore();
}

/** Text that fits a width: shrunk down to `least` of its size, then cut with an ellipsis. */
function fitText(ctx: Ctx, text: string, font: (px: number) => string, px: number, width: number, least = 0.6): { text: string; px: number } {
  let size = px;
  ctx.font = font(size);
  const wide = ctx.measureText(text).width;
  if (wide > width) {
    size = Math.max(px * least, (px * width) / wide);
    ctx.font = font(size);
  }
  if (ctx.measureText(text).width <= width + 0.5) return { text, px: size };
  const letters = Array.from(text);
  while (letters.length > 1 && ctx.measureText(`${letters.join("")}…`).width > width) letters.pop();
  return { text: `${letters.join("")}…`, px: size };
}

function wrap(ctx: Ctx, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return line ? [...lines, line] : lines;
}

/** Lines of text in a box, as large as fits. Gives the height it took. */
function textBlock(ctx: Ctx, text: string, font: (px: number) => string, px: number, box: Box, opts: { color: string; align?: "center" | "start"; maxLines?: number; middle?: boolean }): number {
  let size = px;
  let lines: string[] = [];
  for (let n = 0; n < 12; n++) {
    ctx.font = font(size);
    lines = wrap(ctx, text, box.w);
    if ((lines.length <= (opts.maxLines ?? 99) && lines.length * size * 1.35 <= box.h + 0.5) || size < px * 0.5) break;
    size *= 0.92;
  }
  lines = lines.slice(0, opts.maxLines ?? 99);
  const rtl = isRtl(text);
  const h = lines.length * size * 1.35;
  const top = opts.middle ? box.y + (box.h - h) / 2 : box.y;
  ctx.fillStyle = opts.color;
  ctx.textBaseline = "middle";
  ctx.direction = rtl ? "rtl" : "ltr";
  const centre = (opts.align ?? "center") === "center";
  ctx.textAlign = centre ? "center" : rtl ? "right" : "left";
  const x = centre ? box.x + box.w / 2 : rtl ? box.x + box.w : box.x;
  lines.forEach((l, i) => ctx.fillText(l, x, top + size * 1.35 * (i + 0.5)));
  return h;
}

// ------------------------------------------------------------------ pages

interface Fit {
  scale: number;
  ox: number;
  oy: number;
  width: number;
  height: number;
}

/** Where the page's picture is in the window: px = o + page px × scale. */
function fitPage(box: Box, view: WalkView, width: number, height: number): Fit {
  const scale = (box.w / width) * view.zoom;
  const seenW = box.w / scale;
  const seenH = box.h / scale;
  const sx = clamp((view.x / 100) * width - seenW / 2, 0, Math.max(0, width - seenW));
  const sy = clamp((view.y / 100) * height - seenH / 2, 0, Math.max(0, height - seenH));
  return { scale, ox: box.x - sx * scale, oy: box.y - sy * scale, width, height };
}

const partOf = (b: WalkBox, f: Fit): Box => ({ x: f.ox + (b.x / 100) * f.width * f.scale, y: f.oy + (b.y / 100) * f.height * f.scale, w: (b.w / 100) * f.width * f.scale, h: (b.h / 100) * f.height * f.scale });

/** A page nobody gave a picture yet: drawn like a page, so a template plays at once. */
function drawStandIn(ctx: Ctx, page: WalkPage, tok: Tokens) {
  const { width: W, height: H } = PAGE_SIZE;
  ctx.fillStyle = tok.surface;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = tok.raised;
  ctx.fillRect(0, 0, W, 110);
  ctx.fillStyle = tok.accent;
  ctx.beginPath();
  ctx.arc(80, 55, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = tok.edge;
  for (let i = 0; i < 4; i++) {
    roundRect(ctx, { x: 760 + i * 120, y: 43, w: 84, h: 24 }, 12);
    ctx.fill();
  }
  ctx.font = `800 84px system-ui, sans-serif`;
  ctx.fillStyle = tok.ink;
  ctx.textBaseline = "middle";
  const rtl = isRtl(page.title);
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textAlign = rtl ? "right" : "left";
  ctx.fillText(page.title, rtl ? W - 80 : 80, 260, W - 160);
  ctx.fillStyle = tok.line;
  for (const [y, w] of [[350, 900], [400, 760], [450, 820]] as const) {
    roundRect(ctx, { x: rtl ? W - 80 - w : 80, y, w, h: 22 }, 11);
    ctx.fill();
  }
  ctx.fillStyle = tok.accent;
  roundRect(ctx, { x: rtl ? W - 80 - 260 : 80, y: 520, w: 260, h: 72 }, 36);
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    const x = 80 + i * 386;
    ctx.fillStyle = tok.raised;
    roundRect(ctx, { x, y: 680, w: 350, h: 330 }, 22);
    ctx.fill();
    ctx.fillStyle = tok.edge;
    roundRect(ctx, { x: x + 28, y: 708, w: 294, h: 150 }, 14);
    ctx.fill();
    ctx.fillStyle = tok.line;
    roundRect(ctx, { x: x + 28, y: 890, w: 230, h: 20 }, 10);
    ctx.fill();
    roundRect(ctx, { x: x + 28, y: 930, w: 170, h: 20 }, 10);
    ctx.fill();
  }
  for (let i = 0; i < 7; i++) {
    const y = 1100 + i * 96;
    ctx.fillStyle = i % 2 ? tok.surface : tok.raised;
    ctx.fillRect(80, y, W - 160, 96);
    ctx.fillStyle = tok.edge;
    roundRect(ctx, { x: 110, y: y + 36, w: 180 + ((i * 53) % 140), h: 22 }, 11);
    ctx.fill();
    ctx.fillStyle = tok.line;
    roundRect(ctx, { x: 560, y: y + 36, w: 300 + ((i * 71) % 200), h: 22 }, 11);
    ctx.fill();
  }
  ctx.fillStyle = tok.raised;
  ctx.fillRect(0, H - 170, W, 170);
}

/** One page in its place, seen through a view, with its private parts blurred. Gives where it is. */
export function drawPage(ctx: Ctx, box: Box, page: WalkPage, view: WalkView, pic: FrameAsset | null | undefined, tok: Tokens): Fit {
  const f = fitPage(box, view, pic?.width ?? PAGE_SIZE.width, pic?.height ?? PAGE_SIZE.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  ctx.fillStyle = tok.surface;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  if (pic) {
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(pic.image, f.ox, f.oy, f.width * f.scale, f.height * f.scale);
  } else if (pic === null) {
    ctx.save();
    ctx.translate(f.ox, f.oy);
    ctx.scale(f.scale, f.scale);
    drawStandIn(ctx, page, tok);
    ctx.restore();
  }
  for (const b of page.blurs) {
    const r = partOf(b, f);
    if (r.x + r.w < box.x || r.y + r.h < box.y || r.x > box.x + box.w || r.y > box.y + box.h) continue;
    if (!pic) {
      ctx.fillStyle = tok.edge;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      continue;
    }
    // A few pixels of the part, drawn large again: what is there cannot be read, and it still looks like the page.
    const small = scratch("walk-blur", Math.max(2, Math.round((b.w / 100) * f.width / 40)), Math.max(2, Math.round((b.h / 100) * f.height / 40)));
    small.imageSmoothingQuality = "high";
    small.drawImage(pic.image, (b.x / 100) * pic.width, (b.y / 100) * pic.height, (b.w / 100) * pic.width, (b.h / 100) * pic.height, 0, 0, small.canvas.width, small.canvas.height);
    ctx.drawImage(small.canvas, r.x, r.y, r.w, r.h);
  }
  ctx.restore();
  return f;
}

// ------------------------------------------------------------------ the window

function drawBar(ctx: Ctx, preset: BlueprintPreset, bar: Box, s: WalkState, walk: ManifestWalk, tok: Tokens) {
  ctx.fillStyle = tok.raised;
  ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
  const r = bar.h * 0.14;
  ctx.fillStyle = tok.edge;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(bar.x + bar.h * 0.55 + i * r * 3.4, bar.y + bar.h / 2, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const pill: Box = { x: bar.x + bar.h * 2, y: bar.y + bar.h * 0.16, w: bar.w - bar.h * 2.6, h: bar.h * 0.68 };
  ctx.fillStyle = tok.surface;
  roundRect(ctx, pill, pill.h / 2);
  ctx.fill();
  const px = pill.h * 0.56;
  const pad = pill.h * 0.55;
  // A small lock, then the address.
  const lx = pill.x + pad;
  const ly = pill.y + pill.h / 2;
  ctx.strokeStyle = tok["ink-muted"];
  ctx.fillStyle = tok["ink-muted"];
  ctx.lineWidth = px * 0.11;
  ctx.beginPath();
  ctx.arc(lx, ly - px * 0.1, px * 0.2, Math.PI, 0);
  ctx.stroke();
  roundRect(ctx, { x: lx - px * 0.3, y: ly - px * 0.1, w: px * 0.6, h: px * 0.46 }, px * 0.08);
  ctx.fill();
  const tx = lx + px * 0.75;
  const room = pill.x + pill.w - pad * 1.6 - tx;
  const letters = Array.from(s.address.text);
  ctx.font = mono(preset, 500, px);
  const wide = ctx.measureText(s.address.text).width;
  const size = wide > room ? Math.max(px * 0.62, (px * room) / wide) : px;
  ctx.font = mono(preset, 500, size);
  ctx.save();
  ctx.beginPath();
  ctx.rect(tx, pill.y, room, pill.h);
  ctx.clip();
  ctx.direction = "ltr";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const at = (n: number) => tx + ctx.measureText(letters.slice(0, n).join("")).width;
  const { main } = inks(walk, tok);
  if (s.address.mark) {
    const [from, to] = s.address.mark;
    ctx.fillStyle = withAlpha(cinemaColor(walk.color === "danger" ? "accent" : walk.color, tok), 0.42);
    roundRect(ctx, { x: at(from) - size * 0.08, y: ly - size * 0.68, w: at(to) - at(from) + size * 0.16, h: size * 1.36 }, size * 0.2);
    ctx.fill();
  }
  ctx.fillStyle = tok.ink;
  ctx.fillText(s.address.text, tx, ly + size * 0.04);
  if (s.address.caret !== null && s.ms % 640 < 440) {
    ctx.fillStyle = main;
    ctx.fillRect(at(s.address.caret), ly - size * 0.62, Math.max(1.5, size * 0.09), size * 1.24);
  }
  ctx.restore();
  if (s.address.busy) {
    const turn = (s.ms / 1000) * Math.PI * 2.4;
    ctx.strokeStyle = main;
    ctx.lineWidth = px * 0.16;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(pill.x + pill.w - pad, ly, px * 0.36, turn, turn + Math.PI * 1.4);
    ctx.stroke();
    ctx.lineCap = "butt";
  }
}

function drawPointer(ctx: Ctx, x: number, y: number, size: number, press: number, color: string) {
  if (press > 0 && press < 1) {
    ctx.save();
    ctx.globalAlpha *= 1 - press;
    ctx.strokeStyle = color;
    ctx.lineWidth = size * 0.16;
    ctx.beginPath();
    ctx.arc(x, y, size * (0.4 + press * 1.5), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  const k = size * (1 - 0.14 * Math.sin(Math.PI * clamp(press, 0, 1)));
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  for (const [i, [px, py]] of ([[0, 0], [0, 1.18], [0.28, 0.92], [0.5, 1.42], [0.7, 1.33], [0.48, 0.84], [0.84, 0.84]] as const).entries()) {
    if (i) ctx.lineTo(px * k, py * k);
    else ctx.moveTo(px * k, py * k);
  }
  ctx.closePath();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = size * 0.3;
  ctx.shadowOffsetY = size * 0.08;
  ctx.fillStyle = "#f8f8f4";
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineJoin = "round";
  ctx.lineWidth = size * 0.1;
  ctx.strokeStyle = "#0e0f0c";
  ctx.stroke();
  ctx.restore();
}

function drawWindow(ctx: Ctx, preset: BlueprintPreset, walk: ManifestWalk, s: WalkState, tok: Tokens, d: WalkDrawing, W: number, H: number, unit: number) {
  if (s.window <= 0.001) return;
  const places = walkPlaces(walk, W / H);
  const win = boxOf(places.window, W, H);
  const pageBox = boxOf(places.page, W, H);
  const radius = unit * 1.3;
  const { main, on } = inks(walk, tok);
  ctx.save();
  ctx.globalAlpha *= s.window;
  ctx.translate(0, (1 - s.window) * H * 0.018);
  shadowed(ctx, unit, () => {
    ctx.fillStyle = tok.surface;
    roundRect(ctx, win, radius);
    ctx.fill();
  });
  ctx.save();
  roundRect(ctx, win, radius);
  ctx.clip();
  if (places.bar) drawBar(ctx, preset, boxOf(places.bar, W, H), s, walk, tok);
  let first: ReturnType<typeof drawPage> | null = null;
  for (const [i, p] of s.pages.entries()) {
    const page = walk.pages.find((x) => x.id === p.id);
    if (!page || p.show <= 0.001) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(pageBox.x, pageBox.y, pageBox.w, pageBox.h);
    ctx.clip();
    ctx.globalAlpha *= p.show;
    // A page that comes in rises a little into its place.
    const fit = drawPage(ctx, { ...pageBox, y: pageBox.y + (1 - p.show) * pageBox.h * 0.025 }, page, p.view, d.picture(page), tok);
    ctx.restore();
    if (i === 0) first = fit;
  }
  if (first && s.box && s.box.show > 0.001) {
    const b = partOf(s.box.at, first);
    const pad = unit * 0.5;
    const hole: Box = { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
    ctx.save();
    ctx.beginPath();
    ctx.rect(pageBox.x, pageBox.y, pageBox.w, pageBox.h);
    ctx.clip();
    ctx.globalAlpha *= s.box.show;
    ctx.fillStyle = "rgba(12,12,10,0.56)";
    ctx.beginPath();
    ctx.rect(pageBox.x, pageBox.y, pageBox.w, pageBox.h);
    roundRectInto(ctx, hole, unit * 0.7);
    ctx.fill("evenodd");
    ctx.save();
    ctx.shadowColor = withAlpha(main, 0.85);
    ctx.shadowBlur = unit * 1.5;
    ctx.strokeStyle = main;
    ctx.lineWidth = Math.max(2, unit * 0.36);
    roundRect(ctx, hole, unit * 0.7);
    ctx.stroke();
    ctx.restore();
    if (s.box.label && s.box.labelIn > 0.01) {
      const px = unit * (places.reel ? 2.5 : 1.55);
      ctx.font = sans(preset, 700, px);
      const w = Math.min(pageBox.w * 0.9, ctx.measureText(s.box.label).width + px * 1.3);
      const h = px * 1.75;
      const above = hole.y - h - unit * 0.5 >= pageBox.y + unit * 0.3;
      const x = clamp(isRtl(s.box.label) ? hole.x + hole.w - w : hole.x, pageBox.x + unit * 0.3, pageBox.x + pageBox.w - w - unit * 0.3);
      const y = above ? hole.y - h - unit * 0.5 : Math.min(pageBox.y + pageBox.h - h - unit * 0.3, hole.y + hole.h + unit * 0.5);
      ctx.translate(x + w / 2, y + (above ? h : 0));
      ctx.scale(s.box.labelIn, s.box.labelIn);
      ctx.translate(-(x + w / 2), -(y + (above ? h : 0)));
      ctx.fillStyle = main;
      roundRect(ctx, { x, y, w, h }, h * 0.32);
      ctx.fill();
      ctx.fillStyle = on;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = isRtl(s.box.label) ? "rtl" : "ltr";
      ctx.fillText(s.box.label, x + w / 2, y + h / 2 + px * 0.04, w - px * 0.8);
    }
    ctx.restore();
  }
  if (first && s.pointer && s.pointer.show > 0.001) {
    const at = partOf({ x: s.pointer.x, y: s.pointer.y, w: 0, h: 0 }, first);
    ctx.save();
    ctx.globalAlpha *= s.pointer.show;
    drawPointer(ctx, clamp(at.x, pageBox.x, pageBox.x + pageBox.w), clamp(at.y, pageBox.y, pageBox.y + pageBox.h), unit * (places.reel ? 3.4 : 2.3), s.pointer.press, main);
    ctx.restore();
  }
  ctx.restore();
  ctx.strokeStyle = tok.edge;
  ctx.lineWidth = Math.max(1, unit * 0.1);
  roundRect(ctx, win, radius);
  ctx.stroke();
  // A page shown alone says where it is on a chip under its corner.
  if (!places.bar && s.address.text) {
    const px = unit * (places.reel ? 2 : 1.35);
    const f = fitText(ctx, s.address.text, (p) => mono(preset, 500, p), px, win.w * 0.7);
    const w = ctx.measureText(f.text).width + px * 1.6;
    const chip: Box = { x: win.x + unit, y: win.y + win.h - px * 1.1, w, h: px * 2.1 };
    shadowed(ctx, unit * 0.6, () => {
      ctx.fillStyle = tok.raised;
      roundRect(ctx, chip, chip.h / 2);
      ctx.fill();
    });
    ctx.fillStyle = tok.ink;
    ctx.direction = "ltr";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(f.text, chip.x + px * 0.8, chip.y + chip.h / 2 + px * 0.04);
  }
  ctx.restore();
}

/** Adds a rounded box to the path that is open, turning the other way, so it cuts a hole. */
function roundRectInto(ctx: Ctx, b: Box, r: number) {
  const rr = Math.max(0, Math.min(r, b.w / 2, b.h / 2));
  ctx.moveTo(b.x + rr, b.y);
  ctx.arcTo(b.x + b.w, b.y, b.x + b.w, b.y + b.h, rr);
  ctx.arcTo(b.x + b.w, b.y + b.h, b.x, b.y + b.h, rr);
  ctx.arcTo(b.x, b.y + b.h, b.x, b.y, rr);
  ctx.arcTo(b.x, b.y, b.x + b.w, b.y, rr);
  ctx.closePath();
}

// ------------------------------------------------------------------ title and parts

function drawHead(ctx: Ctx, preset: BlueprintPreset, walk: ManifestWalk, s: WalkState, tok: Tokens, W: number, H: number, unit: number) {
  const places = walkPlaces(walk, W / H);
  const head = boxOf(places.head, W, H);
  const { main, on } = inks(walk, tok);
  const n = walk.parts.length;
  const part = s.partNo ? walk.parts[s.partNo - 1] : "";
  const rise = (1 - s.partIn) * unit * 1.2;
  if (places.reel) {
    const small = head.h * 0.2;
    const big = head.h * 0.3;
    if (!n || !part) {
      ctx.font = sans(preset, 800, big);
      textBlock(ctx, walk.title, (p) => sans(preset, 800, p), big, { ...head, h: head.h * (n ? 0.58 : 1) }, { color: tok.ink, maxLines: 2, middle: true });
    } else {
      const t = fitText(ctx, walk.title, (p) => sans(preset, 600, p), small, head.w);
      ctx.fillStyle = tok["ink-muted"];
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = isRtl(walk.title) ? "rtl" : "ltr";
      ctx.fillText(t.text, head.x + head.w / 2, head.y + small * 0.6);
      ctx.save();
      ctx.globalAlpha *= s.partIn;
      const p = fitText(ctx, part, (x) => sans(preset, 800, x), big, head.w);
      ctx.fillStyle = tok.ink;
      ctx.direction = isRtl(part) ? "rtl" : "ltr";
      ctx.fillText(p.text, head.x + head.w / 2, head.y + small * 1.35 + big * 0.62 + rise);
      ctx.restore();
    }
    if (!n) return;
    // The numbers of the parts on a line that fills as they pass.
    const d = Math.min(head.h * 0.3, (head.w / n) * 0.62);
    const gap = Math.min(d * 1.5, (head.w - d * n) / Math.max(1, n - 1));
    const total = d * n + gap * (n - 1);
    const cy = head.y + head.h - d / 2;
    const cx = (i: number) => head.x + (head.w - total) / 2 + d / 2 + i * (d + gap);
    const now = Math.max(0, s.partNo - 1);
    ctx.lineWidth = d * 0.1;
    ctx.strokeStyle = tok.edge;
    ctx.beginPath();
    ctx.moveTo(cx(0), cy);
    ctx.lineTo(cx(n - 1), cy);
    ctx.stroke();
    if (s.partNo) {
      ctx.strokeStyle = main;
      ctx.beginPath();
      ctx.moveTo(cx(0), cy);
      ctx.lineTo(lerp(cx(Math.max(0, now - 1)), cx(now), s.partIn), cy);
      ctx.stroke();
    }
    for (let i = 0; i < n; i++) {
      const done = s.partNo > 0 && i < now;
      const current = s.partNo > 0 && i === now;
      const k = current ? 1 + 0.16 * Math.sin(Math.PI * s.partIn) : 1;
      const lit = done || (current && s.partIn > 0.45);
      ctx.beginPath();
      ctx.arc(cx(i), cy, (d / 2) * k, 0, Math.PI * 2);
      ctx.fillStyle = lit ? main : tok.surface;
      ctx.fill();
      ctx.lineWidth = d * 0.07;
      ctx.strokeStyle = lit ? main : tok.edge;
      ctx.stroke();
      ctx.font = sans(preset, 800, d * 0.5 * k);
      ctx.fillStyle = lit ? on : tok["ink-muted"];
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = "ltr";
      ctx.fillText(String(i + 1), cx(i), cy + d * 0.03);
    }
    return;
  }
  // Wide: the title on one side, the part on a chip at the other.
  const px = head.h * 0.5;
  const rtl = isRtl(walk.title);
  const t = fitText(ctx, walk.title, (p) => sans(preset, 800, p), px, head.w * (n ? 0.5 : 1));
  ctx.fillStyle = tok.ink;
  ctx.textBaseline = "middle";
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textAlign = rtl ? "right" : "left";
  ctx.fillText(t.text, rtl ? head.x + head.w : head.x, head.y + head.h / 2);
  if (!n || !part) return;
  const size = head.h * 0.4;
  const label = fitText(ctx, part, (p) => sans(preset, 700, p), size, head.w * 0.4 - head.h * 1.6);
  const count = `${s.partNo}/${n}`;
  const tw = ctx.measureText(label.text).width;
  ctx.font = sans(preset, 800, size * 0.9);
  const cw = ctx.measureText(count).width + size * 1.1;
  const w = cw + tw + size * 1.7;
  const chip: Box = { x: rtl ? head.x : head.x + head.w - w, y: head.y + head.h * 0.12 + rise, w, h: head.h * 0.76 };
  ctx.save();
  ctx.globalAlpha *= s.partIn;
  shadowed(ctx, unit * 0.5, () => {
    ctx.fillStyle = tok.surface;
    roundRect(ctx, chip, chip.h / 2);
    ctx.fill();
  });
  const badge: Box = rtl ? { x: chip.x + chip.w - cw - chip.h * 0.1, y: chip.y + chip.h * 0.1, w: cw, h: chip.h * 0.8 } : { x: chip.x + chip.h * 0.1, y: chip.y + chip.h * 0.1, w: cw, h: chip.h * 0.8 };
  ctx.fillStyle = main;
  roundRect(ctx, badge, badge.h / 2);
  ctx.fill();
  ctx.fillStyle = on;
  ctx.textAlign = "center";
  ctx.direction = "ltr";
  ctx.fillText(count, badge.x + badge.w / 2, badge.y + badge.h / 2 + size * 0.03);
  ctx.font = sans(preset, 700, label.px);
  ctx.fillStyle = tok.ink;
  ctx.direction = isRtl(part) ? "rtl" : "ltr";
  ctx.fillText(label.text, rtl ? chip.x + (chip.w - cw) / 2 : chip.x + cw + (chip.w - cw) / 2, chip.y + chip.h / 2 + size * 0.03);
  ctx.restore();
}

// ------------------------------------------------------------------ the words

function drawCaption(ctx: Ctx, preset: BlueprintPreset, walk: ManifestWalk, s: WalkState, tok: Tokens, W: number, H: number, unit: number) {
  const c = s.caption;
  if (!c || c.show <= 0.001 || !c.words.length) return;
  const places = walkPlaces(walk, W / H);
  const area = boxOf(places.caption, W, H);
  const { main } = inks(walk, tok);
  const rtl = isRtl(c.words.map((w) => w.text).join(" "));
  const padX = unit * (places.reel ? 2.6 : 1.8);
  const padY = unit * (places.reel ? 2.2 : 1);
  const width = area.w - padX * 2;
  const font = (px: number) => sans(preset, 700, px);
  let px = unit * (places.reel ? 4.7 : 2.25);
  const least = px * 0.66;
  let lines: number[][] = [];
  let widths: number[] = [];
  let space = 0;
  const lay = () => {
    ctx.font = font(px);
    space = ctx.measureText(" ").width * 1.15;
    widths = c.words.map((w) => ctx.measureText(w.text).width);
    lines = [];
    let used = 0;
    c.words.forEach((_, i) => {
      if (!lines.length || used + space + widths[i] > width) {
        lines.push([i]);
        used = widths[i];
      } else {
        lines[lines.length - 1].push(i);
        used += space + widths[i];
      }
    });
  };
  const fits = () => Math.max(1, Math.floor((area.h - padY * 2) / (px * 1.5)));
  for (lay(); lines.length > fits() && px > least; lay()) px *= 0.94;
  // More than fits: the lines being said now.
  const rows = fits();
  const nowWord = Math.max(0, c.words.reduce((last, w, i) => (w.said > 0 ? i : last), 0));
  const nowLine = lines.findIndex((l) => l.includes(nowWord));
  const from = Math.floor(Math.max(0, nowLine) / rows) * rows;
  const shown = lines.slice(from, from + rows);
  const lineH = px * 1.5;
  const h = shown.length * lineH + padY * 2;
  const w = places.reel ? area.w : Math.min(area.w, Math.max(...shown.map((l) => l.reduce((n, i) => n + widths[i], 0) + space * (l.length - 1))) + padX * 2);
  const card: Box = { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h };
  ctx.save();
  ctx.globalAlpha *= c.show;
  ctx.translate(0, (1 - c.show) * unit);
  shadowed(ctx, unit * 0.8, () => {
    ctx.fillStyle = places.reel ? tok.surface : withAlpha(tok.surface, 0.94);
    roundRect(ctx, card, places.reel ? unit * 2 : Math.min(h / 2, unit * 1.6));
    ctx.fill();
  });
  if (places.reel) {
    ctx.fillStyle = main;
    roundRect(ctx, { x: rtl ? card.x + card.w - unit * 0.55 : card.x, y: card.y + unit * 1.6, w: unit * 0.55, h: card.h - unit * 3.2 }, unit * 0.28);
    ctx.fill();
  }
  ctx.font = font(px);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  shown.forEach((line, row) => {
    const total = line.reduce((n, i) => n + widths[i], 0) + space * (line.length - 1);
    const y = card.y + padY + lineH * (row + 0.5);
    // A reel's card reads from its own side; a wide caption is centred.
    const start = places.reel ? (rtl ? card.x + card.w - padX : card.x + padX) : rtl ? card.x + (card.w + total) / 2 : card.x + (card.w - total) / 2;
    let at = start;
    line.forEach((i, n) => {
      const word = c.words[i];
      const x = rtl ? at - widths[i] : at;
      if (word.key) {
        // The words to remember stand on a soft box of the walkthrough's color.
        const joinsNext = n + 1 < line.length && c.words[line[n + 1]].key;
        const extra = joinsNext ? space : 0;
        ctx.fillStyle = withAlpha(main, walk.color === "marker" ? 0.75 : 0.18);
        roundRect(ctx, { x: (rtl ? x - extra : x) - px * 0.14, y: y - px * 0.68, w: widths[i] + extra + px * 0.28, h: px * 1.36 }, px * 0.24);
        ctx.globalAlpha *= lerp(0.45, 1, word.said);
        ctx.fill();
        ctx.globalAlpha /= lerp(0.45, 1, word.said);
      }
      ctx.save();
      ctx.globalAlpha *= lerp(0.4, 1, word.said);
      ctx.fillStyle = word.key && walk.color !== "marker" ? main : tok.ink;
      ctx.direction = isRtl(word.text) ? "rtl" : "ltr";
      ctx.fillText(word.text, x, y + px * 0.04);
      ctx.restore();
      at += (rtl ? -1 : 1) * (widths[i] + space);
    });
  });
  ctx.restore();
}

// ------------------------------------------------------------------ explainer cards

/** "+ " ticks a row and "- " crosses it. */
function marked(item: string): { text: string; mark: "" | "yes" | "no" } {
  const m = /^([+\-✓✗x])\s+(.*)$/u.exec(item);
  return m ? { text: m[2], mark: m[1] === "+" || m[1] === "✓" ? "yes" : "no" } : { text: item, mark: "" };
}
const halves = (item: string): [string, string] => {
  const i = item.indexOf("|");
  return i < 0 ? [item.trim(), ""] : [item.slice(0, i).trim(), item.slice(i + 1).trim()];
};

function drawMark(ctx: Ctx, mark: "yes" | "no" | "dot", x: number, y: number, r: number, tok: Tokens, main: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = mark === "yes" ? tok.ok : mark === "no" ? tok.danger : main;
  ctx.fill();
  if (mark === "dot") return;
  ctx.strokeStyle = tok.surface;
  ctx.lineWidth = r * 0.28;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (mark === "yes") {
    ctx.moveTo(x - r * 0.45, y + r * 0.02);
    ctx.lineTo(x - r * 0.1, y + r * 0.38);
    ctx.lineTo(x + r * 0.48, y - r * 0.32);
  } else {
    ctx.moveTo(x - r * 0.36, y - r * 0.36);
    ctx.lineTo(x + r * 0.36, y + r * 0.36);
    ctx.moveTo(x + r * 0.36, y - r * 0.36);
    ctx.lineTo(x - r * 0.36, y + r * 0.36);
  }
  ctx.stroke();
  ctx.lineCap = "butt";
}

function drawCard(ctx: Ctx, preset: BlueprintPreset, walk: ManifestWalk, step: TimedWalkStep, card: WalkCard, at: { show: number; localMs: number; spanMs: number }, tok: Tokens, d: WalkDrawing, area: Box, unit: number) {
  const { main, on } = inks(walk, tok);
  const items = card.items;
  const n = items.length;
  const each = Math.max(240, (at.spanMs - 800) / Math.max(1, n));
  /** How far row `i` has come in, 0 to 1. */
  const come = (i: number) => ease("ease-out", through(at.localMs, 380 + i * each, 340));
  const code = card.kind === "code";
  const paper = code ? BRAND_TOKENS.dark : tok;
  const k = 0.96 + 0.04 * at.show;
  ctx.save();
  ctx.globalAlpha *= at.show;
  ctx.translate(area.x + area.w / 2, area.y + area.h / 2);
  ctx.scale(k, k);
  ctx.translate(-(area.x + area.w / 2), -(area.y + area.h / 2));
  shadowed(ctx, unit, () => {
    ctx.fillStyle = paper.surface;
    roundRect(ctx, area, unit * 1.6);
    ctx.fill();
  });
  ctx.save();
  roundRect(ctx, area, unit * 1.6);
  ctx.clip();
  const pad = Math.min(area.w, area.h) * 0.075;
  const inner: Box = { x: area.x + pad, y: area.y + pad, w: area.w - pad * 2, h: area.h - pad * 2 };
  const base = Math.min(area.w / 16, area.h / 9.5);
  const bold = (px: number) => sans(preset, 800, px);
  const plain = (px: number) => sans(preset, 600, px);
  const rtl = isRtl(`${card.title} ${items.join(" ")}`);
  let top = inner.y;
  if (card.title && card.kind !== "title" && card.kind !== "number") {
    const h = textBlock(ctx, card.title, code ? (px) => mono(preset, 600, px) : bold, base * (code ? 0.72 : 1.05), { ...inner, h: base * 2.9 }, { color: code ? paper["ink-muted"] : tok.ink, align: "start", maxLines: 2 });
    ctx.fillStyle = main;
    roundRect(ctx, { x: rtl && !code ? inner.x + inner.w - base * 2.4 : inner.x, y: inner.y + h + base * 0.28, w: base * 2.4, h: base * 0.16 }, base * 0.08);
    ctx.fill();
    top = inner.y + h + base * 0.95;
  }
  const body: Box = { x: inner.x, y: top, w: inner.w, h: inner.y + inner.h - top };
  switch (card.kind) {
    case "title": {
      const h = textBlock(ctx, card.title, bold, base * 1.75, { ...inner, y: inner.y + inner.h * 0.16, h: inner.h * 0.5 }, { color: tok.ink, maxLines: 3, middle: true });
      void h;
      ctx.fillStyle = main;
      const w = inner.w * 0.22 * ease("ease-out", through(at.localMs, 250, 500));
      roundRect(ctx, { x: inner.x + (inner.w - w) / 2, y: inner.y + inner.h * 0.7, w, h: base * 0.2 }, base * 0.1);
      ctx.fill();
      if (items[0]) {
        ctx.save();
        ctx.globalAlpha *= come(0);
        textBlock(ctx, items[0], plain, base * 0.82, { ...inner, y: inner.y + inner.h * 0.76, h: inner.h * 0.24 }, { color: tok["ink-muted"], maxLines: 2 });
        ctx.restore();
      }
      break;
    }
    case "list": {
      const row = Math.min(body.h / Math.max(1, n), base * 2.5);
      items.forEach((raw, i) => {
        const p = come(i);
        if (p <= 0) return;
        const { text, mark } = marked(raw);
        const y = body.y + row * i;
        const r = Math.min(row * 0.27, base * 0.52);
        ctx.save();
        ctx.globalAlpha *= p;
        ctx.translate((rtl ? 1 : -1) * (1 - p) * base * 1.2, 0);
        drawMark(ctx, mark || "dot", rtl ? body.x + body.w - r : body.x + r, y + row / 2, mark ? r : r * 0.55, tok, main);
        textBlock(ctx, text, plain, Math.min(base * 0.95, row * 0.42), { x: rtl ? body.x : body.x + r * 3, y, w: body.w - r * 3, h: row }, { color: tok.ink, align: "start", maxLines: 2, middle: true });
        ctx.restore();
      });
      break;
    }
    case "flow": {
      const across = body.w / body.h > 1.3 && n <= 4;
      const gap = (across ? body.w : body.h) * 0.07;
      const size = ((across ? body.w : body.h) - gap * (n - 1)) / Math.max(1, n);
      items.forEach((raw, i) => {
        const p = come(i);
        if (p <= 0) return;
        const { text, mark } = marked(raw);
        const order = across && rtl ? n - 1 - i : i;
        const b: Box = across ? { x: body.x + order * (size + gap), y: body.y + body.h * 0.14, w: size, h: body.h * 0.72 } : { x: body.x + body.w * 0.06, y: body.y + i * (size + gap), w: body.w * 0.88, h: size };
        ctx.save();
        ctx.globalAlpha *= p;
        const s = 0.9 + 0.1 * backOut(p);
        ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
        ctx.scale(s, s);
        ctx.translate(-(b.x + b.w / 2), -(b.y + b.h / 2));
        ctx.fillStyle = tok.raised;
        roundRect(ctx, b, base * 0.6);
        ctx.fill();
        ctx.strokeStyle = mark === "yes" ? tok.ok : mark === "no" ? tok.danger : main;
        ctx.lineWidth = base * 0.1;
        roundRect(ctx, b, base * 0.6);
        ctx.stroke();
        textBlock(ctx, text, bold, Math.min(base * 0.9, b.h * 0.3), { x: b.x + base * 0.5, y: b.y + base * 0.3, w: b.w - base, h: b.h - base * 0.6 }, { color: tok.ink, maxLines: across ? 4 : 2, middle: true });
        if (mark) drawMark(ctx, mark, b.x + b.w - base * 0.1, b.y + base * 0.1, base * 0.5, tok, main);
        ctx.restore();
        if (i + 1 < n && come(i + 1) > 0) {
          // The arrow to what comes next.
          ctx.save();
          ctx.globalAlpha *= come(i + 1);
          ctx.fillStyle = tok["ink-muted"];
          const dir = across ? (rtl ? -1 : 1) : 1;
          const cx = across ? (rtl ? b.x - gap / 2 : b.x + b.w + gap / 2) : b.x + b.w / 2;
          const cy = across ? b.y + b.h / 2 : b.y + b.h + gap / 2;
          const a = gap * 0.32;
          ctx.beginPath();
          if (across) {
            ctx.moveTo(cx + a * dir, cy);
            ctx.lineTo(cx - a * dir, cy - a);
            ctx.lineTo(cx - a * dir, cy + a);
          }
          else {
            ctx.moveTo(cx, cy + a);
            ctx.lineTo(cx - a, cy - a);
            ctx.lineTo(cx + a, cy - a);
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      });
      break;
    }
    case "compare": {
      const row = Math.min(body.h / Math.max(1, n), base * 2.3);
      const half = body.w / 2;
      items.forEach((raw, i) => {
        const p = come(i);
        if (p <= 0) return;
        const [a, b] = halves(raw);
        const y = body.y + row * i;
        ctx.save();
        ctx.globalAlpha *= p;
        ctx.fillStyle = i === 0 ? main : i % 2 ? tok.raised : tok.surface;
        roundRect(ctx, { x: body.x, y: y + row * 0.05, w: body.w, h: row * 0.9 }, base * 0.35);
        ctx.fill();
        const cells = rtl ? [b, a] : [a, b];
        cells.forEach((text, c) => textBlock(ctx, text, i === 0 ? bold : plain, Math.min(base * 0.85, row * 0.4), { x: body.x + c * half + base * 0.4, y, w: half - base * 0.8, h: row }, { color: i === 0 ? on : tok.ink, maxLines: 2, middle: true }));
        ctx.restore();
      });
      ctx.strokeStyle = tok.edge;
      ctx.lineWidth = Math.max(1, base * 0.05);
      ctx.beginPath();
      ctx.moveTo(body.x + half, body.y + row);
      ctx.lineTo(body.x + half, body.y + row * n * Math.min(1, come(n - 1) + (n > 1 ? come(1) : 0)));
      ctx.stroke();
      break;
    }
    case "number": {
      const raw = items[0] ?? card.title;
      const m = /^(\D*)(\d+(?:[.,]\d+)?)(.*)$/u.exec(raw);
      const p = ease("ease-out", through(at.localMs, 250, 1000));
      let text = raw;
      if (m) {
        const digits = m[2].replace(",", ".");
        const places = (digits.split(".")[1] ?? "").length;
        text = `${m[1]}${(Number(digits) * p).toFixed(places)}${m[3]}`;
      }
      if (items[0] && card.title) textBlock(ctx, card.title, plain, base * 0.9, { ...inner, h: inner.h * 0.2 }, { color: tok["ink-muted"], maxLines: 2, middle: true });
      ctx.save();
      ctx.direction = "ltr";
      const f = fitText(ctx, raw, bold, inner.h * 0.42, inner.w, 0.3);
      ctx.font = bold(f.px);
      ctx.fillStyle = main;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, inner.x + inner.w / 2, inner.y + inner.h * 0.5);
      ctx.restore();
      if (items[1]) {
        ctx.save();
        ctx.globalAlpha *= come(1);
        textBlock(ctx, items[1], plain, base * 0.9, { ...inner, y: inner.y + inner.h * 0.76, h: inner.h * 0.24 }, { color: tok.ink, maxLines: 2 });
        ctx.restore();
      }
      break;
    }
    case "bars": {
      const rows = items.map((raw) => {
        const [label, value] = halves(raw);
        return { label, value, amount: Number((/-?\d+(?:[.,]\d+)?/.exec(value)?.[0] ?? "0").replace(",", ".")) };
      });
      const most = Math.max(1, ...rows.map((r) => Math.abs(r.amount)));
      const row = Math.min(body.h / Math.max(1, n), base * 2.4);
      rows.forEach((r, i) => {
        const p = come(i);
        if (p <= 0) return;
        const y = body.y + row * i;
        const labelW = body.w * 0.3;
        ctx.save();
        ctx.globalAlpha *= Math.min(1, p * 2);
        textBlock(ctx, r.label, plain, Math.min(base * 0.8, row * 0.4), { x: rtl ? body.x + body.w - labelW : body.x, y, w: labelW - base * 0.4, h: row }, { color: tok.ink, align: "start", maxLines: 2, middle: true });
        const room = body.w - labelW - base * 3.2;
        const w = Math.max(base * 0.2, (room * Math.abs(r.amount) * p) / most);
        const x = rtl ? body.x + body.w - labelW - w : body.x + labelW;
        ctx.fillStyle = i === 0 ? main : withAlpha(main, 0.55);
        roundRect(ctx, { x, y: y + row * 0.24, w, h: row * 0.52 }, row * 0.14);
        ctx.fill();
        ctx.font = bold(Math.min(base * 0.8, row * 0.4));
        ctx.fillStyle = tok.ink;
        ctx.textBaseline = "middle";
        ctx.direction = "ltr";
        ctx.textAlign = rtl ? "right" : "left";
        ctx.fillText(r.value, rtl ? x - base * 0.35 : x + w + base * 0.35, y + row / 2);
        ctx.restore();
      });
      break;
    }
    case "code": {
      const line = Math.min(body.h / Math.max(1, n), base * 1.55);
      const px = line * 0.6;
      const total = items.reduce((sum, l) => sum + Array.from(l).length, 0);
      let left = Math.round(total * through(at.localMs, 350, Math.min(Math.max(900, at.spanMs - 700), total * 45 + 400)));
      ctx.font = mono(preset, 500, px);
      const widest = Math.max(1, ...items.map((l) => ctx.measureText(l).width));
      const size = widest > body.w - px * 2.2 ? Math.max(px * 0.55, (px * (body.w - px * 2.2)) / widest) : px;
      ctx.direction = "ltr";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      items.forEach((l, i) => {
        const y = body.y + line * (i + 0.5);
        ctx.font = mono(preset, 500, size * 0.8);
        ctx.fillStyle = paper["ink-muted"];
        ctx.fillText(String(i + 1), body.x, y);
        const letters = Array.from(l);
        const take = Math.max(0, Math.min(letters.length, left));
        left -= letters.length;
        ctx.font = mono(preset, 500, size);
        ctx.fillStyle = /^\s*(#|\/\/)/.test(l) ? paper["ink-muted"] : paper.ink;
        ctx.fillText(letters.slice(0, take).join(""), body.x + size * 2.2, y);
        if (take > 0 && take < letters.length) {
          ctx.fillStyle = BRAND_TOKENS.dark.accent;
          ctx.fillRect(body.x + size * 2.2 + ctx.measureText(letters.slice(0, take).join("")).width + 1, y - size * 0.6, size * 0.1, size * 1.2);
        }
      });
      break;
    }
    case "recap": {
      const pages = walk.pages.filter((p) => walk.steps.some((s) => s.page === p.id));
      const count = pages.length || 1;
      const cols = count <= 3 && body.w / body.h > 1.4 ? count : count <= 4 ? Math.min(2, count) : 3;
      const rowsN = Math.ceil(count / cols);
      const gap = base * 0.6;
      const w = (body.w - gap * (cols - 1)) / cols;
      const h = (body.h - gap * (rowsN - 1)) / rowsN;
      const eachMs = Math.max(200, (at.spanMs - 800) / count);
      pages.forEach((page, i) => {
        const p = backOut(through(at.localMs, 380 + i * eachMs, 360));
        if (p <= 0) return;
        const col = rtl ? cols - 1 - (i % cols) : i % cols;
        const b: Box = { x: body.x + col * (w + gap), y: body.y + Math.floor(i / cols) * (h + gap), w, h };
        const strip = Math.min(h * 0.26, base * 1.3);
        ctx.save();
        ctx.globalAlpha *= Math.min(1, p);
        ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
        ctx.scale(0.8 + 0.2 * p, 0.8 + 0.2 * p);
        ctx.translate(-(b.x + b.w / 2), -(b.y + b.h / 2));
        ctx.save();
        roundRect(ctx, b, base * 0.45);
        ctx.clip();
        drawPage(ctx, { ...b, h: b.h - strip }, page, { x: 50, y: 0, zoom: 1 }, d.picture(page), tok);
        ctx.fillStyle = tok.raised;
        ctx.fillRect(b.x, b.y + b.h - strip, b.w, strip);
        const label = fitText(ctx, items[i] ?? page.title, plain, strip * 0.48, b.w - strip * 1.5, 0.42);
        ctx.fillStyle = tok.ink;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.direction = isRtl(label.text) ? "rtl" : "ltr";
        ctx.fillText(label.text, b.x + b.w / 2 + strip * 0.4, b.y + b.h - strip / 2);
        ctx.restore();
        ctx.strokeStyle = tok.edge;
        ctx.lineWidth = Math.max(1, base * 0.05);
        roundRect(ctx, b, base * 0.45);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(b.x + strip * 0.55, b.y + b.h - strip / 2, strip * 0.34, 0, Math.PI * 2);
        ctx.fillStyle = main;
        ctx.fill();
        ctx.font = bold(strip * 0.4);
        ctx.fillStyle = on;
        ctx.direction = "ltr";
        ctx.textAlign = "center";
        ctx.fillText(String(i + 1), b.x + strip * 0.55, b.y + b.h - strip / 2 + strip * 0.02);
        ctx.restore();
      });
      break;
    }
  }
  ctx.restore();
  ctx.restore();
}

// ------------------------------------------------------------------ the whole picture

/** Everything a page walkthrough puts in the frame at one moment. */
export function drawWalk(ctx: Ctx, preset: BlueprintPreset, walk: ManifestWalk, s: WalkState, tok: Tokens, d: WalkDrawing): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const places = walkPlaces(walk, W / H);
  const unit = (places.reel ? Math.min(W, H * 0.7) : Math.min(W, H * 1.9)) / 100;
  ctx.save();
  drawHead(ctx, preset, walk, s, tok, W, H, unit);
  drawWindow(ctx, preset, walk, s, tok, d, W, H, unit);
  const area = boxOf(places.window, W, H);
  for (const c of s.cards) {
    const step = walk.steps.find((x) => x.id === c.step);
    if (step?.card) drawCard(ctx, preset, walk, step, step.card, c, tok, d, area, unit);
  }
  // The line that fills as the video goes on.
  const line = boxOf(places.progress, W, H);
  ctx.fillStyle = withAlpha(tok.edge, 0.7);
  roundRect(ctx, line, places.reel ? line.h / 2 : 0);
  ctx.fill();
  ctx.fillStyle = inks(walk, tok).main;
  const done = line.w * s.progress;
  roundRect(ctx, { ...line, x: isRtl(walk.title) && places.reel ? line.x + line.w - done : line.x, w: done }, places.reel ? line.h / 2 : 0);
  ctx.fill();
  if (places.presenter && d.presenter) d.presenter(ctx, boxOf(places.presenter, W, H));
  drawCaption(ctx, preset, walk, s, tok, W, H, unit);
  ctx.restore();
}
