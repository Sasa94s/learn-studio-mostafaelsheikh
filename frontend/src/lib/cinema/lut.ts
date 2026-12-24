/** Colour tables in the .cube format, which photo and video apps export as "looks". */
export interface Lut {
  size: number;
  /** Red changes fastest, then green, then blue; 0 to 1. */
  table: Float32Array;
}

const MAX_SIZE = 65;

export function parseCube(text: string): Lut {
  let size = 0;
  const values: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("TITLE") || line.startsWith("DOMAIN_")) continue;
    if (line.startsWith("LUT_1D")) throw new Error("This is a 1D table. Use a 3D .cube look.");
    if (line.startsWith("LUT_3D_SIZE")) {
      size = Number(line.split(/\s+/)[1]);
      if (!Number.isInteger(size) || size < 2 || size > MAX_SIZE) throw new Error(`A .cube look is 2 to ${MAX_SIZE} steps on a side.`);
      continue;
    }
    const n = line.split(/\s+/).map(Number);
    if (n.length !== 3 || n.some((v) => !Number.isFinite(v))) throw new Error("This .cube file could not be read.");
    if (values.length > MAX_SIZE ** 3 * 3) throw new Error("This .cube file has too many colors.");
    for (const v of n) values.push(Math.min(1, Math.max(0, v)));
  }
  if (!size || values.length !== size ** 3 * 3) throw new Error("This .cube file is not complete.");
  return { size, table: Float32Array.from(values) };
}

/** Changes the pixels to the look's colours, mixed in by `amount` (0 to 1), blending between the table's steps. */
export function applyLut(data: Uint8ClampedArray, lut: Lut, amount: number): void {
  const { size: n, table } = lut;
  const step = (n - 1) / 255;
  const top = n - 1;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] * step;
    const g = data[i + 1] * step;
    const b = data[i + 2] * step;
    const r0 = r | 0;
    const g0 = g | 0;
    const b0 = b | 0;
    const fr = r - r0;
    const fg = g - g0;
    const fb = b - b0;
    const dr = r0 < top ? 3 : 0;
    const dg = g0 < top ? n * 3 : 0;
    const db = b0 < top ? n * n * 3 : 0;
    const at = (r0 + g0 * n + b0 * n * n) * 3;
    for (let c = 0; c < 3; c++) {
      const k = at + c;
      const x00 = table[k] + (table[k + dr] - table[k]) * fr;
      const x10 = table[k + dg] + (table[k + dg + dr] - table[k + dg]) * fr;
      const x01 = table[k + db] + (table[k + db + dr] - table[k + db]) * fr;
      const x11 = table[k + db + dg] + (table[k + db + dg + dr] - table[k + db + dg]) * fr;
      const y0 = x00 + (x10 - x00) * fg;
      const y1 = x01 + (x11 - x01) * fg;
      data[i + c] += ((y0 + (y1 - y0) * fb) * 255 - data[i + c]) * amount;
    }
  }
}
