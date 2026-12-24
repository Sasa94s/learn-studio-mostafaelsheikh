/** Clothes, neck, arms and hands of a designed avatar. */
import { HEIGHT, type Layout, type Reader } from "./face";
import { MID, along, blend, curve, fill, flip, lightness, mirrored, n, oval, stroke, tone, type Pt } from "./shapes";

export interface Arm {
  part: string;
  /** The shoulder, which it turns around. */
  pivot: Pt;
  swingDeg: number;
  periodMs: number;
  art: string;
}
export interface BodyLayers {
  defs: string;
  /** Behind the neck, such as a hood. */
  behind: string;
  art: string;
  /** Over the neck: collars and necklaces. */
  collar: string;
  arms: Arm[];
}

interface Cloth {
  main: string;
  dark: string;
  ink: string;
  second: string;
  edge: string;
  /** The color or pattern of the main cloth. */
  paint: string;
}

function patternOf(r: Reader, main: string, second: string): { defs: string; paint: string } {
  const kind = r.text("pattern");
  if (kind === "plain") return { defs: "", paint: main };
  const art: Record<string, [number, number, string]> = {
    stripes: [60, 44, `<path d="M0 22H60" stroke="${second}" stroke-width="15"/>`],
    checks: [48, 48, `<path d="M8 0V48M0 8H48" stroke="${second}" stroke-width="13" opacity=".55"/><path d="M34 0V48M0 34H48" stroke="${tone(main, -0.45)}" stroke-width="4" opacity=".6"/>`],
    dots: [42, 42, `<circle cx="11" cy="11" r="6" fill="${second}"/><circle cx="32" cy="32" r="6" fill="${second}"/>`],
    knit: [18, 16, `<path d="M1 2L9 11L17 2" fill="none" stroke="${tone(main, -0.22)}" stroke-width="3.4"/>`],
  };
  const [w, h, inside] = art[kind];
  return { defs: `<pattern id="cloth" width="${w}" height="${h}" patternUnits="userSpaceOnUse"><rect width="${w}" height="${h}" fill="${main}"/>${inside}</pattern>`, paint: "url(#cloth)" };
}

/** A hand with its wrist at the origin and its fingers up. */
function hand(kind: "open" | "relaxed" | "flat", skin: string, line: number): string {
  const ink = tone(skin, -0.62);
  const fingers: Record<string, [Pt, Pt, number][]> = {
    open: [[[-21, -52], [-39, -104], 17], [[-7, -58], [-14, -122], 18], [[9, -57], [13, -121], 18], [[23, -48], [38, -100], 16]],
    relaxed: [[[-20, -50], [-30, -88], 17], [[-6, -56], [-9, -104], 18], [[9, -56], [12, -104], 18], [[22, -48], [31, -86], 16]],
    flat: [[[-21, -50], [-25, -92], 18], [[-7, -56], [-8, -106], 18], [[8, -56], [9, -105], 18], [[21, -48], [24, -91], 17]],
  };
  const thumb: Record<string, [Pt, Pt, Pt]> = { open: [[-18, -18], [-40, -36], [-58, -62]], relaxed: [[-18, -18], [-36, -32], [-44, -58]], flat: [[-18, -18], [-34, -34], [-36, -60]] };
  const palm = curve([[-24, -2], [-30, -30], [-28, -56], [0, -66], [28, -54], [31, -26], [23, -2], [0, 6]], true);
  const f = fingers[kind];
  const t = curve(thumb[kind]);
  const reach = (a: Pt, b: Pt) => `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`;
  let o = line ? f.map(([a, b, w]) => stroke(reach(a, b), ink, w + line * 1.7)).join("") + stroke(t, ink, 19 + line * 1.7) + stroke(palm, ink, line * 1.7) : "";
  o += f.map(([a, b, w]) => stroke(reach(a, b), skin, w)).join("") + stroke(t, skin, 19) + fill(palm, skin);
  o += stroke("M-13 -46Q2 -52 19 -43", tone(skin, -0.28), 3, 'opacity=".7"') + stroke("M-14 -14Q-2 -34 -8 -46", tone(skin, -0.28), 3, 'opacity=".7"');
  // Nails would show on the back of the hand only; the tips catch a little light.
  o += f.map(([, b, w]) => oval(b[0] - 2, b[1] - 1, w * 0.2, w * 0.28, tone(skin, 0.5), 'opacity=".5"')).join("");
  return o;
}

