/**
 * Draws a key phrase. `drawPhrase(ctx, t, params, box)` is a pure function of the time since the
 * phrase came in, so the stage and the export show the same picture, and a picture story can
 * draw it inside its own window (docs/Picture-Stories.md). Colours are brand tokens.
 */
import type { BlueprintPreset } from "@/types/blueprint";
import type { CinemaColor } from "@/types/cinema";
import { BRAND_TOKENS } from "@/lib/bundle/compile";
import { cinemaColor, isRtl, withAlpha, type Ctx, type Tokens } from "../canvas";
import { randomAt } from "../random";
import { layoutSubtitle } from "../subtitles";
import { phraseLook, phraseWords, splitNumber, type PhraseArrow, type PhraseLook, type PhraseParams } from "./looks";
import { accentPop, phrasePose, type PhrasePose } from "./timing";

/** The handwriting font of a note: Playpen Sans Arabic (SIL Open Font License), shipped in the app. */
export const HAND_FONT = "Playpen Sans Arabic";

export interface PhraseBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What a phrase is drawn with: the theme's colours and the families its letters come from. */
export interface PhraseEnv {
  tok: Tokens;
  fonts: readonly string[];
}

/** The studio's own families, when nobody names others. */
export const DEFAULT_PHRASE_FONTS: readonly string[] = ["IBM Plex Sans Arabic", "Plus Jakarta Sans"];
/** Read when drawn, not when this module loads: the brand tokens come through a cycle of imports. */
const defaultEnv = (): PhraseEnv => ({ tok: BRAND_TOKENS.light, fonts: DEFAULT_PHRASE_FONTS });

/** The share of the box kept clear at its edges: a phrase is never cut by the frame. */
const EDGE = 0.03;
/** The number of a "number" phrase against its unit. */
const NUMBER_SCALE = 2.1;

/** White letters, or black ones on a fill too light for white: the red of the dark theme is a light one. */
function readableOn(fill: string): CinemaColor {
  const m = /^#([0-9a-f]{6})$/i.exec(fill);
  if (!m) return "white";
  const n = parseInt(m[1], 16);
  return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) > 150 ? "black" : "white";
}

interface Item {
  /** Which word of the phrase, for looks whose words move alone; -1 for a piece that is not one word. */
  index: number;
  text: string;
  /** Its middle from the middle of the block, and its width. */
  x: number;
  y: number;
  w: number;
  px: number;
}

interface Plan {
  look: PhraseLook;
  words: string[];
  /** The letter height everything else is measured in. */
  em: number;
  items: Item[];
  /** Half the block. */
  hw: number;
  hh: number;
  /** The middle of the block on the canvas, and its tilt in degrees. */
  cx: number;
  cy: number;
  tilt: number;
  rtl: boolean;
  arrow: PhraseArrow;
  font: (px: number) => string;
  color: string;
  textColor: string;
  /** What it takes around its middle, tilt, tails and arrow included. */
  ext: { l: number; r: number; t: number; b: number };
}

const fontOf = (look: PhraseLook, env: PhraseEnv) => (px: number) =>
  `${look.weight} ${px.toFixed(2)}px ${[...(look.hand ? [HAND_FONT] : []), ...env.fonts].map((f) => `"${f}"`).join(", ")}, system-ui, sans-serif`;

/** Where the arrow of a tag goes, from the middle of the tag, in letter heights past its edge. */
function arrowPath(plan: Pick<Plan, "hw" | "hh" | "em" | "arrow">): { from: [number, number]; bend: [number, number]; to: [number, number] } | null {
  if (plan.arrow === "none") return null;
  const sx = plan.arrow.endsWith("left") ? -1 : 1;
  const sy = plan.arrow.startsWith("down") ? 1 : -1;
  const from: [number, number] = [sx * plan.hw * 0.55, sy * (plan.hh + plan.em * 0.18)];
  return { from, bend: [from[0] + sx * plan.em * 0.1, from[1] + sy * plan.em * 2], to: [from[0] + sx * plan.em * 2.4, from[1] + sy * plan.em * 2.1] };
}

