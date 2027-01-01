/**
 * The drawn props of picture stories. Each is a few flat shapes, drawn in its own units: -50 to
 * 50 across and down from its centre, with y growing downwards as on the canvas. Any of them can
 * get a face, which makes it a character. The colours are our own, not the brand's tokens, so a
 * prop stays as quiet as the rest of the picture.
 */
import type { Ctx } from "@/lib/cinema/canvas";
import { shade } from "@/lib/skits/figure";
import type { MotionState, StoryMotionId } from "./motions";
import type { StoryPropId } from "./types";

export const LOOK = {
  ink: "#2a2823",
  paper: "#fbf8ef",
  warm: "#dca65a",
  red: "#b8604a",
  green: "#7c946a",
  pale: "#e7e1d0",
  pink: "#e2a0a0",
} as const;

export interface PropDef {
  label: string;
  labelAr: string;
  note: string;
  /** The motions that suit this prop. Any other motion on it is replaced by "appear". */
  motions: readonly StoryMotionId[];
  /** Words of a sentence that make the rules pick this prop (Arabic, without diacritics). */
  words: readonly string[];
  /** Where a face goes, in the prop's units, and how big it is. */
  face: { x: number; y: number; size: number };
  draw: (ctx: Ctx, m: MotionState) => void;
}

// ------------------------------------------------------------------ shapes

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

function box(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string, lw = 2.4) {
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

function disc(ctx: Ctx, x: number, y: number, r: number, fill: string, stroke?: string, lw = 2.4) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.01, r), 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

function stroke(ctx: Ctx, pts: [number, number][], color: string, lw: number, curve = false) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (curve && pts.length === 3) ctx.quadraticCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1]);
  else for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
}

/** A pointer from the centre, `angle` radians clockwise from twelve o'clock. */
function hand(ctx: Ctx, cx: number, cy: number, len: number, angle: number, color: string, lw: number) {
  stroke(ctx, [[cx, cy], [cx + Math.sin(angle) * len, cy - Math.cos(angle) * len]], color, lw);
}

/** A slice of a disc, from twelve o'clock, `amount` of a whole turn. */
function sector(ctx: Ctx, cx: number, cy: number, r: number, amount: number, fill: string) {
  if (amount <= 0) return;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, amount));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Twelve ticks on a dial of radius `r`. */
function ticks(ctx: Ctx, r: number, lw: number) {
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    stroke(ctx, [[Math.sin(a) * (r - 6), -Math.cos(a) * (r - 6)], [Math.sin(a) * r, -Math.cos(a) * r]], LOOK.ink, lw);
  }
}

/** A face on a prop: two eyes, and a mouth that is a smile, flat or a worry. */
export function drawFace(ctx: Ctx, expr: "calm" | "worried" | "happy", f: { x: number; y: number; size: number }) {
  const { x, y } = f;
  const s = f.size;
  disc(ctx, x - 9 * s, y - 4 * s, 3.2 * s, LOOK.ink);
  disc(ctx, x + 9 * s, y - 4 * s, 3.2 * s, LOOK.ink);
  if (expr === "worried") {
    stroke(ctx, [[x - 15 * s, y - 9 * s], [x - 5 * s, y - 12 * s]], LOOK.ink, 1.8 * s);
    stroke(ctx, [[x + 5 * s, y - 12 * s], [x + 15 * s, y - 9 * s]], LOOK.ink, 1.8 * s);
    stroke(ctx, [[x - 7 * s, y + 10 * s], [x, y + 2 * s], [x + 7 * s, y + 10 * s]], LOOK.ink, 2 * s, true);
  } else if (expr === "happy") {
    stroke(ctx, [[x - 8 * s, y + 4 * s], [x, y + 16 * s], [x + 8 * s, y + 4 * s]], LOOK.ink, 2 * s, true);
  } else {
    stroke(ctx, [[x - 6 * s, y + 6 * s], [x + 6 * s, y + 6 * s]], LOOK.ink, 2 * s);
  }
}

// ------------------------------------------------------------------ the props

