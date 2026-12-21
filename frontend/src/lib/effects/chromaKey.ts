/**
 * Background removal on pixels, shared by the green-screen key and the AI segmenter. Pure
 * functions over RGBA bytes (ImageData.data), so they run the same in a test, the browser,
 * a worker and the Mac app, with no service and no cost.
 */

export interface ChromaKeyOptions {
  keyColorHex: string;
  /** 0 - 1: how far from the key color still counts as background. */
  tolerance: number;
  /** 0 - 1: width of the soft edge between kept and removed. */
  softness: number;
  /** 0 - 1: how much key color is pulled out of kept edge pixels. */
  spillSuppression: number;
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Chroma (color without brightness) in YCbCr, so shadows on a green screen still key out. */
function cbcr(r: number, g: number, b: number): [number, number] {
  return [-0.168736 * r - 0.331264 * g + 0.5 * b, 0.5 * r - 0.418688 * g - 0.081312 * b];
}

/** Largest chroma distance between two colors (pure opposites), for normalising to 0 - 1. */
const MAX_CHROMA_DISTANCE = Math.hypot(255, 255);

/**
 * Keys out the key color in place: alpha falls to 0 inside the tolerance and ramps back up
 * across the softness band. Kept pixels near the edge lose the key color's spill.
 */
export function chromaKey(data: Uint8ClampedArray, opts: ChromaKeyOptions): Uint8ClampedArray {
  const [kr, kg, kb] = hexToRgb(opts.keyColorHex);
  const [kcb, kcr] = cbcr(kr, kg, kb);
  const inner = Math.max(0, Math.min(1, opts.tolerance)) * 0.5;
  const outer = inner + Math.max(0.001, Math.min(1, opts.softness) * 0.5);
  // Which channel the key color is strongest in, for spill suppression.
  const keyChannel = kg >= kr && kg >= kb ? 1 : kb >= kr ? 2 : 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const [pcb, pcr] = cbcr(r, g, b);
    const dist = Math.hypot(pcb - kcb, pcr - kcr) / MAX_CHROMA_DISTANCE;
    let keep: number;
    if (dist <= inner) keep = 0;
    else if (dist >= outer) keep = 1;
    else keep = (dist - inner) / (outer - inner);
    data[i + 3] = Math.round(data[i + 3] * keep);
    if (keep > 0 && keep < 1 && opts.spillSuppression > 0) {
      // Cap the key channel at the mean of the other two, scaled by how near the edge it is.
      const c = [r, g, b];
      const others = c.filter((_, j) => j !== keyChannel);
      const cap = (others[0] + others[1]) / 2;
      if (c[keyChannel] > cap) {
        const amount = opts.spillSuppression * (1 - keep);
        data[i + keyChannel] = Math.round(c[keyChannel] - (c[keyChannel] - cap) * Math.min(1, amount * 2));
      }
    }
  }
  return data;
}

/**
 * Applies a segmentation mask (0 = background, 1 = person; one value per pixel) to RGBA bytes
 * in place, with a soft ramp so hair and edges are not cut hard.
 */
export function applyMask(data: Uint8ClampedArray, mask: ArrayLike<number>, softness: number): Uint8ClampedArray {
  const half = Math.max(0.02, Math.min(1, softness) * 0.5);
  const lo = 0.5 - half;
  const hi = 0.5 + half;
  const pixels = Math.min(mask.length, data.length / 4);
  for (let p = 0; p < pixels; p += 1) {
    const m = mask[p];
    const keep = m <= lo ? 0 : m >= hi ? 1 : (m - lo) / (hi - lo);
    data[p * 4 + 3] = Math.round(data[p * 4 + 3] * keep);
  }
  return data;
}