function plan(ctx: Ctx, p: PhraseParams, box: PhraseBox, env: PhraseEnv, shrink = 1, tries = 0): Plan | null {
  const look = phraseLook(p.look);
  const words = phraseWords(p.text);
  if (!words.length || box.w <= 0 || box.h <= 0) return null;
  const font = fontOf(look, env);
  const measure = (text: string, px: number) => {
    ctx.font = font(px);
    return ctx.measureText(text).width;
  };
  const rtl = isRtl(p.text);
  // On a tall frame the width is small, so letters take a larger share of it.
  // A phrase is never smaller than this on the picture, so a short one still reads on a phone.
  const wanted = Math.max(box.w * 0.085, box.w * 0.068 * look.scale * (p.size ?? 1) * shrink * (box.w / box.h < 0.8 ? 1.7 : 1));
  const boxed = look.id === "stamp" || look.id === "ribbon" || look.id === "tag";
  const room = box.w * (1 - 2 * EDGE) * (look.id === "ribbon" ? 0.8 : 0.9);
  let em = wanted;
  let items: Item[];
  let hw: number;
  let hh: number;
  if (look.id === "number") {
    const { number, unit } = splitNumber(p.text);
    const gap = () => em * 0.35;
    let wn = measure(number, em * NUMBER_SCALE);
    let wu = unit ? measure(unit, em) : 0;
    const total = () => wn + (unit ? gap() + wu : 0);
    if (total() > room) {
      em *= room / total();
      wn = measure(number, em * NUMBER_SCALE);
      wu = unit ? measure(unit, em) : 0;
    }
    hw = total() / 2;
    hh = (em * NUMBER_SCALE * 1.2) / 2;
    // The number is read first: on the right in Arabic.
    const side = isRtl(unit) || (!unit && rtl) ? 1 : -1;
    items = [{ index: -1, text: number, x: side * (hw - wn / 2), y: 0, w: wn, px: em * NUMBER_SCALE }];
    if (unit) items.push({ index: -1, text: unit, x: -side * (hw - wu / 2), y: em * NUMBER_SCALE * 0.12, w: wu, px: em });
  } else {
    const l = layoutSubtitle(words.map((text) => ({ text })), {
      fontPx: em, maxWidth: room, padX: boxed ? em * 0.6 : 0, padY: boxed ? em * 0.22 : 0, direction: rtl ? "rtl" : "ltr", rules: { maxLines: 3, maxChars: look.maxChars }, gap: look.oneByOne ? 1.25 : 1, measure,
    });
    // The pads are in the first letter height; a text that had to shrink keeps them in proportion.
    em = l.fontPx;
    hw = l.width / 2;
    hh = l.height / 2;
    items = l.words.map((w) => ({ index: w.index, text: words[w.index], x: w.x + w.w / 2 - hw, y: w.y - hh, w: w.w, px: em }));
  }
  const tilt = p.tilt ?? look.tilt;
  const fill = cinemaColor(p.color ?? look.color, env.tok);
  const made = { look, words, em, items, hw, hh, cx: 0, cy: 0, tilt, rtl, arrow: look.id === "tag" ? (p.arrow ?? "down-left") : "none", font, color: fill, textColor: cinemaColor(p.textColor ?? (boxed && look.textColor === "white" ? readableOn(fill) : look.textColor), env.tok) } satisfies Omit<Plan, "ext">;
  // What the tilted block, its ribbon tails and its arrow take around the middle.
  const tail = look.id === "ribbon" ? em * 0.7 : 0;
  const a = (tilt * Math.PI) / 180;
  const corners: [number, number][] = [[-hw - tail, -hh], [hw + tail, -hh], [hw + tail, hh], [-hw - tail, hh]];
  const arrow = arrowPath(made);
  if (arrow) corners.push([arrow.to[0] + Math.sign(arrow.to[0]) * em * 0.4, arrow.to[1] + Math.sign(arrow.to[1]) * em * 0.4]);
  if (look.id === "note") corners.push([-hw, hh + em * 0.4], [hw, hh + em * 0.4]);
  const xs = corners.map(([x, y]) => x * Math.cos(a) - y * Math.sin(a));
  const ys = corners.map(([x, y]) => x * Math.sin(a) + y * Math.cos(a));
  const ext = { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
  // Too large for the picture even in its middle: the same phrase, smaller.
  const over = Math.max((ext.r - ext.l) / (box.w * (1 - 2 * EDGE)), (ext.b - ext.t) / (box.h * (1 - 2 * EDGE)));
  if (over > 1 && tries < 4) return plan(ctx, p, box, env, (shrink / over) * 0.98, tries + 1);
  const keep = (want: number, lo: number, hi: number, from: number, size: number) => {
    const min = from + size * EDGE - lo;
    const max = from + size * (1 - EDGE) - hi;
    return min > max ? (min + max) / 2 : Math.min(max, Math.max(min, want));
  };
  made.cx = keep(box.x + (box.w * (p.x ?? look.x)) / 100, ext.l, ext.r, box.x, box.w);
  made.cy = keep(box.y + (box.h * (p.y ?? look.y)) / 100, ext.t, ext.b, box.y, box.h);
  return { ...made, ext };
}

/** The place a phrase takes on the canvas once it has come in, tilt and arrow included; null when it has no words. */
export function phraseBounds(ctx: Ctx, p: PhraseParams, box: PhraseBox, env: PhraseEnv = defaultEnv()): PhraseBox | null {
  ctx.save();
  const m = plan(ctx, p, box, env);
  ctx.restore();
  if (!m) return null;
  return { x: m.cx + m.ext.l, y: m.cy + m.ext.t, w: m.ext.r - m.ext.l, h: m.ext.b - m.ext.t };
}

/** A box whose edge is a little uneven, as ink from a rubber stamp. */
function roughBox(ctx: Ctx, hw: number, hh: number, em: number, seed: number) {
  const step = em * 0.55;
  const jitter = em * 0.035;
  const r = em * 0.16;
  const edge: [number, number][] = [];
  const side = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let i = 0; i < n; i++) edge.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  };
  side(-hw + r, -hh, hw - r, -hh);
  side(hw, -hh + r, hw, hh - r);
  side(hw - r, hh, -hw + r, hh);
  side(-hw, hh - r, -hw, -hh + r);
  ctx.beginPath();
  edge.forEach(([x, y], i) => {
    const px = x + (randomAt(seed, i * 2) - 0.5) * 2 * jitter;
    const py = y + (randomAt(seed, i * 2 + 1) - 0.5) * 2 * jitter;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  });
  ctx.closePath();
}

