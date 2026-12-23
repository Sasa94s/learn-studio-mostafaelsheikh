/** One scene giving way to the next, from two finished pictures. */
import type { RenderGraph } from "@/types/cinema";
import type { Motion } from "@/lib/export/painters";
import { scratch, type Ctx } from "./canvas";
import { transitionEase } from "./drawEffects";
import { clamp } from "./interpolate";
import { randomAt } from "./random";

type Transition = NonNullable<RenderGraph["transition"]>;

export function drawTransition(ctx: Ctx, from: CanvasImageSource, to: CanvasImageSource, tr: Transition): void {
  const { width: W, height: H } = ctx.canvas;
  const e = transitionEase(tr.type, tr.progress);
  const put = (img: CanvasImageSource, x: number, y: number, alpha = 1, zoom = 1) => {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.translate(W / 2 + x, H / 2 + y);
    ctx.scale(zoom, zoom);
    ctx.drawImage(img, -W / 2, -H / 2, W, H);
    ctx.restore();
  };
  switch (tr.type) {
    case "slide-left":
      put(from, -e * W, 0);
      return put(to, (1 - e) * W, 0);
    case "slide-right":
      put(from, e * W, 0);
      return put(to, (e - 1) * W, 0);
    case "slide-up":
      put(from, 0, -e * H);
      return put(to, 0, (1 - e) * H);
    case "wipe":
      put(from, 0, 0);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, e * W, H);
      ctx.clip();
      put(to, 0, 0);
      ctx.restore();
      return;
    case "zoom":
      put(from, 0, 0, 1, 1 + 0.5 * e);
      return put(to, 0, 0, clamp(e * 1.4, 0, 1), 1.18 - 0.18 * e);
    case "whip-pan": {
      // Both pictures fly past. A picture squeezed sideways and stretched back is smeared the way a
      // fast camera smears it, and keeps its brightness.
      const speed = Math.sin(Math.PI * tr.progress) ** 2;
      const w = Math.max(24, Math.round(W / (1 + speed * 16)));
      const strip = scratch("whip", w, H);
      strip.imageSmoothingQuality = "high";
      strip.drawImage(from, -e * w, 0, w, H);
      strip.drawImage(to, (1 - e) * w, 0, w, H);
      // A few copies a fraction of a stripe apart hide the stripes.
      for (let i = 0; i < 6; i++) put(strip.canvas, ((i - 2.5) / 6) * (W / w) * 2, 0, 1 / (i + 1), 1 + (2 * speed) / 16);
      return;
    }
    case "glitch": {
      const step = Math.floor(tr.progress * 12);
      const r = (k: number) => randomAt(tr.seed, step * 64 + k);
      const force = Math.sin(Math.PI * tr.progress);
      const flips = tr.progress > 0.25 && tr.progress < 0.75;
      const main = tr.progress < 0.5 ? from : to;
      put(main, 0, 0);
      let y = 0;
      for (let k = 0; y < H; k += 3) {
        const h = Math.max(4, (0.02 + r(k) * 0.12) * H);
        const img = flips && r(k + 1) < 0.35 ? (main === from ? to : from) : main;
        const dx = r(k + 1) > 0.4 ? (r(k + 2) - 0.5) * 0.16 * W * force : 0;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, y, W, h);
        ctx.clip();
        put(img, dx, 0);
        // The ghost of a lost signal, beside the slice.
        ctx.globalCompositeOperation = "screen";
        put(img, dx + 0.012 * W * force, 0, 0.35 * force);
        ctx.restore();
        y += h;
      }
      return;
    }
    case "fade":
      put(from, 0, 0);
      return put(to, 0, 0, e);
    default:
      return put(to, 0, 0);
  }
}

/** How a layer that alone changes moves in (`out` false) or away, while the rest of the stage carries over. */
export function layerTransition(tr: Transition, W: number, H: number, out: boolean): Motion {
  const e = transitionEase(tr.type, tr.progress);
  const k = out ? e : 1 - e;
  const side = out ? -1 : 1;
  const still = { dx: 0, dy: 0, scale: 1, alpha: 1 - k };
  switch (tr.type) {
    case "slide-left":
    case "whip-pan":
      return { ...still, dx: side * k * W * 0.5 };
    case "slide-right":
      return { ...still, dx: -side * k * W * 0.5 };
    case "slide-up":
      return { ...still, dy: side * k * H * 0.4 };
    case "zoom":
      return { ...still, scale: out ? 1 + 0.4 * k : 1 - 0.3 * k };
    case "glitch":
      return { ...still, alpha: out ? Number(tr.progress < 0.5) : Number(tr.progress >= 0.5), dx: (randomAt(tr.seed, Math.floor(tr.progress * 12)) - 0.5) * 0.06 * W * Math.sin(Math.PI * tr.progress) };
    default:
      return still;
  }
}
