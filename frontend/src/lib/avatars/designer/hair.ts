/** Hair, head covers and what is worn on the head of a designed avatar. */
import type { Layout, Reader } from "./face";
import { faceEdge } from "./face";
import { MID, along, blend, both, clamp, curve, fill, flip, lerp, lightness, mirrored, n, oval, seeded, stroke, tone, type Pt } from "./shapes";

/** Layers from the back to the front: behind the body, over the shoulders beside the face, on the head, and over all of it. */
export interface HairLayers {
  defs: string;
  back: string;
  sides: string;
  front: string;
  /** Glasses, headphones: a picture of its own that turns with the head, over the eyelids. */
  worn: string;
  /** Each hangs from its ear and swings. */
  earrings: { pivot: Pt; art: string }[];
}

const COVERED = ["turban", "taqiyah", "cap", "beanie"];
const LONG = ["long-straight", "long-wavy", "long-curls", "braids"];

export function drawHair(r: Reader, l: Layout, line: number): HairLayers {
  const kind = r.is("cover", "hijab") ? "none" : r.text("hair");
  const covered = COVERED.includes(r.text("cover"));
  const base = r.text("hairColor");
  const ink = tone(base, lightness(base) > 0.3 ? -0.6 : -0.75);
  const light = tone(base, lightness(base) > 0.6 ? -0.22 : 0.24);
  const dye = r.text("dyeColor");
  const v = 1 + 0.32 * r.num("hairVolume");
  const w = l.wide;
  const rise = 34 * r.num("hairline");
  const long = LONG.includes(kind);
  // Where the color changes, from the crown down.
  const [y0, y1] = long ? [130, 780] : kind === "bob" ? [130, 470] : kind === "ponytail" ? [130, 620] : [70, 330];
  const stops: Record<string, [number, string][]> = {
    tips: [[0, base], [0.62, base], [0.8, dye], [1, dye]],
    fade: [[0, base], [0.3, base], [1, dye]],
    roots: [[0, dye], [0.12, dye], [0.3, base], [1, base]],
  };
  const dyed = stops[r.text("hairDye")];
  // Short hair grows up from the forehead, so its tips are at the top.
  const up = !long && !["bob", "ponytail"].includes(kind) && !r.is("hairDye", "roots");
  const defs = `<linearGradient id="hair" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${up ? y1 : y0}" y2="${up ? y0 : y1}">${(dyed ?? [[0, base], [1, base]]).map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("")}</linearGradient>`;
  const paint = dyed ? "url(#hair)" : base;
  const edge = `stroke="${ink}" stroke-width="${n(line)}" stroke-linejoin="round"`;
  const streaks = r.is("hairDye", "highlights");
  const strand = (d: string, i: number, wide = 3) => stroke(d, streaks && i % 2 ? dye : light, streaks && i % 2 ? wide * 2 : wide, `opacity="${streaks && i % 2 ? 0.85 : 0.5}"`);

  /** Hair on the skull: `lift` over it, `side` out from it, down to `low` beside the ears, with the hairline given from the right ear to the left. */
  const cap = (lift: number, side: number, low: number, hairline: readonly Pt[]): string => {
    const outer: Pt[] = [[MID + w * 0.97, low], [MID + w * 1.02 + side, lerp(low, 214, 0.6)], [MID + w * 0.98 + side, 204], [MID + w * 0.76 + side * 0.8, 154 - lift * 0.65], [MID + w * 0.42, 126 - lift * 0.93], [MID, 118 - lift]];
    return `${curve([...outer, ...outer.slice(0, -1).reverse().map(flip)])}L${curve(hairline.map(([x, y]): Pt => [MID + x * w, y])).slice(1)}Z`;
  };
  const level = (y: number, dip = 0): Pt[] => [[-0.95, 300], [-0.88, 246], [-0.66, y + 6], [-0.3, y + dip], [0, y - 4], [0.3, y + dip], [0.66, y + 6], [0.88, 246], [0.95, 300]];
  const curls = (list: readonly (readonly [number, number, number])[], seed: number, outlined = true): string => {
    const rnd = seeded(seed);
    let o = outlined && line > 0 ? list.map(([x, y, q]) => oval(x, y, q + line * 0.5, q + line * 0.5, ink)).join("") : "";
    o += list.map(([x, y, q]) => oval(x, y, q, q, paint)).join("");
    list.forEach(([x, y, q], i) => {
      for (let k = 0; k < 2; k++) {
        const a = rnd() * 6.283;
        const s = q * (0.56 - k * 0.22);
        const [px, py] = [x + (rnd() - 0.5) * q * 0.55, y + (rnd() - 0.5) * q * 0.55];
        o += strand(`M${n(px + Math.cos(a) * s)} ${n(py + Math.sin(a) * s)}A${n(s)} ${n(s)} 0 1 0 ${n(px + Math.cos(a + 1.9) * s)} ${n(py + Math.sin(a + 1.9) * s)}`, i + k, 3);
      }
    });
    return o;
  };
  /** Circles around the skull, from one ear over the crown to the other. */
  const cloud = (rows: readonly (readonly [grow: number, size: number, count: number, from: number])[], seed: number) => {
    const rnd = seeded(seed);
    return rows.flatMap(([grow, size, count, from]) =>
      Array.from({ length: count }, (_, i): [number, number, number] => {
        const a = lerp(from, Math.PI - from, i / (count - 1));
        return [MID + Math.cos(a) * w * grow, 268 - Math.sin(a) * 150 * grow * (0.9 + 0.1 * v), size * v * (0.88 + rnd() * 0.24)];
      })
    );
  };

  let back = "";
  let sides = "";
  let front = "";
  /** Long hair: behind the shoulders, and one lock on each side over them. */
  const fall = (bottom: number, out: number, wave: number, lock: number) => {
    const right: Pt[] = [[MID, 118 - 20 * (v - 1)], [MID + w * 0.8, 150], [MID + w + 20 * v + out, 270], [MID + w + 28 * v + out + wave, 420], [MID + w + 26 * v + out - wave, 560], [MID + w + 24 * v + out + wave, bottom - 60], [MID + w * 0.6, bottom], [MID, bottom - 20]];
    back += fill(curve(both(right), true), tone(base, -0.3), edge);
    const one: Pt[] = [[MID + w * 0.9, 230], [MID + w + 18 * v, 300], [MID + w + 24 * v + wave, 430], [MID + w + 2 * v - wave, 560], [MID + w - 16 + wave, bottom - 60], [MID + w - 44, bottom], [MID + w - lock - 22 - wave, bottom - 60], [MID + w - lock * 0.8 - 8 + wave, 570], [MID + w - lock * 0.35, 460], [MID + w * 0.86, 330]];
    let s = fill(curve(one, true), paint, edge);
    for (let i = 0; i < 4; i++) {
      const x = MID + w - lock * 0.5 + i * (lock * 0.24);
      s += strand(curve([[MID + w * 0.94 + i * 4, 320], [x + 8 + wave * 0.8, 440], [x - 14 - wave * 0.8, 570], [x - 28 + wave * 0.6, bottom - 50 + i * 6]]), i);
    }
    sides += mirrored(s);
  };
  const part = (lift: number, side: number): string => {
    // Parted in the middle and combed to both sides.
    let o = fill(cap(lift, side, 318, [[-0.95, 318], [-0.93, 262], [-0.62, 214], [-0.2, 180], [0, 168], [0.2, 180], [0.62, 214], [0.93, 262], [0.95, 318]]), paint, edge);
    for (let i = 0; i < 5; i++) o += mirrored(strand(curve([[MID + 3 + i * 3, 138 - lift + i * 6], [MID + w * (0.34 + i * 0.07), 158 - lift * 0.6 + i * 9], [MID + w * (0.8 + i * 0.035), 214 + i * 12], [MID + w * (0.93 + i * 0.02), 270 + i * 9]]), i));
    return o + stroke(`M${MID} ${n(130 - lift)}V168`, ink, 3, 'opacity=".5"');
  };
  const cropped = (d: string) => (covered ? `<g clip-path="url(#under)">${d}</g>` : d);

  switch (kind) {
    case "short": {
      front = fill(cap(14 * v, 5 * v, 296, level(206 - rise, -4)), paint, edge);
      const rnd = seeded(5);
      for (let i = 0; i < 46; i++) {
        const x = (rnd() - 0.5) * 1.7;
        front += strand(`M${n(MID + x * w)} ${n(lerp(200, 134, rnd()) + x * x * 40)}q${n(x * 3 + 2)} -8 ${n(x * 8 + 6)} -11`, i, 2.6);
      }
      break;
    }
    case "buzz-cut": {
      front = fill(cap(3, 1, 292, level(200 - rise, -2)), blend(r.text("skin"), base, 0.78), `stroke="${ink}" stroke-width="${n(line * 0.8)}"`);
      const rnd = seeded(9);
      for (let i = 0; i < 150; i++) {
        const x = (rnd() - 0.5) * 1.8;
        front += strand(`M${n(MID + x * w)} ${n(lerp(196, 130, rnd()) + x * x * 46)}l${n(x * 2)} -4`, i, 1.7);
      }
      break;
    }
    case "side-part": {
      const top = 26 * v;
      front = fill(cap(top, 6 * v, 300, [[-0.95, 300], [-0.9, 236], [-0.78, 204], [-0.52, 172], [-0.2, 206], [0.3, 214], [0.7, 200], [0.9, 240], [0.95, 300]]), paint, edge);
      for (let i = 0; i < 7; i++) front += strand(curve([[MID - w * 0.5 + i * 3, 168 - i * 5], [MID - w * 0.1 + i * 6, 176 - i * 9 - top * 0.25], [MID + w * 0.45 + i * 4, 182 - i * 8 - top * 0.2], [MID + w * 0.86, 218 - i * 5]]), i);
      break;
    }
    case "slicked-back": {
      const top = 24 * v;
      front = fill(cap(top, 3 * v, 300, [[-0.95, 300], [-0.89, 240], [-0.72, 198], [-0.36, 182], [0, 176], [0.36, 182], [0.72, 198], [0.89, 240], [0.95, 300]]), paint, edge);
      for (let i = 0; i < 11; i++) {
        const x = lerp(-0.74, 0.74, i / 10);
        front += strand(curve([[MID + x * w, 180 + x * x * 40], [MID + x * w * 0.92, 152 + x * x * 40 - top * 0.3], [MID + x * w * 0.66, 128 + x * x * 26 - top * 0.6]]), i, 3.2);
      }
      break;
    }
    case "quiff": {
      const h = 58 * v;
      front = fill(cap(8, 4, 298, level(208 - rise, -2)), tone(base, -0.18), edge);
      const wave: Pt[] = [[MID - w * 0.74, 218], [MID - w * 0.86, 160 - h * 0.35], [MID - w * 0.5, 140 - h * 0.8], [MID + w * 0.05, 134 - h], [MID + w * 0.62, 138 - h * 0.8], [MID + w * 0.88, 170 - h * 0.2], [MID + w * 0.74, 216], [MID + w * 0.3, 198], [MID - w * 0.2, 206]];
      front += fill(curve(wave, true), paint, edge);
      for (let i = 0; i < 8; i++) front += strand(curve([[MID - w * 0.62 + i * w * 0.17, 202 - (i % 3) * 3], [MID - w * 0.6 + i * w * 0.16, 170 - h * 0.35], [MID - w * 0.34 + i * w * 0.13, 146 - h * 0.62]]), i, 3.4);
      break;
    }
    case "close-crop": {
      // Curly hair cut close to the head: a smooth outline, and tiny kinks that only just show.
      const y = 200 - rise;
      const line0: Pt[] = [[-0.95, 300], [-0.93, 256], [-0.87, y + 40], [-0.76, y + 13], [-0.45, y + 1], [0, y - 4], [0.45, y + 1], [0.76, y + 13], [0.87, y + 40], [0.93, 256], [0.95, 300]];
      const shape = cap(5 + 9 * v, 1 + 3 * v, 292, line0);
      front = fill(shape, paint, line > 0 ? `stroke="${ink}" stroke-width="${n(line * 0.8)}"` : "");
      const rnd = seeded(23);
      for (const [x, yy] of along(line0.map(([x, yy]): Pt => [MID + x * w, yy]), 6)) front += stroke(`M${n(x)} ${n(yy - 4)}q${n((rnd() - 0.5) * 4)} 3 ${n((rnd() - 0.5) * 5)} ${n(3 + rnd() * 4)}`, base, 1.8, 'opacity=".6"');
      let kinks = "";
      for (let i = 0; i < 900; i++) {
        const [x, yy, q, a] = [MID + (rnd() - 0.5) * 2.08 * w, lerp(104, 292, rnd()), 2 + rnd() * 1.6, rnd() * 6.283];
        const [dx, dy] = [Math.cos(a) * q, Math.sin(a) * q];
        kinks += `M${n(x)} ${n(yy)}q${n(dx - dy)} ${n(dy + dx)} ${n(dx * 2)} ${n(dy * 2)}`;
      }
      front += `<clipPath id="crop"><path d="${shape}"/></clipPath><g clip-path="url(#crop)">${stroke(kinks, tone(base, 0.24), 1.2, 'opacity=".5"')}</g>`;
      break;
    }
    case "cropped-curls": {
      // Tight curls cut short: a bumpy outline, small coils all over, and a hairline that ends in single hairs.
      const y = 200 - rise;
      const lift = 12 * v;
      const side = 4 * v;
      const line0: Pt[] = [[-0.95, 300], [-0.94, 262], [-0.9, y + 42], [-0.8, y + 14], [-0.5, y + 1], [0, y - 3], [0.5, y + 1], [0.8, y + 14], [0.9, y + 42], [0.94, 262], [0.95, 300]];
      const shape = cap(lift, side, 298, line0);
      const right: Pt[] = [[MID, 118 - lift], [MID + w * 0.42, 126 - lift * 0.93], [MID + w * 0.76 + side * 0.8, 154 - lift * 0.65], [MID + w * 0.98 + side, 204], [MID + w * 1.02 + side, 246], [MID + w * 0.985, 282]];
      const rnd = seeded(19);
      const rim = along(right, 7).flatMap((p): Pt[] => [p, flip(p)]).map(([x, yy]): [number, number, number] => [x + (rnd() - 0.5) * 3, yy + (rnd() - 0.5) * 3, 5.5 + rnd() * 3]);
      front = line > 0 ? rim.map(([x, yy, q]) => oval(x, yy, q + line * 0.5, q + line * 0.5, ink)).join("") : "";
      front += rim.map(([x, yy, q]) => oval(x, yy, q, q, paint)).join("") + fill(shape, paint);
      const hem = along(line0.map(([x, yy]): Pt => [MID + x * w, yy]), 14);
      for (const [x, yy] of hem) front += stroke(`M${n(x)} ${n(yy - 5)}q${n((rnd() - 0.5) * 6)} 3 ${n((rnd() - 0.5) * 7)} ${n(3 + rnd() * 6)}`, base, 2.2, 'opacity=".75"');
      let coils = "";
      for (let row = 0; row < 24; row++)
        for (let k = 0; k < 34; k++) {
          const x = lerp(-1.04, 1.04, (k + (row % 2) * 0.5 + (rnd() - 0.5) * 0.7) / 33);
          const yy = lerp(96 - lift * 0.5, 296, (row + (rnd() - 0.5) * 0.7) / 23);
          const q = 3 + rnd() * 2.2;
          const a = rnd() * 6.283;
          const px = MID + x * w;
          coils += strand(`M${n(px + Math.cos(a) * q)} ${n(yy + Math.sin(a) * q)}A${n(q)} ${n(q)} 0 1 1 ${n(px + Math.cos(a + 1.7) * q)} ${n(yy + Math.sin(a + 1.7) * q)}`, row + k, 1.7);
        }
      front += `<clipPath id="crop"><path d="${shape}"/></clipPath><g clip-path="url(#crop)">${coils}</g>`;
      break;
    }
    case "curly": {
      back = curls(cloud([[1.02, 35, 13, -0.12]], 4), 4);
      front = curls(cloud([[0.94, 32, 12, 0.24], [0.72, 31, 9, 0.62]], 6), 6, false);
      break;
    }
    case "afro": {
      back = curls(cloud([[1.32, 44, 19, -0.45], [1.1, 46, 15, -0.3]], 8), 8);
      front = curls(cloud([[0.98, 34, 14, 0.14], [0.78, 32, 10, 0.55]], 10), 10, false);
      break;
    }
    case "bob": {
      const low = 470;
      const right: Pt[] = [[MID, 118], [MID + w * 0.9, 150], [MID + w + 30 * v, 280], [MID + w + 34 * v, 400], [MID + w + 8, low], [MID + w * 0.4, low - 14], [MID, low - 20]];
      back = fill(curve(both(right), true), tone(base, -0.3), edge);
      const one: Pt[] = [[MID + w * 0.88, 236], [MID + w + 22 * v, 300], [MID + w + 30 * v, 400], [MID + w + 2, low + 6], [MID + w * 0.82, low - 34], [MID + w * 0.88, 360], [MID + w * 0.9, 300]];
      sides = mirrored(fill(curve(one, true), paint, edge) + [0, 1, 2].map((i) => strand(curve([[MID + w * 0.95 + i * 8, 300], [MID + w * 0.96 + i * 12, 390], [MID + w * 0.92 + i * 8, low - 16]]), i)).join(""));
      // A straight fringe.
      front = fill(cap(18 * v, 10 * v, 320, [[-0.95, 320], [-0.9, 262], [-0.86, 236], [-0.4, 240], [0, 242], [0.4, 240], [0.86, 236], [0.9, 262], [0.95, 320]]), paint, edge);
      for (let i = 0; i < 12; i++) front += strand(`M${n(MID + lerp(-0.76, 0.76, i / 11) * w)} 232Q${n(MID + lerp(-0.72, 0.72, i / 11) * w)} 186 ${n(MID + lerp(-0.4, 0.4, i / 11) * w)} 140`, i, 2.8);
      break;
    }
    case "long-straight":
      fall(760, 0, 0, 62);
      front = part(12 * v, 11 * v);
      break;
    case "long-wavy":
      fall(772, 14, 15, 72);
      front = part(17 * v, 15 * v);
      break;
    case "long-curls": {
      const rnd = seeded(14);
      const hang: [number, number, number][] = [];
      for (let y = 250; y < 740; y += 38) {
        const spread = clamp((y - 220) / 300, 0, 1);
        for (const k of [0, 1]) hang.push([MID + w * 0.98 + 14 + k * (26 + 22 * spread) * v, y + k * 14, (25 + rnd() * 8) * v]);
      }
      back = curls([...cloud([[1.08, 38, 15, -0.2]], 3), ...hang.map(([x, y, q]): [number, number, number] => [x + 14, y + 8, q]), ...hang.map(([x, y, q]): [number, number, number] => [2 * MID - x - 14, y + 8, q])], 3);
      const near = hang.filter(([, y]) => y > 300);
      sides = curls([...near.map(([x, y, q]): [number, number, number] => [x - 12, y, q * 0.9]), ...near.map(([x, y, q]): [number, number, number] => [2 * MID - x + 12, y, q * 0.9])], 12);
      front = curls(cloud([[0.96, 34, 13, 0.1], [0.74, 32, 9, 0.6]], 6), 6, false);
      break;
    }
    case "bun": {
      const y = 92 - 16 * (v - 1);
      if (!covered) back = curls([[MID, y, 50]], 7) + [0, 1, 2].map((i) => strand(`M${MID - 38 + i * 8} ${n(y + 14)}Q${MID - 6 + i * 6} ${n(y - 46 + i * 16)} ${MID + 38 - i * 4} ${n(y + 10)}`, i)).join("") + stroke(`M${MID - 34} ${n(y + 40)}Q${MID} ${n(y + 54)} ${MID + 34} ${n(y + 40)}`, tone(dye, -0.1), 9);
      front = fill(cap(8, 2, 300, level(190, -6)), paint, edge);
      for (let i = 0; i < 11; i++) {
        const x = lerp(-0.8, 0.8, i / 10);
        front += strand(curve([[MID + x * w * 0.97, 181 + x * x * 44], [MID + x * w * 0.8, 158 + x * x * 40], [MID + x * w * 0.36, 128 + x * x * 16]]), i, 2.8);
      }
      break;
    }
    case "ponytail": {
      const tail: Pt[] = [[MID + 50, 120], [MID + w * 0.98, 96 - 10 * v], [MID + w + 58 * v, 180], [MID + w + 78 * v, 330], [MID + w + 58 * v, 490], [MID + w + 30, 610], [MID + w + 14, 480], [MID + w + 10, 330], [MID + w * 0.8, 200]];
      if (covered) tail.splice(0, tail.length, ...tail.map(([x, y]): Pt => [x, Math.max(y, 226)]));
      back = fill(curve(tail, true), paint, edge) + [0, 1, 2, 3].map((i) => strand(curve([[MID + w * 0.9 + i * 10, 176 - i * 14], [MID + w + 20 + i * 13 * v, 300], [MID + w + 22 + i * 10 * v, 450], [MID + w + 24 + i * 3, 560]]), i, 3.4)).join("");
      front = fill(cap(9, 2, 300, level(190, -6)), paint, edge);
      for (let i = 0; i < 10; i++) {
        const x = lerp(-0.82, 0.74, i / 9);
        front += strand(curve([[MID + x * w * 0.97, 181 + x * x * 44], [MID + x * w * 0.7 + 14, 156 + x * x * 30], [MID + 40 + x * 26, 126]]), i, 2.8);
      }
      break;
    }
    case "braids": {
      back = fill(curve(both([[MID, 118], [MID + w * 0.85, 150], [MID + w + 14, 270], [MID + w + 10, 420], [MID + w * 0.6, 440], [MID, 430]]), true), tone(base, -0.3), edge);
      let one = "";
      const links = 10;
      for (let i = links - 1; i >= 0; i--) {
        const y = 350 + i * 40;
        const q = lerp(27, 17, i / links) * (0.85 + 0.15 * v);
        const x = MID + w + 6 + Math.sin(i * 0.5) * 4;
        one += oval(x, y, q, 27, paint, `${edge} transform="rotate(${i % 2 ? 24 : -24} ${n(x)} ${y})"`) + strand(`M${n(x - q * 0.4)} ${y - 12}q${n(q * 0.5)} 10 ${n(q * 0.4)} 24`, i, 2.6);
      }
      const end = 350 + links * 40;
      sides = mirrored(fill(`M${n(MID + w - 2)} ${end - 24}Q${n(MID + w - 12)} ${end + 22} ${n(MID + w + 2)} ${end + 34}Q${n(MID + w + 20)} ${end + 16} ${n(MID + w + 12)} ${end - 24}Z`, paint, edge) + one + stroke(`M${n(MID + w - 8)} ${end - 18}h24`, dye, 9));
      front = part(8, 6);
      break;
    }
  }
  if (kind !== "none") front = cropped(front);
  if (covered && ["curly", "afro", "long-curls"].includes(kind)) back = `<g clip-path="url(#under)">${back}</g>`;

  const cover = drawCover(r, l, line);
  const hanging = r.is("cover", "hijab") ? [] : earringsOf(r, l);
  return { defs: `${defs}<clipPath id="under"><rect x="0" y="172" width="900" height="758"/></clipPath>`, back: cover.back + back, sides: sides + cover.sides, front: front + cover.front, worn: drawWorn(r, l), earrings: hanging };
}

