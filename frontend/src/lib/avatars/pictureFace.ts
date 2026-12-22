/**
 * Moves the face of the kit's Cartoon pictures: the lips follow the animation script, the eyelids
 * blink and the head turns on the neck. The stage preview and the video export call the same code
 * with a script frame, so a time always gives the same picture.
 *
 * Only the kit's Cartoon pictures have a face map. A Real presenter's picture, or an uploaded
 * portrait, is never changed here: it follows with a pose of the whole picture (performance.ts).
 * See docs/Motion-Capture.md#the-cartoon-pictures.
 */
import type { AvatarProfile } from "@/types/avatar";
import type { Frame } from "./animationScript";

type Point = readonly [x: number, y: number];

interface EyeMap {
  /** Upper and lower lid edges, corner to corner, left to right on the picture. */
  upper: readonly Point[];
  lower: readonly Point[];
  /** Where the skin that becomes the closed lid starts: under the brow or the glasses' rim. */
  skinFromY: number;
}

/** Where the face is in a picture, in its own pixels. Left to right means as seen on the picture. */
export interface PictureFaceMap {
  width: number;
  height: number;
  /** The two edges where the lips meet, corner to corner. The same points when the lips are closed. */
  mouthUpper: readonly Point[];
  mouthLower: readonly Point[];
  /** The person's own right eye is on the picture's left. */
  eyeRight: EyeMap;
  eyeLeft: EyeMap;
  /** The part that turns, as an ellipse, and the point on the neck it turns around. */
  head: { cx: number; cy: number; rx: number; ry: number; pivotX: number; pivotY: number };
}

const CLOSED_LIPS: readonly Point[] = [[461, 271], [475, 275], [490, 277.3], [505, 277.5], [520, 277.3], [535, 275], [549, 271]];

/** Measured once on the kit's pictures (MediaPipe face landmarks, then corrected by eye). */
const FACE_MAPS: Record<string, PictureFaceMap> = {
  "/brand-kit/derived/presenters/studio-cartoon.webp": {
    width: 900,
    height: 927,
    mouthUpper: CLOSED_LIPS,
    mouthLower: CLOSED_LIPS,
    eyeRight: {
      upper: [[428.7, 181], [433.7, 173.7], [442.5, 168.7], [455, 167], [466, 169], [474.5, 175.5], [479.5, 184.5]],
      lower: [[428.7, 181], [433.7, 188.7], [442.5, 193], [455, 195.5], [467.5, 193], [476, 187.5], [479.5, 184.5]],
      skinFromY: 159,
    },
    eyeLeft: {
      upper: [[526, 185.5], [531, 176], [540, 169], [552.5, 166.7], [565, 169], [573.7, 175.5], [578.7, 181]],
      lower: [[526, 185.5], [532.5, 190], [541, 194], [552.5, 195.7], [563.7, 193.7], [572.5, 188.7], [578.7, 181]],
      skinFromY: 159,
    },
    head: { cx: 503, cy: 180, rx: 136, ry: 186, pivotX: 503, pivotY: 362 },
  },
  "/brand-kit/derived/presenters/concept-cartoon.webp": {
    width: 702,
    height: 991,
    mouthUpper: [[330, 271.7], [337.5, 276], [350, 278.7], [362.5, 281.5], [375, 283], [387.5, 283], [400, 281.5], [412.5, 280]],
    mouthLower: [[330, 271.7], [337.5, 279.5], [350, 286.5], [362.5, 290], [375, 291.5], [387.5, 290], [400, 286], [412.5, 280]],
    eyeRight: {
      upper: [[315.5, 185.5], [321.2, 178.7], [330, 175.7], [338.7, 176], [347.5, 180.7], [353.7, 187.5], [357, 192.5]],
      lower: [[315.5, 185.5], [322.5, 192], [331, 194], [340, 195], [350, 194], [357, 192.5]],
      skinFromY: 169,
    },
    eyeLeft: {
      upper: [[406, 197.5], [412.5, 190], [421, 185.7], [431, 185.5], [440, 188.7], [446, 194.5], [448.7, 198.7]],
      lower: [[406, 197.5], [415, 201.2], [425, 204], [435, 203.7], [443.7, 200.7], [448.7, 198.7]],
      skinFromY: 179,
    },
    head: { cx: 370, cy: 185, rx: 128, ry: 188, pivotX: 364, pivotY: 370 },
  },
};

