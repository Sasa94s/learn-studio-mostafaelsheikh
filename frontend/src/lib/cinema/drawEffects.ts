/** The effects of "vfx" clips on the canvas: the picture's look, teaching graphics and particles. */
import type { EffectState } from "@/types/cinema";
import type { BlueprintPreset } from "@/types/blueprint";
import { fontFor, roundRect, type Box } from "@/lib/export/painters";
import { temperatureMatrix } from "@/lib/effects/effects";
import { ease } from "@/lib/motion/easing";
import { cinemaColor, drawBlurred, hasFilter, isRtl, scratch, withAlpha, type Ctx, type Tokens } from "./canvas";
import { clamp, curveAt, smoothstep } from "./interpolate";
import { applyLut, type Lut } from "./lut";
import { particlesAt, type EmitterOptions } from "./particles";
import { randomAt } from "./random";

const num = (e: EffectState, k: string) => Number(e.params[k]);
const str = (e: EffectState, k: string) => String(e.params[k] ?? "");

// ------------------------------------------------------------------ the picture's look

/** Changes every pixel by a 4x5 colour matrix written as in SVG. */
export function applyMatrix(data: Uint8ClampedArray, values: string): void {
  const m = values.trim().split(/\s+/).map(Number);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    data[i] = m[0] * r + m[1] * g + m[2] * b + m[4] * 255;
    data[i + 1] = m[5] * r + m[6] * g + m[7] * b + m[9] * 255;
    data[i + 2] = m[10] * r + m[11] * g + m[12] * b + m[14] * 255;
  }
}

