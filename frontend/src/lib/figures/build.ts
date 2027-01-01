/**
 * Builds a simple figure as a list of flat shapes: a round head with a few face marks, a thin body,
 * clothes that tell people apart. The same list is drawn on a canvas (the stage and the export) and
 * written as SVG (the avatar library), so a figure looks the same everywhere. Every shape is a row
 * of points, so its edges are known and the figure can be kept whole inside any box.
 *
 * Lengths are hundredths of an adult's height; the ground between the feet is (0, 0) and y grows
 * downwards. Our own drawing: nothing is taken from another cartoon. See docs/Simple-Figures.md.
 */
import { tone } from "@/lib/avatars/designer/shapes";
import type { FigureLook } from "./look";
import type { Face, HandShape, Pose, Pt } from "./poses";

export type FigurePart = "arm-left" | "arm-right";

export interface Shape {
  pts: Pt[];
  closed?: boolean;
  fill?: string;
  stroke?: string;
  width?: number;
  /** An arm is its own part, so a picture in the library can sway it by itself. */
  part?: FigurePart;
}

/** Where things are, for whoever hands the figure a prop or points a phrase at it. */
export interface FigurePoints {
  head: Pt;
  headR: number;
  headTurn: number;
  neck: Pt;
  shoulderL: Pt;
  shoulderR: Pt;
  handL: Pt;
  handR: Pt;
  chest: Pt;
  footL: Pt;
  footR: Pt;
  /** The face marks, for the library picture's moving face. */
  eyes: { c: Pt; half: number; tall: number }[];
  mouth: Pt[];
  chin: Pt[];
}

export interface Built {
  shapes: Shape[];
  points: FigurePoints;
}

const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
const mul = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
const mix = (a: Pt, b: Pt, p: number): Pt => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p];
const far = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const rot = ([x, y]: Pt, a: number): Pt => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

/** A round or soft-square outline around a middle, turned by an angle. */
function ring(c: Pt, rx: number, ry: number, angle = 0, power = 2, steps = 40, from = 0, to = Math.PI * 2): Pt[] {
  const closed = to - from >= Math.PI * 2 - 1e-6;
  const n = closed ? steps : steps + 1;
  return Array.from({ length: n }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    const [cx, sx] = [Math.cos(a), Math.sin(a)];
    const k = power === 2 ? 1 : 1 / Math.pow(Math.pow(Math.abs(cx), power) + Math.pow(Math.abs(sx), power), 1 / power);
    return add(c, rot([cx * k * rx, sx * k * ry], angle));
  });
}

/** Two bones from a root to a target: the joint between them, bent to the side `pref` points to. */
function bend(root: Pt, target: Pt, l1: number, l2: number, pref: Pt): { joint: Pt; end: Pt } {
  const d = far(root, target) || 0.001;
  const reach = Math.min(d, l1 + l2 - 0.01);
  const dir: Pt = [(target[0] - root[0]) / d, (target[1] - root[1]) / d];
  const end = add(root, mul(dir, reach));
  const a = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const mid = add(root, mul(dir, a));
  const nrm: Pt = [-dir[1], dir[0]];
  const side = nrm[0] * pref[0] + nrm[1] * pref[1] >= 0 ? 1 : -1;
  return { joint: add(mid, mul(nrm, h * side)), end };
}

/** A limb through its joint, with the corner rounded. */
function limb(a: Pt, j: Pt, b: Pt): Pt[] {
  const r = Math.min(far(a, j), far(j, b)) * 0.45;
  const p0 = mix(j, a, r / (far(a, j) || 1));
  const p1 = mix(j, b, r / (far(j, b) || 1));
  const out: Pt[] = [a];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    out.push(add(add(mul(p0, (1 - t) * (1 - t)), mul(j, 2 * t * (1 - t))), mul(p1, t * t)));
  }
  out.push(b);
  return out;
}

const CAVITY = "#4a1f1c";
const LONG = ["robe", "dress"];