export const PROPS: Record<StoryPropId, PropDef> = {
  clock: {
    label: "Clock", labelAr: "ساعة", note: "A clock face at ten past ten",
    words: ["ساعة","وقت","موعد"],
    motions: ["appear", "fill", "turn", "burst", "fly-away", "draw"],
    face: { x: 0, y: 12, size: 1 },
    draw(ctx) {
      disc(ctx, 0, 0, 40, LOOK.paper, LOOK.ink, 3);
      ticks(ctx, 34, 2.4);
      hand(ctx, 0, 0, 22, -Math.PI / 3, LOOK.ink, 3.6);
      hand(ctx, 0, 0, 30, Math.PI / 3, LOOK.ink, 2.6);
      disc(ctx, 0, 0, 2.6, LOOK.red);
    },
  },
  stopwatch: {
    label: "Stopwatch", labelAr: "ستوب ووتش", note: "A stopwatch whose sector fills as time runs",
    words: ["دقيقة","دقايق","ثواني","ثانية","الشرط"],
    motions: ["appear", "fill", "turn", "burst", "fly-away", "draw"],
    face: { x: 0, y: 16, size: 0.9 },
    draw(ctx, m) {
      box(ctx, -7, -48, 14, 9, 2, LOOK.ink);
      box(ctx, 14, -38, 8, 8, 2, LOOK.ink);
      disc(ctx, 0, 6, 36, LOOK.paper, LOOK.ink, 3.2);
      sector(ctx, 0, 6, 32, m.fill, shade(LOOK.red, 0.35));
      ticks(ctx, 30, 2);
      hand(ctx, 0, 6, 27, m.fill * Math.PI * 2, LOOK.ink, 2.6);
      disc(ctx, 0, 6, 2.6, LOOK.ink);
    },
  },
  calendar: {
    label: "Calendar", labelAr: "تقويم", note: "A month on a calendar with a red header",
    words: ["تقويم","ميعاد","يوم","أيام"],
    motions: ["appear", "unroll", "turn", "burst", "fly-away", "draw"],
    face: { x: 0, y: 14, size: 0.8 },
    draw(ctx) {
      box(ctx, -36, -38, 72, 76, 5, LOOK.paper, LOOK.ink, 2.6);
      box(ctx, -36, -38, 72, 16, 5, LOOK.red);
      box(ctx, -22, -46, 4, 13, 2, LOOK.ink);
      box(ctx, 18, -46, 4, 13, 2, LOOK.ink);
      for (let r = 0; r < 4; r++)
        for (let c = 0; c < 5; c++) box(ctx, -28 + c * 12, -14 + r * 12, 8, 8, 1.5, (r + c) % 4 === 0 ? shade(LOOK.green, 0.2) : LOOK.pale);
    },
  },
  scroll: {
    label: "Scroll", labelAr: "ورقة ملفوفة", note: "A paper scroll with a roll at each end",
    words: ["ورقة","كتاب","نص","مقال"],
    motions: ["appear", "unroll", "turn", "burst", "fly-away", "draw"],
    face: { x: 0, y: 0, size: 1.1 },
    draw(ctx) {
      box(ctx, -34, -30, 68, 60, 2, LOOK.paper);
      box(ctx, -38, -34, 8, 68, 4, shade(LOOK.warm, -0.05), LOOK.ink, 1.8);
      box(ctx, 30, -34, 8, 68, 4, shade(LOOK.warm, -0.05), LOOK.ink, 1.8);
      stroke(ctx, [[-24, -12], [24, -12]], shade(LOOK.ink, 0.5), 1.4);
      stroke(ctx, [[-24, 2], [14, 2]], shade(LOOK.ink, 0.5), 1.4);
    },
  },
  cloud: {
    label: "Cloud", labelAr: "سحابة", note: "A grey-white cloud that can burst into puffs",
    words: ["قلق","توتر","سحابة"],
    motions: ["appear", "burst", "fly-away", "turn"],
    face: { x: 0, y: 4, size: 1.2 },
    draw(ctx, m) {
      const puffs: [number, number, number][] = [[-18, 4, 16], [2, -4, 22], [22, 6, 16], [-2, 14, 18], [14, 16, 14]];
      const place = (x: number, y: number, r: number): [number, number, number] => {
        const k = m.burst;
        return [x * (1 + 0.7 * k), y * (1 + 0.7 * k), r * (1 - 0.25 * k)];
      };
      const all = puffs.map(([x, y, r]) => place(x, y, r));
      for (const [x, y, r] of all) disc(ctx, x, y, r + 2.4, LOOK.ink);
      for (const [x, y, r] of all) disc(ctx, x, y, r, LOOK.paper);
    },
  },
  scales: {
    label: "Scales", labelAr: "ميزان", note: "Scales of justice, the beam level",
    words: ["ميزان","عدل","الحق"],
    motions: ["appear", "turn", "fly-away", "draw"],
    face: { x: 0, y: 18, size: 0.7 },
    draw(ctx) {
      box(ctx, -3, -30, 6, 66, 2, LOOK.ink);
      box(ctx, -20, 34, 40, 8, 3, LOOK.ink);
      disc(ctx, 0, -32, 5, LOOK.ink);
      stroke(ctx, [[-34, -26], [34, -26]], LOOK.ink, 3.2);
      for (const x of [-34, 34]) {
        stroke(ctx, [[x, -26], [x - 8, -4]], LOOK.ink, 1.4);
        stroke(ctx, [[x, -26], [x + 8, -4]], LOOK.ink, 1.4);
        ctx.beginPath();
        ctx.arc(x, -4, 9, 0, Math.PI);
        ctx.closePath();
        ctx.fillStyle = LOOK.warm;
        ctx.fill();
        ctx.strokeStyle = LOOK.ink;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    },
  },
  boxes: {
    label: "Boxes", labelAr: "صناديق", note: "Three boxes in a stack, rising from their base",
    words: ["صناديق","أفكار","مواعيد","خيارات"],
    motions: ["appear", "grow", "turn", "burst", "fly-away", "draw"],
    face: { x: 0, y: 12, size: 0.9 },
    draw(ctx, m) {
      const rise = (bottom: number, h: number) => bottom - h * m.grow;
      box(ctx, -34, rise(30, 32), 30, 32 * m.grow, 3, LOOK.warm, LOOK.ink, 2);
      box(ctx, 4, rise(30, 32), 30, 32 * m.grow, 3, LOOK.green, LOOK.ink, 2);
      box(ctx, -16, rise(-2, 28), 32, 28 * m.grow, 3, LOOK.pale, LOOK.ink, 2);
    },
  },
  brain: {
    label: "Brain", labelAr: "مخ", note: "A brain with two lobes that can burst apart",
    words: ["مخ","دماغ","عقل"],
    motions: ["appear", "burst", "turn", "fly-away", "draw"],
    face: { x: 0, y: -2, size: 0.9 },
    draw(ctx, m) {
      const k = m.burst;
      for (const side of [-1, 1]) {
        const cx = side * (12 + 10 * k);
        const cy = -2 - 6 * k;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 18, 20, 0, 0, Math.PI * 2);
        ctx.fillStyle = LOOK.pink;
        ctx.fill();
        ctx.strokeStyle = LOOK.ink;
        ctx.lineWidth = 2.4;
        ctx.stroke();
        stroke(ctx, [[cx - 10, cy - 8], [cx + 2, cy - 2], [cx - 6, cy + 8]], LOOK.ink, 1.4, false);
      }
      if (k > 0) for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + 0.3;
        disc(ctx, Math.cos(a) * 44 * k, Math.sin(a) * 44 * k, 3, LOOK.pink, LOOK.ink, 1.2);
      }
    },
  },
};

/** A prop as a character: calm, or worried while it bursts. */
export function drawProp(ctx: Ctx, id: StoryPropId, m: MotionState, face: boolean) {
  const def = PROPS[id];
  def.draw(ctx, m);
  if (face) drawFace(ctx, m.burst > 0 ? "worried" : "calm", def.face);
}
