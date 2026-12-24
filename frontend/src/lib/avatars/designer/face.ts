/** The head of a designed avatar: where each part is, and the drawing of the face on it. */
import { lashShape, type Lash, type PictureFaceMap } from "../pictureFace";
import type { AvatarDesign } from "./settings";
import { MID, along, both, blend, clamp, curve, fill, flip, lerp, lightness, mirrored, n, oval, poly, seeded, stroke, tone, toRgb, type Pt } from "./shapes";

const at2 = (x: number, y: number) => `${n(x)} ${n(y)}`;

export const WIDTH = 900;
export const HEIGHT = 930;

/** Reads a design's values with their kinds. Sliders come as -1 to 1, strengths as 0 to 1. */
export function reader(design: AvatarDesign) {
  const v = design.values;
  return {
    is: (id: string, ...any: string[]) => any.includes(v[id] as string),
    text: (id: string) => v[id] as string,
    num: (id: string) => (v[id] as number) / 100,
    on: (id: string) => v[id] === true,
  };
}
export type Reader = ReturnType<typeof reader>;

const FACES: Record<string, { temple: number; cheek: number; jaw: number; chin: number; long: number }> = {
  oval: { temple: 0.93, cheek: 1, jaw: 0.86, chin: 0.5, long: 0 },
  round: { temple: 0.96, cheek: 1.08, jaw: 1, chin: 0.6, long: -12 },
  square: { temple: 0.97, cheek: 1, jaw: 1, chin: 0.72, long: -4 },
  heart: { temple: 1.03, cheek: 1, jaw: 0.79, chin: 0.36, long: 4 },
  long: { temple: 0.9, cheek: 0.93, jaw: 0.84, chin: 0.5, long: 22 },
  diamond: { temple: 0.84, cheek: 1.05, jaw: 0.82, chin: 0.38, long: 6 },
};
const EYES: Record<string, { w: number; up: number; low: number; skew: number; tilt: number; crease: number }> = {
  almond: { w: 1, up: 21, low: 13, skew: 0, tilt: 3, crease: 9 },
  round: { w: 0.94, up: 27, low: 20, skew: 0, tilt: 0, crease: 8 },
  wide: { w: 1.12, up: 25, low: 16, skew: 0, tilt: 2, crease: 9 },
  narrow: { w: 1.05, up: 14, low: 10, skew: 0.1, tilt: 3, crease: 9 },
  cat: { w: 1.08, up: 20, low: 11, skew: 0.17, tilt: 9, crease: 9 },
  droopy: { w: 1.02, up: 20, low: 14, skew: -0.15, tilt: -5, crease: 10 },
  monolid: { w: 1.08, up: 15, low: 11, skew: 0.12, tilt: 5, crease: 0 },
  hooded: { w: 1.04, up: 16, low: 12, skew: 0.04, tilt: 3, crease: 5 },
};
const LIPS: Record<string, { w: number; up: number; low: number; bow: number }> = {
  medium: { w: 1, up: 12, low: 16, bow: 4 },
  full: { w: 1.02, up: 18, low: 24, bow: 5 },
  thin: { w: 1, up: 6, low: 9, bow: 2 },
  heart: { w: 0.86, up: 17, low: 19, bow: 8 },
  wide: { w: 1.24, up: 12, low: 16, bow: 3 },
  "full-lower-lip": { w: 0.98, up: 9, low: 24, bow: 4 },
};
const LASHES: Record<string, { count: number; long: number; wide: number; outer: number; uneven: number }> = {
  natural: { count: 9, long: 9, wide: 3, outer: 1.5, uneven: 0 },
  full: { count: 13, long: 13, wide: 3.6, outer: 1.5, uneven: 0 },
  doll: { count: 9, long: 19, wide: 4, outer: 1.05, uneven: 0 },
  "wispy-extensions": { count: 13, long: 22, wide: 3.4, outer: 1.25, uneven: 0.45 },
  "cat-eye-extensions": { count: 13, long: 13, wide: 3.8, outer: 2.6, uneven: 0 },
  "volume-extensions": { count: 19, long: 22, wide: 4.4, outer: 1.3, uneven: 0.12 },
};

/** Every place the drawing, the clothes and the moving face agree on. */
export function layoutOf(r: Reader) {
  const f = FACES[r.text("face")];
  const wide = 134 * (1 + 0.13 * r.num("faceWidth"));
  const jaw = f.jaw * (1 + 0.14 * r.num("jaw")) * (1 + 0.05 * r.num("cheeks"));
  const chinY = 494 + f.long + 18 * r.num("chin");
  const right: Pt[] = [
    [MID, 130],
    [MID + wide * f.temple * 0.62, 146],
    [MID + wide * f.temple, 214],
    [MID + wide * f.cheek * (1 + 0.05 * r.num("cheeks")), 312],
    [MID + wide * jaw, 402 + f.long * 0.5],
    [MID + wide * f.chin * (1 + 0.1 * r.num("jaw")), chinY - 19],
    [MID, chinY],
  ];
  const eye = EYES[r.text("eyes")];
  const eyeW = 38 * eye.w * (1 + 0.18 * r.num("eyeSize"));
  const eyeX = Math.max(eyeW + 17, 63 * (1 + 0.16 * r.num("eyeSpace")));
  const eyeY = 306 - 14 * r.num("eyeHeight");
  const noseLong: Record<string, number> = { button: -8, long: 13, upturned: -6 };
  const noseY = 384 + (noseLong[r.text("nose")] ?? 0) + 11 * r.num("noseLength") - 8 * r.num("noseHeight");
  const lipShape = LIPS[r.text("lips")];
  const lip = { ...lipShape, up: lipShape.up * (1 + 0.5 * r.num("upperLip")), low: lipShape.low * (1 + 0.5 * r.num("lowerLip")) };
  const mouthY = Math.max(noseY + 34 + lip.up * 0.6, 436 + f.long * 0.4 - 9 * r.num("mouthHeight"));
  return { wide, right, chinY, jawX: wide * jaw, eye, eyeW, eyeX, eyeY, noseY, lip, mouthY: Math.min(mouthY, chinY - 34), mouthW: 50 * lip.w * (1 + 0.18 * r.num("mouthWidth")), bodyY: 566 + 12 * r.num("neck") };
}
export type Layout = ReturnType<typeof layoutOf>;

/** The face's own edge, all around. */
export const faceEdge = (l: Layout) => both(l.right);
/** The lower edge, from the picture's left cheek to its right one, `out` pixels outside it. */
export function lowerEdge(l: Layout, out = 0, drop = 0): Pt[] {
  const half = along(l.right, 8).filter(([, y]) => y >= 300);
  const grown = half.map(([x, y]): Pt => {
    const down = clamp((y - 330) / 130, 0, 1);
    return [x + out * clamp((x - MID) / 60, 0, 1), y + (out + drop) * down * down];
  });
  let edge: Pt[] = [...grown.map(flip), ...grown.slice(0, -1).reverse()];
  // Grown hair hides the corners of the jaw.
  for (let pass = 0; pass < (drop ? 10 : 0); pass++) edge = edge.map((p, i): Pt => (i === 0 || i === edge.length - 1 ? p : [(edge[i - 1][0] + p[0] * 2 + edge[i + 1][0]) / 4, (edge[i - 1][1] + p[1] * 2 + edge[i + 1][1]) / 4]));
  return edge;
}