function drawCover(r: Reader, l: Layout, line: number): { back: string; sides: string; front: string } {
  const none = { back: "", sides: "", front: "" };
  const kind = r.text("cover");
  const c = r.text("coverColor");
  const dark = tone(c, lightness(c) > 0.3 ? -0.2 : 0.14);
  const ink = tone(c, lightness(c) > 0.3 ? -0.58 : -0.75);
  const edge = `stroke="${ink}" stroke-width="${n(line)}" stroke-linejoin="round"`;
  const w = l.wide;
  const fold = (d: string, wide = 4) => stroke(d, dark, wide, 'opacity=".85"');
  /** Over the top of the head, down to `low` at the sides. */
  const dome = (lift: number, out: number, low: number, front: number) => {
    const outer: Pt[] = [[MID + w * 0.99 + out * 0.6, low], [MID + w * 0.98 + out, low - 44], [MID + w * 0.76 + out * 0.8, 146 - lift * 0.65], [MID + w * 0.42, 124 - lift * 0.93], [MID, 118 - lift]];
    return `${curve([...outer, ...outer.slice(0, -1).reverse().map(flip)])}Q${MID} ${front} ${n(MID + w * 0.99 + out * 0.6)} ${low}Z`;
  };
  switch (kind) {
    case "hijab": {
      const hood = both([[MID, 92], [MID + w * 0.78, 116], [MID + w + 30, 236], [MID + w + 34, 370], [MID + w * 0.86, l.chinY + 6], [MID, l.chinY + 52]]);
      // The face shows through an opening along its own edge, a little inside it at the forehead.
      const hole = both([[MID, 174], [MID + w * 0.62, 190], [MID + w * 0.88, 248], ...l.right.slice(3).map(([x, y]): Pt => [MID + (x - MID) * 0.965, y - (y > 470 ? 1 : 0)])]);
      let front = `<path d="${curve(hood, true)}${curve(hole, true)}" fill="${c}" fill-rule="evenodd" ${edge}/>`;
      front += mirrored(fold(`M${n(MID + w * 0.3)} 112Q${n(MID + w + 4)} 160 ${n(MID + w + 10)} 330`) + fold(`M${n(MID + w * 0.5)} 142Q${n(MID + w - 4)} 210 ${n(MID + w - 1)} 350Q${n(MID + w * 0.9)} 440 ${n(MID + w * 0.6)} ${n(l.chinY + 6)}`, 3.4));
      const y = l.bodyY;
      const drape: Pt[] = [[MID, l.chinY - 40], [MID + w * 0.9, 430], [MID + w + 14, 510], [MID + w + 24, y + 14], [MID + w - 14, y + 86], [MID + 64, y + 140], [MID, y + 158]];
      const sides = fill(curve(both(drape), true), c, edge) + fold(`M${n(MID - w * 0.9)} 500Q${MID - 30} ${n(y + 60)} ${n(MID + w - 2)} ${n(y + 52)}`, 5) + fold(`M${n(MID - w - 12)} ${n(y - 10)}Q${MID - 40} ${n(y + 92)} ${n(MID + w - 40)} ${n(y + 100)}`, 5) + fold(`M${n(MID + w * 0.7)} 520Q${n(MID + 40)} ${n(y + 40)} ${n(MID - w + 4)} ${n(y + 56)}`, 4);
      return { back: "", sides, front };
    }
    case "turban": {
      let front = fill(dome(46, 26, 228, 166), c, edge);
      front += mirrored(fold(`M${MID + 4} 178Q${n(MID + w * 0.6)} 176 ${n(MID + w + 18)} 200`) + fold(`M${MID + 8} 150Q${n(MID + w * 0.7)} 138 ${n(MID + w + 24)} 172`) + fold(`M${MID + 10} 118Q${n(MID + w * 0.62)} 96 ${n(MID + w + 6)} 134`));
      front += fill(curve([[MID - 26, 184], [MID - 15, 112], [MID + 5, 72], [MID + 25, 112], [MID + 20, 184], [MID, 192]], true), tone(c, 0.12), edge) + fold(`M${MID - 4} 180Q${MID - 6} 126 ${MID + 6} 88`);
      return { back: "", sides: "", front };
    }
    case "taqiyah": {
      const top = `M${n(MID - w * 0.98)} 200Q${n(MID - w * 1.02)} 150 ${n(MID - w * 0.88)} 122Q${n(MID - w * 0.72)} 92 ${MID} 90Q${n(MID + w * 0.72)} 92 ${n(MID + w * 0.88)} 122Q${n(MID + w * 1.02)} 150 ${n(MID + w * 0.98)} 200Q${MID} 174 ${n(MID - w * 0.98)} 200Z`;
      const front = fill(top, c, edge) + mirrored(fold(`M${MID} 164Q${n(MID + w * 0.6)} 166 ${n(MID + w * 0.98)} 182`)) + mirrored([0.12, 0.36, 0.6, 0.82].map((x) => fold(`M${n(MID + x * w - 7)} ${n(150 + x * x * 20)}l7 -9l7 9l-7 9Z`, 2.6)).join(""));
      return { back: "", sides: "", front };
    }
    case "cap": {
      let front = fill(dome(26, 5, 202, 176), c, edge) + mirrored(stroke(`M${MID + 5} 96Q${n(MID + w * 0.5)} 118 ${n(MID + w * 0.56)} 180`, dark, 3)) + oval(MID, 93, 9, 5, dark);
      front += fill(`M${n(MID - w * 0.84)} 194Q${MID} 150 ${n(MID + w * 0.84)} 194Q${n(MID + w * 0.7)} 226 ${MID} 220Q${n(MID - w * 0.7)} 226 ${n(MID - w * 0.84)} 194Z`, dark, edge);
      return { back: "", sides: "", front };
    }
    case "beanie": {
      const band = `M${n(MID - w - 8)} 168Q${MID} 134 ${n(MID + w + 8)} 168L${n(MID + w + 5)} 216Q${MID} 182 ${n(MID - w - 5)} 216Z`;
      let front = fill(dome(34, 10, 204, 170), c, edge) + mirrored([0.14, 0.44, 0.74].map((x) => fold(`M${n(MID + x * w * 0.5)} 90Q${n(MID + x * w)} 116 ${n(MID + x * w * 1.12)} 156`)).join("")) + fill(band, tone(c, 0.1), edge);
      for (let i = 0; i < 17; i++) {
        const x = lerp(-0.94, 0.94, i / 16);
        front += fold(`M${n(MID + x * w)} ${n(156 + x * x * 16)}v32`, 3);
      }
      return { back: "", sides: "", front };
    }
    case "headband":
      return { back: "", sides: "", front: fill(`M${n(MID - w - 4)} 226Q${n(MID - w * 0.7)} 150 ${MID} 146Q${n(MID + w * 0.7)} 150 ${n(MID + w + 4)} 226L${n(MID + w - 2)} 250Q${n(MID + w * 0.66)} 180 ${MID} 176Q${n(MID - w * 0.66)} 180 ${n(MID - w + 2)} 250Z`, c, edge) + fold(`M${n(MID - w * 0.9)} 206Q${MID} 128 ${n(MID + w * 0.9)} 206`, 3) };
  }
  return none;
}