function grade(ctx: Ctx, e: EffectState, lut: Lut | null | undefined) {
  const { width: W, height: H } = ctx.canvas;
  const filter = [["brightness", num(e, "brightness")], ["contrast", num(e, "contrast")], ["saturate", num(e, "saturation")]].filter(([, v]) => v !== 100).map(([k, v]) => `${k}(${v}%)`).join(" ");
  if (filter && hasFilter(ctx)) {
    const copy = scratch("fx", W, H);
    copy.drawImage(ctx.canvas, 0, 0);
    ctx.save();
    ctx.filter = filter;
    ctx.drawImage(copy.canvas, 0, 0);
    ctx.restore();
  }
  const warm = temperatureMatrix(num(e, "temperature"));
  if (lut) {
    const img = ctx.getImageData(0, 0, W, H);
    if (warm) applyMatrix(img.data, warm);
    applyLut(img.data, lut, num(e, "lutAmount") / 100);
    ctx.putImageData(img, 0, 0);
  } else if (warm) {
    // Warmth on its own is two flat layers, which is far faster than touching each pixel.
    const t = num(e, "temperature") / 100;
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = t > 0 ? `rgb(255, 255, ${Math.round(255 * (1 - 0.18 * t))})` : `rgb(${Math.round(255 * (1 + 0.18 * t))}, 255, 255)`;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "color-dodge";
    const lift = Math.round(255 * (1 - 1 / (1 + 0.18 * Math.abs(t))));
    ctx.fillStyle = t > 0 ? `rgb(${lift}, ${Math.round(lift * 0.22)}, 0)` : `rgb(0, 0, ${lift})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

export function drawVignette(ctx: Ctx, amount: number, clear: number) {
  const { width: W, height: H } = ctx.canvas;
  const r = Math.hypot(W, H) / 2;
  const v = ctx.createRadialGradient(W / 2, H / 2, r * clear, W / 2, H / 2, r);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(0.6, `rgba(0,0,0,${(amount * 0.42).toFixed(3)})`);
  v.addColorStop(1, `rgba(0,0,0,${clamp(amount, 0, 1).toFixed(3)})`);
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

const GRAIN = 256;
const grains = new Map<number, HTMLCanvasElement | OffscreenCanvas>();
function grainTile(seed: number) {
  let tile = grains.get(seed);
  if (!tile) {
    tile = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(GRAIN, GRAIN) : Object.assign(document.createElement("canvas"), { width: GRAIN, height: GRAIN });
    const c = tile.getContext("2d") as Ctx;
    const img = c.createImageData(GRAIN, GRAIN);
    for (let i = 0; i < GRAIN * GRAIN; i++) {
      const v = (randomAt(seed, i * 2) + randomAt(seed, i * 2 + 1)) * 127.5;
      img.data.set([v, v, v, 255], i * 4);
    }
    c.putImageData(img, 0, 0);
    if (grains.size > 8) grains.clear();
    grains.set(seed, tile);
  }
  return tile;
}

function grain(ctx: Ctx, e: EffectState) {
  const { width: W, height: H } = ctx.canvas;
  // The grain changes 24 times a second, like film, whatever the frame rate.
  const step = Math.floor((e.localMs / 1000) * 24);
  const k = num(e, "size") * (Math.min(W, H) / 1080);
  const size = GRAIN * k;
  ctx.save();
  ctx.globalAlpha = num(e, "amount") * e.strength;
  ctx.globalCompositeOperation = "overlay";
  ctx.imageSmoothingEnabled = k !== 1;
  for (let y = -randomAt(e.seed, step * 2 + 1) * size; y < H; y += size) for (let x = -randomAt(e.seed, step * 2) * size; x < W; x += size) ctx.drawImage(grainTile(e.seed), x, y, size, size);
  ctx.restore();
}

function bloom(ctx: Ctx, e: EffectState) {
  const { width: W, height: H } = ctx.canvas;
  if (!hasFilter(ctx)) return;
  const w = Math.max(1, Math.round(W / 4));
  const h = Math.max(1, Math.round(H / 4));
  // Only the bright parts are left, then spread and added back.
  const bright = scratch("fx", w, h);
  bright.filter = "brightness(0.8) contrast(2.6)";
  bright.drawImage(ctx.canvas, 0, 0, w, h);
  bright.filter = "none";
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = clamp(num(e, "amount") * e.strength * 0.7, 0, 1);
  drawBlurred(ctx, bright.canvas, W, H, (num(e, "radius") / 100) * W);
  ctx.restore();
}

/** Grade, glow, vignette and grain over what is drawn so far, in that order whatever the tracks' order. */
export function drawLook(ctx: Ctx, effects: EffectState[], luts: ReadonlyMap<string, Lut>) {
  const each = (type: string, fn: (e: EffectState) => void) => effects.filter((e) => e.type === type && e.strength > 0).forEach(fn);
  each("grade", (e) => grade(ctx, e, e.lutAssetId ? luts.get(e.lutAssetId) : null));
  each("bloom", (e) => bloom(ctx, e));
  each("vignette", (e) => drawVignette(ctx, num(e, "amount") * e.strength, num(e, "radius") / 100));
  each("grain", (e) => grain(ctx, e));
}

/** How far the set is out of focus, in px. */
export const depthBlurPx = (effects: EffectState[], width: number) => effects.filter((e) => e.type === "depth-blur").reduce((m, e) => Math.max(m, (num(e, "radius") / 100) * width * e.strength), 0);

export function blurInPlace(ctx: Ctx, radius: number) {
  const { width: W, height: H } = ctx.canvas;
  const copy = scratch("fx", W, H);
  copy.drawImage(ctx.canvas, 0, 0);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawBlurred(ctx, copy.canvas, W, H, radius);
  ctx.restore();
}

// ------------------------------------------------------------------ teaching graphics

const textFont = (preset: BlueprintPreset, px: number, weight: number) => fontFor(preset, "captions", px, [preset.dialogueTheme.arabicFont, preset.dialogueTheme.latinFont], weight);

/** Graphics that point at the content, so they move with the camera. */
export function drawPinned(ctx: Ctx, preset: BlueprintPreset, effects: EffectState[], tok: Tokens) {
  for (const e of effects) {
    if (e.type === "spotlight") spotlight(ctx, e);
    else if (e.type === "callout") callout(ctx, preset, e, tok);
    else if (e.type === "code-card") codeCard(ctx, preset, e, tok);
  }
}

function spotlight(ctx: Ctx, e: EffectState) {
  const { width: W, height: H } = ctx.canvas;
  const x = (num(e, "x") / 100) * W;
  const y = (num(e, "y") / 100) * H;
  // It closes in on the point as it comes.
  const r = (num(e, "radius") / 100) * W * (1 + 0.35 * (1 - ease("brand", clamp(e.localMs / 500, 0, 1))));
  const m = ctx.createRadialGradient(x, y, r * 0.82, x, y, r * 1.18);
  m.addColorStop(0, "rgba(0,0,0,0)");
  m.addColorStop(1, `rgba(0,0,0,${(num(e, "dim") * Math.min(1, e.strength)).toFixed(3)})`);
  ctx.fillStyle = m;
  ctx.fillRect(-3 * W, -3 * H, 7 * W, 7 * H);
}

function callout(ctx: Ctx, preset: BlueprintPreset, e: EffectState, tok: Tokens) {
  const { width: W, height: H } = ctx.canvas;
  const cqw = W / 100;
  const color = cinemaColor(str(e, "color"), tok);
  const box: Box = { x: (num(e, "x") / 100) * W, y: (num(e, "y") / 100) * H, w: (num(e, "w") / 100) * W, h: (num(e, "h") / 100) * H };
  const p = ease("brand", clamp(e.localMs / 600, 0, 1));
  const label = str(e, "text").trim();
  ctx.save();
  ctx.globalAlpha *= e.strength;
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.38 * cqw;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  let at: { x: number; y: number };
  if (str(e, "shape") === "arrow") {
    // From the label to the point (x, y); w and h say how far away the label is.
    const from = { x: box.x + box.w, y: box.y + box.h };
    const tip = { x: from.x + (box.x - from.x) * p, y: from.y + (box.y - from.y) * p };
    const a = Math.atan2(box.y - from.y, box.x - from.x);
    const s = 1.6 * cqw * Math.min(1, p * 1.5);
    ctx.lineWidth = 0.5 * cqw;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.moveTo(tip.x - s * Math.cos(a - 0.45), tip.y - s * Math.sin(a - 0.45));
    ctx.lineTo(tip.x, tip.y);
    ctx.lineTo(tip.x - s * Math.cos(a + 0.45), tip.y - s * Math.sin(a + 0.45));
    ctx.stroke();
    at = { x: from.x, y: from.y + 1.9 * cqw };
  } else {
    const length = 2 * (box.w + box.h);
    ctx.setLineDash([length * p, length]);
    roundRect(ctx, box, 0.7 * cqw);
    ctx.stroke();
    ctx.setLineDash([]);
    at = { x: box.x + box.w / 2, y: box.y - 1.9 * cqw };
  }
  if (label) {
    const px = 1.7 * cqw;
    const k = curveAt("spring", e.localMs - 250, 220);
    ctx.font = textFont(preset, px, 700);
    const w = ctx.measureText(label).width + px * 1.2;
    const h = px * 1.8;
    ctx.translate(clamp(at.x, w / 2 + cqw, W - w / 2 - cqw), clamp(at.y, h, H - h));
    ctx.scale(Math.max(0, k), Math.max(0, k));
    ctx.fillStyle = tok.surface;
    ctx.lineWidth = 0.15 * cqw;
    roundRect(ctx, { x: -w / 2, y: -h / 2, w, h }, h / 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = tok.ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = isRtl(label) ? "rtl" : "ltr";
    ctx.fillText(label, 0, 0);
  }
  ctx.restore();
}

function codeCard(ctx: Ctx, preset: BlueprintPreset, e: EffectState, tok: Tokens) {
  const { width: W, height: H } = ctx.canvas;
  const cqw = W / 100;
  const code = str(e, "code").replace(/\t/g, "  ");
  const lines = code.split("\n");
  const title = str(e, "title").trim();
  const w = (num(e, "w") / 100) * W;
  const pad = 1.4 * cqw;
  const longest = Math.max(8, ...lines.map((l) => Array.from(l).length));
  // The longest line fits the card; a short snippet does not grow without end.
  const px = Math.min((w - pad * 2) / (longest * 0.61), 2.1 * cqw);
  const line = px * 1.55;
  const head = 2.4 * cqw;
  const box: Box = { x: (num(e, "x") / 100) * W, y: (num(e, "y") / 100) * H, w, h: head + pad + lines.length * line + pad * 0.6 };
  const p = ease("brand", clamp(e.localMs / 500, 0, 1));
  ctx.save();
  ctx.globalAlpha *= e.strength;
  ctx.translate(0, (1 - p) * 1.5 * cqw);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.28)";
  ctx.shadowBlur = 2 * cqw;
  ctx.shadowOffsetY = 0.7 * cqw;
  ctx.fillStyle = tok.surface;
  roundRect(ctx, box, 0.9 * cqw);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = tok.edge;
  ctx.lineWidth = Math.max(1, 0.08 * cqw);
  ctx.stroke();
  [tok.danger, tok.accent, tok.ok].forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(box.x + pad + i * 1.1 * cqw, box.y + head / 2 + 0.2 * cqw, 0.32 * cqw, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.textBaseline = "middle";
  if (title) {
    ctx.font = textFont(preset, 1.15 * cqw, 600);
    ctx.fillStyle = tok["ink-muted"];
    ctx.textAlign = "center";
    ctx.direction = isRtl(title) ? "rtl" : "ltr";
    ctx.fillText(title, box.x + box.w / 2, box.y + head / 2 + 0.2 * cqw);
  }
  const total = Array.from(code).length;
  const share = num(e, "revealPercent") / 100;
  const shown = share > 0 ? Math.floor(total * clamp(e.progress / share, 0, 1)) : total;
  ctx.font = fontFor(preset, "diagram", px, [preset.dialogueTheme.monoFont], 500);
  ctx.textAlign = "left";
  ctx.direction = "ltr";
  let left = shown;
  let caret: { x: number; y: number } | null = null;
  lines.forEach((l, i) => {
    if (left < 0) return;
    const part = Array.from(l).slice(0, left).join("");
    const y = box.y + head + pad * 0.6 + (i + 0.5) * line;
    let x = box.x + pad;
    for (const bit of codeParts(part)) {
      ctx.fillStyle = bit.kind === "comment" ? tok["ink-muted"] : bit.kind === "string" ? tok.ok : bit.kind === "word" ? tok.accent : tok.ink;
      ctx.fillText(bit.text, x, y);
      x += ctx.measureText(bit.text).width;
    }
    if (left <= Array.from(l).length) caret = { x, y };
    left -= Array.from(l).length + 1;
  });
  // The caret blinks twice a second while it writes.
  const c = caret as { x: number; y: number } | null;
  if (c && shown < total && Math.floor(e.localMs / 250) % 2 === 0) {
    ctx.fillStyle = tok.accent;
    ctx.fillRect(c.x + px * 0.08, c.y - px * 0.55, Math.max(1.5, px * 0.09), px * 1.1);
  }
  ctx.restore();
}

const KEYWORDS = /^(?:const|let|var|function|return|if|else|for|while|class|new|import|from|export|await|async|def|in|not|and|or|try|catch|throw|SELECT|INSERT|INTO|UPDATE|WHERE|VALUES|ON|CONFLICT|DO|NOTHING|null|None|true|false|True|False)$/;

/** A line of code in coloured parts: comments, strings, keywords and the rest. */
export function codeParts(line: string): { text: string; kind: "comment" | "string" | "word" | "plain" }[] {
  const out: ReturnType<typeof codeParts> = [];
  for (const m of line.matchAll(/(\/\/.*|#\s.*|--\s.*)|("[^"]*"?|'[^']*'?|`[^`]*`?)|([A-Za-z_]\w*)|([^A-Za-z_"'`/#-]+|[/#-])/g)) {
    const kind = m[1] !== undefined ? "comment" : m[2] !== undefined ? "string" : m[3] !== undefined && KEYWORDS.test(m[3]) ? "word" : "plain";
    const last = out[out.length - 1];
    if (last?.kind === kind) last.text += m[0];
    else out.push({ text: m[0], kind });
  }
  return out;
}

/** The lower third's box at rest, for the drawing and for subtitles to keep clear of. */
export function lowerThirdBox(e: EffectState, W: number, H: number): Box {
  const tall = W / H < 0.8;
  const w = (tall ? 0.76 : 0.4) * W;
  const h = (tall ? 0.15 : 0.0765) * W;
  return { x: str(e, "side") === "right" ? W * 0.92 - w : W * 0.08, y: H * (tall ? 0.63 : 0.59), w, h };
}

/** Graphics that belong to the frame, not the set: they stay when the camera moves. */
export function drawFixed(ctx: Ctx, preset: BlueprintPreset, effects: EffectState[], tok: Tokens) {
  for (const e of effects) {
    if (e.type === "lower-third") lowerThird(ctx, preset, e, tok);
    else if (e.type === "progress") progress(ctx, preset, e, tok);
  }
}

function lowerThird(ctx: Ctx, preset: BlueprintPreset, e: EffectState, tok: Tokens) {
  const { width: W, height: H } = ctx.canvas;
  const box = lowerThirdBox(e, W, H);
  const right = str(e, "side") === "right";
  const outMs = Math.min(450, e.durationMs / 3);
  const step = (delay: number) => ease("brand", clamp((e.localMs - delay) / 600, 0, 1)) * (1 - ease("ease-in", clamp((e.localMs - (e.durationMs - outMs)) / outMs, 0, 1)));
  const open = step(0);
  if (open <= 0) return;
  const bar = box.h * 0.07;
  ctx.save();
  // The bar comes first, then the card opens from it, then the words rise.
  ctx.beginPath();
  ctx.rect(right ? box.x + box.w * (1 - open) : box.x, box.y, box.w * open, box.h);
  ctx.clip();
  ctx.fillStyle = withAlpha(tok.surface, 0.94);
  roundRect(ctx, box, box.h * 0.1);
  ctx.fill();
  ctx.fillStyle = cinemaColor(str(e, "color"), tok);
  ctx.fillRect(right ? box.x + box.w - bar : box.x, box.y, bar, box.h);
  const pad = box.h * 0.28;
  const x = right ? box.x + box.w - pad : box.x + pad;
  const room = box.w - pad * 2;
  const sub = str(e, "subheading").trim();
  const write = (text: string, px: number, weight: number, color: string, y: number, delay: number) => {
    const p = step(delay);
    ctx.save();
    ctx.globalAlpha *= clamp(p, 0, 1);
    ctx.font = textFont(preset, px, weight);
    const w = ctx.measureText(text).width;
    if (w > room) ctx.font = textFont(preset, (px * room) / w, weight);
    ctx.fillStyle = color;
    ctx.direction = isRtl(text) ? "rtl" : "ltr";
    ctx.textAlign = right ? "right" : "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y + (1 - p) * box.h * 0.2);
    ctx.restore();
  };
  write(str(e, "heading"), box.h * 0.32, 700, tok.ink, box.y + box.h * (sub ? 0.36 : 0.5), 160);
  if (sub) write(sub, box.h * 0.2, 500, tok["ink-body"], box.y + box.h * 0.71, 260);
  ctx.restore();
}

function progress(ctx: Ctx, preset: BlueprintPreset, e: EffectState, tok: Tokens) {
  const { width: W, height: H } = ctx.canvas;
  const steps = Math.round(num(e, "steps"));
  const current = Math.min(steps, Math.round(num(e, "current")));
  const label = str(e, "label").trim();
  const w = W * 0.84;
  const x0 = W * 0.08;
  // Under the lockup and the badge, which nothing may cover.
  const y = H * (W / H < 0.8 ? 0.095 : 0.145);
  const gap = Math.min(W * 0.008, (w / steps) * 0.2);
  const each = (w - gap * (steps - 1)) / steps;
  const h = Math.max(3, W * 0.0045);
  ctx.save();
  ctx.globalAlpha *= e.strength;
  const color = cinemaColor(str(e, "color"), tok);
  for (let i = 0; i < steps; i++) {
    // Steps go from the right, as the lesson's text does.
    const x = x0 + w - (i + 1) * each - i * gap;
    ctx.fillStyle = withAlpha(tok.ink, 0.22);
    roundRect(ctx, { x, y, w: each, h }, h / 2);
    ctx.fill();
    const fill = i + 1 < current ? 1 : i + 1 === current ? e.progress : 0;
    if (fill <= 0) continue;
    ctx.fillStyle = color;
    roundRect(ctx, { x: x + each * (1 - fill), y, w: each * fill, h }, h / 2);
    ctx.fill();
  }
  if (label) {
    const px = W * (W / H < 0.8 ? 0.032 : 0.014);
    ctx.font = textFont(preset, px, 600);
    ctx.fillStyle = tok.ink;
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    ctx.direction = isRtl(label) ? "rtl" : "ltr";
    ctx.fillText(label, x0 + w, y + h + px * 0.5);
  }
  ctx.restore();
}

// ------------------------------------------------------------------ particles

export function drawParticles(ctx: Ctx, effects: EffectState[], tok: Tokens) {
  const { width: W, height: H } = ctx.canvas;
  for (const e of effects) {
    if (e.type !== "confetti" && e.type !== "dust" && e.type !== "sparkles") continue;
    const list = particlesAt({ type: e.type as EmitterOptions["type"], seed: e.seed, count: num(e, "count"), size: num(e, "size"), speed: num(e, "speed") }, e.localMs);
    const colors = e.type === "confetti" ? [tok.accent, cinemaColor("marker", tok), tok.ok, tok.danger, tok.surface] : [cinemaColor("marker", tok), "#ffffff"];
    ctx.save();
    if (e.type !== "confetti") ctx.globalCompositeOperation = "screen";
    for (const p of list) {
      const s = p.size * W;
      const alpha = p.opacity * clamp(e.strength, 0, 1);
      if (alpha <= 0.004 || s < 0.2) continue;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = colors[p.variant % colors.length];
      ctx.save();
      ctx.translate(p.x * W, p.y * H);
      ctx.rotate(p.rotation);
      ctx.beginPath();
      if (e.type === "confetti") ctx.rect(-s, (-s / 2) * Math.max(0.12, p.flip), s * 2, s * Math.max(0.12, p.flip));
      else if (e.type === "dust") ctx.arc(0, 0, s, 0, Math.PI * 2);
      else {
        // A star with four thin points.
        for (let k = 0; k < 8; k++) {
          const r = k % 2 ? s * 0.16 : s;
          ctx.lineTo(Math.cos((k * Math.PI) / 4) * r, Math.sin((k * Math.PI) / 4) * r);
        }
      }
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}

/** How much a transition has moved, eased for its kind. */
export const transitionEase = (type: string, p: number) => (type === "fade" ? smoothstep(0, 1, p) : type === "whip-pan" ? ease("ease-in-out", p) : ease("brand", p));