/** The edges of the right-hand eye on the picture, from the nose outwards. */
function eyeEdges(r: Reader, l: Layout, steps = 16): { upper: Pt[]; lower: Pt[] } {
  const { eye, eyeW, eyeX, eyeY } = l;
  const size = 1.14 * (1 + 0.2 * r.num("eyeSize"));
  const tilt = eye.tilt + 8 * r.num("eyeTilt");
  const line = (high: number, skew: number): Pt[] =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const u = (i / steps) * 2 - 1;
      const w = clamp(u - skew * (1 - u * u), -1, 1);
      return [MID + eyeX + u * eyeW, eyeY - tilt * u - high * Math.pow(1 - w * w, 0.72)];
    });
  return { upper: line(eye.up * size, eye.skew), lower: line(-eye.low * size, -eye.skew * 0.4) };
}

/** Where the lips meet, corner to corner. */
function mouthLine(r: Reader, l: Layout, steps = 12): Pt[] {
  const deep = 14 + 16 * r.num("smile");
  return Array.from({ length: steps + 1 }, (_, i) => {
    const u = (i / steps) * 2 - 1;
    // A small dip in the middle, as real lips have.
    return [MID + u * l.mouthW, l.mouthY + deep * (0.45 - Math.pow(Math.abs(u), 2.3)) + 1.2 * Math.exp(-u * u * 14)];
  });
}

function lashesOf(r: Reader, l: Layout): Lash[] {
  const s = LASHES[r.text("lashes")];
  if (!s) return [];
  const long = s.long * (1 + 0.55 * r.num("lashLength"));
  const curl = 1 + 0.9 * r.num("lashCurl");
  const out: Lash[] = [];
  for (let i = 0; i < s.count; i++) {
    const u = lerp(-0.62, 0.97, i / (s.count - 1));
    const mine = long * lerp(0.75, s.outer, Math.pow((u + 0.62) / 1.59, 1.6)) * (i % 2 ? 1 - s.uneven : 1);
    const lean = lerp(-0.35, 1.05, (u + 0.62) / 1.59);
    const lash = { up: mine * Math.cos(lean * 0.9), across: mine * Math.sin(lean), bend: mine * 0.28 * curl, width: s.wide };
    const x = l.eyeX + u * l.eyeW;
    out.push({ eye: "eyeLeft", x: MID + x, ...lash }, { eye: "eyeRight", x: MID - x, ...lash, across: -lash.across, bend: -lash.bend });
  }
  return out;
}