function roundBox(ctx: Ctx, hw: number, hh: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(-hw + r, -hh);
  ctx.arcTo(hw, -hh, hw, hh, r);
  ctx.arcTo(hw, hh, -hw, hh, r);
  ctx.arcTo(-hw, hh, -hw, -hh, r);
  ctx.arcTo(-hw, -hh, hw, -hh, r);
  ctx.closePath();
}

function letters(ctx: Ctx, m: Plan, it: Item, color: string, outline: string | null) {
  ctx.font = m.font(it.px);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // A piece without letters of its own, such as "1:", is read the way the phrase is.
  ctx.direction = (/\p{L}/u.test(it.text) ? isRtl(it.text) : m.rtl) ? "rtl" : "ltr";
  if (outline) {
    ctx.lineJoin = "round";
    ctx.lineWidth = it.px * 0.16;
    ctx.strokeStyle = outline;
    ctx.strokeText(it.text, it.x, it.y);
  }
  ctx.fillStyle = color;
  ctx.fillText(it.text, it.x, it.y);
}

/** A curve drawn up to `share` of its length, with its head when it is nearly there. */
function drawArrow(ctx: Ctx, m: Plan, share: number) {
  const path = arrowPath(m);
  if (!path || share <= 0) return;
  const at = (k: number): [number, number] => [
    (1 - k) ** 2 * path.from[0] + 2 * (1 - k) * k * path.bend[0] + k * k * path.to[0],
    (1 - k) ** 2 * path.from[1] + 2 * (1 - k) * k * path.bend[1] + k * k * path.to[1],
  ];
  ctx.strokeStyle = m.color;
  ctx.lineWidth = m.em * 0.11;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const [x, y] = at((share * i) / steps);
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.stroke();
  if (share < 0.85) return;
  const [x, y] = at(share);
  const [bx, by] = at(share - 0.08);
  const a = Math.atan2(y - by, x - bx);
  const s = m.em * 0.5 * Math.min(1, (share - 0.85) / 0.15 + 0.4);
  ctx.beginPath();
  ctx.moveTo(x - s * Math.cos(a - 0.5), y - s * Math.sin(a - 0.5));
  ctx.lineTo(x, y);
  ctx.lineTo(x - s * Math.cos(a + 0.5), y - s * Math.sin(a + 0.5));
  ctx.stroke();
}

