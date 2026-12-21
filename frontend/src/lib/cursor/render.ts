/**
 * Draws one cursor frame onto a 2D canvas over the recorded video. The same function serves
 * the studio preview and the video export, so both show the same pixels. Coordinates in the
 * frame are recorded pixels; `scale` maps them to canvas pixels.
 */
import type { CursorFrame } from "./frame";
import type { CursorEffects } from "./types";

export interface DrawOptions {
  /** Canvas px per recorded px. */
  scale: number;
  /** The recorded frame, for the magnify lens. Without it the lens shows a plain ring. */
  source?: CanvasImageSource | null;
  /** Size of the source in its own pixels (defaults to the recorded size). */
  sourceSize?: { width: number; height: number };
  recorded: { width: number; height: number };
  fontFamily?: string;
  /** The recording's device pixel ratio (`CursorTrack.scale`), so the cursor keeps its on-screen size. */
  pixelRatio?: number;
}

const CALLOUT_BG = "rgba(26, 20, 12, 0.86)";
const CALLOUT_INK = "#fffaf3";

function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, alpha))})`;
}

function drawHighlight(ctx: CanvasRenderingContext2D, f: CursorFrame, o: DrawOptions) {
  const { kind, radius, opacity, magnify, color } = f.highlight;
  if (kind === "off" || f.opacity === 0) return;
  const x = f.x * o.scale;
  const y = f.y * o.scale;
  const r = radius * o.scale;
  const w = o.recorded.width * o.scale;
  const h = o.recorded.height * o.scale;
  ctx.save();
  ctx.globalAlpha = f.opacity;
  if (kind === "halo") {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, withAlpha(color, opacity));
    g.addColorStop(0.7, withAlpha(color, opacity * 0.8));
    g.addColorStop(1, withAlpha(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "spotlight") {
    ctx.fillStyle = `rgba(0, 0, 0, ${opacity})`;
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, Math.PI * 2, true);
    ctx.closePath();
    ctx.fill("evenodd");
  } else if (kind === "magnify") {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.closePath();
    if (o.source) {
      ctx.save();
      ctx.clip();
      const src = o.sourceSize ?? o.recorded;
      const sx = src.width / o.recorded.width;
      const sy = src.height / o.recorded.height;
      const half = radius / magnify;
      ctx.drawImage(o.source, (f.x - half) * sx, (f.y - half) * sy, half * 2 * sx, half * 2 * sy, x - r, y - r, r * 2, r * 2);
      ctx.restore();
    }
    ctx.lineWidth = Math.max(2, 3 * o.scale);
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  ctx.restore();
}

function drawClicks(ctx: CanvasRenderingContext2D, f: CursorFrame, effects: CursorEffects, o: DrawOptions) {
  const { kind, color, radiusPx } = effects.clicks;
  if (kind === "off") return;
  for (const c of f.clicks) {
    const x = c.x * o.scale;
    const y = c.y * o.scale;
    const ease = 1 - Math.pow(1 - c.progress, 3);
    const alpha = 1 - c.progress;
    ctx.save();
    ctx.strokeStyle = withAlpha(color, alpha);
    ctx.fillStyle = withAlpha(color, alpha * 0.45);
    ctx.lineWidth = Math.max(1.5, 3 * o.scale);
    // A right click draws a dashed ring so it reads differently from a left click.
    if (c.button !== "left") ctx.setLineDash([6 * o.scale, 4 * o.scale]);
    if (kind === "dot") {
      ctx.beginPath();
      ctx.arc(x, y, radiusPx * 0.35 * o.scale * (1 + ease * 0.3), 0, Math.PI * 2);
      ctx.fill();
    } else {
      const rings = kind === "ripple" ? [0, 0.18, 0.36] : c.double ? [0, 0.22] : [0];
      for (const delay of rings) {
        const p = (c.progress - delay) / (1 - delay);
        if (p <= 0) continue;
        const e = 1 - Math.pow(1 - p, 3);
        ctx.strokeStyle = withAlpha(color, 1 - p);
        ctx.beginPath();
        ctx.arc(x, y, radiusPx * o.scale * (0.25 + 0.75 * e), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

/** Arrow and hand outlines, 24 px tall at scale 1, tip at (0, 0). */
const ARROW = "M0 0 L0 17 L4.5 13 L7.6 20 L10.4 18.8 L7.4 12 L13 12 Z";
const POINTER =
  "M5 0 C6.3 0 7 0.9 7 2 L7 8.5 L8 8.3 C9 8.2 9.7 8.7 9.9 9.4 C10.9 9.1 11.8 9.5 12.1 10.3 C13.2 10 14 10.6 14.2 11.5 L14.5 16 C14.6 19.5 12.5 22 9.2 22 L7.6 22 C5.8 22 4.6 21.2 3.7 19.8 L0.6 14.8 C0.1 14 0.4 13 1.2 12.6 C2 12.2 2.9 12.5 3.4 13.2 L3 13 L3 2 C3 0.9 3.7 0 5 0 Z";

function drawCursor(ctx: CanvasRenderingContext2D, f: CursorFrame, o: DrawOptions) {
  if (f.look === "hidden" || f.opacity <= 0) return;
  const x = f.x * o.scale;
  const y = f.y * o.scale;
  const s = f.scale * o.scale * (o.pixelRatio ?? 1);
  ctx.save();
  ctx.globalAlpha = f.opacity;
  ctx.translate(x, y);
  if (f.look === "dot") {
    ctx.fillStyle = "rgba(255, 250, 243, 0.95)";
    ctx.strokeStyle = "rgba(26, 20, 12, 0.9)";
    ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.arc(0, 0, 7 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    const path = new Path2D(f.look === "pointer" ? POINTER : ARROW);
    ctx.scale(s * 1.2, s * 1.2);
    if (f.look === "pointer") ctx.translate(-5, 0);
    ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    ctx.fillStyle = "#ffffff";
    ctx.fill(path);
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 1.2;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111111";
    ctx.stroke(path);
  }
  ctx.restore();
}

function drawCallout(ctx: CanvasRenderingContext2D, f: CursorFrame, effects: CursorEffects, o: DrawOptions) {
  if (!f.callout || !effects.keystrokes.enabled) return;
  const { position, fontSizePx } = effects.keystrokes;
  const size = fontSizePx * o.scale;
  const w = o.recorded.width * o.scale;
  const h = o.recorded.height * o.scale;
  const margin = Math.max(8, 32 * o.scale);
  const family = o.fontFamily ?? "system-ui, sans-serif";
  ctx.save();
  ctx.font = `600 ${size}px ${family}`;
  ctx.direction = f.callout.rtl ? "rtl" : "ltr";
  ctx.textBaseline = "middle";
  const text = f.callout.label;
  const maxW = w - margin * 2;
  const textW = Math.min(ctx.measureText(text).width, maxW - size);
  const boxW = textW + size * 1.2;
  const boxH = size * 1.8;
  let bx: number;
  let by: number;
  if (position === "near-cursor") {
    bx = Math.min(Math.max(f.x * o.scale + size, margin), w - margin - boxW);
    by = Math.min(Math.max(f.y * o.scale + size * 1.4, margin), h - margin - boxH);
  } else {
    by = position === "top-center" ? margin : h - margin - boxH;
    bx = position === "bottom-left" ? margin : position === "bottom-right" ? w - margin - boxW : (w - boxW) / 2;
  }
  ctx.globalAlpha = f.callout.opacity;
  ctx.fillStyle = CALLOUT_BG;
  ctx.beginPath();
  const r = size * 0.4;
  if (typeof ctx.roundRect === "function") ctx.roundRect(bx, by, boxW, boxH, r);
  else ctx.rect(bx, by, boxW, boxH);
  ctx.fill();
  ctx.fillStyle = CALLOUT_INK;
  ctx.textAlign = "center";
  ctx.fillText(text, bx + boxW / 2, by + boxH / 2, maxW - size);
  ctx.restore();
}

/** Draw the whole overlay for one frame. The canvas is not cleared first. */
export function drawCursorFrame(ctx: CanvasRenderingContext2D, f: CursorFrame, effects: CursorEffects, o: DrawOptions): void {
  drawHighlight(ctx, f, o);
  drawClicks(ctx, f, effects, o);
  drawCursor(ctx, f, o);
  drawCallout(ctx, f, effects, o);
}