/** Skin on the lid when the eye is shut: with its eyeshadow. */
function lidColor(r: Reader): string {
  const lid = tone(r.text("skin"), -0.08);
  return r.is("shadow", "none") ? lid : blend(lid, r.text("shadowColor"), 0.25 + 0.65 * r.num("shadowStrength"));
}
const LINER: Record<string, { px: number; wing: number }> = { none: { px: 4.5, wing: 0 }, thin: { px: 6, wing: 0 }, winged: { px: 7, wing: 20 }, "bold-wing": { px: 10, wing: 32 }, kohl: { px: 8, wing: 7 } };
const linerColor = (r: Reader) => (r.is("liner", "none") ? tone(r.text("skin"), -0.78) : r.text("linerColor"));
/** How much of the skin's own red, green and blue light the lips keep, so they follow every skin tone. */
const LIP_KEEPS: Record<string, readonly [number, number, number]> = { muted: [0.68, 0.5, 0.62], pink: [0.92, 0.5, 0.68], brown: [0.5, 0.36, 0.4] };
function naturalLip(r: Reader): string {
  const skin = r.text("skin");
  const keeps = LIP_KEEPS[r.text("lipTint")];
  if (!keeps) return blend(skin, "#a8413a", lightness(skin) > 0.45 ? 0.42 : 0.3);
  const light = toRgb(skin).map((v, i) => 255 * Math.pow(Math.pow(v / 255, 2.2) * keeps[i], 1 / 2.2));
  return `#${light.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

/** Where the face is, for the player that moves it (pictureFace.ts). */
export function faceMapOf(r: Reader, l: Layout, chin: readonly Pt[], ground: number): PictureFaceMap {
  const { upper, lower } = eyeEdges(r, l);
  const mirror = (p: readonly Pt[]) => [...p].reverse().map(flip);
  const mouth = mouthLine(r, l);
  const from = Math.min(...upper.map((p) => p[1])) - 2;
  const lips = r.is("lipstick", "none") ? naturalLip(r) : r.text("lipColor");
  return {
    width: WIDTH,
    height: HEIGHT,
    mouthUpper: mouth,
    mouthLower: mouth,
    eyeRight: { upper: mirror(upper), lower: mirror(lower), skinFromY: from },
    eyeLeft: { upper, lower, skinFromY: from },
    head: { cx: MID, cy: 300, rx: l.wide * 1.45, ry: 245, pivotX: MID, pivotY: l.chinY + 14 },
    body: [[0, ground], [WIDTH, ground]],
    chin,
    lashes: { color: r.text("lashColor"), strokes: lashesOf(r, l) },
    drawn: {
      lid: toRgb(lidColor(r)),
      lash: toRgb(linerColor(r)),
      lashPx: LINER[r.text("liner")].px,
      teeth: [255, 250, 242],
      cavity: toRgb(blend(lips, "#2a0c0b", 0.78)),
      tongue: [201, 92, 82],
    },
  };
}

const blur = (id: string, by: number) => `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${by}"/></filter>`;

function skinLayers(r: Reader, l: Layout): string {
  const skin = r.text("skin");
  const deep = tone(skin, -0.32);
  const light = tone(skin, 0.45);
  const rose = blend(skin, "#c4503f", 0.5);
  let o = "";
  // The light comes from the upper left: a soft shade on the right side and under the cheekbones.
  o += fill(`M${n(MID + l.wide * 0.62)} 120C${n(MID + l.wide * 0.95)} 300 ${n(MID + l.wide * 0.72)} 420 ${MID + 20} ${n(l.chinY + 8)}L${n(MID + l.wide + 60)} ${n(l.chinY + 10)}V120Z`, deep, 'opacity=".34" filter="url(#b14)"');
  o += oval(MID - 34, 208, 62, 36, light, 'opacity=".34" filter="url(#b14)"');
  o += mirrored(oval(MID + l.wide * 0.56, 372, 30, 20, rose, 'opacity=".2" filter="url(#b8)"'));
  o += oval(MID, l.chinY - 12, 30, 11, light, 'opacity=".22" filter="url(#b8)"');
  if (r.is("shading", "sculpted")) {
    // Light from above: the eyes lie deeper than the brow and the nose, and the cheekbones stand out.
    const cx = MID + l.eyeX;
    o += mirrored(oval(cx - 4, l.eyeY - 19, l.eyeW + 9, 17, deep, 'opacity=".5" filter="url(#b8)"') + oval(MID + 22, l.eyeY - 6, 13, 24, deep, 'opacity=".5" filter="url(#b8)"') + stroke(`M${n(cx - l.eyeW * 0.8)} ${n(l.eyeY + l.eye.low + 13)}Q${n(cx)} ${n(l.eyeY + l.eye.low + 25)} ${n(cx + l.eyeW * 0.7)} ${n(l.eyeY + l.eye.low + 13)}`, deep, 4, 'opacity=".4" filter="url(#b3)"'));
    o += mirrored(oval(cx + 12, l.eyeY + 52, 30, 14, light, 'opacity=".32" filter="url(#b8)"') + fill(`M${n(MID + l.wide)} 344Q${n(MID + l.wide * 0.72)} 386 ${n(MID + l.mouthW + 20)} ${n(l.mouthY - 16)}Q${n(MID + l.wide * 0.66)} ${n(l.mouthY + 16)} ${n(MID + l.wide)} ${n(l.mouthY)}Z`, deep, 'opacity=".34" filter="url(#b14)"') + fill(`M${n(MID + l.wide + 8)} 180Q${n(MID + l.wide * 0.84)} 240 ${n(MID + l.wide * 0.94)} 330H${n(MID + l.wide + 8)}Z`, deep, 'opacity=".45" filter="url(#b8)"'));
    o += oval(MID, l.eyeY - 66, 48, 20, light, 'opacity=".4" filter="url(#b14)"') + mirrored(stroke(`M${MID + 31} ${n(l.noseY - 2)}Q${n(MID + l.mouthW - 4)} ${n(l.noseY + 12)} ${n(MID + l.mouthW + 10)} ${n(l.mouthY - 8)}`, deep, 5, 'opacity=".35" filter="url(#b3)"'));
  }
  const s = r.num("textureStrength");
  const noise = (id: string, freq: string, color: string, op: number) =>
    `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -7 3.6" result="a"/><feFlood flood-color="${color}"/><feComposite in2="a" operator="in"/></filter><rect x="${n(MID - l.wide - 20)}" y="120" width="${n(l.wide * 2 + 40)}" height="${n(l.chinY - 100)}" filter="url(#${id})" opacity="${op.toFixed(2)}"/>`;
  if (r.is("texture", "natural")) o += noise("tx", "0.24", tone(skin, -0.4), 0.15 * s);
  if (r.is("texture", "matte-grain")) o += noise("tx", "0.7", tone(skin, -0.5), 0.24 * s);
  if (r.is("texture", "weathered")) o += noise("tx", "0.09 0.16", tone(skin, -0.42), 0.2 * s) + noise("ty", "0.4", tone(skin, -0.55), 0.12 * s);
  if (r.is("texture", "dewy")) {
    o += `<g opacity="${s.toFixed(2)}">${mirrored(oval(MID + l.wide * 0.6, 346, 25, 9, "#fffaf0", 'opacity=".75" filter="url(#b5)" transform="rotate(-24 ' + n(MID + l.wide * 0.6) + ' 346)"'))}${oval(MID - 20, 196, 46, 13, "#fffaf0", 'opacity=".6" filter="url(#b8)"')}${oval(MID, l.chinY - 13, 15, 5, "#fffaf0", 'opacity=".6" filter="url(#b5)"')}</g>`;
  }
  const rnd = seeded(11);
  if (!r.is("detail", "none")) {
    if (r.is("detail", "vitiligo")) {
      const pale = blend(skin, "#fdeadb", lightness(skin) > 0.7 ? 0.75 : 0.62);
      for (const [x, y, q] of [[MID - l.wide * 0.8, 340, 50], [MID + 62, 250, 36], [MID + 34, l.chinY - 26, 40], [MID - 50, 180, 28]] as const) {
        o += fill(curve(Array.from({ length: 9 }, (_, i): Pt => [x + Math.cos((i / 9) * 6.283) * q * (0.7 + rnd() * 0.6), y + Math.sin((i / 9) * 6.283) * q * (0.7 + rnd() * 0.6)]), true), pale, 'opacity=".9"');
      }
    }
    if (r.is("detail", "birthmark")) o += fill(curve(Array.from({ length: 8 }, (_, i): Pt => [MID + l.wide * 0.62 + Math.cos((i / 8) * 6.283) * 21 * (0.7 + rnd() * 0.6), 384 + Math.sin((i / 8) * 6.283) * 16 * (0.7 + rnd() * 0.6)]), true), blend(skin, "#6e2f24", 0.5), 'opacity=".7"');
    if (r.is("detail", "scar")) o += stroke(`M${n(MID + l.wide * 0.52)} 352q9 20 5 46`, tone(skin, -0.34), 5) + stroke(`M${n(MID + l.wide * 0.52 + 1)} 354q9 20 5 42`, tone(skin, 0.5), 2.2) + stroke(`M${n(MID + l.wide * 0.52)} 366l12 -3M${n(MID + l.wide * 0.52 + 3)} 380l12 -2`, tone(skin, -0.3), 2.4);
    if (r.is("detail", "pimples")) for (const [x, y] of [[-70, 384], [-54, 402], [66, 392], [22, 204], [44, l.chinY - 30]]) o += oval(MID + x, y, 6, 6, blend(skin, "#c23b2c", 0.55), 'opacity=".7"') + oval(MID + x - 1.5, y - 1.5, 2, 2, light, 'opacity=".8"');
  }
  if (!r.is("freckles", "none")) {
    const dots = seeded(23);
    const color = blend(skin, "#6b3218", 0.55);
    const all = r.is("freckles", "all-over");
    const nose = r.is("freckles", "nose");
    let f = "";
    for (let i = 0; i < (all ? 110 : nose ? 30 : 56); i++) {
      const x = (dots() - 0.5) * 2 * (all ? l.wide * 0.92 : nose ? 48 : l.wide * 0.8);
      const y = all ? lerp(170, l.chinY - 14, dots()) : lerp(336, nose ? 384 : 398, dots());
      const near = Math.hypot((Math.abs(x) - l.eyeX) / (l.eyeW + 8), (y - l.eyeY) / 34) < 1 || Math.hypot(x / (l.mouthW + 8), (y - l.mouthY) / 34) < 1;
      if (!near) f += oval(MID + x, y, 1.5 + dots() * 2, 1.4 + dots() * 1.6, color, `opacity="${(0.55 + dots() * 0.45).toFixed(2)}"`);
    }
    o += `<g opacity="${(0.25 + 0.75 * r.num("frecklesStrength")).toFixed(2)}">${f}</g>`;
  }
  const lines = 0.15 + 0.75 * r.num("linesStrength");
  const crease = (d: string) => stroke(d, tone(skin, -0.42), 3.4, `opacity="${lines.toFixed(2)}"`);
  if (r.is("lines", "smile-lines", "all")) o += mirrored(crease(`M${MID + 38} ${n(l.noseY - 2)}Q${n(MID + l.mouthW + 6)} ${n(l.noseY + 18)} ${n(MID + l.mouthW + 17)} ${n(l.mouthY - 2)}`));
  if (r.is("lines", "forehead", "all")) o += crease(`M${MID - 52} 214Q${MID} 206 ${MID + 52} 214M${MID - 40} 230Q${MID} 224 ${MID + 40} 230`);
  if (r.is("lines", "under-eyes", "all")) o += mirrored(crease(`M${n(MID + l.eyeX - l.eyeW * 0.8)} ${n(l.eyeY + l.eye.low + 11)}q${n(l.eyeW * 0.7)} 13 ${n(l.eyeW * 1.45)} 2`) + crease(`M${n(MID + l.eyeX + l.eyeW + 9)} ${n(l.eyeY - 2)}l13 -5M${n(MID + l.eyeX + l.eyeW + 9)} ${n(l.eyeY + 6)}l13 3`));
  // Make-up on the skin.
  if (r.num("contour")) o += mirrored(fill(`M${n(MID + l.wide + 6)} 352Q${n(MID + l.wide * 0.7)} 384 ${n(MID + l.mouthW + 26)} 398Q${n(MID + l.wide * 0.74)} 410 ${n(MID + l.wide + 6)} 404Z`, tone(skin, -0.5), `opacity="${(0.55 * r.num("contour")).toFixed(2)}" filter="url(#b8)"`)) + mirrored(stroke(`M${MID + 13} 300L${MID + 12} ${n(l.noseY - 16)}`, tone(skin, -0.5), 6, `opacity="${(0.4 * r.num("contour")).toFixed(2)}" filter="url(#b3)"`));
  if (!r.is("blush", "none")) {
    const op = `opacity="${(0.15 + 0.6 * r.num("blushStrength")).toFixed(2)}"`;
    const c = r.text("blushColor");
    const x = MID + l.wide * 0.6;
    if (r.is("blush", "apples")) o += mirrored(oval(x, 374, 31, 22, c, `${op} filter="url(#b8)"`));
    if (r.is("blush", "lifted")) o += mirrored(oval(x + 14, 350, 42, 15, c, `${op} filter="url(#b8)" transform="rotate(-28 ${n(x + 14)} 350)"`));
    if (r.is("blush", "sun-kissed")) o += mirrored(oval(x, 366, 32, 18, c, `${op} filter="url(#b8)"`)) + oval(MID, 358, 34, 13, c, `${op} filter="url(#b8)"`);
  }
  if (r.num("highlight")) {
    const op = `opacity="${(0.85 * r.num("highlight")).toFixed(2)}"`;
    o += mirrored(oval(MID + l.wide * 0.68, 338, 27, 8, "#fff4dc", `${op} filter="url(#b5)" transform="rotate(-26 ${n(MID + l.wide * 0.68)} 338)"`)) + stroke(`M${MID - 1} 306V${n(l.noseY - 18)}`, "#fff4dc", 6, `${op} filter="url(#b3)"`) + oval(MID, l.mouthY - 24, 8, 3.5, "#fff4dc", `${op} filter="url(#b3)"`);
  }
  if (r.is("chinDetail", "dimple")) o += oval(MID, l.chinY - 19, 5, 4, deep, 'opacity=".7"');
  if (r.is("chinDetail", "cleft")) o += stroke(`M${MID} ${n(l.chinY - 25)}q3 9 0 17`, deep, 4, 'opacity=".75"');
  return o;
}

function drawNose(r: Reader, l: Layout): string {
  const skin = r.text("skin");
  const kinds: Record<string, { w: number; tip: number; bridge: number; lift: number; hump: number }> = {
    straight: { w: 23, tip: 13, bridge: 0.75, lift: 0, hump: 0 },
    button: { w: 20, tip: 15, bridge: 0.2, lift: 2, hump: 0 },
    wide: { w: 33, tip: 17, bridge: 0.5, lift: 0, hump: 0 },
    curved: { w: 24, tip: 13, bridge: 1, lift: -4, hump: 9 },
    long: { w: 21, tip: 12, bridge: 0.9, lift: -2, hump: 2 },
    upturned: { w: 21, tip: 13, bridge: 0.4, lift: 5, hump: -4 },
    rounded: { w: 28, tip: 20, bridge: 0.35, lift: 0, hump: 0 },
    strong: { w: 27, tip: 17, bridge: 0.7, lift: -2, hump: 2 },
  };
  const k = kinds[r.text("nose")];
  const w = k.w * (1 + 0.28 * r.num("noseWidth"));
  const y = l.noseY;
  const dark = tone(skin, -0.45);
  const shade = tone(skin, -0.24);
  let o = "";
  if (r.is("nose", "strong")) {
    // Both sides of a high bridge, from the brows to the wings, and a round end that stands out.
    o += fill(`M${MID - 13} ${n(l.eyeY - 26)}Q${MID - 9} ${n(l.eyeY + 14)} ${n(MID - w * 0.7)} ${n(y - 10)}L${n(MID - w * 0.36)} ${n(y - 16)}Q${MID - 6} ${n(l.eyeY + 20)} ${MID - 9} ${n(l.eyeY - 26)}Z`, shade, 'opacity=".5" filter="url(#b3)"');
    o += stroke(`M${MID} ${n(l.eyeY - 6)}V${n(y - 20)}`, tone(skin, 0.4), 8, 'opacity=".4" filter="url(#b3)"');
    o += mirrored(stroke(`M${n(MID + w * 0.34)} ${n(y - 19)}Q${n(MID + w * 0.66)} ${n(y - 12)} ${n(MID + w * 0.52)} ${n(y + 1)}`, dark, 2.6, 'opacity=".45"'));
  }
  // The bridge is told by its shaded side, the end by the light on it.
  o += fill(`M${MID + 9} ${n(l.eyeY - 14)}Q${n(MID + 8 + k.hump)} ${n(lerp(l.eyeY, y, 0.45))} ${n(MID + w * 0.72)} ${n(y - 8)}Q${n(MID + w * 0.4)} ${n(y + 8)} ${MID + 4} ${n(y + 6)}Q${n(MID + 12)} ${n(y - 34)} ${MID + 9} ${n(l.eyeY - 14)}Z`, shade, `opacity="${(0.25 + 0.5 * k.bridge).toFixed(2)}" filter="url(#b3)"`);
  o += oval(MID - 3, y - 7 - k.lift * 0.5, k.tip * 0.7, k.tip * 0.55, tone(skin, 0.5), 'opacity=".55" filter="url(#b3)"');
  if (k.bridge > 0.6) o += stroke(`M${n(MID - 12)} ${n(l.eyeY + 8)}Q${n(MID - 11 - k.hump)} ${n(lerp(l.eyeY, y, 0.5))} ${n(MID - w * 0.62)} ${n(y - 19)}`, dark, 3, `opacity="${(0.35 * k.bridge).toFixed(2)}"`);
  o += mirrored(oval(MID + w * 0.46, y + 5 - k.lift * 0.4, w * 0.22, 3.2 + Math.max(0, k.lift) * 0.35, tone(skin, -0.62), 'opacity=".75"'));
  o += stroke(curve(both([[MID, y + 9 - k.lift], [MID + w * 0.22, y + 7.5 - k.lift], [MID + w * 0.42, y + 3.5 - k.lift * 0.6], [MID + w * 0.64, y + 5]]).sort((a, b) => a[0] - b[0])), dark, 3.6);
  o += mirrored(stroke(`M${n(MID + w * 0.82)} ${n(y - 15)}Q${n(MID + w * 1.16)} ${n(y - 2)} ${n(MID + w * 0.88)} ${n(y + 5)}`, dark, 3.6));
  if (r.is("piercing", "nose-stud")) o += oval(MID - w * 0.86, y - 7, 4, 4, "#e6c25e", `stroke="#7d5d18" stroke-width="1.2"`) + oval(MID - w * 0.86 - 1, y - 8.2, 1.3, 1.3, "#fff");
  if (r.is("piercing", "nose-ring")) o += stroke(`M${n(MID - w * 0.8)} ${n(y - 1)}a7.5 7.5 0 1 0 9 5`, "#7d5d18", 4.4) + stroke(`M${n(MID - w * 0.8)} ${n(y - 1)}a7.5 7.5 0 1 0 9 5`, "#e6c25e", 2.6);
  return o;
}

function drawMouth(r: Reader, l: Layout): { defs: string; art: string } {
  const skin = r.text("skin");
  const line = mouthLine(r, l);
  const { lip } = l;
  const bare = naturalLip(r);
  const painted = !r.is("lipstick", "none");
  const color = painted ? blend(bare, r.text("lipColor"), 0.15 + 0.85 * r.num("lipStrength")) : bare;
  const side = (h: number, bow: number, up: boolean): Pt[] =>
    line.map(([x, y], i) => {
      const u = (i / (line.length - 1)) * 2 - 1;
      const round = Math.pow(1 - u * u, up ? 0.8 : 0.62);
      const dip = up ? bow * Math.exp(-u * u * 40) : 0;
      return [x, y + (up ? -h * round + dip : h * round)];
    });
  const top = side(lip.up, lip.bow, true);
  const low = side(lip.low, 0, false);
  const upper = `${curve(top)}L${curve([...line].reverse()).slice(1)}Z`;
  const lower = `${curve(low)}L${curve([...line].reverse()).slice(1)}Z`;
  const fillWith = r.is("lipstick", "ombre") ? "url(#lip)" : color;
  const defs = `<radialGradient id="lip" gradientUnits="userSpaceOnUse" cx="${MID}" cy="${n(l.mouthY + 5)}" r="${n(l.mouthW)}" gradientTransform="translate(0 ${n((l.mouthY + 5) * 0.45)}) scale(1 .55)"><stop offset=".25" stop-color="${color}"/><stop offset="1" stop-color="${tone(color, -0.5)}"/></radialGradient>`;
  let art = fill(upper, r.is("lipstick", "ombre") ? fillWith : tone(color, -0.13)) + fill(lower, fillWith);
  if (r.is("lipstick", "lined")) art += stroke(curve(top), tone(color, -0.45), 3) + stroke(curve(low), tone(color, -0.45), 3);
  else art += stroke(curve(low.slice(2, -2)), tone(painted ? color : skin, -0.35), 2.4, 'opacity=".55"');
  const shine = r.is("lipstick", "gloss") ? 0.85 : r.is("lipstick", "matte") ? 0 : 0.28;
  const mid = line[6][1];
  if (shine) art += oval(MID - l.mouthW * 0.2, mid + lip.low * 0.5, l.mouthW * 0.26, Math.max(1.6, lip.low * 0.15), "#fff8f0", `opacity="${shine}"${r.is("lipstick", "gloss") ? "" : ' filter="url(#b3)"'}`);
  if (r.is("lipstick", "gloss")) art += oval(MID + l.mouthW * 0.3, mid + lip.low * 0.42, l.mouthW * 0.09, Math.max(1.2, lip.low * 0.1), "#fff8f0", 'opacity=".8"') + mirrored(oval(MID + l.mouthW * 0.2, mid - lip.up * 0.62, l.mouthW * 0.1, 1.6, "#fff8f0", 'opacity=".6"'));
  art += stroke(curve(line), tone(color, -0.66), 4.2);
  art += mirrored(stroke(`M${n(MID + l.mouthW - 1)} ${n(line[line.length - 1][1] - 3)}q5 2 5 7`, tone(skin, -0.42), 3, 'opacity=".7"'));
  art += oval(MID, l.mouthY + lip.low + 15, l.mouthW * 0.4, 4, tone(skin, -0.4), 'opacity=".28" filter="url(#b3)"');
  return { defs, art };
}

/** `lashes` false leaves them out, for the player that moves them with the lids. */
function drawEyes(r: Reader, l: Layout, lashes: boolean): { defs: string; art: string } {
  const skin = r.text("skin");
  const { upper, lower } = eyeEdges(r, l);
  const cx = MID + l.eyeX;
  const top = Math.min(...upper.map((p) => p[1]));
  const outer = upper[upper.length - 1];
  const shape = `${poly([...upper, ...[...lower].reverse()])}`;
  const line = linerColor(r);
  const px = LINER[r.text("liner")];
  const defs = `<clipPath id="eye"><path d="${shape}"/></clipPath>`;
  // A shadow over the eye between the lid and the brow, stronger near the lid.
  const above = (high: number, out: number): string => {
    const raised = upper.map(([x, y], i): Pt => {
      const u = (i / (upper.length - 1)) * 2 - 1;
      return [x + (u > 0 ? out * u * u : 0), y - high * Math.pow(1 - Math.pow(Math.abs(u), 2.4), 0.7) - (u > 0 ? out * 0.55 * u * u : 0)];
    });
    return `${curve(raised)}L${curve([...upper].reverse()).slice(1)}Z`;
  };
  let shadow = "";
  if (!r.is("shadow", "none")) {
    const c = r.text("shadowColor");
    const k = r.num("shadowStrength");
    const op = (v: number) => `opacity="${(v * (0.25 + 0.75 * k)).toFixed(2)}"`;
    if (r.is("shadow", "soft")) shadow = fill(above(21, 8), c, `${op(0.8)} filter="url(#b3)"`);
    if (r.is("shadow", "smoky")) shadow = fill(above(27, 14), c, `${op(0.75)} filter="url(#b5)"`) + fill(above(14, 8), tone(c, -0.5), `${op(0.85)} filter="url(#b3)"`) + stroke(curve(lower.slice(6)), tone(c, -0.3), 7, `${op(0.7)} filter="url(#b3)"`);
    if (r.is("shadow", "winged")) shadow = fill(above(20, 34), c, `${op(0.9)} filter="url(#b2)"`);
    if (r.is("shadow", "cut-crease")) shadow = fill(above(27, 14), c, `${op(0.85)} filter="url(#b3)"`) + fill(above(14, 4), tone(c, 0.62), op(1)) + stroke(curve(upper.map(([x, y]): Pt => [x, y - 14])), tone(c, -0.35), 3, op(0.9));
    if (r.is("shadow", "halo")) shadow = fill(above(23, 10), tone(c, -0.3), `${op(0.85)} filter="url(#b3)"`) + oval(cx, top - 6, l.eyeW * 0.36, 9, tone(c, 0.6), `${op(1)} filter="url(#b3)"`);
  }
  const iris = Math.min(l.eyeW * 0.62, 20 * (1 + 0.2 * r.num("eyeSize")) * (1 + 0.22 * r.num("iris")));
  const iy = l.eyeY - 2.5;
  const ball = (color: string, sx: number) => {
    let o = oval(cx, iy, iris, iris, tone(color, -0.5)) + oval(cx, iy, iris * 0.88, iris * 0.88, color);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.283;
      o += stroke(`M${n(cx + Math.cos(a) * iris * 0.5)} ${n(iy + Math.sin(a) * iris * 0.5)}L${n(cx + Math.cos(a) * iris * 0.8)} ${n(iy + Math.sin(a) * iris * 0.8)}`, tone(color, i % 2 ? 0.28 : -0.25), 1.6, 'opacity=".6"');
    }
    o += oval(cx, iy + iris * 0.38, iris * 0.6, iris * 0.38, tone(color, 0.5), 'opacity=".45"');
    o += oval(cx, iy, iris * 0.47, iris * 0.47, "#120b09");
    // Both eyes catch the same light, so it is not mirrored.
    o += oval(cx - sx * iris * 0.34, iy - iris * 0.36, iris * 0.25, iris * 0.27, "#fff") + oval(cx + sx * iris * 0.36, iy + iris * 0.34, iris * 0.11, iris * 0.11, "#fff", 'opacity=".8"');
    return o;
  };
  const one = (color: string, sx: number): string => {
    let o = shadow;
    o += fill(shape, "#fffaf4") + `<g clip-path="url(#eye)">${ball(color, sx)}${stroke(curve(upper.map(([x, y]): Pt => [x, y + 5])), "#4a2a20", 9, 'opacity=".22"')}${oval(upper[0][0] + 3, upper[0][1] + 2, 6, 5, "#d98a78", 'opacity=".7"')}</g>`;
    o += stroke(curve(lower.slice(3)), tone(skin, -0.5), 2.4, 'opacity=".7"');
    if (l.eye.crease) o += stroke(curve(upper.slice(2, -1).map(([x, y], i, a): Pt => [x, y - px.px * 0.5 - l.eye.crease * (0.55 + 0.45 * Math.sin((i / (a.length - 1)) * 3.1416))])), tone(skin, -0.42), 2.8, 'opacity=".6"');
    if (r.is("liner", "kohl")) o += stroke(curve(lower), line, 5.5);
    // The line along the lid, thicker towards the outer corner.
    const thick = upper.map(([x, y], i): Pt => [x, y - px.px * (0.35 + 0.65 * Math.pow(i / (upper.length - 1), 0.7))]);
    const wing: Pt = [outer[0] + px.wing, outer[1] - px.wing * 0.72];
    o += px.wing
      ? fill(`${curve(thick.slice(0, -2))}Q${at2(outer[0] + px.wing * 0.3, outer[1] - px.px * 1.1)} ${at2(...wing)}Q${at2(outer[0] + px.wing * 0.4, outer[1] + 1)} ${at2(outer[0] - 1, outer[1] + 2)}L${curve([...upper].reverse()).slice(1)}Z`, line)
      : fill(`${curve(thick)}L${at2(outer[0] + 3, outer[1] + 1)}L${curve([...upper].reverse()).slice(1)}Z`, line) + stroke(curve(upper), line, 2.4);
    if (r.on("lowerLashes")) {
      const c = r.is("lashes", "none") ? tone(skin, -0.75) : r.text("lashColor");
      for (let i = 7; i < lower.length - 1; i += 2) o += stroke(`M${at2(...(lower[i] as [number, number]))}q${n(1 + (i - 7) * 0.5)} 5 ${n(2 + (i - 7) * 0.8)} 8`, c, 2.2);
    }
    return o;
  };
  const second = r.is("eyeColorTwo", "its-own-color") ? r.text("eyeColorLeft") : r.text("eyeColor");
  let art = one(second, 1) + `<g transform="translate(${2 * MID} 0) scale(-1 1)">${one(r.text("eyeColor"), -1)}</g>`;
  if (lashes) {
    const map = faceMapOf(r, l, [], 0);
    for (const lash of map.lashes!.strokes) {
      const [a, c, tip, d, b] = lashShape(map, lash, 0);
      art += fill(`M${at2(...a)}Q${at2(...c)} ${at2(...tip)}Q${at2(...d)} ${at2(...b)}Z`, map.lashes!.color);
    }
  }
  return { defs, art };
}

