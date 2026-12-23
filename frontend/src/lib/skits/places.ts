/**
 * The places acted scenes happen in, drawn from simple shapes for any frame size, light and dark.
 * They stay quiet and a little faded so the people in front are what is looked at. "studio" is not
 * here: it is the preset's own background.
 */
import type { SkitPlace } from "@/types/skit";
import type { Ctx } from "@/lib/cinema/canvas";
import { shade } from "./figure";

type Hue = "wall" | "wall2" | "floor" | "trim" | "wood" | "wood2" | "dark" | "pale" | "leaf" | "warm" | "glass" | "metal" | "red";
type Palette = Record<Hue, string>;

const LIGHT: Palette = { wall: "#efe5d0", wall2: "#e4d6ba", floor: "#cdb48b", trim: "#f8f3e6", wood: "#b08457", wood2: "#94693f", dark: "#54493c", pale: "#fbf8ef", leaf: "#7c946a", warm: "#dca65a", glass: "#d6e4da", metal: "#a9aba1", red: "#b8604a" };
const DARK: Palette = { wall: "#35332c", wall2: "#2b2a24", floor: "#4a3f30", trim: "#4a473d", wood: "#6d5236", wood2: "#553f29", dark: "#1b1a17", pale: "#7d786a", leaf: "#51664a", warm: "#c78f45", glass: "#45544c", metal: "#62645d", red: "#7e4334" };

interface Pen {
  p: Palette;
  /** The frame's width when its height is 100. */
  w: number;
  box: (x: number, y: number, w: number, h: number, color: string, r?: number) => void;
  round: (x: number, y: number, rx: number, ry: number, color: string) => void;
  path: (color: string, pts: [number, number][]) => void;
  line: (color: string, width: number, pts: [number, number][]) => void;
}

const FLOOR = 76;

function room({ box, w, p }: Pen, wall = p.wall, floor = p.floor) {
  box(0, 0, w, FLOOR, wall);
  box(0, FLOOR, w, 100 - FLOOR, floor);
  box(0, FLOOR - 2.2, w, 2.2, p.trim);
  box(0, FLOOR, w, 1, shade(floor, -0.14));
}

function plant({ box, path, p }: Pen, x: number, y: number, k = 1) {
  for (const [dx, h] of [[-6, -17], [-2.5, -24], [2, -25], [6, -18], [0, -14]]) path(dx % 2 ? p.leaf : shade(p.leaf, -0.12), [[x, y - 8 * k], [x + (dx - 2.4) * k, y + (h * 0.6 - 4) * k], [x + dx * 1.5 * k, y + (h - 6) * k], [x + (dx + 2.4) * k, y + (h * 0.6 - 4) * k]]);
  box(x - 4.5 * k, y - 9 * k, 9 * k, 9 * k, p.red, 1.2 * k);
}

function frame({ box, p }: Pen, x: number, y: number, w: number, h: number, inside: string) {
  box(x, y, w, h, p.wood, 0.6);
  box(x + 1, y + 1, w - 2, h - 2, p.trim);
  box(x + 2, y + 2, w - 4, h - 4, inside);
}

function windowAt(pen: Pen, x: number, y: number, w: number, h: number) {
  const { box, p } = pen;
  box(x, y, w, h, p.trim, 0.8);
  box(x + 1.4, y + 1.4, w - 2.8, h - 2.8, p.glass);
  pen.path("rgba(255,255,255,0.16)", [[x + w * 0.2, y + 1.4], [x + w * 0.42, y + 1.4], [x + w * 0.22, y + h - 1.4], [x + 1.4, y + h - 1.4], [x + 1.4, y + h * 0.7]]);
  box(x + w / 2 - 0.6, y, 1.2, h, p.trim);
  box(x, y + h * 0.46, w, 1.2, p.trim);
  box(x - 1.5, y + h, w + 3, 1.8, p.trim, 0.6);
}

