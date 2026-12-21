/**
 * Motion paths: a layer follows a smooth curve through points drawn on the stage. The curve is
 * a Catmull-Rom spline through every point, walked at an even speed (by arc length), so the
 * easing alone sets how the layer speeds up and slows down.
 */
import type { MotionPath } from "@/types/motion";
import { ease } from "./easing";

type Pt = { x: number; y: number };

const SAMPLES_PER_SEGMENT = 24;

function catmullRom(p0: Pt, p1: Pt, p2: Pt, p3: Pt, s: number): Pt {
  const s2 = s * s;
  const s3 = s2 * s;
  const f = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * s + (2 * a - 5 * b + 4 * c - d) * s2 + (-a + 3 * b - 3 * c + d) * s3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) };
}

/** Points along the whole curve, evenly spaced in the spline's own parameter. */
export function pathPolyline(points: Pt[]): Pt[] {
  if (points.length < 2) return points.slice();
  const out: Pt[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    for (let k = 0; k < SAMPLES_PER_SEGMENT; k++) out.push(catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT));
  }
  out.push(points[points.length - 1]);
  return out;
}

/** The point at distance fraction u (0..1) along the polyline, and the direction there. */
function atFraction(poly: Pt[], u: number, aspect: number): { pt: Pt; angleDeg: number } {
  // Lengths in stage proportions: y percent is of the height, so scale it by 1 / aspect.
  const len: number[] = [0];
  for (let i = 1; i < poly.length; i++) {
    const dx = poly[i].x - poly[i - 1].x;
    const dy = (poly[i].y - poly[i - 1].y) / aspect;
    len.push(len[i - 1] + Math.hypot(dx, dy));
  }
  const total = len[len.length - 1];
  if (total === 0) return { pt: poly[0], angleDeg: 0 };
  const target = Math.min(1, Math.max(0, u)) * total;
  let i = 1;
  while (i < len.length - 1 && len[i] < target) i++;
  const a = poly[i - 1];
  const b = poly[i];
  const seg = len[i] - len[i - 1];
  const f = seg === 0 ? 0 : (target - len[i - 1]) / seg;
  const angleDeg = (Math.atan2((b.y - a.y) / aspect, b.x - a.x) * 180) / Math.PI;
  return { pt: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }, angleDeg };
}

/**
 * Offset (and heading, when orient is on) of a layer on its path at time tMs of its clip.
 * aspect is the stage width over its height.
 */
export function samplePath(path: MotionPath, tMs: number, aspect = 16 / 9): { x: number; y: number; rotate: number } {
  const pts = path.points;
  if (pts.length === 0) return { x: 0, y: 0, rotate: 0 };
  if (pts.length === 1) return { x: pts[0].x, y: pts[0].y, rotate: 0 };
  const span = path.endMs - path.startMs;
  const raw = span <= 0 ? (tMs >= path.endMs ? 1 : 0) : (tMs - path.startMs) / span;
  const u = ease(path.easing, raw);
  const { pt, angleDeg } = atFraction(pathPolyline(pts), u, aspect);
  return { x: pt.x, y: pt.y, rotate: path.orient ? angleDeg : 0 };
}

/** An SVG path of the curve in stage percent, with the layer's anchor at (ax, ay). */
export function pathSvgD(points: Pt[], ax: number, ay: number): string {
  const poly = pathPolyline(points);
  return poly.map((p, i) => `${i === 0 ? "M" : "L"}${(ax + p.x).toFixed(2)} ${(ay + p.y).toFixed(2)}`).join(" ");
}

export interface PathTemplate {
  id: string;
  label: string;
  note: string;
}

export const PATH_TEMPLATES: PathTemplate[] = [
  {
    id: "drone-deliver",
    label: "Deliver to the card",
    note: "The drone rises, flies in an arc to the diagram card, drops off and flies home.",
  },
  { id: "swoop-in", label: "Swoop in", note: "Comes in from above the stage in a curve and lands in place." },
  { id: "loop", label: "Loop", note: "A small loop around its place and back." },
  { id: "wave", label: "Wave", note: "Drifts sideways in a gentle wave." },
];

/**
 * Builds a template path. `target` is the offset from the layer's anchor to where a delivery
 * ends (the drone's drop-off point above the card's corner).
 */
export function templatePath(id: string, startMs: number, endMs: number, target: Pt = { x: -30, y: 4 }): MotionPath | null {
  const base = { startMs: Math.round(startMs), endMs: Math.round(endMs), orient: false, templateId: id };
  switch (id) {
    case "drone-deliver":
      return {
        ...base,
        easing: "ease-in-out",
        points: [
          { x: 0, y: 0 },
          { x: target.x * 0.45, y: Math.min(0, target.y) - 14 },
          { x: target.x, y: target.y },
          { x: target.x * 0.55, y: Math.min(0, target.y) - 8 },
          { x: 0, y: 0 },
        ],
      };
    case "swoop-in":
      return { ...base, easing: "brand", points: [{ x: 18, y: -60 }, { x: -10, y: -18 }, { x: 0, y: 0 }] };
    case "loop":
      return {
        ...base,
        easing: "ease-in-out",
        points: [{ x: 0, y: 0 }, { x: 6, y: -6 }, { x: 0, y: -12 }, { x: -6, y: -6 }, { x: 0, y: 0 }],
      };
    case "wave":
      return {
        ...base,
        easing: "linear",
        points: [{ x: 0, y: 0 }, { x: 5, y: -3 }, { x: 10, y: 0 }, { x: 5, y: 3 }, { x: 0, y: 0 }],
      };
    default:
      return null;
  }
}