function drawBrows(r: Reader, l: Layout): string {
  const kinds: Record<string, { arch: number; peak: number; thick: number; long: number; rise: number; hair: number; low?: number }> = {
    "soft-arch": { arch: 13, peak: 0.6, thick: 8, long: 1, rise: -3, hair: 0 },
    straight: { arch: 3, peak: 0.55, thick: 9, long: 1, rise: 0, hair: 0 },
    "high-arch": { arch: 21, peak: 0.66, thick: 7.5, long: 1.04, rise: 0, hair: 0 },
    rounded: { arch: 19, peak: 0.5, thick: 7.5, long: 0.96, rise: -5, hair: 0 },
    bushy: { arch: 10, peak: 0.6, thick: 13, long: 1.08, rise: -3, hair: 1 },
    thin: { arch: 15, peak: 0.55, thick: 3.6, long: 1.02, rise: -3, hair: 0 },
    angled: { arch: 15, peak: 0.74, thick: 9, long: 1.05, rise: 12, hair: 0 },
    "full-tapered": { arch: 15, peak: 0.52, thick: 9.5, long: 1.16, rise: 1, hair: 2, low: 9 },
  };
  const k = kinds[r.text("brows")];
  if (!k) return "";
  const color = r.text("browColor") || tone(r.text("hairColor"), lightness(r.text("hairColor")) > 0.55 ? -0.35 : -0.12);
  const thick = k.thick * (1 + 0.5 * r.num("browThick"));
  const base = l.eyeY - l.eye.up * 1.14 - 22 + (k.low ?? 0) - 10 * r.num("browHeight");
  const from = Math.max(MID + 9, MID + l.eyeX - 37 - (k.low ? 7 : 0) + 14 * r.num("browSpace"));
  const long = 82 * k.long;
  const rise = k.rise + 14 * r.num("browTilt");
  const mid = (s: number): Pt => {
    const bump = s < k.peak ? Math.sin((s / k.peak) * 1.5708) : Math.cos(((s - k.peak) / (1 - k.peak)) * 1.5708);
    return [from + s * long, base - k.arch * (0.35 + 0.65 * bump) - rise * (s - 0.4)];
  };
  // A tapered brow is fullest a third of the way out and ends in a point.
  const half = (s: number) => thick * (k.low ? 0.52 + 0.48 * Math.sin(Math.min(1, s / 0.36) * 1.5708) - 0.86 * Math.pow(clamp((s - 0.36) / 0.64, 0, 1), 1.5) : s < 0.12 ? 0.75 + s * 2 : 1 - 0.78 * Math.pow((s - 0.12) / 0.88, 1.7));
  const steps = Array.from({ length: 11 }, (_, i) => i / 10);
  const d = curve([...steps.map((s): Pt => [mid(s)[0], mid(s)[1] - half(s)]), ...[...steps].reverse().map((s): Pt => [mid(s)[0], mid(s)[1] + half(s) * 0.8])], true);
  const hairs = (count: number, seed: number, c: string, w: number) => {
    const rnd = seeded(seed);
    let o = "";
    for (let i = 0; i < count; i++) {
      const s = 0.03 + rnd() * 0.85;
      const [x, y] = mid(s);
      const y0 = y + (rnd() - 0.4) * half(s) * 1.5;
      o += stroke(`M${n(x)} ${n(y0 + 3)}l${n(7 + s * 5)} ${n(-7 + s * 9)}`, c, w);
    }
    return o;
  };
  let o = fill(d, color) + (k.hair === 1 ? hairs(26, 5, color, 3.4) : "") + hairs(k.hair ? 20 : 12, 8, tone(color, 0.16), 1.7);
  if (k.hair === 2) {
    // Hairs that grow up at the inner end and lie down along the brow after it.
    const rnd = seeded(31);
    for (let i = 0; i < 40; i++) {
      const s = rnd() * 0.8;
      const [x, y] = mid(s);
      const lie = clamp(s / 0.4, 0, 1);
      o += stroke(`M${n(x)} ${n(y + (rnd() - 0.35) * half(s))}q${n(1 + lie * 5)} ${n(-6 + lie * 2)} ${n(2 + lie * 9)} ${n(-half(s) * 0.75 - 3 + lie * 5)}`, color, 1.8);
    }
  }
  const slit = (s: number) => stroke(`M${n(mid(s)[0] - 3)} ${n(mid(s)[1] + half(s) + 5)}L${n(mid(s)[0] + 5)} ${n(mid(s)[1] - half(s) - 5)}`, r.text("skin"), 4.6);
  const cuts = r.is("browDetail", "slit") ? slit(0.7) : r.is("browDetail", "two-slits") ? slit(0.62) + slit(0.76) : "";
  const ring = r.is("piercing", "brow") ? oval(mid(0.86)[0], mid(0.86)[1] - half(0.86) - 4, 3.4, 3.4, "#dfe2de", 'stroke="#6b6e69" stroke-width="1.2"') + oval(mid(0.9)[0], mid(0.9)[1] + half(0.9) + 5, 3.4, 3.4, "#dfe2de", 'stroke="#6b6e69" stroke-width="1.2"') : "";
  o = `${o}${cuts}${ring}<g transform="translate(${2 * MID} 0) scale(-1 1)">${o}</g>`;
  if (!r.is("browBetween", "clear")) {
    const joined = r.is("browBetween", "joined");
    const rnd = seeded(41);
    const wide = from - MID + 6;
    if (joined) o += oval(MID, mid(0)[1], wide, half(0) * 0.8, color, 'opacity=".45" filter="url(#b3)"');
    for (let i = 0; i < (joined ? 44 : 20); i++) {
      const u = (rnd() - 0.5) * 2;
      o += stroke(`M${n(MID + u * wide)} ${n(mid(0)[1] + (rnd() - 0.4) * half(0) * 1.7)}q${n(u * 2)} -4 ${n(u * 5)} -7`, color, joined ? 1.9 : 1.5, `opacity="${joined ? 0.8 : 0.5}"`);
    }
  }
  return o;
}

