/**
 * The five places a picture story can stand in: plain paper, a chalkboard, a lab, an old room and
 * a stage. Drawn from flat shapes for any frame, in pale colours so the figure and the props stay
 * the thing looked at. Places are pure functions of their box, like the props.
 */
import type { Ctx } from "@/lib/cinema/canvas";
import type { StoryBox as Box, StoryPlaceId } from "./types";

export const PLACES: Record<StoryPlaceId, { label: string; labelAr: string; note: string; words: readonly string[] }> = {
  paper: { label: "Plain paper", labelAr: "ورق سادة", note: "Cream paper with a faint squared grid", words: ["ورقة", "كتاب"] },
  board: { label: "Chalkboard", labelAr: "سبورة", note: "A green board with a chalk chart", words: ["درس", "شرح", "السبورة"] },
  lab: { label: "Lab", labelAr: "معمل", note: "A bright lab with a bench and flasks", words: ["تجربة", "معمل", "مختبر"] },
  "old-room": { label: "Old room", labelAr: "أوضة قديمة", note: "An old room with arched windows", words: ["قديم", "زمان", "تاريخ"] },
  stage: { label: "Stage", labelAr: "مسرح", note: "A dark stage under a spotlight, with a crowd", words: ["جمهور", "عرض", "مسرح"] },
};

export function drawStoryPlace(ctx: Ctx, id: StoryPlaceId, b: Box): void {
  const P = (x: number, y: number): [number, number] => [b.x + b.w * x, b.y + b.h * y];
  const fillRect = (x0: number, y0: number, x1: number, y1: number, fill: string) => {
    const [x, y] = P(x0, y0);
    const [x2, y2] = P(x1, y1);
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, x2 - x, y2 - y);
  };
  const line = (a: [number, number], c: [number, number], color: string, lw: number) => {
    ctx.beginPath();
    ctx.moveTo(...P(a[0], a[1]));
    ctx.lineTo(...P(c[0], c[1]));
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.stroke();
  };
  const grid = (n: number, color: string) => {
    for (let i = 1; i < n; i++) {
      line([0, i / n], [1, i / n], color, Math.max(1, b.h / 400));
      line([i / n, 0], [i / n, 1], color, Math.max(1, b.h / 400));
    }
  };
  ctx.save();
  ctx.beginPath();
  ctx.rect(b.x, b.y, b.w, b.h);
  ctx.clip();
  switch (id) {
    case "paper":
      fillRect(0, 0, 1, 1, "#f6f1e4");
      grid(12, "rgba(60, 50, 30, 0.07)");
      break;
    case "board": {
      fillRect(0, 0, 1, 1, "#8b6a43");
      fillRect(0.025, 0.04, 0.975, 0.96, "#2e4a3e");
      grid(10, "rgba(255, 255, 255, 0.05)");
      line([0.12, 0.2], [0.12, 0.8], "rgba(255, 255, 255, 0.35)", b.h * 0.01);
      line([0.12, 0.8], [0.9, 0.8], "rgba(255, 255, 255, 0.35)", b.h * 0.01);
      ctx.beginPath();
      ctx.moveTo(...P(0.14, 0.72));
      ctx.bezierCurveTo(...P(0.35, 0.72), ...P(0.45, 0.3), ...P(0.88, 0.3));
      ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
      ctx.lineWidth = b.h * 0.012;
      ctx.lineCap = "round";
      ctx.stroke();
      break;
    }
    case "lab": {
      fillRect(0, 0, 1, 1, "#e3e9e6");
      fillRect(0.06, 0.1, 0.32, 0.45, "#f7fbfa");
      fillRect(0.68, 0.72, 1, 1, "#9fb0ab");
      fillRect(0, 0.68, 1, 0.72, "#b7c1bd");
      for (const x of [0.25, 0.5, 0.75]) line([x, 0.72], [x, 1], "rgba(60, 80, 75, 0.35)", Math.max(1, b.h / 300));
      for (const x of [0.55, 0.66, 0.78]) {
        fillRect(x - 0.008, 0.5, x + 0.008, 0.6, "rgba(255, 255, 255, 0.7)");
        const [cx, cy] = P(x, 0.62);
        ctx.beginPath();
        ctx.arc(cx, cy, b.h * 0.05, 0, Math.PI * 2);
        ctx.fillStyle = "#7fb3a0";
        ctx.fill();
      }
      break;
    }
    case "old-room": {
      fillRect(0, 0, 1, 1, "#e2c49a");
      for (const x of [0.08, 0.38, 0.68]) {
        const w = 0.24;
        const arch = (x0: number, w0: number, fill: string) => {
          ctx.beginPath();
          ctx.moveTo(...P(x0, 0.78));
          ctx.lineTo(...P(x0, 0.35));
          ctx.quadraticCurveTo(...P(x0 + w0 / 2, 0.02), ...P(x0 + w0, 0.35));
          ctx.lineTo(...P(x0 + w0, 0.78));
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();
        };
        arch(x, w, "#b98d5b");
        arch(x + 0.04, w - 0.08, "#f3e2c0");
      }
      fillRect(0, 0.78, 1, 1, "#b99566");
      const [gx, gy] = P(0.85, 0.3);
      const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, b.w * 0.3);
      glow.addColorStop(0, "rgba(255, 230, 170, 0.35)");
      glow.addColorStop(1, "rgba(255, 230, 170, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      break;
    }
    case "stage": {
      fillRect(0, 0, 1, 1, "#1c1a17");
      const [sx, sy] = P(0.5, 0);
      const [ex, ey] = P(0.5, 1);
      const beam = ctx.createLinearGradient(sx, sy, ex, ey);
      beam.addColorStop(0, "rgba(255, 236, 190, 0.3)");
      beam.addColorStop(1, "rgba(255, 236, 190, 0)");
      ctx.beginPath();
      ctx.moveTo(...P(0.5, 0));
      ctx.lineTo(...P(0.3, 1));
      ctx.lineTo(...P(0.7, 1));
      ctx.closePath();
      ctx.fillStyle = beam;
      ctx.fill();
      fillRect(0.3, 0.72, 0.7, 0.82, "#4a3e32");
      fillRect(0, 0.82, 1, 1, "#2a2622");
      for (let i = 0; i < 14; i++) {
        const x = 0.04 + i * 0.07;
        const [cx, cy] = P(x, 0.9);
        ctx.beginPath();
        ctx.arc(cx, cy, b.h * 0.035, 0, Math.PI * 2);
        ctx.fillStyle = "#0f0e0c";
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(cx, cy + b.h * 0.07, b.h * 0.05, b.h * 0.05, 0, Math.PI, Math.PI * 2);
        ctx.fillStyle = "#0f0e0c";
        ctx.fill();
      }
      break;
    }
  }
  ctx.restore();
}
