/** Small helpers for the designer's drawings: colors, smooth curves and SVG text. */

export type Pt = readonly [x: number, y: number];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const toRgb = (hex: string) => rgb(hex) as unknown as readonly [number, number, number];
const two = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0");

/** A color between two others. */
export function blend(a: string, b: string, t: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => two(v + (y[i] - v) * t)).join("")}`;
}
/** Darker (below 0) or lighter (above 0). Dark tones go to a warm brown, never to grey. */
export const tone = (hex: string, by: number) => (by < 0 ? blend(hex, "#1c0d08", -by) : blend(hex, "#fff6ea", by));
export const lightness = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return (r * 0.299 + g * 0.587 + b * 0.114) / 255;
};

export const n = (v: number) => String(Math.round(v * 10) / 10);
export const at = ([x, y]: Pt) => `${n(x)} ${n(y)}`;
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Two control points for each step of a smooth line through all the points. */
function controls(p: readonly Pt[], closed: boolean): [Pt, Pt, Pt, Pt][] {
  const len = p.length;
  const get = (i: number) => (closed ? p[(i + len) % len] : p[clamp(i, 0, len - 1)]);
  return Array.from({ length: closed ? len : len - 1 }, (_, i) => {
    const [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
    return [b, [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6], [c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6], c];
  });
}
/** A smooth SVG path through the points. */
export function curve(p: readonly Pt[], closed = false): string {
  return `M${at(p[0])}${controls(p, closed).map(([, a, b, c]) => `C${at(a)} ${at(b)} ${at(c)}`).join("")}${closed ? "Z" : ""}`;
}
/** Points along the same smooth line, for measuring. */
export function along(p: readonly Pt[], steps = 6, closed = false): Pt[] {
  const parts = controls(p, closed);
  const out: Pt[] = [parts[0][0]];
  for (const [a, b, c, d] of parts) {
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const w = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
      out.push([0, 1].map((i) => a[i] * w[0] + b[i] * w[1] + c[i] * w[2] + d[i] * w[3]) as unknown as Pt);
    }
  }
  return out;
}
export const poly = (p: readonly Pt[], closed = true) => `M${p.map(at).join("L")}${closed ? "Z" : ""}`;

/** The drawing is symmetric around x = 450. */
export const MID = 450;
export const flip = ([x, y]: Pt): Pt => [2 * MID - x, y];
/** A closed outline from its right half, listed from the top middle down to the bottom middle. */
export const both = (right: readonly Pt[]): Pt[] => [...right, ...right.slice(1, -1).reverse().map(flip)];

export const fill = (d: string, color: string, more = "") => `<path d="${d}" fill="${color}" ${more}/>`;
export const stroke = (d: string, color: string, width: number, more = "") => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
export const oval = (x: number, y: number, rx: number, ry: number, color: string, more = "") => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${color}" ${more}/>`;
/** The same drawing on both sides. `draw` draws the right side. */
export const mirrored = (draw: string) => `${draw}<g transform="translate(${2 * MID} 0) scale(-1 1)">${draw}</g>`;

/** Numbers that look random and are the same every time, so a design is always the same picture. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