interface Reach {
  elbow: Pt;
  wrist: Pt;
  /** Degrees from fingers up, clockwise on the picture's right side. */
  turn: number;
  hand: "open" | "relaxed" | "flat";
  swing: number;
}
/** Each pose as the picture's right arm would do it; the left one is mirrored. */
/** Where the chin's shade on the neck goes in a collar's drawing. */
const SHADE_HERE = "<!--shade-->";

const POSES: Record<string, { right: Reach; left: Reach }> = {
  explaining: {
    right: { elbow: [712, 838], wrist: [738, 690], turn: 12, hand: "open", swing: 3.2 },
    left: { elbow: [690, 846], wrist: [578, 806], turn: -52, hand: "relaxed", swing: 2 },
  },
  waving: {
    right: { elbow: [716, 826], wrist: [764, 650], turn: 12, hand: "open", swing: 4 },
    left: { elbow: [692, 836], wrist: [572, 836], turn: -78, hand: "flat", swing: 1.2 },
  },
  "open-hands": {
    right: { elbow: [704, 842], wrist: [752, 712], turn: 24, hand: "open", swing: 3 },
    left: { elbow: [704, 842], wrist: [752, 712], turn: 24, hand: "open", swing: 3 },
  },
  folded: {
    right: { elbow: [690, 836], wrist: [548, 846], turn: -80, hand: "flat", swing: 1 },
    left: { elbow: [690, 836], wrist: [540, 822], turn: -84, hand: "flat", swing: 1 },
  },
};

/** What lies over the shoulders cuts this group out, and leaves the hands whole. draw.ts gives it its mask. */
export const SLEEVE = '<g data-sleeve="">';