/** The face map of the picture an avatar shows, or null when its face must not move. */
export function faceMapFor(avatar: Pick<AvatarProfile, "kind" | "portrait" | "imageUrl">): PictureFaceMap | null {
  if (avatar.kind !== "secondary-cartoon-3d" || avatar.portrait || !avatar.imageUrl) return null;
  return Object.hasOwn(FACE_MAPS, avatar.imageUrl) ? FACE_MAPS[avatar.imageUrl] : null;
}

// ------------------------------------------------------------------ from a script frame

/** What the face does. Mouth distances are in half mouth widths, angles in radians. */
export interface FaceMotion {
  /** How far the lower lip and jaw drop, and the upper lip rises. */
  drop: number;
  raise: number;
  /** 0 leaves the picture's own lips, 1 brings them together. */
  close: number;
  /** Mouth width, 1 as drawn: under 1 for و and ُ, over 1 for ي and a smile. */
  widthScale: number;
  /** How far the corners rise (a smile) or fall. */
  cornerLift: number;
  /** 0 open, 1 shut. */
  blinkRight: number;
  blinkLeft: number;
  roll: number;
  /** The head's shift on the neck, as a share of its half width. */
  shiftX: number;
  shiftY: number;
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

export function faceMotion(frame: Frame): FaceMotion {
  const g = (k: string) => (Number.isFinite(frame[k]) ? frame[k] : 0);
  const both = (k: string) => (g(`face.${k}Left`) + g(`face.${k}Right`)) / 2;
  const close = clamp(Math.max(g("face.mouthClose"), both("mouthPress") * 2.2), 0, 1);
  const jaw = clamp(g("face.jawOpen"), 0, 1);
  const pucker = clamp(g("face.mouthPucker"), 0, 1);
  const funnel = clamp(g("face.mouthFunnel"), 0, 1);
  const smile = both("mouthSmile");
  return {
    drop: clamp(jaw * 0.95 + both("mouthLowerDown") * 0.18 + funnel * 0.12, 0, 0.62) * (1 - close),
    raise: clamp(jaw * 0.08 + both("mouthUpperUp") * 0.2 + funnel * 0.06, 0, 0.16) * (1 - close),
    close,
    widthScale: clamp(1 - pucker * 0.28 - funnel * 0.1 + both("mouthStretch") * 0.12 + smile * 0.08, 0.76, 1.12),
    cornerLift: clamp(smile * 0.12 - both("mouthFrown") * 0.12, -0.1, 0.1),
    blinkRight: clamp(g("face.eyeBlinkRight"), 0, 1),
    blinkLeft: clamp(g("face.eyeBlinkLeft"), 0, 1),
    // The person faces the camera: their tilt and turn to their left go to the viewer's right.
    roll: clamp(g("head.roll") * 0.7, -0.09, 0.09),
    shiftX: clamp(g("head.yaw") * 0.14, -0.05, 0.05),
    shiftY: clamp(g("head.pitch") * 0.16, -0.02, 0.03),
  };
}

// ------------------------------------------------------------------ the warp

export interface Pixels {
  /** RGBA, not premultiplied, as canvas ImageData holds it. */
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const HEAD_FADE = 0.3;

/** The part of the picture that can change; everything else is drawn as it is. */
export function faceBox(map: PictureFaceMap): Box {
  const { cx, cy, rx, ry } = map.head;
  const grow = 1 + HEAD_FADE;
  const x = Math.max(0, Math.floor(cx - rx * grow));
  const y = Math.max(0, Math.floor(cy - ry * grow));
  return {
    x,
    y,
    w: Math.min(map.width, Math.ceil(cx + rx * grow)) - x,
    h: Math.min(map.height, Math.ceil(cy + ry * grow)) - y,
  };
}

const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Height of a left-to-right line at x, held flat past its ends. */
function lineAt(points: readonly Point[], x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x <= x1) {
      const [x0, y0] = points[i - 1];
      return mix(y0, y1, (x - x0) / (x1 - x0));
    }
  }
  return points[points.length - 1][1];
}

