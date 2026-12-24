/** Small canvas tools the compositor shares: spare canvases, blur, colours and text that wraps. */
import type { CinemaColor } from "@/types/cinema";
import { MARKER_HEX } from "@/lib/annotations/annotations";
import { BRAND_TOKENS } from "@/lib/bundle/compile";

export type Ctx = CanvasRenderingContext2D;
export type Tokens = Record<keyof (typeof BRAND_TOKENS)["light"], string>;

const spare = new Map<string, Ctx>();

/** A cleared canvas kept for reuse. A frame is drawn in one go, so two frames never share one. */
export function scratch(name: string, width: number, height: number): Ctx {
  let ctx = spare.get(name);
  if (!ctx) {
    const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(width, height) : document.createElement("canvas");
    ctx = canvas.getContext("2d") as Ctx | null ?? undefined;
    if (!ctx) throw new Error("This browser cannot draw to a canvas.");
    spare.set(name, ctx);
  }
  if (ctx.canvas.width !== width || ctx.canvas.height !== height) {
    ctx.canvas.width = width;
    ctx.canvas.height = height;
  } else {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  if (hasFilter(ctx)) ctx.filter = "none";
  return ctx;
}

/** Safari has no canvas filters; the picture then goes without them and blurs another way. */
export const hasFilter = (ctx: Ctx) => typeof ctx.filter === "string";

/** Draws `from` over `to`, blurred by `radius` px. */
export function drawBlurred(to: Ctx, from: CanvasImageSource, width: number, height: number, radius: number) {
  if (radius < 0.3) return void to.drawImage(from, 0, 0, width, height);
  // A wide blur looks the same from a smaller picture and is much faster.
  const k = Math.min(1, Math.max(0.1, 4 / radius));
  const w = Math.max(1, Math.round(width * k));
  const h = Math.max(1, Math.round(height * k));
  const small = scratch("blur", w, h);
  if (hasFilter(small)) {
    // The copy under it keeps the edges of the frame from fading out.
    small.drawImage(from, 0, 0, w, h);
    small.filter = `blur(${(radius * k).toFixed(2)}px)`;
    small.drawImage(from, 0, 0, w, h);
    small.filter = "none";
    to.drawImage(small.canvas, 0, 0, w, h, 0, 0, width, height);
    return;
  }
  const f = Math.max(1, radius * k * 0.8);
  const tiny = scratch("blur-tiny", Math.max(1, Math.round(w / f)), Math.max(1, Math.round(h / f)));
  tiny.imageSmoothingQuality = "high";
  tiny.drawImage(from, 0, 0, tiny.canvas.width, tiny.canvas.height);
  to.drawImage(tiny.canvas, 0, 0, tiny.canvas.width, tiny.canvas.height, 0, 0, width, height);
}

export function cinemaColor(c: CinemaColor | string | undefined, tok: Tokens): string {
  if (c === "marker") return MARKER_HEX;
  if (c === "white") return "#f8f8f4";
  if (c === "black") return "#0e0f0c";
  if (!c || c === "none") return "rgba(0,0,0,0)";
  return tok[c as keyof Tokens] ?? tok.ink;
}

/** `#rrggbb` with an opacity. */
export function withAlpha(hex: string, a: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${Math.round(a * 1000) / 1000})`;
}

/** Text in lines no wider than `maxWidth`, keeping its own line breaks. */
export function wrapText(ctx: Ctx, text: string, maxWidth: number): string[] {
  return text.split("\n").flatMap((para) => {
    const lines: string[] = [];
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > maxWidth) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    return [...lines, line];
  });
}

export const isRtl = (text: string) => /[\u0590-\u08FF]/.test(text);