/** Cut close: dense on the jaw and the chin, thinner up the cheeks, with skin between the hairs at its edge. */
function trimmedBeard(r: Reader, l: Layout, color: string, light: string): { art: string; edge: Pt[] } {
  const my = l.mouthY;
  const w = l.mouthW;
  const lipLow = my + l.lip.low;
  // A lighter beard is shorter, lets the skin show and leaves the chin under the lip free.
  const amount = r.num("beardFill");
  const less = Math.max(0, -amount);
  const edge = lowerEdge(l, 3 + 2 * amount, 7 + 7 * amount);
  const cheek = l.wide * 0.98;
  const inner: Pt[] = [[MID + cheek - 14, 296], [MID + cheek * 0.86, 372], [MID + cheek * 0.72, my - 16], [MID + w + 24, my - 2], [MID + w + 13, my + 12], [MID + w * lerp(0.86, 1.15, less), lerp(lipLow + 9, l.chinY - 34, less)], [MID + w * lerp(0.42, 0.62, less), lerp(lipLow + 17, l.chinY - 20, less)], [MID, lerp(lipLow + 19, l.chinY - 22, less)]];
  const area = `${poly(edge, false)}L${curve([...inner, ...inner.slice(0, -1).reverse().map(flip)]).slice(1)}Z`;
  const outer = `${poly(edge, false)}L${n(MID + l.wide + 8)} 296H${n(MID - l.wide - 8)}Z`;
  const rnd = seeded(29);
  let o = `<clipPath id="beard"><path d="${outer}"/></clipPath><g clip-path="url(#beard)">${fill(area, color, 'opacity=".34" filter="url(#b8)"')}${fill(area, color, `opacity="${(0.76 + (amount > 0 ? 0.2 : 0.36) * amount).toFixed(2)}" filter="url(#b3)"`)}`;
  // Single hairs outside the edge, so it does not end in a line.
  const border = along(inner, 10);
  for (let i = 0; i < 330; i++) {
    const [x, y] = border[Math.floor(rnd() * border.length)];
    const k = rnd() < 0.5 ? -1 : 1;
    // Beside the ears it is a narrow strip, so its hairs stay near it.
    const cheeky = clamp((y - 320) / 80, 0, 1);
    const away = Math.pow(rnd(), 1.6) * lerp(5, 15, cheeky) - (1 - cheeky) * rnd() * 11;
    const px = MID + k * (x - MID - away * 0.8);
    o += stroke(`M${n(px)} ${n(y - away * (x - MID < w ? 0.5 : 0.8))}q${n(-k * 1.5)} 4 ${n(-k * 3)} 8`, color, 1.7, `opacity="${(0.8 - Math.abs(away) * 0.04).toFixed(2)}"`);
  }
  for (let i = 0; i < 260; i++) {
    const u = (rnd() - 0.5) * 2;
    const x = u * l.jawX * 1.04;
    const y = lerp(lipLow + 16, l.chinY + 4, rnd()) - u * u * 96 * rnd();
    if (Math.hypot(x / (w + 16), (y - my - 6) / 30) > 1) o += stroke(`M${n(MID + x)} ${n(y)}q${n(-u * 3)} 6 ${n(-u * 8)} 11`, i % 3 ? light : tone(color, -0.5), 1.6, 'opacity=".5"');
  }
  o += "</g>";
  // A thin moustache that opens in the middle and meets the beard beside the lips.
  const top = my - l.lip.up;
  const half: Pt[] = [[MID - 1, top - 7], [MID + 12, top - 15], [MID + w * 0.55, top - 10], [MID + w + 4, my - 2], [MID + w + 21, my + 22], [MID + w + 7, my + 15], [MID + w * 0.72, top + 4], [MID + 16, top - 3], [MID - 1, top - 2]];
  o += mirrored(fill(curve(half, true), color, 'opacity=".72" filter="url(#b2)"'));
  for (let i = 0; i < 130; i++) {
    const s = rnd();
    const k = i % 2 ? 1 : -1;
    const y = lerp(top - 16, my + 1, s * s) + rnd() * 9;
    o += stroke(`M${n(MID + k * (4 + s * (w + 4)))} ${n(y)}q${n(k * 2)} 3 ${n(k * (3 + s * 4))} ${n(6 + s)}`, i % 5 ? color : light, 1.7, 'opacity=".8"');
  }
  // The small patch under the lower lip.
  for (let i = 0; i < 26; i++) {
    const x = (rnd() + rnd() - 1) * 13;
    o += stroke(`M${n(MID + x)} ${n(lipLow + 3 + rnd() * 12)}q${n(-x * 0.1)} 3 ${n(-x * 0.2)} 7`, color, 1.8, 'opacity=".8"');
  }
  return { art: o, edge };
}