function drawWorn(r: Reader, l: Layout): string {
  let o = "";
  if (!r.is("glasses", "none")) {
    const c = r.text("glassesColor");
    const [cx, y] = [MID + Math.max(l.eyeX, 52), l.eyeY + 4];
    const gw = Math.min(cx - MID - 9, 52);
    const lens: Record<string, string> = { clear: 'fill="#ffffff" fill-opacity=".09"', tinted: `fill="${tone(c, 0.2)}" fill-opacity=".34"`, sunglasses: 'fill="#17130f" fill-opacity=".88"' };
    const box = (w: number, h: number, q: number) => `M${n(cx - w + q)} ${n(y - h)}H${n(cx + w - q)}Q${n(cx + w)} ${n(y - h)} ${n(cx + w)} ${n(y - h + q)}V${n(y + h - q)}Q${n(cx + w)} ${n(y + h)} ${n(cx + w - q)} ${n(y + h)}H${n(cx - w + q)}Q${n(cx - w)} ${n(y + h)} ${n(cx - w)} ${n(y + h - q)}V${n(y - h + q)}Q${n(cx - w)} ${n(y - h)} ${n(cx - w + q)} ${n(y - h)}Z`;
    const around = Math.min(gw, 44);
    const shapes: Record<string, string> = {
      round: `M${n(cx - around)} ${n(y)}A${n(around)} ${n(around)} 0 1 1 ${n(cx + around)} ${n(y)}A${n(around)} ${n(around)} 0 1 1 ${n(cx - around)} ${n(y)}Z`,
      square: box(gw, 37, 13),
      rectangle: box(gw, 28, 9),
      "cat-eye": `M${n(cx - gw)} ${n(y - 18)}Q${n(cx - gw * 0.2)} ${n(y - 32)} ${n(cx + gw + 14)} ${n(y - 45)}Q${n(cx + gw + 8)} ${n(y + 28)} ${n(cx + 5)} ${n(y + 34)}Q${n(cx - gw)} ${n(y + 34)} ${n(cx - gw)} ${n(y - 18)}Z`,
      aviator: `M${n(cx - gw)} ${n(y - 29)}Q${n(cx)} ${n(y - 38)} ${n(cx + gw)} ${n(y - 28)}Q${n(cx + gw + 5)} ${n(y + 24)} ${n(cx + 7)} ${n(y + 42)}Q${n(cx - gw + 3)} ${n(y + 42)} ${n(cx - gw)} ${n(y - 29)}Z`,
      "half-rim": box(gw, 31, 14),
    };
    const kind = r.text("glasses");
    const half = kind === "half-rim";
    const wide = kind === "aviator" ? 4.6 : 7.5;
    const side = `<path d="${shapes[kind]}" ${lens[r.text("lens")]} stroke="${c}" stroke-width="${half ? 1.6 : wide}" stroke-linejoin="round"/>${half ? stroke(`M${n(cx - gw)} ${n(y - 10)}V${n(y - 20)}Q${n(cx - gw)} ${n(y - 31)} ${n(cx - gw + 12)} ${n(y - 31)}H${n(cx + gw - 12)}Q${n(cx + gw)} ${n(y - 31)} ${n(cx + gw)} ${n(y - 20)}V${n(y - 10)}`, c, 9) : ""}${stroke(`M${n(cx + gw)} ${n(y - 16)}L${n(MID + l.wide * 0.99)} ${n(y - 20)}`, c, wide)}`;
    o += mirrored(side) + stroke(`M${n(cx - gw)} ${n(y - 12)}Q${MID} ${n(y - 27)} ${n(2 * MID - cx + gw)} ${n(y - 12)}`, c, wide);
    // The same light on both lenses.
    for (const x of [cx, 2 * MID - cx]) o += stroke(`M${n(x - gw * 0.5)} ${n(y + 6)}L${n(x - gw * 0.1)} ${n(y - 20)}`, "#ffffff", 4.5, `opacity="${r.is("lens", "sunglasses") ? 0.3 : 0.45}"`);
  }
  if (r.on("headphones")) {
    const w = l.wide;
    o += stroke(`M${n(MID - w - 8)} 300C${n(MID - w - 40)} 66 ${n(MID + w + 40)} 66 ${n(MID + w + 8)} 300`, "#1b1917", 24) + stroke(`M${n(MID - w - 8)} 300C${n(MID - w - 40)} 66 ${n(MID + w + 40)} 66 ${n(MID + w + 8)} 300`, "#3d3a36", 13);
    o += mirrored(`<rect x="${n(MID + w - 9)}" y="268" width="42" height="96" rx="20" fill="#a23e34" stroke="#1b1917" stroke-width="5"/><rect x="${n(MID + w - 17)}" y="278" width="18" height="76" rx="9" fill="#2a2724"/>`);
  }
  return o;
}

