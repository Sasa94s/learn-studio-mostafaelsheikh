/**
 * Stand-ins for the drawings of a picture story, until the piece that owns them is in: key-phrase
 * looks (D). Figures, props, places and number beats are the real ones. They are plain on
 * purpose, and they keep the contract of types/story.ts: every drawing is a pure function of the
 * time, stays inside its box, and uses only the studio's own warm colors. The ids here are the ones
 * the real pieces are asked to keep. A piece replaces its stand-in with one line in parts.ts.
 */
import type { PhraseParams, StoryDraw, StoryPhrases } from "@/types/story";

type Ctx = CanvasRenderingContext2D;

const INK = "#1f201c";
const WHITE = "#fbfaf5";
const RED = "#c23a22";
const GREEN = "#2f7a4d";
const GOLD = "#d9a520";
const SAND = "#d9c29a";

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const easeInOut = (x: number) => {
  const p = clamp01(x);
  return p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
};
/** Goes a little past 1 and comes back, for things that pop in. */
const backOut = (x: number) => {
  const p = clamp01(x) - 1;
  return 1 + 2.70158 * p ** 3 + 1.70158 * p ** 2;
};
const rad = (deg: number) => (deg * Math.PI) / 180;
const isRtl = (text: string) => /[\u0590-\u08FF]/.test(text);

// ------------------------------------------------------------------ key phrases

function fitText(ctx: Ctx, text: string, font: string, weight: number, maxW: number, maxH: number): number {
  let px = maxH;
  ctx.font = `${weight} ${px.toFixed(1)}px ${font}`;
  const w = ctx.measureText(text).width || 1;
  if (w > maxW) px *= maxW / w;
  ctx.font = `${weight} ${px.toFixed(1)}px ${font}`;
  return px;
}

const drawPhrase: StoryDraw<PhraseParams> = (ctx, t, params, b) => {
  if (t < 0 || !params.text.trim()) return;
  const look = STAND_IN_PHRASES.looks.find((l) => l.id === params.look) ?? STAND_IN_PHRASES.looks[0];
  const p = clamp01(t / look.ms);
  const rtl = isRtl(params.text);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = rtl ? "rtl" : "ltr";
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const px = fitText(ctx, params.text, params.font, 800, b.w * 0.8, b.h * 0.52);
  const w = ctx.measureText(params.text).width;
  const pad = px * 0.45;
  const plate = (color: string | null, stroke: string | null) => {
    ctx.beginPath();
    ctx.rect(cx - w / 2 - pad, cy - px * 0.8, w + pad * 2, px * 1.6);
    if (color) {
      ctx.fillStyle = color;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = px * 0.11;
      ctx.stroke();
    }
  };
  switch (look.id) {
    case "stamp": {
      const k = lerp(1.7, 1, easeOut(p));
      ctx.globalAlpha *= easeOut(p * 2);
      ctx.translate(cx, cy);
      ctx.rotate(rad(-6));
      ctx.scale(k * 0.92, k * 0.92);
      ctx.translate(-cx, -cy);
      plate(null, RED);
      ctx.fillStyle = RED;
      ctx.fillText(params.text, cx, cy);
      break;
    }
    case "ribbon":
      ctx.beginPath();
      // The band comes in from the right.
      ctx.rect(b.x + b.w * (1 - easeInOut(p)), b.y, b.w * easeInOut(p), b.h);
      ctx.clip();
      plate(RED, null);
      ctx.fillStyle = WHITE;
      ctx.fillText(params.text, cx, cy);
      break;
    case "tag": {
      ctx.globalAlpha *= easeOut(p * 1.5);
      ctx.translate(0, (1 - easeOut(p)) * b.h * 0.18);
      plate(INK, null);
      ctx.beginPath();
      ctx.moveTo(cx - px * 0.3, cy + px * 0.78);
      ctx.lineTo(cx, cy + px * 1.12);
      ctx.lineTo(cx + px * 0.3, cy + px * 0.78);
      ctx.closePath();
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.fillStyle = WHITE;
      ctx.fillText(params.text, cx, cy - px * 0.02);
      break;
    }
    case "note": {
      // Written by hand, from where the writing starts.
      const shown = (w + pad * 2) * easeInOut(p);
      ctx.beginPath();
      ctx.rect(rtl ? cx + w / 2 + pad - shown : cx - w / 2 - pad, b.y, shown, b.h);
      ctx.clip();
      ctx.translate(cx, cy);
      ctx.rotate(rad(-2));
      ctx.translate(-cx, -cy);
      ctx.fillStyle = GREEN;
      ctx.fillText(params.text, cx, cy);
      ctx.strokeStyle = GREEN;
      ctx.lineWidth = px * 0.07;
      ctx.beginPath();
      ctx.moveTo(cx - w / 2, cy + px * 0.72);
      ctx.lineTo(cx + w / 2, cy + px * 0.66);
      ctx.stroke();
      break;
    }
    default: {
      // Two colors: the words pop in one after the other, and one of them takes the second color.
      const words = params.text.trim().split(/\s+/);
      const space = ctx.measureText(" ").width;
      const widths = words.map((x) => ctx.measureText(x).width);
      const total = widths.reduce((a, c) => a + c, 0) + space * (words.length - 1);
      let at = rtl ? cx + total / 2 : cx - total / 2;
      const accent = params.accent ?? words.length - 1;
      words.forEach((word, i) => {
        const wp = clamp01((t - (i * look.ms) / (words.length + 1)) / (look.ms / 2));
        const x = rtl ? at - widths[i] / 2 : at + widths[i] / 2;
        at += (rtl ? -1 : 1) * (widths[i] + space);
        if (wp <= 0) return;
        ctx.save();
        ctx.globalAlpha *= easeOut(wp);
        ctx.translate(x, cy);
        ctx.scale(backOut(wp), backOut(wp));
        ctx.lineWidth = px * 0.16;
        ctx.lineJoin = "round";
        ctx.strokeStyle = params.ground === "dark" ? INK : WHITE;
        ctx.strokeText(word, 0, 0);
        ctx.fillStyle = i === accent ? RED : params.ground === "dark" ? WHITE : INK;
        ctx.fillText(word, 0, 0);
        ctx.restore();
      });
    }
  }
  ctx.restore();
};

export const STAND_IN_PHRASES: StoryPhrases = {
  looks: [
    { id: "stamp", label: "Tilted red stamp", ms: 350, words: ["قلب", "غير", "مفاجأة", "أثبت", "surprising", "proved", "changed"] },
    { id: "ribbon", label: "Red ribbon", ms: 450, words: ["فشل", "فشلت", "خطأ", "غلط", "ممنوع", "خطر", "failed", "wrong", "never", "danger"] },
    { id: "tag", label: "Dark tag with an arrow", ms: 350, words: ["المجموعة", "مجموعة", "النوع", "اسمه", "group", "called", "type"] },
    { id: "note", label: "Green handwritten note", ms: 550, words: ["مسموح", "ينفع", "نجح", "الحل", "allowed", "works", "solution"] },
    { id: "two-tone", label: "Two colors", ms: 500 },
  ],
  draw: drawPhrase,
};