const LASH_PX = 3;
const TEETH = [238, 230, 222];
const CAVITY = [58, 22, 24];
const TONGUE = [158, 76, 74];

/**
 * Draws the face for a motion into `out`, which has the size of `faceBox(map)`. Each pixel looks
 * up where it came from: first the head's turn is undone, then the mouth's and eyelids' moves.
 */
export function warpFace(src: Pixels, map: PictureFaceMap, m: FaceMotion, out: Uint8ClampedArray): void {
  const box = faceBox(map);
  const { data, width, height } = src;
  const { head } = map;
  const cos = Math.cos(m.roll);
  const sin = Math.sin(m.roll);
  const shiftX = m.shiftX * head.rx;
  const shiftY = m.shiftY * head.rx;
  const still = m.roll === 0 && shiftX === 0 && shiftY === 0;

  // The mouth's own axes: u from -1 (left corner) to 1 (right corner), v down, in half widths.
  const a = map.mouthUpper[0];
  const b = map.mouthUpper[map.mouthUpper.length - 1];
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const half = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2;
  const ex = (b[0] - a[0]) / 2 / half;
  const ey = (b[1] - a[1]) / 2 / half;
  const toMouth = ([x, y]: Point): Point => [((x - mx) * ex + (y - my) * ey) / half, ((y - my) * ex - (x - mx) * ey) / half];
  const upperLine = map.mouthUpper.map(toMouth);
  const lowerLine = map.mouthLower.map(toMouth);
  const px = 1 / half;

  const rgba = [0, 0, 0, 0];
  const sample = (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    let r = 0;
    let g = 0;
    let bl = 0;
    let al = 0;
    if (fx === 0 && fy === 0 && x0 >= 0 && y0 >= 0 && x0 < width && y0 < height) {
      const i = (y0 * width + x0) * 4;
      rgba[0] = data[i];
      rgba[1] = data[i + 1];
      rgba[2] = data[i + 2];
      rgba[3] = data[i + 3];
      return;
    }
    for (let k = 0; k < 4; k++) {
      const xi = x0 + (k & 1);
      const yi = y0 + (k >> 1);
      if (xi < 0 || yi < 0 || xi >= width || yi >= height) continue;
      const i = (yi * width + xi) * 4;
      // Weighted by alpha, so the clear pixels around the cut-out leave no dark edge.
      const w = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy) * data[i + 3];
      r += data[i] * w;
      g += data[i + 1] * w;
      bl += data[i + 2] * w;
      al += w;
    }
    rgba[0] = al ? r / al : 0;
    rgba[1] = al ? g / al : 0;
    rgba[2] = al ? bl / al : 0;
    rgba[3] = al;
  };

  const lidColor = [0, 0, 0];
  const lidsFrom = Math.min(map.eyeRight.skinFromY, map.eyeLeft.skinFromY);
  const lidsTo = Math.max(...[...map.eyeRight.lower, ...map.eyeLeft.lower].map((p) => p[1])) + 1;
  const eyes = [
    { eye: map.eyeRight, shut: m.blinkRight },
    { eye: map.eyeLeft, shut: m.blinkLeft },
  ];

  let o = 0;
  for (let j = 0; j < box.h; j++) {
    for (let i = 0; i < box.w; i++, o += 4) {
      const dx = box.x + i;
      const dy = box.y + j;
      let x = dx;
      let y = dy;
      if (!still) {
        const far = Math.hypot((dx - head.cx) / head.rx, (dy - head.cy) / head.ry);
        const w = 1 - smooth(1, 1 + HEAD_FADE, far);
        if (w > 0) {
          const qx = dx - head.pivotX - shiftX;
          const qy = dy - head.pivotY - shiftY;
          x = dx + w * (cos * qx + sin * qy + head.pivotX - dx);
          y = dy + w * (-sin * qx + cos * qy + head.pivotY - dy);
        }
      }

      // Eyelids: skin from above the eye covers it down to the lid's edge, and the lashes keep
      // their size. Taken from a few pixels side by side, so a thin strip does not leave streaks.
      let lid = 0;
      if (y > lidsFrom && y < lidsTo) {
        for (const { eye, shut } of eyes) {
          if (shut <= 0 || x <= eye.upper[0][0] || x >= eye.upper[eye.upper.length - 1][0] || y <= eye.skinFromY) continue;
          const top = lineAt(eye.upper, x);
          const edge = mix(top, lineAt(eye.lower, x), shut * 0.96);
          lid = clamp(edge - y + 0.5, 0, 1);
          if (lid <= 0) continue;
          const lashFrom = edge - LASH_PX;
          const lash = smooth(lashFrom - 1, lashFrom + 1, y);
          const skin = Math.max(0.5, (top - LASH_PX - eye.skinFromY) * mix(1, 0.45, shut));
          const at = eye.skinFromY + (clamp(y - eye.skinFromY, 0, edge) * skin) / Math.max(0.5, edge - eye.skinFromY);
          const spread = 2.5 * smooth(0, 4, y - eye.skinFromY);
          lidColor.fill(0);
          for (let k = -2; k <= 2; k++) {
            sample(x + k * spread, at);
            for (let c = 0; c < 3; c++) lidColor[c] += (rgba[c] / 5) * (1 - lash);
          }
          sample(x, top - Math.max(0, edge - y));
          for (let c = 0; c < 3; c++) lidColor[c] += rgba[c] * lash;
          break;
        }
      }
      if (lid > 0) {
        sample(x, y);
        for (let c = 0; c < 3; c++) out[o + c] = mix(rgba[c], lidColor[c], lid);
        out[o + 3] = rgba[3];
        continue;
      }

      let u = ((x - mx) * ex + (y - my) * ey) / half;
      let v = ((y - my) * ex - (x - mx) * ey) / half;
      if (Math.abs(u) > 2.4 || v < -1 || v > 2.8) {
        sample(x, y);
        out[o] = rgba[0];
        out[o + 1] = rgba[1];
        out[o + 2] = rgba[2];
        out[o + 3] = rgba[3];
        continue;
      }
      const near = (1 - smooth(0.9, 2, Math.abs(u))) * (1 - smooth(0.25, 0.95, -v)) * (1 - smooth(0.4, 1.3, v));
      u /= 1 + (m.widthScale - 1) * near;
      v += m.cornerLift * Math.min(1, u * u) * near;

      const inside = Math.abs(u) < 1;
      const lips = inside ? Math.pow(1 - u * u, 0.6) : 0;
      const top0 = lineAt(upperLine, u);
      const low0 = lineAt(lowerLine, u);
      const meet = mix(top0, low0, 0.45);
      const top1 = mix(top0, meet, m.close) - m.raise * lips;
      const low1 = mix(low0, meet, m.close) + m.drop * lips;

      const gap = low1 - top1;
      const inMouth = inside && gap > 0 ? clamp((v - top1) / px + 0.5, 0, 1) * clamp((low1 - v) / px + 0.5, 0, 1) * clamp(gap / px, 0, 1) : 0;
      // Lip and skin around the opening: the upper side fades out under the nose, the lower side
      // carries the whole jaw down and fades out on the neck.
      // Closed over the picture's own teeth, it starts a little into the lip, so no white line stays.
      const clear = low0 > top0 ? m.close * 1.6 * px : 0;
      let from: number;
      if (v < (top1 + low1) / 2) {
        const lipV = Math.min(v, top1);
        from = lipV - (top1 - top0) * smooth(-0.55, 0, lipV - top1);
        from = Math.min(from, top0 - clear);
      } else {
        const lipV = Math.max(v, low1);
        const jaw = m.drop * 0.8 * (1 - smooth(0.9, 2.3, Math.abs(u)));
        const move = mix(low1 - low0, jaw, smooth(0.15, 1.1, lipV - low1));
        from = lipV - move * (1 - smooth(1.5, 2.7, lipV));
        from = Math.max(from, low0 + clear);
      }
      sample(mx + (u * ex - from * ey) * half, my + (u * ey + from * ex) * half);
      let r = rgba[0];
      let g = rgba[1];
      let bl = rgba[2];
      const alpha = rgba[3];

      if (inMouth > 0) {
        const depth = v - top1;
        const rest = low0 - top0;
        const teethEnd = Math.min(0.2 * lips, gap * 0.5);
        const tongue = 0.75 * smooth(gap * 0.5, gap, depth) * smooth(0.2, 0.45, gap) * lips;
        // Darker toward the corners and right under the lip.
        const light = (0.55 + 0.45 * lips) * (0.72 + 0.28 * smooth(0, 0.08, depth));
        const teeth = 1 - smooth(teethEnd - px, teethEnd + px, depth);
        let cr = mix(mix(CAVITY[0], TONGUE[0], tongue), TEETH[0] * light, teeth);
        let cg = mix(mix(CAVITY[1], TONGUE[1], tongue), TEETH[1] * light, teeth);
        let cb = mix(mix(CAVITY[2], TONGUE[2], tongue), TEETH[2] * light, teeth);
        if (rest > 2 * px) {
          // The picture already shows teeth: they stay with the upper jaw.
          const own = 1 - smooth(rest * 0.8 - px, rest * 0.8 + px, depth);
          if (own > 0) {
            const at = top0 + Math.max(0, depth);
            sample(mx + (u * ex - at * ey) * half, my + (u * ey + at * ex) * half);
            const under = depth > rest * 0.5 ? CAVITY : TEETH;
            cr = mix(under === CAVITY ? mix(CAVITY[0], TONGUE[0], tongue) : cr, rgba[0], own);
            cg = mix(under === CAVITY ? mix(CAVITY[1], TONGUE[1], tongue) : cg, rgba[1], own);
            cb = mix(under === CAVITY ? mix(CAVITY[2], TONGUE[2], tongue) : cb, rgba[2], own);
          } else {
            cr = mix(CAVITY[0], TONGUE[0], tongue);
            cg = mix(CAVITY[1], TONGUE[1], tongue);
            cb = mix(CAVITY[2], TONGUE[2], tongue);
          }
        }
        r = mix(r, cr, inMouth);
        g = mix(g, cg, inMouth);
        bl = mix(bl, cb, inMouth);
      }
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = bl;
      out[o + 3] = alpha;
    }
  }
}

// ------------------------------------------------------------------ drawing

/** Keeps a kit picture's pixels and draws it with the face of a script frame. */
export class PictureFacePlayer {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly pixels: ImageData;
  private readonly patch: ImageData;
  private readonly box: Box;

  constructor(
    image: CanvasImageSource,
    private readonly map: PictureFaceMap
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = map.width;
    this.canvas.height = map.height;
    const ctx = this.canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("This browser cannot draw the presenter.");
    this.ctx = ctx;
    ctx.drawImage(image, 0, 0, map.width, map.height);
    this.pixels = ctx.getImageData(0, 0, map.width, map.height);
    this.box = faceBox(map);
    this.patch = ctx.createImageData(this.box.w, this.box.h);
  }

  /** The whole picture at a frame. The same canvas every time: draw it before the next call. */
  render(frame: Frame): HTMLCanvasElement {
    warpFace(this.pixels, this.map, faceMotion(frame), this.patch.data);
    this.ctx.putImageData(this.patch, this.box.x, this.box.y);
    return this.canvas;
  }
}