function earringsOf(r: Reader, l: Layout): { pivot: Pt; art: string }[] {
  if (r.is("earrings", "none")) return [];
  const c = r.text("earringColor");
  const ink = tone(c, -0.55);
  const y = 352 + 10 * r.num("ears") - 28 * r.num("earHeight");
  return [-1, 1].map((k) => {
    const x = MID + k * (l.wide * 0.97 + 9);
    const ring = `stroke="${ink}" stroke-width="2"`;
    const art: Record<string, string> = {
      studs: oval(x, y - 3, 6.5, 6.5, c, ring) + oval(x - 2, y - 5, 2, 2, "#fff", 'opacity=".9"'),
      hoops: stroke(`M${n(x)} ${y}a21 21 0 1 0 .1 0`, ink, 8) + stroke(`M${n(x)} ${y}a21 21 0 1 0 .1 0`, c, 5),
      drops: stroke(`M${n(x)} ${y}v18`, ink, 3) + fill(`M${n(x)} ${y + 14}Q${n(x + 17)} ${y + 42} ${n(x)} ${y + 50}Q${n(x - 17)} ${y + 42} ${n(x)} ${y + 14}Z`, c, ring) + oval(x - 4, y + 38, 2.4, 5, "#fff", 'opacity=".7"'),
      pearls: oval(x, y + 5, 10, 10, "#f6efe2", 'stroke="#9a8d78" stroke-width="2"') + oval(x - 3, y + 1, 3, 3, "#fff"),
    };
    return { pivot: [x, y - 4] as Pt, art: art[r.text("earrings")] };
  });
}

/** Shade the hair and covers throw on the forehead. */
export function hairShadow(r: Reader, l: Layout): string {
  if (r.is("hair", "none") && r.is("cover", "none")) return "";
  return `<g clip-path="url(#face)">${stroke(curve(faceEdge(l).filter(([, y]) => y < 260).sort((a, b) => a[0] - b[0]).map(([x, y]): Pt => [x, y + 62])), tone(r.text("skin"), -0.5), 34, 'opacity=".22" filter="url(#b8)"')}</g>`;
}