function drawArm(r: Reader, c: Cloth, reach: Reach, side: 1 | -1, shoulder: Pt, line: number): Arm {
  const skin = r.text("skin");
  const skinInk = tone(skin, -0.62);
  const short = r.is("outfit", "t-shirt", "dungarees");
  const cloth = r.is("outfit", "dungarees") ? c.second : c.paint;
  const loose = r.is("outfit", "abaya", "blouse") ? 1.2 : r.is("outfit", "hoodie", "sweater", "jacket") ? 1.08 : 1;
  const [s, e, w] = [shoulder, reach.elbow, reach.wrist];
  const from = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  // A soft elbow: the two halves meet in a curve. The line is kept as points, so an outline can start anywhere on it.
  const upper = along([s, [(s[0] + e[0]) / 2 + 12, (s[1] + e[1]) / 2 - 10], from(s, e, 0.88), from(e, w, 0.2), from(e, w, 0.6), w], 10);
  const path = (a: number, b: number) => `M${upper.slice(Math.round(a * 50), Math.round(b * 50) + 1).map((p) => p.map(n).join(" ")).join("L")}`;
  const handArt = `<g transform="translate(${n(w[0])} ${n(w[1])}) rotate(${reach.turn})">${hand(reach.hand, skin, line)}</g>`;
  const flat = (d: string) => d.replace('linecap="round"', 'linecap="butt"');
  /** The outline starts under the shoulder, so the sleeve grows out of the clothes. */
  const sleeve = (to: number, wide: number) => SLEEVE + flat(stroke(path(0.02, to), c.ink, line ? wide + line * 1.9 : 0)) + flat(stroke(path(0, to), cloth, wide)) + flat(stroke(path(0, 0.2), cloth, wide, 'transform="translate(-9 0)"')) + oval(s[0], s[1], wide / 2, wide / 2, cloth) + "</g>";
  const outlined = (d: string, color: string, ink: string, wide: number, cap = "round") => (line ? stroke(d, ink, wide + line * 1.9).replace('linecap="round"', `linecap="${cap}"`) : "") + stroke(d, color, wide).replace('linecap="round"', `linecap="${cap}"`);
  let o = "";
  if (short) {
    const [h, before] = [upper[19], upper[17]];
    const far = Math.hypot(h[0] - before[0], h[1] - before[1]);
    const [ux, uy] = [((h[0] - before[0]) / far) * 43, ((h[1] - before[1]) / far) * 43];
    const hem = `M${n(h[0] - uy)} ${n(h[1] + ux)}L${n(h[0] + uy)} ${n(h[1] - ux)}`;
    // The hand over the wrist, without its outline across it.
    o += outlined(path(0.32, 1), skin, skinInk, 54, "butt") + handArt + stroke(`M${from(e, w, 0.45).map(n).join(" ")}L${from(e, w, 1.04).map(n).join(" ")}`, skin, 44);
    o += sleeve(0.38, 86) + stroke(hem, c.ink, line);
  } else {
    const [cuffFrom, cuffTo] = [from(e, w, 0.7), from(e, w, 0.86)];
    o += outlined(`M${from(e, w, 0.5).map(n).join(" ")}L${w.map(n).join(" ")}`, skin, skinInk, 46) + handArt + stroke(`M${from(e, w, 0.6).map(n).join(" ")}L${from(e, w, 1.04).map(n).join(" ")}`, skin, 41);
    o += sleeve(r.is("outfit", "abaya") ? 0.96 : 0.88, 78 * loose);
    const cuff = r.is("outfit", "suit") ? "#fbf7f0" : r.is("outfit", "shirt", "blouse") ? tone(c.main, 0.3) : c.dark;
    // A band around the wrist with its own edge, over the end of the sleeve.
    const wide = (r.is("outfit", "hoodie", "sweater", "turtleneck", "jacket") ? 72 : 82) * loose;
    const long = Math.hypot(cuffTo[0] - cuffFrom[0], cuffTo[1] - cuffFrom[1]) + 4;
    const turn = (Math.atan2(cuffTo[1] - cuffFrom[1], cuffTo[0] - cuffFrom[0]) * 180) / Math.PI;
    if (!r.is("outfit", "abaya")) o += `<rect x="0" y="${n(-wide / 2)}" width="${n(long)}" height="${n(wide)}" rx="5" fill="${cuff}" stroke="${c.ink}" stroke-width="${n(line)}" transform="translate(${n(cuffFrom[0])} ${n(cuffFrom[1])}) rotate(${n(turn)})"/>`;
    else {
      const hem = from(e, w, 0.92);
      const half = (78 * loose) / 2 + line * 0.5;
      const [ux, uy] = [Math.cos((turn * Math.PI) / 180) * half, Math.sin((turn * Math.PI) / 180) * half];
      o += stroke(`M${n(hem[0] - uy)} ${n(hem[1] + ux)}L${n(hem[0] + uy)} ${n(hem[1] - ux)}`, c.second, 9) + stroke(`M${n(hem[0] - uy)} ${n(hem[1] + ux)}L${n(hem[0] + uy)} ${n(hem[1] - ux)}`, c.ink, line * 0.7);
    }
  }
  // The crease of the elbow.
  if (!short) o += stroke(`M${n(e[0] - 24)} ${n(e[1] - 16)}q14 8 26 2`, c.dark, 4.5, 'opacity=".8"');
  // On the raised hand's wrist.
  if (side > 0 && !r.is("wrist", "none")) {
    const [x, y] = from(e, w, short ? 0.82 : 0.92);
    const turn = (Math.atan2(w[1] - e[1], w[0] - e[0]) * 180) / Math.PI + 90;
    const band = r.is("wrist", "watch")
      ? stroke("M-25 0H25", "#1b1917", 15) + stroke("M-23 0H23", "#4a3a2c", 10) + oval(0, 0, 15, 15, "#e8e4d8", 'stroke="#26221f" stroke-width="4"') + stroke("M0 -7V0H5", "#26221f", 2.4)
      : stroke("M-25 0Q0 9 25 0", "#7d5d18", 9) + stroke("M-25 0Q0 9 25 0", "#e6c25e", 5.4);
    o += `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(turn)})">${band}</g>`;
  }
  return { part: side > 0 ? "arm-left" : "arm-right", pivot: side > 0 ? s : flip(s), swingDeg: reach.swing, periodMs: side > 0 ? 2600 : 3300, art: side > 0 ? o : `<g transform="translate(${2 * MID} 0) scale(-1 1)">${o}</g>` };
}