/** The beard, and the lower edge of the face with it, which is what moves with the jaw. */
function drawBeard(r: Reader, l: Layout): { art: string; edge: Pt[] } {
  const kind = r.text("beard");
  const plain = lowerEdge(l);
  if (kind === "none") return { art: "", edge: plain };
  const color = r.text("beardColor") || r.text("hairColor");
  const light = tone(color, lightness(color) > 0.5 ? -0.22 : 0.2);
  const my = l.mouthY;
  const moustache = (): string => {
    const y = my - l.lip.up - 2;
    const w = l.mouthW + 13;
    const half: Pt[] = [[MID, y - 13], [MID + 20, y - 18], [MID + w * 0.72, y - 5], [MID + w, y + 15], [MID + w * 0.66, y + 8], [MID + 18, y + 3], [MID, y + 1]];
    let o = fill(curve(both(half), true), color);
    const rnd = seeded(3);
    for (let i = 0; i < 22; i++) {
      const s = (rnd() - 0.5) * 2;
      o += stroke(`M${n(MID + s * w * 0.72)} ${n(y - 10 + Math.abs(s) * 9 + rnd() * 5)}q${n(s * 6)} 1 ${n(s * 11)} ${n(5 + Math.abs(s) * 3)}`, light, 1.7, 'opacity=".6"');
    }
    return o;
  };
  const full: Record<string, { out: number; drop: number; strokes: number }> = { short: { out: 2, drop: 3, strokes: 70 }, full: { out: 7, drop: 20, strokes: 120 }, long: { out: 10, drop: 58, strokes: 170 }, stubble: { out: 0, drop: 0, strokes: 0 }, "moustache-and-stubble": { out: 0, drop: 0, strokes: 0 } };
  if (kind === "moustache") return { art: moustache(), edge: plain };
  const rnd = seeded(17);
  if (kind === "goatee") {
    const w = l.mouthW * 0.78;
    const half: Pt[] = [[MID, my + l.lip.low + 9], [MID + w * 0.5, my + l.lip.low + 7], [MID + w * 0.95, my + 12], [MID + w + 14, my + 14], [MID + w * 0.9, l.chinY - 16], [MID + w * 0.45, l.chinY + 9], [MID, l.chinY + 15]];
    let o = fill(curve(both(half), true), color);
    for (let i = 0; i < 34; i++) {
      const s = (rnd() - 0.5) * 1.5;
      o += stroke(`M${n(MID + s * w)} ${n(lerp(my + l.lip.low + 14, l.chinY + 2, rnd()))}q${n(-s * 3)} 5 ${n(-s * 7)} 10`, light, 1.8, 'opacity=".55"');
    }
    return { art: moustache() + o, edge: lowerEdge(l, 0, 0).map(([x, y]): Pt => [x, y + 15 * clamp(1 - Math.abs(x - MID) / (w * 0.9), 0, 1)]) };
  }
  if (kind === "trimmed") return trimmedBeard(r, l, color, light);
  const k = full[kind];
  const edge = lowerEdge(l, k.out, k.drop);
  const cheekX = l.wide * 0.98;
  const inner: Pt[] = [[MID + cheekX - 10, 322], [MID + cheekX * 0.8, 380], [MID + l.mouthW + 26, 402], [MID + 34, my - l.lip.up - 19], [MID, my - l.lip.up - 14]];
  const outline = `${poly(edge, false)}L${curve([...inner, ...inner.slice(0, -1).reverse().map(flip)]).slice(1)}Z`;
  if (k.strokes === 0) {
    // The shade fades into the cheeks and ends at the jaw.
    const face = curve(faceEdge(l), true);
    let o = `<clipPath id="beard"><path d="${face}"/></clipPath><g clip-path="url(#beard)">${fill(outline, color, 'opacity=".32" filter="url(#b5)"')}`;
    for (let i = 0; i < 420; i++) {
      const x = (rnd() - 0.5) * 2 * l.wide;
      const y = lerp(330, l.chinY, rnd());
      if (Math.abs(x) < l.wide * 0.8 && y < my - l.lip.up - 22 - 0.0016 * x * x) continue;
      if (Math.hypot(x / (l.mouthW + 2), (y - my - 4) / 24) > 1) o += stroke(`M${n(MID + x)} ${n(y)}l${n(-x * 0.015)} 3.4`, color, 1.6, 'opacity=".55"');
    }
    return { art: `${o}</g>${kind === "stubble" ? "" : moustache()}`, edge: plain };
  }
  let o = fill(outline, color, `stroke="${tone(color, -0.5)}" stroke-width="4" stroke-linejoin="round"`);
  // Skin right under the lower lip, as a trimmed beard leaves.
  o += oval(MID, my + l.lip.low * 0.5, l.mouthW + 3, l.lip.low + 5, r.text("skin"), 'opacity=".9" filter="url(#b2)"');
  o += fill(curve([[MID - 8, my + l.lip.low + 3], [MID, my + l.lip.low + 1], [MID + 8, my + l.lip.low + 3], [MID + 6, my + l.lip.low + 24], [MID - 6, my + l.lip.low + 24]], true), color);
  o += `<clipPath id="beard"><path d="${outline}"/></clipPath><g clip-path="url(#beard)">`;
  for (let i = 0; i < k.strokes; i++) {
    const s = (rnd() - 0.5) * 2;
    const x = s * l.jawX * 1.02;
    const y = lerp(my - 6, l.chinY + k.drop, rnd()) - s * s * (52 + k.drop * 0.4);
    if (Math.hypot(x / (l.mouthW + 9), (y - my - 6) / 30) > 1) o += stroke(`M${n(MID + x)} ${n(y)}q${n(-s * 3)} 7 ${n(-s * 9)} 14`, light, 2, 'opacity=".5"');
  }
  return { art: `${o}</g>${moustache()}`, edge };
}