export interface BuildOptions {
  /** How open the mouth is from speech, 0 to 1. */
  talk?: number;
  /** 1 open, 0 shut, from a blink. */
  blink?: number;
  timeMs?: number;
  /** Leaves the desk or the stool out, for a scene that has its own. */
  noSupport?: boolean;
}

export function buildFigure(look: FigureLook, pose: Pose, face: Face, opts: BuildOptions = {}): Built {
  const shapes: Shape[] = [];
  const dark = look.style === "silhouette";
  const edge = look.edge ?? look.line;
  const lined = look.style === "outlined" || !!look.edge;
  const S = look.tall;
  const ow = 0.5;
  const ink = look.line;
  const skin = look.headColor;
  /** Bare skin keeps the figure's own line around it, whatever is behind the figure. */
  const skinLike = (c: string) => c === skin;

  // ---- how shapes are painted in each drawing style
  const fill = (pts: Pt[], color: string, part?: FigurePart, edged = lined) => {
    if (dark) return void shapes.push({ pts, closed: true, fill: look.shade, stroke: look.shade, width: 0.3, part });
    shapes.push({ pts, closed: true, fill: color, ...(edged ? { stroke: skinLike(color) ? ink : edge, width: ow } : {}), part });
  };
  const thick = (pts: Pt[], color: string, width: number, part?: FigurePart, edged = lined) => {
    if (dark) return void shapes.push({ pts, stroke: look.shade, width, part });
    if (edged) shapes.push({ pts, stroke: skinLike(color) ? ink : edge, width: width + ow * 2, part });
    shapes.push({ pts, stroke: color, width, part });
  };
  /** A detail: it is left out of a silhouette. */
  const line = (pts: Pt[], color: string, width: number, part?: FigurePart, closed = false) => {
    if (!dark) shapes.push({ pts, stroke: color, width, part, closed });
  };
  const detail = (pts: Pt[], color: string, part?: FigurePart) => {
    if (!dark) shapes.push({ pts, closed: true, fill: color, part });
  };

  // ---- the skeleton
  const sw = (7 + 2.4 * look.build) * S;
  const hw = (4.8 + 2.2 * look.build) * S;
  const thin = 0.6 + 0.4 * S;
  const armW = 3.1 * look.limbs * thin;
  const legW = 3.7 * look.limbs * thin;
  const R = 10.5 * look.headSize * (0.75 + 0.25 * S);
  const lean = (pose.lean * Math.PI) / 180;
  const up: Pt = [Math.sin(lean), -Math.cos(lean)];
  const right: Pt = [Math.cos(lean), Math.sin(lean)];
  const hip: Pt = [pose.hip[0] * S, -pose.hip[1] * S];
  const top = add(add(hip, mul(up, 30 * S)), [0, -pose.lift * S]);
  /** A place on the chest: x to the right, y down from the shoulders, leaning with the body. */
  const chest = (x: number, y: number): Pt => add(add(top, mul(right, x * S)), mul(up, -y * S));
  /** The same across the body's width: u from -1 to 1, v from the shoulders (0) to the hips (1). */
  const torso = (u: number, v: number): Pt => add(add(top, mul(right, u * (sw + (hw - sw) * v))), mul(up, -v * 30 * S));
  const shoulderL = chest(-sw / S + 0.6, 1.4);
  const shoulderR = chest(sw / S - 0.6, 1.4);
  const ankle = (f: Pt): Pt => [f[0] * S, -(f[1] + 2) * S];
  const hipL = add(hip, mul(right, -hw * 0.55));
  const hipR = add(hip, mul(right, hw * 0.55));
  const legL = bend(hipL, ankle(pose.footL), 22 * S, 23 * S, pose.knees);
  const legR = bend(hipR, ankle(pose.footR), 22 * S, 23 * S, pose.knees);
  const armL = bend(shoulderL, chest(pose.handL[0], pose.handL[1]), 15 * S, 14 * S, pose.elbowL);
  const armR = bend(shoulderR, chest(pose.handR[0], pose.handR[1]), 15 * S, 14 * S, pose.elbowR);
  const headAngle = lean * 0.5 + (pose.tilt * Math.PI) / 180;
  const neck = add(top, mul(up, -0.5 * S));
  const headC = add(add(top, mul(rot(up, (pose.tilt * Math.PI) / 360), 1.6 * S + R * 0.97)), [pose.turn * pose.nod * 0.5, pose.nod]);
  const [rx, ry, power] = look.head === "oval" ? [0.9, 1.08, 2] : look.head === "wide" ? [1.12, 0.94, 2] : look.head === "soft-square" ? [1, 1, 3.4] : [1, 1, 2];
  /** A place on the head, in head radii from its middle. */
  const H = (u: number, v: number): Pt => add(headC, rot([u * R, v * R], headAngle));
  const headRing = (k = 1, from = 0, to = Math.PI * 2, steps = 40) => ring(headC, rx * R * k, ry * R * k, headAngle, power, steps, from, to);

  const cloth = look.cloth;
  const second = look.clothTwo;
  const long = LONG.includes(look.outfit);
  const legCloth = long ? cloth : look.bottomColor;
  const hair = look.hairColor;

  // ---- the ground, and what the figure sits on
  if (look.groundShadow && !dark) shapes.push({ pts: ring([hip[0] * 0.5, 0.4 * S], (sw + 8) * 1, 1.3 * S), closed: true, fill: "rgba(0,0,0,0.13)" });
  const support = opts.noSupport ? "none" : pose.support;
  if (support === "stool") {
    const seatY = hip[1] + hw * 0.55 + legW * 0.2;
    const wood = "#8a5a36";
    thick([[hip[0] - 7 * S, seatY + 1.2 * S], [hip[0] - 8.2 * S, -0.8 * S]], wood, 1.6 * S);
    thick([[hip[0] + 5 * S, seatY + 1.2 * S], [hip[0] + 6.2 * S, -0.8 * S]], wood, 1.6 * S);
    thick([[hip[0] - 8.5 * S, seatY + 0.6 * S], [hip[0] + 6.5 * S, seatY + 0.6 * S]], tone(wood, 0.12), 2.4 * S);
  }

  // ---- behind the body: long hair, a hood, a head scarf
  const covered = look.cover === "hijab" || look.cover === "turban";
  if (look.cover === "hijab") fill(ring(H(0, 0.55), R * 1.12, R * 1.5, headAngle), look.coverColor);
  else if (look.hair === "long" && !covered) fill(ring(H(0, 0.38), R * 1.13, R * 1.42, headAngle), hair);
  if (look.hair === "bun" && !covered && look.cover === "none") fill(ring(H(0, -1.12), R * 0.34, R * 0.32), hair);
  if (look.outfit === "hoodie") fill(ring(chest(0, 0.2), sw * 0.95, 4.6 * S, lean), tone(cloth, -0.16));

  // ---- legs and shoes
  const bare = look.bottom === "shorts" && !long;
  const legs: [typeof legL, Pt, Pt, number][] = [[legL, hipL, pose.footL, -1], [legR, hipR, pose.footR, 1]];
  // The leg that is further back is drawn first.
  if (pose.toes !== 0 && pose.footL[0] > pose.footR[0]) legs.reverse();
  for (const [leg, root, foot, side] of legs) {
    const pts = limb(root, leg.joint, leg.end);
    if (bare || look.outfit === "dress") {
      thick(pts, skin, legW * 0.72, undefined, true);
      if (bare) thick(pts.slice(0, 5), legCloth, legW * 1.12);
    } else thick(pts, legCloth, long ? legW * 1.5 : legW);
    const toe = pose.toes === 0 ? side : pose.toes;
    const sole: Pt = [foot[0] * S, -foot[1] * S];
    const shoe = ring([sole[0] + toe * 2 * S * thin, sole[1]], 4.3 * S * thin, 3 * S * thin, 0, 2, 14, Math.PI, Math.PI * 2);
    fill(shoe, look.shoes);
  }
  // A long garment hangs between the legs.
  const skirt = long || look.bottom === "skirt" || look.outfit === "lab-coat";
  if (skirt) {
    const [a, b] = legL.joint[0] <= legR.joint[0] ? [legL, legR] : [legR, legL];
    const w = legW * (long ? 0.9 : 0.75);
    const to = look.outfit === "robe" ? 1 : 0;
    const low = (leg: typeof legL, k: number): Pt => add(mix(leg.joint, leg.end, to * 0.92), [k * w, 0]);
    const skirtColor = look.outfit === "lab-coat" ? cloth : long ? cloth : look.bottomColor;
    const pts = [torso(-1.05, 0.8), torso(1.05, 0.8), add(b.joint, [w, 0]), ...(to ? [low(b, 1), low(a, -1)] : []), add(a.joint, [-w, 0])];
    if (lined && !dark) shapes.push({ pts, closed: true, stroke: edge, width: 1.6 * S + ow * 2 });
    shapes.push({ pts, closed: true, fill: dark ? look.shade : skirtColor, stroke: dark ? look.shade : skirtColor, width: 1.6 * S });
    if (look.outfit === "robe") line([mix(pts[3], pts[4], 0.12), mix(pts[3], pts[4], 0.88)], second, 0.7 * S);
  }

  // ---- the body and its clothes
  const body = [torso(-0.82, 0.06), torso(0.82, 0.06), torso(0.8, 0.97), torso(-0.8, 0.97)];
  const round = Math.min(sw, hw) * 0.42;
  const topColor = cloth;
  if (dark) shapes.push({ pts: body, closed: true, fill: look.shade, stroke: look.shade, width: round });
  else {
    if (lined) shapes.push({ pts: body, closed: true, stroke: edge, width: round + ow * 2 });
    shapes.push({ pts: body, closed: true, fill: topColor, stroke: topColor, width: round });
  }
  const deep = tone(cloth, -0.2);
  switch (look.outfit) {
    case "t-shirt":
      line([torso(-0.42, 0.0), torso(0, 0.12), torso(0.42, 0.0)], deep, 0.7 * S);
      break;
    case "shirt":
      detail([torso(-0.5, -0.03), torso(0, 0.2), torso(-0.05, -0.02)], second);
      detail([torso(0.5, -0.03), torso(0, 0.2), torso(0.05, -0.02)], second);
      line([torso(0, 0.2), torso(0, 1)], deep, 0.5 * S);
      for (const v of [0.36, 0.56, 0.76]) detail(ring(torso(0, v), 0.55 * S, 0.55 * S, 0, 2, 8), second);
      break;
    case "sweater":
      line([torso(-0.45, 0.0), torso(0, 0.1), torso(0.45, 0.0)], second, 1 * S);
      line([torso(-0.98, 0.98), torso(0.98, 0.98)], second, 1.3 * S);
      break;
    case "hoodie":
      for (const k of [-1, 1]) line([torso(k * 0.22, 0.08), torso(k * 0.26, 0.36)], second, 0.55 * S);
      detail([torso(-0.6, 0.62), torso(0.6, 0.62), torso(0.78, 0.92), torso(-0.78, 0.92)], deep);
      break;
    case "jacket-and-tie":
      detail([torso(-0.5, -0.04), torso(0.5, -0.04), torso(0, 0.6)], "#f7f6f0");
      detail([torso(-0.12, 0.05), torso(0.12, 0.05), torso(0.17, 0.42), torso(0, 0.54), torso(-0.17, 0.42)], second);
      for (const k of [-1, 1]) detail([torso(k * 0.5, -0.05), torso(k * 0.92, 0.12), torso(k * 0.62, 0.3), torso(k * 0.04, 0.62)], tone(cloth, 0.14));
      detail(ring(torso(0, 0.74), 0.6 * S, 0.6 * S, 0, 2, 8), deep);
      break;
    case "lab-coat":
      detail([torso(-0.45, -0.04), torso(0.45, -0.04), torso(0, 0.5)], second);
      line([torso(0, 0.5), torso(0, 1.0)], deep, 0.5 * S);
      for (const k of [-1, 1]) line([torso(k * 0.45, -0.04), torso(k * 0.75, 0.16), torso(0, 0.5)], deep, 0.6 * S);
      line([torso(0.4, 0.72), torso(0.8, 0.72)], deep, 0.5 * S);
      break;
    case "robe":
      line([torso(-0.4, 0), torso(0, 0.14), torso(0.4, 0)], second, 0.8 * S);
      line([torso(0, 0.14), torso(0, 0.6)], second, 0.7 * S);
      break;
    case "dress":
      line([torso(-0.45, 0), torso(0, 0.12), torso(0.45, 0)], second, 0.9 * S);
      line([torso(-0.95, 0.72), torso(0.95, 0.72)], second, 1.2 * S);
      break;
  }

  // ---- a desk stands in front of the legs
  if (support === "desk") {
    const y = chest(0, 27.6)[1] + armW * 0.5;
    const wood = "#8a5a36";
    fill([[-21 * S, y + 1.5 * S], [21 * S, y + 1.5 * S], [21 * S, 0], [-21 * S, 0]], tone(wood, -0.12));
    thick([[-23 * S, y + 1 * S], [23 * S, y + 1 * S]], tone(wood, 0.1), 2.2 * S);
  }

  // ---- the neck and the head
  thick([neck, mix(neck, headC, 0.6)], skin, 2.6 * thin, undefined, true);
  if (look.cover === "hijab") fill(ring(chest(0, 1.5), sw * 0.8, 4.4 * S, lean), look.coverColor);
  const outline = look.outline * 1.1;
  if (dark) shapes.push({ pts: headRing(), closed: true, fill: look.shade, stroke: look.shade, width: 0.3 });
  else shapes.push({ pts: headRing(), closed: true, fill: skin, ...(outline > 0.02 ? { stroke: ink, width: outline } : {}) });

  const turn = pose.turn;
  const m = look.marks;
  const lw = R * 0.085 * m;
  const eyeU = (s: number) => s * (look.glasses === "none" ? 0.3 : 0.36) * (1 + 0.35 * look.eyeSpace) + turn * 0.36 + face.lookX * 0.04;
  const eyeV = -0.05 - look.eyeHeight * 0.22 + face.lookY * 0.05;

  // Beard, under the face marks.
  if (look.beard === "beard") {
    const lower = headRing(1, Math.PI * 0.04, Math.PI * 0.96, 20);
    fill([...lower, H(-0.55 + turn * 0.3, 0.3), H(turn * 0.33, 0.24), H(0.55 + turn * 0.3, 0.3)], hair, undefined, false);
  }

  // Hair and what is worn on the head.
  // The part of the head's edge above a height (in radii), left to right.
  const dome = (v: number, k = 1.02): Pt[] => {
    const a = Math.acos(Math.max(-1, Math.min(1, -v)));
    return headRing(k, -Math.PI / 2 - a, -Math.PI / 2 + a, 22);
  };
  if (look.cover === "hijab") {
    // The scarf covers the head; the face shows through an opening.
    const scarf = headRing(1.13);
    fill(scarf, look.coverColor);
    const open = ring(H(turn * 0.14, 0.1), R * 0.8 * rx, R * 0.8 * ry, headAngle, power);
    if (dark) fill(open, look.shade);
    else shapes.push({ pts: open, closed: true, fill: skin, stroke: tone(look.coverColor, -0.2), width: 0.5 });
  } else {
    if (!covered && look.cover === "none") {
      if (look.hair === "short" || look.hair === "long" || look.hair === "bun") {
        const d = dome(-0.5, 1.03);
        fill([...d, H(0.5 + turn * 0.2, -0.62), H(turn * 0.25, -0.5), H(-0.5 + turn * 0.2, -0.62)], hair, undefined, false);
      } else if (look.hair === "curly") {
        for (let i = 0; i < 7; i++) {
          const a = Math.PI * (1.08 + (0.84 * i) / 6);
          fill(ring(H(Math.cos(a) * 0.93 * rx, Math.sin(a) * 0.93 * ry), R * 0.27, R * 0.27, 0, 2, 14), hair, undefined, false);
        }
        fill(ring(H(0, -0.74), R * 0.62, R * 0.3, headAngle, 2, 16), hair, undefined, false);
      } else if (look.hair === "tuft") {
        for (const k of [-1, 0, 1]) thick([H(k * 0.08, -ry * 0.98), H(k * 0.3 + turn * 0.1, -ry * 1.28)], hair, lw * 1.2, undefined, false);
      }
    }
    const c = look.coverColor;
    if (look.cover === "cap") {
      fill(dome(-0.42, 1.04), c);
      const s = turn < -0.05 ? -1 : 1;
      thick([H(s * 0.25, -0.46), H(s * 1.42, -0.36)], tone(c, -0.18), R * 0.16);
    } else if (look.cover === "taqiyah") {
      fill(dome(-0.58, 1.03), c);
      line([H(-0.8, -0.62), H(0.8, -0.62)], tone(c, -0.18), R * 0.05);
    } else if (look.cover === "turban") {
      fill(ring(H(0, -0.72), R * 1.16, R * 0.6, headAngle, 2.6, 26), c);
      for (const k of [-0.5, 0.1, 0.6]) line([H(-1 + k * 0.2, -0.62 + k * 0.2), H(k, -1.02 - Math.abs(k) * 0.1), H(1 - k * 0.1, -0.6 - k * 0.25)], tone(c, -0.16), R * 0.045);
    }
  }

  // The face marks.
  const blink = opts.blink ?? 1;
  const open = face.eyes * blink;
  const eyes: FigurePoints["eyes"] = [];
  for (const s of [-1, 1]) {
    const [u, v] = [eyeU(s), eyeV];
    const tall = 0.19 * m * Math.max(0.2, face.eyes);
    eyes.push({ c: H(u, v), half: R * 0.105 * m, tall: R * tall });
    if (dark) continue;
    if (face.arcs > 0.5) line([-1, -0.5, 0, 0.5, 1].map((k) => H(u + k * 0.13 * m, v - 0.07 * m + k * k * 0.12 * m)), ink, lw);
    else if (open < 0.2) line([H(u - 0.11 * m, v), H(u + 0.11 * m, v)], ink, lw);
    else if (look.eyes === "dots") detail(ring(H(u, v), R * 0.09 * m, R * 0.09 * m * Math.min(1.15, 0.5 + open * 0.5), headAngle, 2, 14), ink);
    else if (look.eyes === "ovals") detail(ring(H(u, v), R * 0.075 * m, R * 0.16 * m * open, headAngle, 2, 16), ink);
    else line([H(u, v - 0.19 * m * open), H(u, v + 0.19 * m * open)], ink, lw);
  }
  const brows = look.brows === "always" ? 1 : look.brows === "never" ? 0 : face.brows;
  if (brows > 0.05) for (const s of [-1, 1]) {
    const u = eyeU(s);
    const y = eyeV - 0.31 * m - face.browUp * 0.07 - (s > 0 ? face.skew * 0.1 : 0);
    line([H(u - s * 0.15 * m, y + face.browIn * 0.09), H(u + s * 0.15 * m, y - face.browIn * 0.05)], ink, lw * 0.9 * Math.min(1, brows));
  }
  if (look.beard === "moustache") thick([H(turn * 0.33 - 0.24, 0.31), H(turn * 0.33, 0.25), H(turn * 0.33 + 0.24, 0.31)], hair, lw * 1.7, undefined, false);
  const talk = opts.talk ?? 0;
  const show = look.mouth === "always" ? 1 : look.mouth === "never" ? 0 : Math.max(face.mouth, talk > 0.03 ? 1 : 0);
  const gape = Math.max(face.open, talk);
  const mu = turn * 0.33;
  const mv = 0.42;
  const half = 0.3 * face.wide * m * (1 - talk * 0.15);
  const ks = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
  const lip = ks.map((k) => H(mu + k * half, mv + face.curve * 0.1 * (0.5 - k * k)));
  if (show > 0.05 && look.mouth !== "never") {
    if (gape > 0.08) {
      const lower = [...ks].reverse().map((k) => H(mu + k * half, mv + face.curve * 0.1 * (0.5 - k * k) + gape * 0.3 * (1 - k * k)));
      if (!dark) shapes.push({ pts: [...lip, ...lower], closed: true, fill: CAVITY, stroke: ink, width: lw * 0.8 });
    } else line(lip, ink, lw * Math.min(1, show));
  }
  if (look.glasses !== "none") {
    const r = R * 0.29 * m;
    const frame = "#2b2a26";
    for (const s of [-1, 1]) line(ring(H(eyeU(s), eyeV), r, r * 0.95, headAngle, look.glasses === "square" ? 5 : 2, 18), frame, lw * 0.75, undefined, true);
    line([H(eyeU(-1) + 0.29 * m, eyeV), H(eyeU(1) - 0.29 * m, eyeV)], frame, lw * 0.75);
  }
  if (face.dizzy > 0.3 && !dark) {
    const spin = (opts.timeMs ?? 0) / 260;
    for (const [k, v] of [[0.78, -1.3], [0.55, -1.48]] as const) {
      line(ring(H(0, v), R * k, R * k * 0.24, headAngle, 2, 22), ink, lw * 0.6, undefined, true);
      detail(ring(add(H(0, v), rot([Math.cos(spin + k * 9) * R * k, Math.sin(spin + k * 9) * R * k * 0.24], headAngle)), lw, lw, 0, 2, 8), ink);
    }
  }

  // ---- the arms, over everything
  const short = look.outfit === "t-shirt";
  const hands: [typeof armL, Pt, HandShape, FigurePart][] = [[armL, shoulderL, pose.shapeL, "arm-left"], [armR, shoulderR, pose.shapeR, "arm-right"]];
  for (const [arm, root, shape, part] of hands) {
    const pts = limb(root, arm.joint, arm.end);
    if (short) {
      thick(pts, skin, armW * 0.72, part, true);
      thick(pts.slice(0, 5), cloth, armW * 1.1, part);
    } else {
      // An arm over a body of its own color is told apart by a thin dark edge.
      if (!lined && !dark) shapes.push({ pts, stroke: tone(cloth, -0.28), width: armW + 0.7, part });
      thick(pts, cloth, armW, part);
      if (look.outfit === "jacket-and-tie" || look.outfit === "sweater") line([mix(arm.joint, arm.end, 0.86), mix(arm.joint, arm.end, 0.97)], look.outfit === "sweater" ? second : "#f7f6f0", armW * 1.02, part);
    }
    const dir = mul([arm.end[0] - arm.joint[0], arm.end[1] - arm.joint[1]], 1 / (far(arm.joint, arm.end) || 1));
    const r = 2.5 * thin * look.limbs ** 0.5;
    const at = add(arm.end, mul(dir, r * 0.5));
    if (shape === "point") thick([at, add(at, mul(dir, r * 2.1))], skin, r * 0.8, part, true);
    if (shape === "mitten") fill(ring(add(at, mul([-dir[1], dir[0]], r * 0.8 * (part === "arm-left" ? 1 : -1))), r * 0.42, r * 0.42, 0, 2, 10), skin, part, true);
    fill(ring(at, r, r, 0, 2, 16), skin, part, true);
  }

  const chinArc = headRing(1, Math.PI * 0.12, Math.PI * 0.88, 14).reverse();
  return {
    shapes,
    points: {
      head: headC, headR: R, headTurn: turn, neck, shoulderL, shoulderR, handL: armL.end, handR: armR.end, chest: chest(0, 12),
      footL: [pose.footL[0] * S, -pose.footL[1] * S], footR: [pose.footR[0] * S, -pose.footR[1] * S], eyes, mouth: lip, chin: chinArc,
    },
  };
}

export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The edges of everything drawn, with the thickness of the lines. */
export function boundsOf(shapes: readonly Shape[]): Bounds {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const s of shapes) {
    const w = s.stroke ? (s.width ?? 1) / 2 : 0;
    for (const [x, y] of s.pts) {
      if (x - w < b.x0) b.x0 = x - w;
      if (x + w > b.x1) b.x1 = x + w;
      if (y - w < b.y0) b.y0 = y - w;
      if (y + w > b.y1) b.y1 = y + w;
    }
  }
  return b;
}