export function drawBody(r: Reader, l: Layout, line: number): BodyLayers {
  const skin = r.text("skin");
  const main = r.text("clothColor");
  const second = r.text("clothColorTwo");
  const outfit = r.text("outfit");
  const pat = patternOf(r, main, second);
  const pale = lightness(main) > 0.18;
  const c: Cloth = { main, second, dark: pale ? tone(main, -0.24) : tone(main, 0.14), ink: tone(main, pale ? -0.62 : -0.8), paint: pat.paint, edge: "" };
  c.edge = `stroke="${c.ink}" stroke-width="${n(line)}" stroke-linejoin="round"`;
  const y = l.bodyY;
  const s = 194 * (1 + 0.13 * r.num("build"));
  const waist = s - 14 + 22 * r.num("build");
  const loose = ["abaya", "hoodie", "blouse"].includes(outfit) ? 14 : 0;
  const right: Pt[] = [[MID, y - 14], [MID + 58, y - 12], [MID + 118, y + 14], [MID + s - 14, y + 44], [MID + s + 2, y + 120], [MID + waist + loose, 806], [MID + waist + 4 + loose * 1.6, HEIGHT + 20]];
  const half = curve(right);
  const torso = `${half}L${curve([...right].reverse().map(flip)).slice(1)}Z`;
  const soft = (d: string, w = 6) => stroke(d, c.dark, w, 'opacity=".75"');
  const ink = (d: string, w = line) => stroke(d, c.ink, Math.max(1.5, w));
  const folds = soft(`M${n(MID - s + 34)} ${n(y + 130)}q26 18 40 46M${n(MID + s - 40)} ${n(y + 140)}q-22 14 -30 40M${n(MID - waist + 26)} 880q44 -4 66 -30`);
  let inside = "";
  let collar = "";
  let behind = "";
  const v = (deep: number, w: number) => `M${MID - w} ${n(y - 40)}L${MID} ${n(y + deep)}L${MID + w} ${n(y - 40)}Z`;
  const rib = (w: number, deep: number, wide: number, color: string) => {
    const d = `M${MID - w} ${n(y - 14)}Q${MID} ${n(y + deep)} ${MID + w} ${n(y - 14)}`;
    return (line ? stroke(d, c.ink, wide + line * 1.9) : "") + stroke(d, color, wide);
  };
  const open = (w: number, deep: number) => fill(`M${MID - w} ${n(y - 24)}H${MID + w}V${n(y - 14)}Q${MID} ${n(y + deep)} ${MID - w} ${n(y - 14)}Z`, skin) + SHADE_HERE;
  const buttons = (x: number, from: number, step: number, color: string) => Array.from({ length: Math.ceil((HEIGHT - from) / step) }, (_, i) => oval(x, from + i * step, 6.4, 6.4, color, `stroke="${c.ink}" stroke-width="2"`)).join("");
  const points = (color: string, w = 1) => mirrored(fill(`M${MID + 50} ${n(y - 44)}Q${MID + 66 * w} ${n(y - 10)} ${MID + 58 * w} ${n(y + 48)}L${MID + 3} ${n(y + 18)}Q${MID + 34} ${n(y - 6)} ${MID + 50} ${n(y - 44)}Z`, color, c.edge));
  const chest = (d: string) => fill(d, skin) + SHADE_HERE;
  switch (outfit) {
    case "t-shirt":
      inside = folds;
      collar = open(66, 62) + rib(66, 62, 13, c.dark);
      break;
    case "shirt":
      inside = folds + soft(`M${MID} ${n(y + 20)}V${HEIGHT}`, 4) + buttons(MID + 12, y + 78, 78, tone(main, 0.6)) + soft(`M${MID + 42} ${n(y + 134)}h62v50l-31 14l-31 -14Z`, 4);
      collar = chest(v(20, 50)) + points(tone(main, 0.18));
      break;
    case "hoodie":
      behind = fill(`M${MID - 132} ${n(y + 24)}C${MID - 158} ${n(y - 92)} ${MID - 70} ${n(y - 104)} ${MID} ${n(y - 104)}S${MID + 158} ${n(y - 92)} ${MID + 132} ${n(y + 24)}Z`, c.dark, c.edge);
      inside = folds + ink(`M${MID - 134} ${HEIGHT + 10}L${MID - 108} 836Q${MID} 816 ${MID + 108} 836L${MID + 134} ${HEIGHT + 10}`);
      collar = open(60, 40) + mirrored(fill(`M${MID + 58} ${n(y - 40)}C${MID + 128} ${n(y - 14)} ${MID + 134} ${n(y + 50)} ${MID + 50} ${n(y + 78)}L${MID} ${n(y + 46)}Q${MID + 48} ${n(y + 20)} ${MID + 58} ${n(y - 40)}Z`, c.paint, c.edge) + stroke(`M${MID + 34} ${n(y + 68)}q5 44 0 82`, tone(second, 0.2), 6));
      break;
    case "sweater":
      inside = folds + soft(`M${n(MID - s)} ${n(y + 118)}Q${MID} ${n(y + 160)} ${n(MID + s)} ${n(y + 118)}`, 0.1);
      collar = open(64, 52) + rib(64, 52, 20, c.dark);
      break;
    case "turtleneck":
      inside = folds;
      collar = fill(`M${MID - 58} ${n(l.chinY + 16)}Q${MID} ${n(l.chinY + 38)} ${MID + 58} ${n(l.chinY + 16)}L${MID + 66} ${n(y + 6)}Q${MID} ${n(y + 34)} ${MID - 66} ${n(y + 6)}Z`, c.paint, c.edge) + [-36, -12, 12, 36].map((x) => soft(`M${MID + x} ${n(l.chinY + 32)}L${n(MID + x * 1.12)} ${n(y + 14)}`, 4)).join("");
      break;
    case "jacket":
      inside = fill(`M${MID - 66} ${n(y - 30)}H${MID + 66}L${MID + 76} ${HEIGHT}H${MID - 76}Z`, second) + mirrored(ink(`M${MID + 66} ${n(y - 20)}Q${MID + 92} ${n(y + 150)} ${MID + 78} ${HEIGHT + 8}`) + stroke(`M${MID + 82} ${n(y + 20)}Q${MID + 106} ${n(y + 160)} ${MID + 94} ${HEIGHT}`, tone(second, -0.1), 3, 'stroke-dasharray="9 8" opacity=".8"'));
      collar = open(52, 48) + rib(52, 48, 11, tone(second, -0.14)) + mirrored(fill(`M${MID + 56} ${n(y - 40)}C${MID + 108} ${n(y - 18)} ${MID + 124} ${n(y + 40)} ${MID + 98} ${n(y + 92)}L${MID + 54} ${n(y + 34)}Z`, c.dark, c.edge));
      break;
    case "suit":
      inside = fill(`M${MID - 62} ${n(y - 30)}H${MID + 62}L${MID + 32} ${HEIGHT}H${MID - 32}Z`, "#fbf7f0") + fill(`M${MID - 12} ${n(y + 34)}h24l12 196l-24 34l-24 -34Z`, second, `stroke="${tone(second, -0.55)}" stroke-width="3"`) + mirrored(fill(`M${MID + 60} ${n(y - 30)}L${MID + 112} ${n(y + 76)}L${MID + 78} ${n(y + 100)}L${MID + 100} ${n(y + 122)}L${MID + 18} ${HEIGHT + 20}H${MID + 240}V${n(y - 30)}Z`, c.paint) + ink(`M${MID + 60} ${n(y - 30)}L${MID + 112} ${n(y + 76)}L${MID + 78} ${n(y + 100)}L${MID + 100} ${n(y + 122)}L${MID + 18} ${HEIGHT + 20}`)) + fill(`M${MID + 122} ${n(y + 156)}l14 -24l13 16l15 -14l6 24Z`, second);
      collar = chest(v(24, 50)) + points("#ffffff", 0.94) + fill(`M${MID - 15} ${n(y + 14)}h30l-7 28h-16Z`, second, `stroke="${tone(second, -0.55)}" stroke-width="3"`);
      break;
    case "blouse":
      inside = folds + mirrored(soft(`M${MID + 24} ${n(y + 60)}Q${MID + 40} ${n(y + 200)} ${MID + 32} ${HEIGHT}`, 4));
      collar = fill(`M${MID - 76} ${n(y - 2)}L${MID - 53} ${n(y - 26)}H${MID + 53}L${MID + 76} ${n(y - 2)}Q${MID + 48} ${n(y + 42)} ${MID} ${n(y + 72)}Q${MID - 48} ${n(y + 42)} ${MID - 76} ${n(y - 2)}Z`, skin) + SHADE_HERE + mirrored(ink(`M${MID + 76} ${n(y - 2)}Q${MID + 48} ${n(y + 42)} ${MID} ${n(y + 72)}`, line * 1.1) + fill(`M${MID} ${n(y + 74)}Q${MID + 46} ${n(y + 60)} ${MID + 58} ${n(y + 96)}Q${MID + 34} ${n(y + 116)} ${MID} ${n(y + 80)}Z`, second, `stroke="${tone(second, -0.55)}" stroke-width="3"`));
      break;
    case "abaya":
      inside = folds + mirrored(soft(`M${MID + 74} ${n(y + 60)}Q${MID + 96} ${n(y + 210)} ${MID + 90} ${HEIGHT}`)) + stroke(`M${MID} ${n(y + 30)}V${HEIGHT}`, second, 13) + stroke(`M${MID} ${n(y + 30)}V${HEIGHT}`, tone(second, -0.3), 3, 'stroke-dasharray="2 12"');
      collar = open(60, 44) + rib(60, 44, 12, second);
      break;
    case "dungarees":
      inside = fill(`M${n(MID - s - 60)} 0H${n(MID + s + 60)}V${HEIGHT}H${n(MID - s - 60)}Z`, second) + folds + fill(`M${MID - 112} ${n(y + 118)}H${MID + 112}L${n(MID + 126)} 830L${n(MID + s + 40)} 850V${HEIGHT + 10}H${n(MID - s - 40)}V850L${n(MID - 126)} 830Z`, c.paint, c.edge) + mirrored(fill(`M${MID + 78} ${n(y + 134)}L${MID + 82} ${n(y - 12)}L${MID + 114} ${n(y - 2)}L${MID + 106} ${n(y + 134)}Z`, c.paint, c.edge) + oval(MID + 93, y + 140, 11, 11, "#d8ae4e", `stroke="${c.ink}" stroke-width="3"`)) + fill(`M${MID - 54} ${n(y + 166)}h108v64q-54 26 -108 0Z`, c.dark, c.edge);
      collar = open(66, 60) + rib(66, 60, 12, tone(second, -0.16));
      break;
  }
  const w = 53 * (1 + 0.4 * r.num("neckWidth"));
  const foot = 77; // where the neck meets the shoulders, inside every collar
  const neck = `M${n(MID - w + 3)} ${n(l.chinY - 70)}L${n(MID - w)} ${n(y - 26)}Q${n(MID - w - (foot - w) / 3)} ${n(y - 8)} ${MID - foot} ${n(y)}Q${MID} ${n(y + 62)} ${MID + foot} ${n(y)}Q${n(MID + w + (foot - w) / 3)} ${n(y - 8)} ${n(MID + w)} ${n(y - 26)}L${n(MID + w - 3)} ${n(l.chinY - 70)}Z`;
  const neckShade = `<clipPath id="neck"><path d="${neck}"/></clipPath><g clip-path="url(#neck)">${oval(MID + 4, l.chinY - 4, 92, 46, tone(skin, -0.4), 'opacity=".55" filter="url(#b5)"')}</g>`;
  const neckArt = fill(neck, skin, `stroke="${tone(skin, -0.62)}" stroke-width="${n(line)}"`);
  let chain = "";
  if (!r.is("necklace", "none") && !["turtleneck", "shirt", "suit"].includes(outfit) && !r.is("cover", "hijab")) {
    const d = `M${MID - 52} ${n(y - 30)}Q${MID} ${n(y + 96)} ${MID + 52} ${n(y - 30)}`;
    if (r.is("necklace", "pearls")) for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      chain += oval(MID - 52 + 104 * t, (1 - t) ** 2 * (y - 30) + 2 * t * (1 - t) * (y + 76) + t * t * (y - 30), 6.4, 6.4, "#f6efe2", 'stroke="#9a8d78" stroke-width="1.6"');
    } else chain = stroke(d, "#7d5d18", 5.6) + stroke(d, "#e6c25e", 3.4, 'stroke-dasharray="5 4"') + (r.is("necklace", "pendant") ? fill(`M${MID} ${n(y + 28)}l12 16l-12 18l-12 -18Z`, "#2f7d5b", 'stroke="#7d5d18" stroke-width="3"') : "");
  }
  const shade = fill(`M${n(MID + s + 30)} ${n(y)}V${HEIGHT}H${n(MID + s * 0.5)}Q${n(MID + s * 0.86)} ${n(y + 190)} ${n(MID + s * 0.72)} ${n(y)}Z`, blend(main, "#1c0d08", 0.6), 'opacity=".22"');
  const art = fill(torso, c.paint, c.edge) + `<g clip-path="url(#torso)">${inside}${shade}</g>` + stroke(torso, c.ink, line);
  const pose = POSES[r.text("pose")];
  const shoulder: Pt = [MID + s - 44, y + 88];
  const move = (reach: Reach): Reach => ({ ...reach, elbow: [reach.elbow[0] + (s - 194) * 0.6, reach.elbow[1]] });
  // Behind first: with folded hands the picture's left one lies on top.
  const arms = [drawArm(r, c, move(pose.right), 1, shoulder, line), drawArm(r, c, move(pose.left), -1, shoulder, line)];
  return { defs: `${pat.defs}<clipPath id="torso"><path d="${torso}"/></clipPath>`, behind, art: neckArt + art, collar: collar.replace(SHADE_HERE, neckShade) + chain, arms };
}
