/**
 * Draws a character of an acted scene from its look and its pose: flat shapes with a soft shade
 * and no outline, made here and taken from no existing cartoon. Everything is in hundredths of an
 * adult's height from between the feet, and `y` grows downwards as on the canvas.
 */
import type { CharacterLook, FacePose, FigurePose, HandPlace } from "@/types/skit";
import type { Ctx } from "@/lib/cinema/canvas";
import { clamp, lerp } from "@/lib/cinema/interpolate";
import { SKINS, hairColor, lookColor } from "./looks";

type P = [x: number, y: number];

/** A color lighter (above 0) or darker (below 0). */
export function shade(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16);
  const to = by > 0 ? 255 : 0;
  const k = Math.abs(by);
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (to - c) * k)).join(", ")})`;
}

function shape(ctx: Ctx, color: string, draw: () => void) {
  ctx.fillStyle = color;
  ctx.beginPath();
  draw();
  ctx.fill();
}
function line(ctx: Ctx, color: string, width: number, draw: () => void) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  draw();
  ctx.stroke();
}
const oval = (ctx: Ctx, x: number, y: number, rx: number, ry: number, turn = 0) => ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), turn, 0, Math.PI * 2);
/** A closed smooth curve through points. */
function blob(ctx: Ctx, pts: P[]) {
  const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[pts.length - 1], pts[0]);
  ctx.moveTo(...start);
  pts.forEach((p, i) => ctx.quadraticCurveTo(...p, ...mid(p, pts[(i + 1) % pts.length])));
  ctx.closePath();
}

export interface Body {
  wide: number;
  size: number;
  head: number;
}

const HIP = 44;
const SHOULDER = 69;
const LONG = ["galabeya", "abaya", "dress", "robe"];
export const isLong = (look: CharacterLook) => LONG.includes(look.outfit);

/** Where the parts of the body are, for drawing and for the check that hands stay clear of them. */
export function bodyShape(body: Body) {
  const shoulder = 11 + body.wide;
  return { shoulder, hip: 8.6 + body.wide * 0.8, headRx: 10.2 * body.head, headRy: 12 * body.head, headY: 71.5 + 14 * body.head };
}

const UPPER = 15;
const FORE = 14.5;
export const HAND_R = 3.3;

/** The elbow for a hand: it bends down and away from the body. */
export function elbowOf(from: P, hand: P, side: number): { elbow: P; hand: P } {
  const dx = hand[0] - from[0];
  const dy = hand[1] - from[1];
  const far = Math.hypot(dx, dy) || 0.01;
  const reach = Math.min(far, UPPER + FORE - 0.1);
  const h: P = [from[0] + (dx / far) * reach, from[1] + (dy / far) * reach];
  const a = (UPPER * UPPER - FORE * FORE + reach * reach) / (2 * reach);
  const up = Math.sqrt(Math.max(0, UPPER * UPPER - a * a));
  const mx = from[0] + (dx / far) * a;
  const my = from[1] + (dy / far) * a;
  const nx = -dy / far;
  const ny = dx / far;
  // Of the two bends, the one lower and farther out.
  const one: P = [mx + nx * up, my + ny * up];
  const two: P = [mx - nx * up, my - ny * up];
  const score = (p: P) => p[1] + p[0] * side * 0.35;
  return { elbow: score(one) > score(two) ? one : two, hand: h };
}

function drawHand(ctx: Ctx, at: P, elbow: P, side: number, place: HandPlace, skin: string) {
  const aim = Math.atan2(at[1] - elbow[1], at[0] - elbow[0]);
  const dark = shade(skin, -0.13);
  ctx.save();
  ctx.translate(...at);
  const finger = (angle: number, length: number, width = 1.25) => line(ctx, skin, width, () => {
    ctx.moveTo(Math.cos(angle) * 1.4, Math.sin(angle) * 1.4);
    ctx.lineTo(Math.cos(angle) * (1.9 + length), Math.sin(angle) * (1.9 + length));
  });
  const palm = (rx = 2.35, ry = 2.15) => shape(ctx, skin, () => oval(ctx, 0, 0, rx, ry, aim));
  const up = -Math.PI / 2;
  switch (place.shape) {
    case "rest":
      for (const k of [-0.32, 0, 0.32]) finger(Math.PI / 2 + k - side * 0.15, 1.5);
      palm();
      break;
    case "open":
      // Palm up, the fingers away from the body.
      for (const k of [-0.75, -0.4, -0.08, 0.22]) finger((side > 0 ? 0 : Math.PI) + side * k, 1.9);
      finger(up + side * 0.15, 1.1, 1.35);
      palm();
      break;
    case "point":
      finger((side > 0 ? 0 : Math.PI) - side * 0.12, 3.2, 1.45);
      palm();
      line(ctx, dark, 0.35, () => (ctx.moveTo(-side * 0.6, 0.5), ctx.lineTo(side * 1.2, 0.6)));
      break;
    case "finger":
      finger(up + side * 0.06, 3.4, 1.5);
      palm();
      line(ctx, dark, 0.35, () => (ctx.moveTo(-1.1, 0.3), ctx.lineTo(1.1, 0.3)));
      break;
    case "count":
      for (const k of [-0.42, 0, 0.42]) finger(up + k, 2.7, 1.3);
      palm();
      break;
    case "palm":
      for (const k of [-0.5, -0.17, 0.17, 0.5]) finger(up + k, 2.4, 1.3);
      finger(up - side * 1.25, 1.5, 1.35);
      palm(2.5, 2.5);
      break;
    case "fist":
      palm(2.5, 2.2);
      line(ctx, dark, 0.32, () => (ctx.moveTo(-1.2, -0.3), ctx.lineTo(1.2, -0.3)));
      break;
  }
  ctx.restore();
}

function drawProp(ctx: Ctx, look: CharacterLook, at: P, side: number) {
  ctx.save();
  ctx.translate(...at);
  const c = lookColor(look.color2);
  switch (look.prop) {
    case "phone":
      ctx.rotate(-side * 0.25);
      shape(ctx, "#22231f", () => ctx.roundRect(-1.7, -6.4, 3.4, 6.6, 0.7));
      shape(ctx, "#cfd8cc", () => ctx.roundRect(-1.3, -5.8, 2.6, 5, 0.3));
      break;
    case "cup":
      shape(ctx, "#f7f6f0", () => ctx.roundRect(-2.2, -4.6, 4.4, 5, 0.9));
      shape(ctx, "#6f4a2f", () => oval(ctx, 0, -4.4, 1.8, 0.45));
      break;
    case "book":
      ctx.rotate(-side * 0.15);
      shape(ctx, "#f1ead8", () => ctx.roundRect(-3.6, -7.4, 7.2, 8.6, 0.4));
      shape(ctx, "#a23e34", () => ctx.roundRect(-3.9, -7.8, 7, 9, 0.5));
      shape(ctx, "#e6cf98", () => ctx.rect(-2, -5.6, 3.4, 0.8));
      break;
    case "magnifier":
      line(ctx, "#5c3b26", 1.4, () => (ctx.moveTo(0, 0), ctx.lineTo(side * 1.4, -4)));
      shape(ctx, "rgba(214, 230, 220, 0.55)", () => oval(ctx, side * 2.6, -7, 3.3, 3.3));
      line(ctx, "#3a3c37", 0.8, () => oval(ctx, side * 2.6, -7, 3.3, 3.3));
      break;
    case "gavel":
      line(ctx, "#8a5230", 1.2, () => (ctx.moveTo(0, 1.5), ctx.lineTo(side * 1.5, -6)));
      ctx.translate(side * 1.6, -6.6);
      ctx.rotate(side * 0.2);
      shape(ctx, "#6f4a2f", () => ctx.roundRect(-3.6, -1.7, 7.2, 3.4, 0.6));
      break;
    case "tray":
      shape(ctx, "#8d8f86", () => oval(ctx, side * 1.5, -2.6, 7, 1));
      shape(ctx, "#b9bbb2", () => oval(ctx, side * 1.5, -3, 7, 0.9));
      shape(ctx, "#f7f6f0", () => ctx.roundRect(side * 1.5 - 1.6, -6.8, 3.2, 3.8, 0.6));
      break;
    case "clipboard":
      ctx.rotate(-side * 0.12);
      shape(ctx, "#6f4a2f", () => ctx.roundRect(-3.7, -8, 7.4, 9.8, 0.5));
      shape(ctx, "#f7f6f0", () => ctx.rect(-3, -6.9, 6, 8));
      shape(ctx, c === "#f7f6f0" ? "#8d8f86" : c, () => ctx.roundRect(-1.4, -8.6, 2.8, 1.4, 0.4));
      for (const y of [-5.2, -3.6, -2]) line(ctx, "#a3a199", 0.35, () => (ctx.moveTo(-2.1, y), ctx.lineTo(1.9, y)));
      break;
  }
  ctx.restore();
}

function drawArm(ctx: Ctx, look: CharacterLook, body: Body, side: number, place: HandPlace, lift: number, skin: string, holds: boolean) {
  const s = bodyShape(body);
  const from: P = [side * (s.shoulder - 2.2), -(SHOULDER - 1.2 + lift)];
  const { elbow, hand } = elbowOf(from, [place.x, -place.y], side);
  const sleeve = look.outfit === "apron" || look.outfit === "overalls" ? lookColor(look.outfit === "overalls" ? look.color2 : look.color) : lookColor(look.color);
  const short = look.outfit === "tshirt" || look.outfit === "overalls";
  const width = 5.1 + body.wide * 0.25;
  const arm = (color: string, w: number, to: number) => line(ctx, color, w, () => {
    ctx.moveTo(...from);
    if (to < 1) return ctx.lineTo(lerp(from[0], elbow[0], to), lerp(from[1], elbow[1], to));
    ctx.lineTo(...elbow);
    const p = to - 1;
    ctx.lineTo(lerp(elbow[0], hand[0], p), lerp(elbow[1], hand[1], p));
  });
  const shadeOf = shade(sleeve, -0.08);
  // An arm over the chest is told apart from clothes of its own color.
  if (place.x * side < s.shoulder - 2 && !short) arm("rgba(0,0,0,0.16)", width * (isLong(look) ? 1.3 : 1) + 1.1, 1.86);
  if (short) {
    arm(skin, width * 0.74, 1.95);
    arm(shadeOf, width * 1.12, 0.62);
  } else {
    arm(shade(skin, -0.05), width * 0.62, 1.98);
    arm(shadeOf, isLong(look) ? width * 1.3 : width, 1.84);
    if (look.outfit === "suit" || look.outfit === "coat") arm(shadeOf, width * 1.05, 1.8);
  }
  if (holds) drawProp(ctx, look, hand, side);
  drawHand(ctx, hand, elbow, side, holds ? { ...place, shape: "fist" } : place, skin);
}

function drawLegs(ctx: Ctx, look: CharacterLook, body: Body) {
  const s = bodyShape(body);
  const cloth = look.outfit === "shirt" || look.outfit === "tshirt" || look.outfit === "hoodie" ? lookColor(look.color2) : look.outfit === "suit" ? lookColor(look.color) : look.outfit === "overalls" ? lookColor(look.color) : look.outfit === "coat" ? "#4b4c45" : "#3a3c37";
  const x = s.hip * 0.55;
  for (const side of [-1, 1]) {
    line(ctx, side < 0 ? shade(cloth.startsWith("#") ? cloth : "#3a3c37", -0.1) : cloth, 7 + body.wide * 0.5, () => (ctx.moveTo(side * x * 0.9, -HIP + 2), ctx.lineTo(side * x * 1.15, -5)));
    shape(ctx, "#2b2a26", () => {
      ctx.moveTo(side * x * 1.15 - 3.6, 0);
      ctx.quadraticCurveTo(side * x * 1.15 - 3.8, -4.6, side * x * 1.15, -4.6);
      ctx.quadraticCurveTo(side * x * 1.15 + side * 3 + 2.4, -4.2, side * x * 1.15 + 3.9 + side * 0.9, 0);
      ctx.closePath();
    });
  }
  shape(ctx, cloth, () => ctx.roundRect(-s.hip, -HIP - 2, s.hip * 2, 7, 3));
}

function drawTorso(ctx: Ctx, look: CharacterLook, body: Body, lift: number, skin: string) {
  const s = bodyShape(body);
  const main = lookColor(look.color);
  const second = lookColor(look.color2);
  const top = -(SHOULDER + 2.4 + lift);
  const chest = (w = s.shoulder, hem = -HIP + 1, hemW = s.hip + 0.8) => {
    ctx.moveTo(-3.4, top);
    ctx.bezierCurveTo(-w * 0.75, top + 0.6, -w - 0.6, top + 1.6, -w - 0.4, top + 7);
    ctx.bezierCurveTo(-w + 0.8, top + 16, -hemW + 0.4, hem - 8, -hemW, hem);
    ctx.quadraticCurveTo(0, hem + 1.6, hemW, hem);
    ctx.bezierCurveTo(hemW - 0.4, hem - 8, w - 0.8, top + 16, w + 0.4, top + 7);
    ctx.bezierCurveTo(w + 0.6, top + 1.6, w * 0.75, top + 0.6, 3.4, top);
    ctx.closePath();
  };
  const gown = (hemW: number) => chest(s.shoulder, -4, hemW);
  // The side away from the light.
  const side = (draw: () => void) => {
    ctx.save();
    ctx.beginPath();
    draw();
    ctx.clip();
    const g = ctx.createLinearGradient(-s.shoulder - 2, 0, s.shoulder + 2, 0);
    g.addColorStop(0, "rgba(0,0,0,0.16)");
    g.addColorStop(0.45, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-30, -90, 60, 92);
    ctx.restore();
  };
  const buttons = (color: string, from: number, to: number, n: number) => {
    for (let i = 0; i < n; i++) shape(ctx, color, () => oval(ctx, 0, lerp(from, to, n === 1 ? 0 : i / (n - 1)), 0.55, 0.55));
  };
  const collar = (color: string) => {
    for (const k of [-1, 1]) shape(ctx, color, () => (ctx.moveTo(0, top + 5.6), ctx.lineTo(k * 4.6, top + 3.6), ctx.lineTo(k * 3.7, top - 1.4), ctx.lineTo(0, top + 1.6), ctx.closePath()));
  };
  const neck = () => shape(ctx, shade(skin, -0.12), () => ctx.roundRect(-3, top - 5, 6, 8.4, 2.6));

  switch (look.outfit) {
    case "galabeya":
    case "abaya":
    case "robe":
    case "dress": {
      const hem = look.outfit === "dress" ? 14 : 13 + body.wide;
      for (const k of [-1, 1]) shape(ctx, "#2b2a26", () => oval(ctx, k * 4.6, -1.7, 3.9, 1.9));
      shape(ctx, main, () => gown(hem));
      side(() => gown(hem));
      for (const x of [-5, 1.5, 6.5]) line(ctx, "rgba(0,0,0,0.09)", 0.7, () => (ctx.moveTo(x * 0.7, -34), ctx.quadraticCurveTo(x * 0.9, -20, x * 1.25, -6)));
      neck();
      if (look.outfit === "galabeya") {
        line(ctx, second, 0.8, () => (ctx.moveTo(-3, top + 0.8), ctx.quadraticCurveTo(0, top + 5, 3, top + 0.8)));
        line(ctx, second, 0.8, () => (ctx.moveTo(0, top + 3), ctx.lineTo(0, top + 16)));
        buttons(second, top + 6.5, top + 13.5, 3);
      } else if (look.outfit === "robe") {
        for (const k of [-1, 1]) shape(ctx, second, () => (ctx.moveTo(k * 3, top + 0.2), ctx.lineTo(k * 6, top + 1.4), ctx.lineTo(k * 4.2, -22), ctx.lineTo(k * 0.6, -22), ctx.closePath()));
        shape(ctx, "#f7f6f0", () => (ctx.moveTo(-2.4, top + 2), ctx.lineTo(2.4, top + 2), ctx.lineTo(3, top + 11), ctx.lineTo(0, top + 9), ctx.lineTo(-3, top + 11), ctx.closePath()));
      } else {
        line(ctx, second, 1, () => (ctx.moveTo(-3.6, top + 0.8), ctx.quadraticCurveTo(0, top + 4.6, 3.6, top + 0.8)));
        if (look.outfit === "dress") line(ctx, second, 1.6, () => (ctx.moveTo(-s.hip + 0.4, -50), ctx.quadraticCurveTo(0, -48.6, s.hip - 0.4, -50)));
        else line(ctx, second, 0.7, () => (ctx.moveTo(-hem + 1, -6.6), ctx.quadraticCurveTo(0, -5, hem - 1, -6.6)));
      }
      return;
    }
    case "coat": {
      drawLegs(ctx, look, body);
      const long = () => chest(s.shoulder + 0.4, -23, s.hip + 3.6);
      shape(ctx, second, () => chest());
      neck();
      shape(ctx, main, long);
      shape(ctx, second, () => (ctx.moveTo(-3.4, top), ctx.lineTo(3.4, top), ctx.lineTo(0.8, top + 16), ctx.lineTo(-0.8, top + 16), ctx.closePath()));
      side(long);
      neck();
      const lapel = look.color === "white" ? "#e3e2da" : shade(main, -0.14);
      for (const k of [-1, 1]) shape(ctx, lapel, () => (ctx.moveTo(k * 3.2, top - 0.4), ctx.lineTo(k * 6.4, top + 4), ctx.lineTo(k * 5, top + 7.6), ctx.lineTo(k * 0.7, top + 16), ctx.closePath()));
      line(ctx, "rgba(0,0,0,0.18)", 0.5, () => (ctx.moveTo(0, top + 16), ctx.lineTo(0, -23.6)));
      buttons("rgba(0,0,0,0.4)", top + 20, top + 32, 3);
      for (const k of [-1, 1]) line(ctx, "rgba(0,0,0,0.16)", 0.6, () => (ctx.moveTo(k * 4, -37), ctx.lineTo(k * 8.4, -37)));
      return;
    }
    default:
      drawLegs(ctx, look, body);
      shape(ctx, look.outfit === "overalls" ? second : main, () => chest());
      side(() => chest());
      neck();
  }
  switch (look.outfit) {
    case "tshirt":
      line(ctx, shade(main, -0.18), 0.9, () => (ctx.moveTo(-3.6, top + 0.6), ctx.quadraticCurveTo(0, top + 5, 3.6, top + 0.6)));
      shape(ctx, shade(main, 0.35), () => ctx.roundRect(-s.shoulder + 3.4, top + 12, s.shoulder * 2 - 6.8, 2.2, 1));
      break;
    case "shirt":
      collar(shade(main, 0.22));
      line(ctx, "rgba(0,0,0,0.14)", 0.5, () => (ctx.moveTo(0, top + 5), ctx.lineTo(0, -HIP + 1)));
      buttons(shade(main, 0.45), top + 8, -HIP - 3, 4);
      break;
    case "suit":
      shape(ctx, "#f7f6f0", () => (ctx.moveTo(-3.6, top), ctx.lineTo(3.6, top), ctx.lineTo(0, top + 17), ctx.closePath()));
      neck();
      shape(ctx, second === "#f7f6f0" ? "#a23e34" : second, () => (ctx.moveTo(-1.2, top + 3.4), ctx.lineTo(1.2, top + 3.4), ctx.lineTo(1.7, top + 12), ctx.lineTo(0, top + 15), ctx.lineTo(-1.7, top + 12), ctx.closePath()));
      for (const k of [-1, 1]) shape(ctx, shade(main, 0.12), () => (ctx.moveTo(k * 3.2, top - 0.2), ctx.lineTo(k * 6.6, top + 5), ctx.lineTo(k * 4.6, top + 7), ctx.lineTo(k * 0.3, top + 17.5), ctx.closePath()));
      buttons(shade(main, 0.35), top + 20, top + 20, 1);
      break;
    case "hoodie":
      shape(ctx, shade(main, -0.14), () => blob(ctx, [[-7, top + 1], [-4, top - 2.6], [0, top + 5], [4, top - 2.6], [7, top + 1], [3, top + 6.4], [-3, top + 6.4]]));
      neck();
      for (const k of [-1, 1]) line(ctx, shade(main, 0.6), 0.55, () => (ctx.moveTo(k * 2, top + 5), ctx.lineTo(k * 2.3, top + 11)));
      shape(ctx, shade(main, -0.1), () => (ctx.moveTo(-5.4, -HIP - 9.4), ctx.lineTo(5.4, -HIP - 9.4), ctx.lineTo(7.4, -HIP - 2), ctx.lineTo(-7.4, -HIP - 2), ctx.closePath()));
      break;
    case "apron":
      collar("#f7f6f0");
      shape(ctx, "#22231f", () => (ctx.moveTo(-3, top + 2.4), ctx.lineTo(0, top + 3.8), ctx.lineTo(3, top + 2.4), ctx.lineTo(3, top + 5.4), ctx.lineTo(0, top + 4.2), ctx.lineTo(-3, top + 5.4), ctx.closePath()));
      shape(ctx, second, () => ctx.roundRect(-s.hip - 0.6, -HIP - 9, (s.hip + 0.6) * 2, 24, 1.6));
      line(ctx, shade(second, 0.25), 0.7, () => (ctx.moveTo(-s.hip, -HIP - 8.2), ctx.lineTo(s.hip, -HIP - 8.2)));
      shape(ctx, shade(second, -0.14), () => ctx.roundRect(-4, -HIP - 3, 8, 6, 1));
      break;
    case "overalls":
      shape(ctx, main, () => ctx.roundRect(-s.shoulder + 3.2, top + 11, s.shoulder * 2 - 6.4, 20, 1.4));
      for (const k of [-1, 1]) line(ctx, main, 2.3, () => (ctx.moveTo(k * (s.shoulder - 4.6), top + 12), ctx.lineTo(k * (s.shoulder - 5.4), top + 1.4)));
      for (const k of [-1, 1]) shape(ctx, "#e6cf98", () => oval(ctx, k * (s.shoulder - 4.6), top + 12.6, 0.9, 0.9));
      shape(ctx, shade(main, -0.14), () => ctx.roundRect(-3, top + 15, 6, 5, 0.8));
      break;
  }
}

// ------------------------------------------------------------------ the head

/** Hair behind the head. */
function hairBack(ctx: Ctx, look: CharacterLook, rx: number, ry: number, turn: number) {
  const c = shade(hairColor(look.hairColor), -0.12);
  if (look.head === "hijab") return shape(ctx, lookColor(look.headColor), () => oval(ctx, 0, -ry * 0.04, rx * 1.16, ry * 1.2));
  if (look.head === "ghutra") return;
  if (look.hair === "long") shape(ctx, c, () => blob(ctx, [[-rx * 1.15, -ry * 0.5], [-rx * 0.7, -ry * 1.2], [rx * 0.7, -ry * 1.2], [rx * 1.15, -ry * 0.5], [rx * 1.25, ry * 0.9], [rx * 1.0, ry * 1.55], [0, ry * 1.2], [-rx * 1.0, ry * 1.55], [-rx * 1.25, ry * 0.9]]));
  if (look.hair === "bun") shape(ctx, c, () => oval(ctx, -turn * rx * 0.35, -ry * 1.18, rx * 0.42, rx * 0.4));
  if (look.hair === "ponytail") {
    const s = turn > 0 ? -1 : 1;
    shape(ctx, c, () => blob(ctx, [[s * rx * 0.7, -ry * 0.7], [s * rx * 1.5, -ry * 0.75], [s * rx * 1.75, ry * 0.2], [s * rx * 1.45, ry * 0.75], [s * rx * 1.15, ry * 0.1]]));
  }
}

function hairFront(ctx: Ctx, look: CharacterLook, rx: number, ry: number, fx: number) {
  const c = hairColor(look.hairColor);
  if (look.head === "hijab" || look.head === "ghutra" || look.head === "turban" || look.hair === "none") return;
  // Under a cap or a hat only the sides are seen.
  const covered = look.head !== "none";
  const sides = (down: number) => {
    for (const k of [-1, 1]) shape(ctx, c, () => blob(ctx, [[k * rx * 1.04, -ry * 0.6], [k * rx * 0.78, -ry * 0.55], [k * rx * 0.86, down * 0.4], [k * rx * 0.95, down], [k * rx * 1.05, down * 0.5]]));
  };
  if (covered) return sides(look.hair === "long" ? ry * 0.7 : -ry * 0.05);
  const cap = (line: P[]) => shape(ctx, c, () => {
    ctx.moveTo(-rx * 1.03, -ry * 0.1);
    ctx.bezierCurveTo(-rx * 1.18, -ry * 0.95, -rx * 0.6, -ry * 1.2, 0, -ry * 1.2);
    ctx.bezierCurveTo(rx * 0.6, -ry * 1.2, rx * 1.18, -ry * 0.95, rx * 1.03, -ry * 0.1);
    for (const p of line) ctx.lineTo(...p);
    ctx.closePath();
  });
  switch (look.hair) {
    case "short":
      cap([[rx * 0.9, -ry * 0.42], [rx * 0.62 + fx * 0.3, -ry * 0.66], [fx * 0.3, -ry * 0.58], [-rx * 0.62 + fx * 0.3, -ry * 0.66], [-rx * 0.9, -ry * 0.42]]);
      break;
    case "side":
      shape(ctx, c, () => {
        ctx.moveTo(-rx * 1.03, -ry * 0.05);
        ctx.bezierCurveTo(-rx * 1.2, -ry * 1.05, -rx * 0.5, -ry * 1.28, rx * 0.1, -ry * 1.22);
        ctx.bezierCurveTo(rx * 0.8, -ry * 1.18, rx * 1.15, -ry * 0.8, rx * 1.03, -ry * 0.05);
        ctx.quadraticCurveTo(rx * 0.92, -ry * 0.5, rx * 0.72 + fx * 0.3, -ry * 0.62);
        ctx.quadraticCurveTo(-rx * 0.1 + fx * 0.3, -ry * 0.42, -rx * 0.55 + fx * 0.3, -ry * 0.86);
        ctx.quadraticCurveTo(-rx * 0.85, -ry * 0.6, -rx * 1.03, -ry * 0.05);
      });
      break;
    case "curly":
      for (const [x, y, r] of [[-0.98, -0.25, 0.26], [-0.95, -0.62, 0.33], [-0.62, -0.95, 0.38], [-0.18, -1.08, 0.4], [0.28, -1.08, 0.4], [0.68, -0.92, 0.37], [0.96, -0.6, 0.32], [0.98, -0.25, 0.25], [-0.35, -0.78, 0.32], [0.1, -0.8, 0.33], [0.48, -0.76, 0.3]]) shape(ctx, c, () => oval(ctx, x * rx + (Math.abs(x) < 0.9 ? fx * 0.25 : 0), y * ry, r * rx, r * rx));
      break;
    case "spiky":
      shape(ctx, c, () => {
        ctx.moveTo(-rx * 1.03, -ry * 0.15);
        const tips: P[] = [[-1.2, -0.75], [-0.86, -1.22], [-0.38, -1.42], [0.14, -1.46], [0.62, -1.32], [1.02, -1.0], [1.18, -0.6]];
        tips.forEach(([x, y], i) => {
          ctx.lineTo(x * rx, y * ry);
          const n = tips[i + 1];
          if (n) ctx.lineTo(((x + n[0]) / 2) * rx * 0.93, ((y + n[1]) / 2) * ry * 0.86);
        });
        ctx.lineTo(rx * 1.03, -ry * 0.15);
        for (const [x, y] of [[0.88, -0.5], [0.6, -0.72], [0.35, -0.5], [0.08, -0.74], [-0.2, -0.5], [-0.5, -0.74], [-0.88, -0.48]]) ctx.lineTo(x * rx + fx * 0.25, y * ry);
        ctx.closePath();
      });
      break;
    default:
      // Long hair, a bun and a ponytail share a middle part.
      shape(ctx, c, () => {
        ctx.moveTo(-rx * 1.06, ry * (look.hair === "long" ? 0.45 : 0));
        ctx.bezierCurveTo(-rx * 1.25, -ry * 0.95, -rx * 0.6, -ry * 1.22, 0, -ry * 1.22);
        ctx.bezierCurveTo(rx * 0.6, -ry * 1.22, rx * 1.25, -ry * 0.95, rx * 1.06, ry * (look.hair === "long" ? 0.45 : 0));
        ctx.quadraticCurveTo(rx * 0.95, -ry * 0.45, rx * 0.1 + fx * 0.4, -ry * 0.86);
        ctx.quadraticCurveTo(-rx * 0.95, -ry * 0.45, -rx * 1.06, ry * (look.hair === "long" ? 0.45 : 0));
      });
  }
}

function headwear(ctx: Ctx, look: CharacterLook, rx: number, ry: number, fx: number, turn: number) {
  const c = lookColor(look.headColor);
  const dark = shade(c, -0.16);
  switch (look.head) {
    case "taqiyah":
      shape(ctx, c, () => {
        ctx.moveTo(-rx * 0.98, -ry * 0.55);
        ctx.bezierCurveTo(-rx * 0.95, -ry * 1.3, rx * 0.95, -ry * 1.3, rx * 0.98, -ry * 0.55);
        ctx.quadraticCurveTo(0, -ry * 0.82, -rx * 0.98, -ry * 0.55);
      });
      line(ctx, dark, 0.45, () => (ctx.moveTo(-rx * 0.93, -ry * 0.72), ctx.quadraticCurveTo(0, -ry * 0.98, rx * 0.93, -ry * 0.72)));
      break;
    case "turban":
      shape(ctx, c, () => blob(ctx, [[-rx * 1.16, -ry * 0.42], [-rx * 1.18, -ry * 1.05], [-rx * 0.5, -ry * 1.5], [rx * 0.5, -ry * 1.5], [rx * 1.18, -ry * 1.05], [rx * 1.16, -ry * 0.42], [rx * 0.5, -ry * 0.62], [-rx * 0.5, -ry * 0.62]]));
      for (const [a, b] of [[-0.62, -1.22], [-0.86, -1.36], [-1.12, -1.42]]) line(ctx, dark, 0.5, () => (ctx.moveTo(-rx * 0.98, ry * a), ctx.quadraticCurveTo(0, ry * b * 0.9, rx * 0.95, ry * (a - 0.12))));
      break;
    case "cap": {
      const s = turn < -0.1 ? -1 : 1;
      shape(ctx, c, () => (ctx.moveTo(-rx * 1.05, -ry * 0.48), ctx.bezierCurveTo(-rx * 1.02, -ry * 1.36, rx * 1.02, -ry * 1.36, rx * 1.05, -ry * 0.48), ctx.quadraticCurveTo(0, -ry * 0.7, -rx * 1.05, -ry * 0.48)));
      shape(ctx, dark, () => blob(ctx, [[-s * rx * 0.3 + fx, -ry * 0.66], [s * rx * 0.9, -ry * 0.62], [s * rx * 1.75, -ry * 0.36], [s * rx * 0.9, -ry * 0.44], [-s * rx * 0.2 + fx, -ry * 0.5]]));
      break;
    }
    case "hat":
      shape(ctx, c, () => (ctx.moveTo(-rx * 0.86, -ry * 0.62), ctx.bezierCurveTo(-rx * 0.86, -ry * 1.55, -rx * 0.3, -ry * 1.5, 0, -ry * 1.38), ctx.bezierCurveTo(rx * 0.3, -ry * 1.5, rx * 0.86, -ry * 1.55, rx * 0.86, -ry * 0.62), ctx.closePath()));
      shape(ctx, "#2b2a26", () => (ctx.moveTo(-rx * 0.88, -ry * 0.68), ctx.lineTo(-rx * 0.88, -ry * 0.88), ctx.quadraticCurveTo(0, -ry * 1.0, rx * 0.88, -ry * 0.88), ctx.lineTo(rx * 0.88, -ry * 0.68), ctx.closePath()));
      shape(ctx, dark, () => oval(ctx, 0, -ry * 0.62, rx * 1.5, ry * 0.15));
      break;
    case "helmet":
      shape(ctx, c, () => (ctx.moveTo(-rx * 1.08, -ry * 0.52), ctx.bezierCurveTo(-rx * 1.06, -ry * 1.5, rx * 1.06, -ry * 1.5, rx * 1.08, -ry * 0.52), ctx.closePath()));
      shape(ctx, shade(c, 0.25), () => ctx.roundRect(-rx * 0.16 + fx * 0.5, -ry * 1.34, rx * 0.32, ry * 0.78, 1));
      shape(ctx, dark, () => ctx.roundRect(-rx * 1.24, -ry * 0.62, rx * 2.48, ry * 0.17, 0.9));
      break;
    case "hijab":
      ctx.fillStyle = c;
      ctx.beginPath();
      oval(ctx, 0, -ry * 0.04, rx * 1.16, ry * 1.2);
      // The face shows through.
      oval(ctx, fx * 0.75, ry * 0.1, rx * 0.84, ry * 0.86);
      ctx.fill("evenodd");
      line(ctx, dark, 0.5, () => ctx.ellipse(fx * 0.75, ry * 0.1, rx * 0.88, ry * 0.9, 0, Math.PI * 1.08, Math.PI * 1.92));
      break;
    case "ghutra":
      shape(ctx, c, () => (ctx.moveTo(-rx * 1.0, -ry * 0.5), ctx.bezierCurveTo(-rx * 1.1, -ry * 1.4, rx * 1.1, -ry * 1.4, rx * 1.0, -ry * 0.5), ctx.quadraticCurveTo(0, -ry * 0.82, -rx * 1.0, -ry * 0.5)));
      for (const k of [-1, 1]) shape(ctx, k < 0 ? dark : shade(c, -0.05), () => blob(ctx, [[k * rx * 0.8, -ry * 0.75], [k * rx * 1.2, -ry * 0.5], [k * rx * 1.4, ry * 0.9], [k * rx * 1.2, ry * 1.5], [k * rx * 0.75, ry * 1.25], [k * rx * 0.98, ry * 0.3]]));
      for (const y of [0.8, 0.95]) line(ctx, "#22231f", 1.25, () => (ctx.moveTo(-rx * 1.02, -ry * (y - 0.16)), ctx.quadraticCurveTo(0, -ry * (y + 0.14), rx * 1.02, -ry * (y - 0.16))));
      break;
  }
}

/** The cloth around the neck, over the shoulders. */
function hijabNeck(ctx: Ctx, look: CharacterLook, rx: number, ry: number) {
  if (look.head !== "hijab") return;
  const c = lookColor(look.headColor);
  shape(ctx, c, () => blob(ctx, [[-rx * 0.95, ry * 0.5], [rx * 0.95, ry * 0.5], [rx * 1.05, ry * 1.25], [rx * 0.6, ry * 1.85], [-rx * 0.6, ry * 1.85], [-rx * 1.05, ry * 1.25]]));
  line(ctx, shade(c, -0.16), 0.5, () => (ctx.moveTo(-rx * 0.7, ry * 1.0), ctx.quadraticCurveTo(0, ry * 1.65, rx * 0.8, ry * 1.1)));
}

function drawFace(ctx: Ctx, look: CharacterLook, f: FacePose, rx: number, ry: number, fx: number, k: number, skin: string) {
  const dark = shade(skin, -0.2);
  const hair = hairColor(look.head === "hijab" || look.hair === "none" ? (look.hairColor === "white" || look.hairColor === "grey" ? look.hairColor : "black") : look.hairColor);
  const grown = look.age !== "child";
  const eyeX = rx * 0.38;
  const eyeY = -ry * 0.04;
  const big = (grown ? 1 : 1.12) * k;

  if (f.blush > 0.02) for (const s of [-1, 1]) shape(ctx, `rgba(205, 92, 70, ${(0.24 * f.blush).toFixed(3)})`, () => oval(ctx, fx + s * rx * 0.56, ry * 0.32, rx * 0.2, ry * 0.12));

  // Beard, under the mouth.
  if (look.beard === "beard" || look.beard === "stubble") {
    ctx.save();
    ctx.globalAlpha *= look.beard === "stubble" ? 0.22 : 1;
    shape(ctx, hair, () => {
      ctx.moveTo(-rx * 0.99, ry * 0.02);
      ctx.bezierCurveTo(-rx * 1.0, ry * 0.75, -rx * 0.62, ry * (look.beard === "beard" ? 1.24 : 1.0), fx * 0.3, ry * (look.beard === "beard" ? 1.24 : 1.0));
      ctx.bezierCurveTo(rx * 0.62, ry * (look.beard === "beard" ? 1.24 : 1.0), rx * 1.0, ry * 0.75, rx * 0.99, ry * 0.02);
      ctx.quadraticCurveTo(rx * 0.8, ry * 0.42, fx + rx * 0.42, ry * 0.36);
      ctx.quadraticCurveTo(fx, ry * 0.28, fx - rx * 0.42, ry * 0.36);
      ctx.quadraticCurveTo(-rx * 0.8, ry * 0.42, -rx * 0.99, ry * 0.02);
    });
    ctx.restore();
  }

  // Eyes.
  for (const s of [-1, 1]) {
    const x = fx + s * eyeX;
    const squint = clamp(f.squint, 0, 1);
    const open = clamp(f.eyes, 0, 1.4) * (squint > 0.45 ? 0 : 1 - squint);
    if (open < 0.14) {
      // Shut: a lash line, curved up by a laugh.
      line(ctx, "#2b211c", 0.75 * k, () => (ctx.moveTo(x - 2.1 * big, eyeY + 0.3), ctx.quadraticCurveTo(x, eyeY + (squint > 0.4 ? -2.6 : 1.5) * k, x + 2.1 * big, eyeY + 0.3)));
      continue;
    }
    const erx = 2.25 * big;
    const ery = 2.75 * big * Math.min(1.12, 0.25 + 0.75 * open);
    ctx.save();
    ctx.beginPath();
    oval(ctx, x, eyeY, erx, ery);
    ctx.fillStyle = "#fdfcf7";
    ctx.fill();
    ctx.clip();
    const px = x + f.lookX * 0.95 * big;
    const py = eyeY - f.lookY * 1.05 * big;
    shape(ctx, "#2b211c", () => oval(ctx, px, py, 1.4 * big, 1.6 * big));
    shape(ctx, "#ffffff", () => oval(ctx, px - 0.45 * big, py - 0.6 * big, 0.42 * big, 0.42 * big));
    ctx.restore();
    // The upper lid.
    line(ctx, "#2b211c", (look.lashes ? 0.8 : 0.5) * k, () => ctx.ellipse(x, eyeY, erx, ery, 0, Math.PI * 1.08, Math.PI * 1.92));
    if (look.lashes) for (const a of [0.1, 0.28]) {
      const r = s > 0 ? -Math.PI * a : Math.PI * (1 + a);
      line(ctx, "#2b211c", 0.55 * k, () => (ctx.moveTo(x + Math.cos(r) * erx, eyeY + Math.sin(r) * ery), ctx.lineTo(x + Math.cos(r) * (erx + 1.1 * k), eyeY + Math.sin(r) * (ery + 0.9 * k))));
    }
  }

  // Brows.
  for (const s of [-1, 1]) {
    const up = f.brow * 1.5 + (s > 0 ? f.browSkew * 1.7 : -f.browSkew * 0.5);
    const y = eyeY - (4.5 + up) * k;
    const inner = -f.browIn * 1.5 * k;
    const x = fx + s * eyeX;
    line(ctx, shade(hair, look.hairColor === "white" ? -0.12 : 0), (look.lashes ? 0.85 : 1.25) * k, () => (ctx.moveTo(x - s * 2.2 * k, y + inner), ctx.quadraticCurveTo(x, y - 0.9 * k + inner * 0.2, x + s * 2.5 * k, y + 0.35 * k - inner * 0.35)));
  }

  if (look.glasses) {
    const r = 3.7 * k;
    for (const s of [-1, 1]) {
      shape(ctx, "rgba(255,255,255,0.16)", () => ctx.roundRect(fx + s * eyeX - r, eyeY - r * 0.92, r * 2, r * 1.9, r * 0.7));
      line(ctx, "#33302a", 0.65 * k, () => ctx.roundRect(fx + s * eyeX - r, eyeY - r * 0.92, r * 2, r * 1.9, r * 0.7));
      if (look.head !== "hijab" && s * fx < rx * 0.12) line(ctx, "#33302a", 0.6 * k, () => (ctx.moveTo(fx + s * (eyeX + r), eyeY - 0.6), ctx.lineTo(s * rx * 0.97, eyeY - 1)));
    }
    line(ctx, "#33302a", 0.6 * k, () => (ctx.moveTo(fx - eyeX + r, eyeY - 0.5), ctx.quadraticCurveTo(fx, eyeY - 1.4, fx + eyeX - r, eyeY - 0.5)));
  }

  // Nose: it leans to where the face is turned.
  const lean = fx >= 0 ? 1 : -1;
  line(ctx, dark, 0.8 * k, () => (ctx.moveTo(fx * 1.15 + lean * 0.2, ry * 0.08), ctx.quadraticCurveTo(fx * 1.15 + lean * 1.9 * k, ry * 0.25, fx * 1.15 - lean * 0.5, ry * 0.27)));

  // Mouth.
  const my = ry * 0.52;
  const open = clamp(f.open, 0, 1);
  const w = lerp(3.5 + Math.max(0, f.smile) * 1.2, 1.7, clamp(f.round, 0, 1)) * k;
  const curve = f.smile * 1.9 * k * (1 - clamp(f.round, 0, 1) * 0.7);
  if (f.press > 0.5) {
    // Lips held together: a short, straight, heavier line with the lower lip pushed up under it.
    line(ctx, "#5a2a22", 1.25 * k, () => (ctx.moveTo(fx - w * 0.8, my), ctx.lineTo(fx + w * 0.8, my)));
    line(ctx, dark, 0.5 * k, () => (ctx.moveTo(fx - w * 0.42, my + 1.7 * k), ctx.quadraticCurveTo(fx, my + 2.1 * k, fx + w * 0.42, my + 1.7 * k)));
  } else if (f.bite > 0.5) {
    // The upper teeth on the lower lip.
    shape(ctx, "#fdfcf7", () => ctx.roundRect(fx - w * 0.8, my - 0.9 * k, w * 1.6, 1.5 * k, 0.5 * k));
    line(ctx, "#5a2a22", 0.6 * k, () => (ctx.moveTo(fx - w, my - 0.7 * k), ctx.quadraticCurveTo(fx, my - 1.3 * k, fx + w, my - 0.7 * k)));
    line(ctx, "#5a2a22", 0.6 * k, () => (ctx.moveTo(fx - w * 0.85, my + 0.5 * k), ctx.quadraticCurveTo(fx, my + 1 * k, fx + w * 0.85, my + 0.5 * k)));
  } else if (open < 0.07) line(ctx, "#5a2a22", 0.85 * k, () => (ctx.moveTo(fx - w, my - curve * 0.45), ctx.quadraticCurveTo(fx, my + curve, fx + w, my - curve * 0.45)));
  else {
    const h = open * 4.4 * k;
    const mouth = () => {
      ctx.moveTo(fx - w, my - curve * 0.45);
      ctx.quadraticCurveTo(fx, my - h * lerp(0.16, 0.6, clamp(f.round, 0, 1)) + curve * 0.25, fx + w, my - curve * 0.45);
      ctx.bezierCurveTo(fx + w * 0.95, my + h * 0.85 + curve * 0.35, fx - w * 0.95, my + h * 0.85 + curve * 0.35, fx - w, my - curve * 0.45);
      ctx.closePath();
    };
    ctx.save();
    ctx.beginPath();
    mouth();
    ctx.fillStyle = "#4a1c1a";
    ctx.fill();
    ctx.clip();
    if (f.round < 0.55) shape(ctx, "#fdfcf7", () => ctx.rect(fx - w, my - h, w * 2, h * 0.9 + 0.35 * k));
    if (f.teeth > 0.5) {
      shape(ctx, "#fdfcf7", () => ctx.rect(fx - w, my - h, w * 2, h * 2));
      line(ctx, "#8d6f63", 0.35 * k, () => (ctx.moveTo(fx - w, my + h * 0.22), ctx.lineTo(fx + w, my + h * 0.22)));
    } else shape(ctx, "#c65f56", () => oval(ctx, fx, my + h * 0.72, w * 0.62, h * 0.36));
    ctx.restore();
    line(ctx, "#5a2a22", 0.45 * k, mouth);
  }
  if (look.beard === "moustache" || look.beard === "beard") {
    const m = my - (1.5 + open * 0.6) * k;
    shape(ctx, look.beard === "beard" ? shade(hair, 0.1) : hair, () => {
      ctx.moveTo(fx, m - 1.1 * k);
      ctx.bezierCurveTo(fx + 2.4 * k, m - 1.9 * k, fx + 4.6 * k, m - 0.4 * k, fx + 5.2 * k, m + 1 * k);
      ctx.bezierCurveTo(fx + 3 * k, m + 1.1 * k, fx + 1.4 * k, m + 1.0 * k, fx, m + 0.5 * k);
      ctx.bezierCurveTo(fx - 1.4 * k, m + 1.0 * k, fx - 3 * k, m + 1.1 * k, fx - 5.2 * k, m + 1 * k);
      ctx.bezierCurveTo(fx - 4.6 * k, m - 0.4 * k, fx - 2.4 * k, m - 1.9 * k, fx, m - 1.1 * k);
    });
  }
  if (look.age === "elder") for (const s of [-1, 1]) line(ctx, "rgba(90, 50, 35, 0.32)", 0.45, () => (ctx.moveTo(fx + s * rx * 0.36, ry * 0.3), ctx.quadraticCurveTo(fx + s * rx * 0.58, ry * 0.42, fx + s * rx * 0.54, ry * 0.6)));
  if (f.sweat > 0.05) {
    ctx.save();
    ctx.globalAlpha *= clamp(f.sweat, 0, 1);
    const x = -lean * rx * 0.86;
    shape(ctx, "#c9ddd6", () => (ctx.moveTo(x, -ry * 0.72), ctx.quadraticCurveTo(x + 1.7, -ry * 0.44, x, -ry * 0.42), ctx.quadraticCurveTo(x - 1.7, -ry * 0.44, x, -ry * 0.72)));
    ctx.restore();
  }
}

/** Draws the character with its feet at 0, 0 of the canvas, `unit` px to a hundredth of an adult's height. */
export function drawFigure(ctx: Ctx, look: CharacterLook, body: Body, pose: FigurePose, unit: number): void {
  const skin = SKINS[look.skin];
  const s = bodyShape(body);
  ctx.save();
  ctx.scale(unit * body.size, unit * body.size);
  shape(ctx, "rgba(0,0,0,0.2)", () => oval(ctx, 0, 0.4, 17 + body.wide, 2));
  ctx.rotate(pose.lean);
  const lift = pose.shoulders * 2.2;
  const bob = pose.bob;
  // The body breathes over legs that stand still.
  const hold = look.prop !== "none";
  const outer = -pose.near;
  const arms = ([-1, 1] as const).map((side) => ({ side, place: side < 0 ? pose.left : pose.right }));
  const crossing = (p: HandPlace, side: number) => p.x * side < s.shoulder - 2;
  const arm = (a: (typeof arms)[number]) => drawArm(ctx, look, body, a.side, { ...a.place, y: a.place.y + bob }, lift + bob, skin, hold && a.side === outer);
  const high = (p: HandPlace) => p.y > 69;
  drawTorso(ctx, look, body, lift + bob, skin);

  for (const a of arms) if (!high(a.place) || !crossing(a.place, a.side)) arm(a);

  ctx.save();
  ctx.translate(0, -(s.headY + bob + lift * 0.25));
  // The head turns on the neck.
  ctx.translate(0, s.headRy * 0.8);
  ctx.rotate(pose.tilt);
  ctx.translate(pose.turn * 1.2, -s.headRy * 0.8 + pose.nod * 5);
  const rx = s.headRx;
  const ry = s.headRy;
  const fx = pose.turn * rx * 0.25;
  hairBack(ctx, look, rx, ry, pose.turn);
  hijabNeck(ctx, look, rx, ry);
  // Ears: the far one hides behind the turned head.
  if (look.head !== "hijab" && look.head !== "ghutra") for (const k of [-1, 1]) {
    if (k * pose.turn > 0.5) continue;
    shape(ctx, shade(skin, -0.08), () => oval(ctx, k * rx * 1.0 - pose.turn * rx * 0.08, ry * 0.05, rx * 0.17, ry * 0.19));
  }
  shape(ctx, skin, () => {
    ctx.moveTo(-rx, -ry * 0.2);
    ctx.bezierCurveTo(-rx, -ry * 1.28, rx, -ry * 1.28, rx, -ry * 0.2);
    ctx.bezierCurveTo(rx, ry * 0.62, rx * 0.55 + fx * 0.2, ry, fx * 0.35, ry);
    ctx.bezierCurveTo(-rx * 0.55 + fx * 0.2, ry, -rx, ry * 0.62, -rx, -ry * 0.2);
  });
  drawFace(ctx, look, pose.face, rx, ry, fx, body.head, skin);
  hairFront(ctx, look, rx, ry, fx);
  headwear(ctx, look, rx, ry, fx, pose.turn);
  ctx.restore();

  // A hand on the chin or the forehead is over the face.
  for (const a of arms) if (high(a.place) && crossing(a.place, a.side)) arm(a);
  ctx.restore();
}
