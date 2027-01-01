/**
 * Stand-ins for the drawings of a picture story, until the pieces that own them are in: simple
 * figures (B) and key-phrase looks (D). Props, places and number beats are the real ones. They are plain on
 * purpose, and they keep the contract of types/story.ts: every drawing is a pure function of the
 * time, stays inside its box, and uses only the studio's own warm colors. The ids here are the ones
 * the real pieces are asked to keep. A piece replaces its stand-in with one line in parts.ts.
 */
import type { FigureParams, PhraseParams, StoryDraw, StoryFeeling, StoryFigures, StoryPhrases } from "@/types/story";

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

// ------------------------------------------------------------------ figures

/** Arm and leg angles in degrees from straight down, outward from the body; the second arm angle is the bend of the elbow. */
interface Pose {
  armL: [number, number];
  armR: [number, number];
  legL: number;
  legR: number;
  /** The shoulders over the hips, in hundredths of the figure's height. */
  lean: number;
  /** 1 sits: the hips come down and the knees bend. */
  sit: number;
  /** 1 stands behind a desk. */
  desk: number;
  /** 1 takes steps for as long as it is shown. */
  walk: number;
}

const pose = (p: Partial<Pose>): Pose => ({ armL: [8, 6], armR: [8, 6], legL: 6, legR: 6, lean: 0, sit: 0, desk: 0, walk: 0, ...p });

const POSES: Record<string, Pose> = {
  stand: pose({}),
  sit: pose({ armL: [18, 50], armR: [18, 50], sit: 1 }),
  point: pose({ armR: [100, -8] }),
  push: pose({ armL: [-62, -10], armR: [82, 4], lean: 4, legL: 14, legR: 2 }),
  "hold-head": pose({ armL: [138, 118], armR: [138, 118] }),
  chest: pose({ armL: [26, 128], armR: [26, 128] }),
  desk: pose({ armL: [34, 58], armR: [34, 58], desk: 1 }),
  walk: pose({ armL: [-18, 12], armR: [24, 12], legL: 16, legR: 16, walk: 1 }),
  cheer: pose({ armL: [152, 6], armR: [152, 6] }),
  think: pose({ armL: [10, 84], armR: [30, 138] }),
  shrug: pose({ armL: [52, -96], armR: [52, -96] }),
};

const mixPose = (a: Pose, b: Pose, p: number): Pose => ({
  armL: [lerp(a.armL[0], b.armL[0], p), lerp(a.armL[1], b.armL[1], p)],
  armR: [lerp(a.armR[0], b.armR[0], p), lerp(a.armR[1], b.armR[1], p)],
  legL: lerp(a.legL, b.legL, p),
  legR: lerp(a.legR, b.legR, p),
  lean: lerp(a.lean, b.lean, p),
  sit: lerp(a.sit, b.sit, p),
  desk: lerp(a.desk, b.desk, p),
  walk: lerp(a.walk, b.walk, p),
});

const MOVE_MS = 450;
/** How far a hand reaches from the middle of the figure, and how tall the figure is with its raised hands, in its own heights. */
export const FIGURE_REACH = 0.46;
const FIGURE_TALL = 1.1;