/** The line a hand draws under a note: not quite straight, and drawn the way the text is read. */
function underline(ctx: Ctx, m: Plan, share: number, seed: number) {
  if (share <= 0) return;
  const lastY = Math.max(...m.items.map((i) => i.y));
  const row = m.items.filter((i) => i.y === lastY);
  const left = Math.min(...row.map((i) => i.x - i.w / 2));
  const right = Math.max(...row.map((i) => i.x + i.w / 2));
  const y = lastY + m.em * 0.68;
  const [from, to] = m.rtl ? [right, left] : [left, right];
  ctx.strokeStyle = m.color;
  ctx.lineWidth = m.em * 0.09;
  ctx.lineCap = "round";
  ctx.beginPath();
  const steps = 18;
  for (let i = 0; i <= steps; i++) {
    const k = (share * i) / steps;
    const px = from + (to - from) * k;
    const py = y + m.em * (0.05 * Math.sin(k * 5.2) + 0.03 * (randomAt(seed, 100 + Math.round(k * steps)) - 0.5) - 0.06 * k);
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  }
  ctx.stroke();
}

function drawBody(ctx: Ctx, m: Plan, pose: PhrasePose, p: PhraseParams, env: PhraseEnv) {
  const { look, em, hw, hh } = m;
  const seed = p.seed ?? 1;
  const text = (alpha: number) => {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    for (const it of m.items) letters(ctx, m, it, m.textColor, null);
    ctx.restore();
  };
  switch (look.id) {
    case "stamp":
      roughBox(ctx, hw, hh, em, seed);
      ctx.fillStyle = m.color;
      ctx.fill();
      // The inner line of a rubber stamp.
      ctx.save();
      ctx.globalAlpha *= 0.85;
      ctx.strokeStyle = m.textColor;
      ctx.lineWidth = em * 0.05;
      roundBox(ctx, hw - em * 0.14, hh - em * 0.14, em * 0.08);
      ctx.stroke();
      ctx.restore();
      text(pose.text);
      break;
    case "ribbon": {
      const tail = em * 0.7;
      const notch = em * 0.38;
      const full = 2 * (hw + tail);
      ctx.save();
      // It unrolls from the side the reading starts on.
      ctx.beginPath();
      ctx.rect(m.rtl ? hw + tail - full * pose.reveal : -hw - tail, -hh - em, full * pose.reveal, 2 * (hh + em));
      ctx.clip();
      ctx.beginPath();
      ctx.moveTo(-hw - tail, -hh);
      ctx.lineTo(hw + tail, -hh);
      ctx.lineTo(hw + tail - notch, 0);
      ctx.lineTo(hw + tail, hh);
      ctx.lineTo(-hw - tail, hh);
      ctx.lineTo(-hw - tail + notch, 0);
      ctx.closePath();
      ctx.fillStyle = m.color;
      ctx.fill();
      // A darker fold where each tail starts.
      ctx.fillStyle = "rgba(0,0,0,0.16)";
      ctx.fillRect(-hw - em * 0.06, -hh, em * 0.06, 2 * hh);
      ctx.fillRect(hw, -hh, em * 0.06, 2 * hh);
      text(pose.text);
      ctx.restore();
      break;
    }
    case "tag":
      drawArrow(ctx, m, pose.line);
      roundBox(ctx, hw, hh, Math.min(hh, em * 0.32));
      ctx.fillStyle = m.color;
      ctx.fill();
      text(pose.text);
      break;
    case "number":
      for (const it of m.items) letters(ctx, m, it, m.color, withAlpha(env.tok.surface, 0.9));
      break;
    default: {
      // A note and two colours: each word comes on its own, over a soft edge that keeps it readable on any picture.
      const accent = look.id === "two-tone" ? (p.accent !== undefined && p.accent < m.words.length ? p.accent : m.words.length - 1) : -1;
      for (const it of m.items) {
        const w = pose.words[it.index];
        if (!w || w.alpha <= 0) continue;
        ctx.save();
        ctx.globalAlpha *= w.alpha;
        const pop = it.index === accent ? 1 + accentPop(w.since - look.ms * 0.5) : 1;
        if (w.dy || pop !== 1) {
          ctx.translate(it.x, it.y + w.dy * em);
          ctx.scale(pop, pop);
          ctx.translate(-it.x, -it.y);
        }
        if (w.reveal < 1) {
          // Written the way it is read: an Arabic word from its right.
          const span = (it.w + em * 0.4) * w.reveal;
          ctx.beginPath();
          ctx.rect(isRtl(it.text) ? it.x + it.w / 2 + em * 0.2 - span : it.x - it.w / 2 - em * 0.2, it.y - em, span, 2 * em);
          ctx.clip();
        }
        letters(ctx, m, it, look.id === "note" ? m.color : it.index === accent ? m.color : m.textColor, withAlpha(env.tok.surface, 0.9));
        ctx.restore();
      }
      if (look.id === "note") underline(ctx, m, pose.line, seed);
    }
  }
}