const MARKS: Record<string, (l: Layout) => Pt> = {
  "above-lip": (l) => [MID + l.mouthW * 0.72, l.mouthY - l.lip.up - 9],
  cheek: (l) => [MID - l.wide * 0.56, 380],
  chin: (l) => [MID + 26, l.chinY - 22],
  "under-eye": (l) => [MID + l.eyeX + 18, l.eyeY + l.eye.low + 16],
};

/** An ear with its folds: the rim, the inner fold, the bowl, the small flap in front of it and the lobe. */
function detailedEar(skin: string, ink: string, ex: number, size: number, line: number): string {
  const at = (x: number, y: number) => `${n(ex + x)} ${n(318 + y)}`;
  const deep = tone(skin, -0.42);
  let o = fill(`M${at(-8, -32)}C${at(4, -52)} ${at(32, -50)} ${at(35, -22)}C${at(37, 0)} ${at(26, 14)} ${at(21, 30)}C${at(16, 46)} ${at(2, 48)} ${at(-8, 36)}Z`, skin, `stroke="${ink}" stroke-width="${n(line)}" stroke-linejoin="round"`);
  o += fill(`M${at(-6, -10)}C${at(4, -22)} ${at(18, -16)} ${at(16, 0)}C${at(15, 11)} ${at(7, 15)} ${at(5, 21)}C${at(0, 22)} ${at(-4, 20)} ${at(-7, 16)}Z`, deep, 'opacity=".6" filter="url(#b2)"');
  o += stroke(`M${at(-2, -24)}C${at(6, -40)} ${at(26, -38)} ${at(27, -18)}C${at(28, -4)} ${at(21, 8)} ${at(17, 22)}`, deep, 3.2, 'opacity=".8"');
  o += stroke(`M${at(0, -38)}C${at(12, -46)} ${at(29, -42)} ${at(31, -22)}`, tone(skin, 0.4), 3, 'opacity=".55"');
  o += stroke(`M${at(6, -25)}C${at(18, -24)} ${at(22, -12)} ${at(18, 2)}C${at(16, 10)} ${at(10, 15)} ${at(9, 21)}`, tone(skin, -0.3), 2.8, 'opacity=".75"');
  o += stroke(`M${at(-5, 0)}Q${at(3, 4)} ${at(-3, 12)}`, tone(skin, -0.5), 3) + oval(ex + 7, 318 + 33, 7, 6, tone(skin, 0.35), 'opacity=".4" filter="url(#b2)"');
  return `<g transform="translate(${n(ex)} 318) scale(${n(size)}) translate(${n(-ex)} -318)">${o}</g>`;
}