const drawFigure: StoryDraw<FigureParams> = (ctx, t, params, box) => {
  const to = POSES[params.pose] ?? POSES.stand;
  const from = params.from ? (POSES[params.from] ?? to) : to;
  const at = mixPose(from, to, easeInOut(t / MOVE_MS));
  const u = Math.min(box.h / FIGURE_TALL, box.w / (FIGURE_REACH * 2));
  const cx = box.x + box.w / 2;
  const feet = box.y + box.h - 0.01 * u;
  const dark = params.look === "silhouette";
  const step = at.walk * Math.sin(t / 170);
  const down = at.sit * 0.17 * u + Math.abs(step) * -0.008 * u + Math.sin(t / 900) * 0.003 * u;
  const hipY = feet - 0.38 * u + down;
  const shoulderY = hipY - 0.33 * u;
  const headR = 0.115 * u;
  const sx = cx + at.lean * 0.01 * u;
  const headY = shoulderY - 0.05 * u - headR;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // On a dark place the lines are light, so the figure still reads.
  const lineColor = params.ground === "dark" ? WHITE : INK;
  ctx.strokeStyle = lineColor;
  ctx.fillStyle = lineColor;
  const line = (w: number, points: [number, number][]) => {
    ctx.lineWidth = w * u;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  };

  // Legs: straight when standing; a thigh forward and a shin down when sitting.
  for (const side of [-1, 1] as const) {
    const a = rad((side < 0 ? at.legL : at.legR) + (side < 0 ? step : -step) * 14) * side;
    const hip: [number, number] = [cx + side * 0.035 * u, hipY];
    const knee: [number, number] = [hip[0] + Math.sin(a) * 0.19 * u + at.sit * side * 0.1 * u, lerp(hip[1] + Math.cos(a) * 0.19 * u, hip[1] + 0.02 * u, at.sit)];
    const foot: [number, number] = [lerp(hip[0] + Math.sin(a) * 0.38 * u, knee[0], at.sit), feet];
    line(0.035, [hip, knee, foot]);
  }
  if (at.sit > 0.01) {
    ctx.globalAlpha = at.sit;
    line(0.03, [[cx - 0.17 * u, hipY + 0.03 * u], [cx + 0.17 * u, hipY + 0.03 * u]]);
    line(0.03, [[cx - 0.15 * u, hipY + 0.03 * u], [cx - 0.15 * u, feet]]);
    line(0.03, [[cx + 0.15 * u, hipY + 0.03 * u], [cx + 0.15 * u, feet]]);
    ctx.globalAlpha = 1;
  }

  // The body: a thin line, or clothes that tell one person from another.
  if (params.look === "jacket" || params.look === "hoodie") {
    ctx.fillStyle = params.look === "jacket" ? INK : GOLD;
    ctx.beginPath();
    ctx.moveTo(sx - 0.085 * u, shoulderY);
    ctx.lineTo(sx + 0.085 * u, shoulderY);
    ctx.lineTo(cx + 0.065 * u, hipY);
    ctx.lineTo(cx - 0.065 * u, hipY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (params.look === "jacket") {
      ctx.strokeStyle = RED;
      line(0.022, [[sx, shoulderY + 0.02 * u], [sx, shoulderY + 0.15 * u]]);
      ctx.strokeStyle = lineColor;
    }
  } else line(0.045, [[sx, shoulderY], [cx, hipY]]);

  // Arms.
  const hands: [number, number][] = [];
  for (const side of [-1, 1] as const) {
    const [a, bend] = side < 0 ? at.armL : at.armR;
    const swing = (side < 0 ? -step : step) * 12;
    const shoulder: [number, number] = [sx + side * 0.07 * u, shoulderY + 0.01 * u];
    const a1 = rad(a + swing);
    const elbow: [number, number] = [shoulder[0] + side * Math.sin(a1) * 0.16 * u, shoulder[1] + Math.cos(a1) * 0.16 * u];
    const a2 = rad(a + swing + bend);
    const hand: [number, number] = [elbow[0] + side * Math.sin(a2) * 0.15 * u, elbow[1] + Math.cos(a2) * 0.15 * u];
    line(0.032, [shoulder, elbow, hand]);
    hands.push(hand);
  }
  for (const [x, y] of hands) {
    ctx.fillStyle = dark ? INK : WHITE;
    ctx.lineWidth = 0.012 * u;
    ctx.beginPath();
    ctx.arc(x, y, 0.022 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  if (at.desk > 0.01) {
    ctx.globalAlpha = at.desk;
    ctx.fillStyle = SAND;
    ctx.lineWidth = 0.012 * u;
    ctx.beginPath();
    ctx.rect(cx - 0.3 * u, hipY - 0.06 * u, 0.6 * u, 0.05 * u);
    ctx.fill();
    ctx.stroke();
    line(0.025, [[cx - 0.26 * u, hipY - 0.01 * u], [cx - 0.26 * u, feet]]);
    line(0.025, [[cx + 0.26 * u, hipY - 0.01 * u], [cx + 0.26 * u, feet]]);
    ctx.globalAlpha = 1;
  }

  // The head: round and white, with two short lines for eyes.
  if (params.look === "hoodie") {
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(sx, headY + 0.01 * u, headR * 1.16, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();
  }
  ctx.fillStyle = dark ? INK : WHITE;
  ctx.lineWidth = 0.016 * u;
  ctx.beginPath();
  ctx.arc(sx, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (!dark) drawFace(ctx, sx, headY, headR, params.feeling, params.look === "glasses", t);
  if (params.feeling === "dizzy") {
    ctx.lineWidth = 0.01 * u;
    for (const k of [0, 1]) {
      ctx.beginPath();
      ctx.ellipse(sx + Math.cos(t / 260 + k * Math.PI) * headR * 0.25, headY - headR * (0.82 + k * 0.16), headR * (0.75 - k * 0.2), headR * 0.16, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
};

function drawFace(ctx: Ctx, x: number, y: number, r: number, feeling: StoryFeeling, glasses: boolean, t: number) {
  const eye = r * 0.36;
  const blink = t % 3400 > 3280;
  ctx.lineWidth = r * 0.11;
  ctx.strokeStyle = INK;
  const stroke = (points: [number, number][]) => {
    ctx.beginPath();
    points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.stroke();
  };
  const arc = (cx: number, cy: number, rr: number, from: number, to: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, rr, from, to);
    ctx.stroke();
  };
  const wide = feeling === "surprised" ? 1.5 : 1;
  for (const s of [-1, 1]) {
    if (blink || feeling === "proud") stroke([[x + s * eye - r * 0.1, y - r * 0.08], [x + s * eye + r * 0.1, y - r * 0.08]]);
    else stroke([[x + s * eye, y - r * 0.2 * wide], [x + s * eye, y + r * 0.02 * wide]]);
    if (glasses) arc(x + s * eye, y - r * 0.08, r * 0.27, 0, Math.PI * 2);
    // Brows only when the feeling needs them.
    const brow = { worried: -0.16, sad: -0.12, angry: 0.18, surprised: 0, thinking: s > 0 ? -0.12 : 0, calm: null, happy: null, proud: null, dizzy: null }[feeling];
    if (brow !== null) {
      const up = feeling === "surprised" || (feeling === "thinking" && s > 0) ? 0.14 : 0;
      stroke([[x + s * (eye - r * 0.16), y - r * (0.44 + up) + brow * r], [x + s * (eye + r * 0.16), y - r * (0.44 + up) - brow * r]]);
    }
  }
  const my = y + r * 0.42;
  if (feeling === "happy" || feeling === "proud") arc(x, my - r * 0.2, r * 0.3, Math.PI * 0.15, Math.PI * 0.85);
  else if (feeling === "sad" || feeling === "worried") arc(x, my + r * 0.22, r * 0.26, Math.PI * 1.2, Math.PI * 1.8);
  else if (feeling === "surprised") arc(x, my, r * 0.11, 0, Math.PI * 2);
  else if (feeling === "angry") stroke([[x - r * 0.2, my], [x + r * 0.2, my]]);
  else if (feeling === "thinking") stroke([[x, my], [x + r * 0.22, my - r * 0.05]]);
  else if (feeling === "dizzy") stroke([[x - r * 0.2, my], [x - r * 0.07, my - r * 0.07], [x + r * 0.07, my + r * 0.07], [x + r * 0.2, my]]);
}

export const STAND_IN_FIGURES: StoryFigures = {
  looks: [
    { id: "plain", label: "Plain" },
    { id: "jacket", label: "Jacket and tie", words: ["دكتور", "الدكتور", "أستاذ", "استاذ", "مدير", "باحث", "عالم", "خبير", "professor", "doctor", "researcher", "expert", "manager"] },
    { id: "hoodie", label: "Hoodie", words: ["شاب", "طالب", "ولد", "student", "teen"] },
    { id: "glasses", label: "Glasses", words: ["مبرمج", "مهندس", "engineer", "developer"] },
    { id: "silhouette", label: "Silhouette", words: ["زمان", "قديما", "تراث", "حكيم", "ancient", "legend"] },
  ],
  poses: [
    { id: "stand", label: "Stands" },
    { id: "sit", label: "Sits", words: ["قعد", "يقعد", "اقعد", "كرسي", "جلس", "sit", "sits", "chair"] },
    { id: "point", label: "Points", words: ["بص", "شوف", "هنا", "ده", "دي", "look", "this", "here"] },
    { id: "push", label: "Pushes", words: ["يقاوم", "قاوم", "مقاومة", "يزق", "يبعد", "كبت", "resist", "push", "suppress", "fight"] },
    { id: "hold-head", label: "Holds the head", words: ["قلق", "توتر", "صداع", "ضغط", "فوضى", "worry", "stress", "chaos", "overwhelmed"] },
    { id: "chest", label: "Hands on the chest", words: ["أنا", "انا", "نفسي", "قلبي", "حياتك", "me", "myself", "yourself"] },
    { id: "desk", label: "At a desk", words: ["شغل", "مكتب", "يذاكر", "مذاكرة", "work", "desk", "study"] },
    { id: "walk", label: "Walks", words: ["يمشي", "مشي", "راح", "يروح", "walk", "walks", "go"] },
    { id: "cheer", label: "Cheers", words: ["نجح", "نجاح", "كسب", "فاز", "برافو", "success", "won", "win"] },
    { id: "think", label: "Thinks", words: ["يفكر", "فكر", "تفكير", "ليه", "إزاي", "ازاي", "think", "why", "how"] },
    { id: "shrug", label: "Shrugs", words: ["مش عارف", "يمكن", "غريب", "maybe", "strange"] },
  ],
  moveMs: MOVE_MS,
  draw: drawFigure,
};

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