/**
 * Draws a phrase inside `box`, `t` ms after it came in (negative before, when nothing is drawn).
 * It leaves the canvas as it found it.
 */
export function drawPhrase(ctx: Ctx, t: number, p: PhraseParams, box: PhraseBox, env: PhraseEnv = defaultEnv()): void {
  const words = phraseWords(p.text);
  const pose = phrasePose(p, t, words.length, words);
  if (pose.hidden || pose.alpha <= 0) return;
  ctx.save();
  const m = plan(ctx, p, box, env);
  if (m) {
    ctx.globalAlpha *= pose.alpha;
    ctx.translate(m.cx + pose.dx * m.em, m.cy + pose.dy * m.em);
    ctx.rotate(((m.tilt + pose.rotate) * Math.PI) / 180);
    ctx.scale(pose.scale, pose.scale);
    drawBody(ctx, m, pose, p, env);
  }
  ctx.restore();
}

/** The families a preset writes in, for its phrases. */
export const phraseEnv = (preset: BlueprintPreset, tok: Tokens): PhraseEnv => ({ tok, fonts: [preset.dialogueTheme.arabicFont, preset.dialogueTheme.latinFont].filter(Boolean) });

/** The phrases of a scene at a moment, over the whole frame. Gives the places they took, for subtitles to keep clear of. */
export function drawPhrases(ctx: Ctx, preset: BlueprintPreset, list: readonly { localMs: number; inMs: number; phrase: PhraseParams }[], tok: Tokens): void {
  const box = { x: 0, y: 0, w: ctx.canvas.width, h: ctx.canvas.height };
  const env = phraseEnv(preset, tok);
  for (const item of list) drawPhrase(ctx, item.localMs - item.inMs, item.phrase, box, env);
}

/** Where the phrases shown now are, for subtitles to keep clear of. */
export function phraseBoxes(ctx: Ctx, preset: BlueprintPreset, list: readonly { localMs: number; inMs: number; phrase: PhraseParams }[], tok: Tokens): PhraseBox[] {
  const box = { x: 0, y: 0, w: ctx.canvas.width, h: ctx.canvas.height };
  const env = phraseEnv(preset, tok);
  return list.flatMap((item) => {
    const t = item.localMs - item.inMs;
    const b = t >= 0 && t < item.phrase.showMs ? phraseBounds(ctx, item.phrase, box, env) : null;
    return b ? [b] : [];
  });
}