function shelf({ box, p }: Pen, x: number, y: number, w: number, seed: number) {
  box(x, y, w, 1.4, p.wood);
  const colors = [p.red, p.leaf, p.warm, p.dark, p.pale, p.wood2];
  let at = x + 1.5;
  for (let i = 0; at < x + w - 4; i++) {
    const n = (seed * 7 + i * 5) % 11;
    if (n === 3) {
      at += 4;
      continue;
    }
    const bw = 1.5 + (n % 3) * 0.5;
    const bh = 7 + (n % 4);
    box(at, y - bh, bw, bh, colors[(seed + i) % colors.length], 0.2);
    at += bw + 0.3;
  }
}

const SETS: Record<Exclude<SkitPlace, "studio">, (pen: Pen) => void> = {
  home(pen) {
    const { box, round, path, line, w, p } = pen;
    room(pen);
    windowAt(pen, w * 0.5 - 15, 14, 30, 34);
    for (const s of [-1, 1]) path(s < 0 ? p.warm : shade(p.warm, -0.08), [[w / 2 + s * 12, 10], [w / 2 + s * 21, 10], [w / 2 + s * 20, 58], [w / 2 + s * 15, 58]]);
    box(w / 2 - 23, 9, 46, 1.4, p.wood2, 0.7);
    frame(pen, w * 0.5 - 44, 18, 15, 19, p.leaf);
    frame(pen, w * 0.5 + 29, 20, 19, 14, p.warm);
    // The sofa.
    const x = w / 2;
    box(x - 34, 56, 68, 20, p.red, 4);
    box(x - 40, 62, 12, 19, shade(p.red, -0.1), 4);
    box(x + 28, 62, 12, 19, shade(p.red, -0.1), 4);
    box(x - 29, 68, 58, 11, shade(p.red, 0.1), 3);
    line(shade(p.red, -0.15), 0.5, [[x, 69], [x, 78]]);
    path(p.warm, [[x - 26, 58], [x - 15, 57], [x - 14, 68], [x - 25, 69]]);
    round(x, 93, 52, 5.5, shade(p.floor, 0.18));
    round(x, 93, 46, 4.4, shade(p.floor, 0.28));
    // A lamp and a plant at the sides.
    line(p.dark, 0.8, [[x + 56, 80], [x + 56, 38]]);
    path(p.warm, [[x + 51, 28], [x + 61, 28], [x + 64, 40], [x + 48, 40]]);
    box(x + 51, 79, 10, 1.6, p.dark, 0.8);
    plant(pen, x - 58, 82, 1.2);
  },
  office(pen) {
    const { box, line, w, p } = pen;
    room(pen, p.wall2);
    const x = w / 2;
    windowAt(pen, x - 62, 12, 34, 38);
    // A board with sticky notes.
    box(x - 14, 14, 44, 30, p.wood, 0.8);
    box(x - 13, 15, 42, 28, p.pale, 0.4);
    [[0, 0, p.warm], [10, 1, p.leaf], [20, 0, p.warm], [31, 1, p.red], [1, 12, p.leaf], [11, 13, p.red], [21, 12, p.warm]].forEach(([a, b, c]) => box(x - 9 + Number(a), 18 + Number(b), 7, 7, String(c), 0.3));
    line(p.dark, 0.5, [[x + 23, 33], [x + 27, 36], [x + 23, 39]]);
    shelf(pen, x + 42, 26, 26, 3);
    shelf(pen, x + 42, 42, 26, 6);
    // Desks behind the people.
    for (const s of [-1, 1]) {
      const d = x + s * 38;
      box(d - 25, 61, 50, 2.6, p.wood, 0.6);
      box(d - 22, 63.6, 2, 18, p.wood2);
      box(d + 20, 63.6, 2, 18, p.wood2);
      box(d - 9, 46, 18, 12, p.dark, 0.8);
      box(d - 8, 47, 16, 10, p.glass, 0.3);
      for (let i = 0; i < 4; i++) box(d - 6.5, 48.8 + i * 1.8, 5 + ((i * 5) % 7), 0.7, i % 2 ? p.leaf : p.dark);
      box(d - 1, 58, 2, 3, p.metal);
      box(d - 5, 60.2, 10, 0.9, p.metal);
    }
    plant(pen, x, 80, 0.9);
  },
  cafe(pen) {
    const { box, round, line, path, w, p } = pen;
    room(pen, p.wall2, shade(p.floor, -0.1));
    const x = w / 2;
    // The counter wall: a menu board and shelves.
    box(x - 32, 11, 64, 26, p.dark, 1);
    for (const c of [-1, 0, 1]) for (let i = 0; i < 4; i++) {
      box(x + c * 20 - 8, 16 + i * 4.6, i ? 10 : 7, i ? 0.8 : 1.5, i ? p.pale : p.warm, 0.4);
      if (i) box(x + c * 20 + 5, 16 + i * 4.6, 3, 0.8, p.warm, 0.4);
    }
    for (const s of [-1, 1]) {
      shelf(pen, x + s * 52 - 15, 30, 30, s + 4);
      box(x + s * 52 - 15, 46, 30, 1.4, p.wood);
      for (let i = 0; i < 5; i++) box(x + s * 52 - 12 + i * 5.4, 42, 3.4, 4, i % 2 ? p.pale : p.red, 0.8);
    }
    box(w * 0, 55, w, 3, p.wood, 0);
    box(0, 58, w, 20, p.wood2);
    for (let i = -8; i <= 8; i++) box(x + i * 14 - 0.4, 58, 0.8, 20, shade(p.wood2, -0.15));
    // The coffee machine.
    box(x - 10, 43, 20, 12, p.metal, 1.4);
    box(x - 8, 45, 16, 3, shade(p.metal, 0.25), 0.8);
    round(x - 4, 51.5, 1.2, 1.2, p.red);
    round(x + 4, 51.5, 1.2, 1.2, p.dark);
    for (const s of [-1, 0, 1]) {
      line(p.dark, 0.4, [[x + s * 36, 0], [x + s * 36, 5]]);
      path(p.warm, [[x + s * 36 - 2, 4.5], [x + s * 36 + 2, 4.5], [x + s * 36 + 5, 9.5], [x + s * 36 - 5, 9.5]]);
    }
  },
  classroom(pen) {
    const { box, round, line, w, p } = pen;
    room(pen);
    const x = w / 2;
    box(x - 38, 12, 76, 38, p.wood, 1);
    box(x - 36.4, 13.6, 72.8, 34.8, "#3f5a4a", 0.5);
    const chalk = "rgba(246, 243, 230, 0.75)";
    line(chalk, 0.5, [[x - 28, 38], [x - 20, 22], [x - 12, 38], [x - 28, 38]]);
    line(chalk, 0.5, [[x + 2, 22], [x + 2, 40], [x + 26, 40]]);
    line(chalk, 0.5, [[x + 3, 38], [x + 9, 34], [x + 15, 27], [x + 24, 23]]);
    box(x - 7, 21, 5, 0.6, chalk);
    box(x - 7, 25, 7, 0.6, chalk);
    box(x - 38, 50, 76, 1.8, p.wood2, 0.4);
    round(x - 55, 23, 6.5, 6.5, p.trim);
    round(x - 55, 23, 5.6, 5.6, p.pale);
    line(p.dark, 0.6, [[x - 55, 19], [x - 55, 23], [x - 52, 24.5]]);
    windowAt(pen, x + 47, 14, 26, 32);
    for (const s of [-1, 1]) {
      const d = x + s * 44;
      box(d - 15, 65, 30, 2.4, p.wood, 0.5);
      box(d - 13, 67.4, 1.8, 15, p.metal);
      box(d + 11, 67.4, 1.8, 15, p.metal);
      box(d - 6, 62.4, 9, 2.6, p.red, 0.4);
    }
  },
  street(pen) {
    const { box, round, line, path, w, p } = pen;
    box(0, 0, w, 100, p.glass);
    round(w / 2 + 40, 17, 6, 6, p.warm);
    for (const [a, b] of [[-46, 14], [6, 10]]) for (const [dx, r] of [[-6, 3], [0, 4.4], [6, 3.2]]) round(w / 2 + a + dx, b + (dx ? 1 : 0), r * 1.5, r, "rgba(255,255,255,0.35)");
    const walls = [p.wall2, p.red, p.wall, p.warm, p.wall2, p.leaf, p.wall];
    walls.forEach((c, i) => {
      const bw = 27;
      const bx = w / 2 - (walls.length * bw) / 2 + i * bw;
      const top = 24 + ((i * 7) % 13);
      box(bx, top, bw + 0.3, FLOOR - top, c);
      box(bx, top, bw + 0.3, 1.6, shade(c, -0.12));
      for (let r = 0; top + 6 + r * 11 < 56; r++) for (const k of [0.16, 0.6]) {
        box(bx + bw * k, top + 6 + r * 11, 6.4, 7.4, p.trim, 0.3);
        box(bx + bw * k + 0.8, top + 6.8 + r * 11, 4.8, 5.8, (i + r) % 3 ? p.dark : p.warm);
      }
    });
    // Shops with awnings.
    for (const s of [-1, 0, 1]) {
      const d = w / 2 + s * 54;
      box(d - 17, 58, 34, FLOOR - 58, p.dark, 0.5);
      box(d - 15.5, 60, 31, FLOOR - 61, shade(p.glass, -0.1), 0.3);
      for (let i = 0; i < 6; i++) path(i % 2 ? p.pale : p.red, [[d - 18 + i * 6, 55], [d - 12 + i * 6, 55], [d - 12.5 + i * 6.2, 61], [d - 19 + i * 6.2, 61]]);
    }
    box(0, FLOOR, w, 100 - FLOOR, p.metal);
    box(0, FLOOR, w, 2, shade(p.metal, 0.2));
    for (let i = -10; i <= 10; i++) line(shade(p.metal, -0.1), 0.4, [[w / 2 + i * 16, FLOOR + 2], [w / 2 + i * 26, 100]]);
    line(p.dark, 1.2, [[w / 2 - 28, FLOOR + 3], [w / 2 - 28, 30], [w / 2 - 22, 27]]);
    round(w / 2 - 20, 27.6, 3.2, 1.6, p.warm);
  },
  servers(pen) {
    const { box, round, w, p } = pen;
    box(0, 0, w, 100, p.wall2);
    box(0, 0, w, 9, p.metal);
    for (let i = -6; i <= 6; i++) box(w / 2 + i * 22 - 7, 2.6, 14, 2.4, p.pale, 1.2);
    box(0, FLOOR, w, 100 - FLOOR, shade(p.metal, -0.12));
    for (let i = -9; i <= 9; i++) pen.line(shade(p.metal, -0.25), 0.4, [[w / 2 + i * 13, FLOOR], [w / 2 + i * 22, 100]]);
    pen.line(shade(p.metal, -0.25), 0.4, [[0, 86], [w, 86]]);
    for (let i = -5; i <= 5; i++) {
      const x = w / 2 + i * 24 - 10.5;
      box(x, 14, 21, FLOOR - 13, p.dark, 0.8);
      box(x + 1.4, 16, 18.2, FLOOR - 17, shade(p.dark, 0.12), 0.4);
      for (let r = 0; r < 11; r++) {
        const y = 17.4 + r * 5.1;
        box(x + 2.4, y, 16.2, 4, r % 4 === 3 ? p.metal : shade(p.dark, 0.22), 0.4);
        for (let k = 0; k < 3; k++) round(x + 12.6 + k * 2, y + 2, 0.5, 0.5, [p.leaf, p.warm, "#7fc08a"][(i + r * 2 + k + 12) % 3]);
        box(x + 3.6, y + 1.5, 6, 0.9, p.dark, 0.4);
      }
    }
  },
  court(pen) {
    const { box, round, path, line, w, p } = pen;
    room(pen, p.wall);
    const x = w / 2;
    for (let i = -7; i <= 7; i++) {
      box(x + i * 18 - 8, 44, 16, 30, p.wood2, 0.5);
      box(x + i * 18 - 6.6, 46, 13.2, 26, p.wood, 0.4);
    }
    box(0, 42, w, 2, p.wood2);
    for (const s of [-1, 1]) {
      box(x + s * 46 - 4, 6, 8, 36, p.trim, 0.4);
      box(x + s * 46 - 6, 4, 12, 3, p.trim, 0.6);
    }
    // The scales.
    line(p.warm, 1, [[x, 12], [x, 32]]);
    line(p.warm, 0.8, [[x - 13, 16], [x + 13, 16]]);
    box(x - 6, 32, 12, 1.8, p.warm, 0.8);
    round(x, 12, 1.6, 1.6, p.warm);
    for (const s of [-1, 1]) {
      line(p.warm, 0.4, [[x + s * 13, 16], [x + s * 13 - 4.6, 25], [x + s * 13 + 4.6, 25], [x + s * 13, 16]]);
      path(p.warm, [[x + s * 13 - 5.4, 25], [x + s * 13 + 5.4, 25], [x + s * 13 + 2.4, 28], [x + s * 13 - 2.4, 28]]);
    }
    box(x - 30, 56, 60, 24, p.wood2, 0.8);
    box(x - 32, 54, 64, 3, p.wood, 0.8);
    for (const s of [-1, 0, 1]) box(x + s * 19 - 8, 60, 16, 16, shade(p.wood2, 0.1), 0.5);
  },
  clinic(pen) {
    const { box, round, line, w, p } = pen;
    room(pen, p.trim, p.metal);
    box(0, 50, w, 24, p.glass);
    box(0, 49, w, 1.4, p.leaf);
    const x = w / 2;
    windowAt(pen, x - 16, 12, 32, 28);
    // An eye chart, a cabinet and the bed.
    box(x - 48, 14, 18, 27, p.pale, 0.6);
    [[5, 1], [3.6, 2], [2.6, 3], [1.8, 4], [1.2, 5]].forEach(([size, n], r) => {
      for (let i = 0; i < n; i++) box(x - 39 - (n * size * 1.4) / 2 + i * size * 1.4 + size * 0.2, 17 + [0, 6.6, 11.6, 15.8, 19.2][r], size, size, p.dark, 0.2);
    });
    box(x + 34, 16, 24, 26, p.pale, 0.8);
    box(x + 45.6, 17, 0.8, 24, p.metal);
    box(x + 37, 22, 6, 2, p.red, 0.2);
    box(x + 39, 20, 2, 6, p.red, 0.2);
    box(x - 38, 60, 76, 6, p.pale, 2.4);
    box(x - 38, 65, 76, 3, p.leaf, 0.8);
    box(x + 22, 55.6, 14, 6, p.trim, 2.4);
    for (const s of [-1, 1]) box(x + s * 33 - 1, 68, 2, 14, p.dark);
    line(p.dark, 0.7, [[x + 60, 84], [x + 60, 40], [x + 65, 40]]);
    round(x + 65, 46, 2.4, 4, p.glass);
    plant(pen, x - 62, 84, 1.1);
  },
};

/** Fills a frame with a place. False for the studio, whose background is there already. */
export function drawPlace(ctx: Ctx, place: SkitPlace, width: number, height: number, theme: "light" | "dark"): boolean {
  if (place === "studio") return false;
  const u = height / 100;
  const p = theme === "dark" ? DARK : LIGHT;
  ctx.save();
  ctx.scale(u, u);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  SETS[place]({
    p,
    w: width / u,
    box(x, y, w, h, color, r = 0) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fill();
    },
    round(x, y, rx, ry, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    },
    path(color, pts) {
      ctx.fillStyle = color;
      ctx.beginPath();
      pts.forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q)));
      ctx.closePath();
      ctx.fill();
    },
    line(color, w, pts) {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      pts.forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q)));
      ctx.stroke();
    },
  });
  ctx.restore();
  // A veil of the wall's own color sets the place back.
  ctx.save();
  ctx.fillStyle = p.wall;
  ctx.globalAlpha *= 0.22;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
  return true;
}