/** The face without hair. `lashes` false leaves the upper lashes to the player. */
export function drawFace(r: Reader, l: Layout, line: number, lashes: boolean): { defs: string; art: string; chin: Pt[]; face: string } {
  const skin = r.text("skin");
  const ink = tone(skin, -0.62);
  const face = curve(faceEdge(l), true);
  const eyes = drawEyes(r, l, lashes);
  const mouth = drawMouth(r, l);
  const beard = drawBeard(r, l);
  const defs = [2, 3, 5, 8, 14].map((b) => blur(`b${b}`, b)).join("") + `<clipPath id="face"><path d="${face}"/></clipPath>` + eyes.defs + mouth.defs;
  const ear = 1 + 0.3 * r.num("ears");
  const ex = MID + l.wide * 0.97;
  const oneEar = `<g transform="translate(${n(ex)} 318) scale(${n(ear)}) translate(${n(-ex)} -318)">${fill(`M${n(ex - 8)} 282C${n(ex + 16)} 266 ${n(ex + 33)} 286 ${n(ex + 27)} 316C${n(ex + 24)} 342 ${n(ex + 10)} 362 ${n(ex - 8)} 352Z`, skin, `stroke="${ink}" stroke-width="${n(line)}" stroke-linejoin="round"`)}${stroke(`M${n(ex + 4)} 292Q${n(ex + 21)} 290 ${n(ex + 15)} 316Q${n(ex + 5)} 322 ${n(ex + 7)} 338`, tone(skin, -0.38), 3.6)}</g>`;
  const ears = r.is("earShape", "detailed") ? detailedEar(skin, ink, ex, ear, line) : oneEar;
  const low = -28 * r.num("earHeight");
  let art = r.is("cover", "hijab") ? "" : mirrored(low ? `<g transform="translate(0 ${n(low)})">${ears}</g>` : ears);
  art += fill(face, skin, `stroke="${ink}" stroke-width="${n(line)}"`);
  art += `<g clip-path="url(#face)">${skinLayers(r, l)}</g>`;
  art += drawNose(r, l) + beard.art + mouth.art;
  if (!r.is("mark", "none")) {
    const [x, y] = MARKS[r.text("mark")](l);
    art += oval(x, y, 4, 4, blend(skin, "#2a120b", 0.78)) + oval(x - 1, y - 1.2, 1.2, 1, tone(skin, 0.3), 'opacity=".6"');
  }
  art += eyes.art + drawBrows(r, l);
  return { defs, art, chin: beard.edge, face };
}
