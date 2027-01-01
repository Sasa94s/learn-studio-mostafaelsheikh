/**
 * Moves the face of the kit's Cartoon pictures: the lips follow the animation script, the eyelids
 * blink and the head turns on the neck. The stage preview and the video export call the same code
 * with a script frame, so a time always gives the same picture.
 *
 * The kit's pictures have face maps: the Cartoon ones and the Real presenter's photo (which also
 * moves its hands). An uploaded portrait has none yet: it follows with a pose of the whole picture
 * (performance.ts). See docs/Motion-Capture.md#the-kit-pictures.
 */
import type { AvatarProfile } from "@/types/avatar";
import { designUrls } from "./designer/draw";
import type { Frame } from "./animationScript";
import peopleFaces from "./peopleFaces.json";

type Point = readonly [x: number, y: number];
type Rgb = readonly [r: number, g: number, b: number];

interface EyeMap {
  /** Upper and lower lid edges, corner to corner, left to right on the picture. */
  upper: readonly Point[];
  lower: readonly Point[];
  /** Where the skin that becomes the closed lid starts: under the brow or the glasses' rim. */
  skinFromY: number;
}

/** An arm or hand drawn as its own picture, so that it never follows the face. It sways by itself around its joint. */
export interface MovingPart {
  /** `look-x-<part>.webp` next to `look-x.webp`. */
  part: string;
  /** In front of the body and face, or behind them. */
  over: boolean;
  pivot: Point;
  swingDeg: number;
  /** The swing is around this angle, for a hand drawn close to the edge of its picture. */
  leanDeg?: number;
  periodMs: number;
  /** The joint is on the part that turns, for a body with no neck. */
  onHead?: boolean;
}

/** One eyelash. It grows from the upper lid's edge, goes down with it and points down when the eye is shut. */
export interface Lash {
  eye: "eyeRight" | "eyeLeft";
  x: number;
  /** How far the tip goes up and to the side with the eye open, and how far the middle bends to the side. */
  up: number;
  across: number;
  bend: number;
  width: number;
}

export interface Iris {
  cx: number;
  cy: number;
  r: number;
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
  /** The line where the neck meets the body, left to right. Below it nothing follows the head. */
  body?: readonly Point[];
  /**
   * The lower edge of the face, from cheek to cheek. The jaw then moves over the neck and shoulders,
   * which stay still. Without it, what is under the chin stretches a little with the jaw.
   */
  chin?: readonly Point[];
  /** The parts that move by themselves. The rest of the picture is then `look-x-body.webp`. */
  moving?: readonly MovingPart[];
  /**
   * A photo of a real person: eyelids close over the eye only, from the skin just above it, with soft
   * corners, so the brows and skin above stay as they are.
   */
  photo?: boolean;
  /** The body goes down to the picture's lower edge, so it leans and breathes without tilting away from it. */
  planted?: boolean;
  /**
   * How far the face turns in depth, from 0 to 1. The middle of the face then travels further than its
   * edge when the head turns or nods, as on a round head. Left out, the head only tilts and shifts.
   */
  depth?: number;
  /** Each brow as a line from its inner end to its outer end, and half its thickness. They then rise and frown. */
  brows?: { right: readonly Point[]; left: readonly Point[]; band: number };
  /** The colored part of each eye. The eyes then glance, inside their own lids. */
  iris?: { right: Iris; left: Iris };
  /** Eyelashes drawn over the picture, which must not have them itself. */
  lashes?: { color: string; strokes: readonly Lash[] };
  /** For a drawing with its own lines and flat colors. Left out, the face is shaded like a 3D render. */
  drawn?: {
    /** A flat lid that covers the eye from its upper edge. Without it, the skin above the eye is pulled down. */
    lid?: Rgb;
    /** The line along a flat lid's edge. */
    lash?: Rgb;
    /** How thick the line above the eye is, in pixels. */
    lashPx: number;
    teeth: Rgb;
    cavity: Rgb;
    tongue: Rgb;
  };
}

const CLOSED_LIPS: readonly Point[] = [[461, 271], [475, 275], [490, 277.3], [505, 277.5], [520, 277.3], [535, 275], [549, 271]];

/** Measured once on the kit's pictures (MediaPipe face landmarks, then corrected by eye). */
const FACE_MAPS: Record<string, PictureFaceMap> = {
  // The everyday people: written together with their drawings by scripts/looks/people.py.
  ...(peopleFaces as unknown as Record<string, PictureFaceMap>),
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
  // The kit's Real presenter: a photo. Points from MediaPipe face, hand and pose landmarks on the picture.
  "/brand-kit/derived/presenters/studio-primary.webp": {
    width: 900,
    height: 926,
    photo: true,
    mouthUpper: [[468.2, 273.8], [473.7, 273.2], [478.9, 272.4], [485.7, 271.5], [494.1, 271.5], [503.8, 272], [513.7, 271.7], [522.1, 271.8], [528.7, 272.6], [533.9, 273.5], [539.7, 274.2]],
    mouthLower: [[468.2, 273.8], [474.2, 275.8], [479.1, 277.2], [485.8, 279], [494, 280.3], [503.8, 281.3], [513.7, 280.7], [522.2, 279], [528.7, 277.4], [533.6, 276.1], [539.7, 274.2]],
    eyeRight: {
      upper: [[438, 178.8], [439.8, 176.5], [442.1, 174.1], [446.6, 171.3], [454.1, 169.5], [461.8, 170.1], [469.9, 173.3], [476.2, 177.8], [479, 180.8]],
      lower: [[438, 178.8], [441.2, 181.1], [444.4, 182.6], [449.2, 183.7], [456.5, 183.9], [464.1, 183], [471.5, 181.8], [476.7, 181.5], [479, 180.8]],
      skinFromY: 160,
    },
    eyeLeft: {
      upper: [[527.6, 180.9], [530.4, 177.6], [536.4, 173.1], [544.4, 169.8], [552.4, 169.2], [559.6, 170.9], [564.2, 173.8], [566.6, 176.1], [568.3, 178.2]],
      lower: [[527.6, 180.9], [530.1, 181.4], [535.1, 181.8], [542.3, 182.9], [550.2, 183.6], [557.3, 183.3], [562.1, 182.2], [565.3, 180.7], [568.3, 178.2]],
      skinFromY: 160,
    },
    head: { cx: 503, cy: 190, rx: 138, ry: 190, pivotX: 503, pivotY: 420 },
    body: [[0, 372], [390, 352], [445, 378], [503, 396], [562, 378], [625, 348], [900, 372]],
    chin: [[400, 211], [401.2, 233.7], [404.5, 258.1], [411, 283.5], [420.8, 302.7], [431.5, 316.3], [445.1, 328.7], [457.1, 337.4], [469.9, 344.7], [484.7, 350], [503.7, 351.5], [522.8, 350], [538.2, 344.7], [551.4, 337.2], [563.8, 328.4], [578.1, 315.8], [589.6, 302.2], [599.8, 282.7], [606.3, 257.5], [608.9, 233], [609.2, 210]],
    moving: [
      // The raised right hand turns at the wrist, as if it were explaining, and never past the picture's edge beside it; the one on the belly rests.
      { part: "hand-right", over: true, pivot: [165, 740], swingDeg: 3.25, leanDeg: 1.7, periodMs: 2600 },
      { part: "hand-left", over: true, pivot: [680, 830], swingDeg: 2.5, periodMs: 3400 },
    ],
  },
  // The Concept host: a photo too. Its hands and arms still move with the whole picture.
  "/brand-kit/derived/presenters/concept-primary.webp": {
    width: 900,
    height: 887,
    photo: true,
    mouthUpper: [[442.5, 325.8], [448.4, 326.6], [453.9, 327.1], [461, 327.6], [469.7, 329.2], [479.7, 331.3], [489.9, 332], [498.4, 332.6], [505, 333.6], [510.2, 334.5], [516.3, 335.3]],
    mouthLower: [[442.5, 325.8], [448.7, 328.2], [453.8, 330.1], [460.7, 332.8], [469.1, 335.4], [479.2, 337.9], [489.4, 338.4], [498.2, 337.6], [504.9, 336.9], [509.9, 336.1], [516.3, 335.3]],
    eyeRight: {
      upper: [[419.2, 211.8], [421.5, 209.8], [424.4, 207.9], [429.7, 205.9], [438.5, 205.2], [447.7, 207.1], [457, 212.1], [463.7, 218.4], [466.6, 222.4]],
      lower: [[419.2, 211.8], [422.4, 215.5], [425.9, 218.4], [431.3, 221], [440.1, 222.8], [449.2, 222.9], [458.1, 222.5], [464, 222.7], [466.6, 222.4]],
      skinFromY: 199,
    },
    eyeLeft: {
      upper: [[518.6, 227.9], [522.2, 224.5], [529.5, 219.9], [539.2, 217], [548.8, 217.5], [556.7, 220.1], [561.5, 223.4], [563.9, 225.9], [565.7, 228.1]],
      lower: [[518.6, 227.9], [521.1, 228.7], [526.6, 229.9], [534.7, 232.1], [543.8, 233.9], [552.3, 234], [558, 232.9], [562, 231.1], [565.7, 228.1]],
      skinFromY: 211,
    },
    head: { cx: 490, cy: 225, rx: 148, ry: 215, pivotX: 482, pivotY: 470 },
    body: [[0, 452], [380, 422], [440, 456], [490, 472], [560, 452], [620, 412], [900, 452]],
    chin: [[367.3, 236.1], [365.7, 260.9], [366.4, 288], [370.9, 317.4], [379.4, 341.6], [389.5, 360.5], [403.1, 378.4], [415.6, 391.3], [429.5, 402.9], [446.3, 411.8], [468.7, 416.2], [491.6, 416.6], [510.3, 411.4], [526.3, 403], [541.3, 393], [558.3, 378.7], [572.3, 363], [586.1, 341.3], [597.2, 313.9], [603.7, 287.7], [607.6, 263.1]],
  },
  // The original looks: their points come from the drawings in scripts/looks/.
  "/brand-kit/derived/presenters/look-bold.webp": {
    width: 900,
    height: 930,
    mouthUpper: [[385.6, 581.8], [404.7, 593.9], [423.8, 602.3], [442.9, 607], [462, 608], [481.1, 605.5], [500.1, 599.3], [519.2, 589.6], [538.3, 576.3]],
    mouthLower: [[385.6, 581.8], [404.7, 593.9], [423.8, 602.3], [442.9, 607], [462, 608], [481.1, 605.5], [500.1, 599.3], [519.2, 589.6], [538.3, 576.3]],
    eyeRight: {
      upper: [[337.5, 474.2], [338.4, 463.4], [340.9, 453], [345, 443.4], [350.5, 435], [357.3, 428.1], [364.9, 423], [373.3, 419.8], [381.9, 418.8], [390.6, 419.8], [398.9, 423], [406.6, 428.1], [413.3, 435], [418.8, 443.4], [422.9, 453], [425.5, 463.4], [426.3, 474.2]],
      lower: [[337.5, 474.2], [338.4, 485], [340.9, 495.4], [345, 505], [350.5, 513.4], [357.3, 520.3], [364.9, 525.4], [373.3, 528.6], [381.9, 529.6], [390.6, 528.6], [398.9, 525.4], [406.6, 520.3], [413.3, 513.4], [418.8, 505], [422.9, 495.4], [425.5, 485], [426.3, 474.2]],
      skinFromY: 300,
    },
    eyeLeft: {
      upper: [[493.9, 474.2], [494.8, 463.4], [497.3, 453], [501.4, 443.4], [506.9, 435], [513.7, 428.1], [521.3, 423], [529.7, 419.8], [538.3, 418.8], [547, 419.8], [555.3, 423], [563, 428.1], [569.7, 435], [575.2, 443.4], [579.3, 453], [581.9, 463.4], [582.7, 474.2]],
      lower: [[493.9, 474.2], [494.8, 485], [497.3, 495.4], [501.4, 505], [506.9, 513.4], [513.7, 520.3], [521.3, 525.4], [529.7, 528.6], [538.3, 529.6], [547, 528.6], [555.3, 525.4], [563, 520.3], [569.7, 513.4], [575.2, 505], [579.3, 495.4], [581.9, 485], [582.7, 474.2]],
      skinFromY: 300,
    },
    head: { cx: 459, cy: 385, rx: 300, ry: 325, pivotX: 459, pivotY: 690 },
    body: [[0, 700], [900, 700]],
    chin: [[271.5, 442.1], [272.9, 469.6], [275.7, 495.4], [279.9, 519.6], [285.5, 542.1], [292.6, 563.1], [301, 582.4], [310.9, 600], [321.6, 615.2], [334.3, 629.6], [347.7, 641.7], [363.2, 652.8], [380.1, 662.2], [397.3, 669.4], [416.9, 675.4], [437.8, 679.6], [459.2, 682.1], [480.9, 679.6], [502.1, 675.4], [521.9, 669.4], [540.4, 661.7], [557.4, 652.3], [572.2, 641.7], [585.7, 629.7], [598.6, 615.2], [609.4, 600], [619.4, 582.4], [627.9, 563.1], [634.9, 542.1], [640.3, 520.8], [644.5, 496.7], [647.3, 471], [648.7, 443.6]],
    moving: [
      { part: "arm", over: false, pivot: [556, 769], swingDeg: 4, periodMs: 2300 },
      { part: "hand", over: true, pivot: [556, 769], swingDeg: 4, periodMs: 2300 },
    ],
    drawn: { lid: [201, 130, 80], lash: [35, 26, 18], lashPx: 12, teeth: [255, 250, 240], cavity: [109, 31, 26], tongue: [201, 86, 72] },
  },
  "/brand-kit/derived/presenters/look-paper.webp": {
    width: 900,
    height: 930,
    mouthUpper: [[392, 562], [415, 566], [436, 568.5], [450, 569.5], [466, 568.5], [488, 566], [510, 562]],
    mouthLower: [[392, 562], [415, 566], [436, 568.5], [450, 569.5], [466, 568.5], [488, 566], [510, 562]],
    eyeRight: {
      upper: [[326.5, 398], [327.3, 400], [329.5, 400], [333.2, 400], [338.1, 400], [344.1, 400], [350.9, 400], [358.3, 400], [366, 400], [373.7, 400], [381.1, 400], [387.9, 400], [393.9, 400], [398.8, 400], [402.5, 400], [404.7, 400], [405.5, 398]],
      lower: [[326.5, 398], [327.3, 405.7], [329.5, 413.1], [333.2, 419.9], [338.1, 425.9], [344.1, 430.8], [350.9, 434.5], [358.3, 436.7], [366, 437.5], [373.7, 436.7], [381.1, 434.5], [387.9, 430.8], [393.9, 425.9], [398.8, 419.9], [402.5, 413.1], [404.7, 405.7], [405.5, 398]],
      skinFromY: 381,
    },
    eyeLeft: {
      upper: [[494.5, 398], [495.3, 400], [497.5, 400], [501.2, 400], [506.1, 400], [512.1, 400], [518.9, 400], [526.3, 400], [534, 400], [541.7, 400], [549.1, 400], [555.9, 400], [561.9, 400], [566.8, 400], [570.5, 400], [572.7, 400], [573.5, 398]],
      lower: [[494.5, 398], [495.3, 405.7], [497.5, 413.1], [501.2, 419.9], [506.1, 425.9], [512.1, 430.8], [518.9, 434.5], [526.3, 436.7], [534, 437.5], [541.7, 436.7], [549.1, 434.5], [555.9, 430.8], [561.9, 425.9], [566.8, 419.9], [570.5, 413.1], [572.7, 405.7], [573.5, 398]],
      skinFromY: 381,
    },
    head: { cx: 450, cy: 440, rx: 215, ry: 290, pivotX: 450, pivotY: 690 },
    body: [[0, 620], [240, 620], [340, 720], [450, 750], [560, 720], [640, 640], [900, 640]],
    chin: [[262, 432], [275, 598], [356, 714], [454, 750], [550, 712], [632, 598], [646, 432]],
    moving: [
      { part: "arm", over: false, pivot: [245, 830], swingDeg: 4, periodMs: 2700 },
    ],
    drawn: { lid: [217, 156, 108], lash: [150, 96, 58], lashPx: 4, teeth: [246, 234, 208], cavity: [84, 32, 22], tongue: [176, 88, 66] },
  },
  "/brand-kit/derived/presenters/look-ink.webp": {
    width: 900,
    height: 930,
    mouthUpper: [[395, 547.5], [404, 551.5], [412, 556.5], [420, 559.5], [436, 563], [452, 563.5], [468, 560], [484, 549.5], [500, 542], [516, 531], [526, 521]],
    mouthLower: [[395, 547.5], [404, 551.5], [412, 556.5], [420, 559.5], [436, 563], [452, 563.5], [468, 560], [484, 549.5], [500, 542], [516, 531], [526, 521]],
    eyeRight: {
      upper: [[379.5, 399], [381, 392.7], [385.2, 387.6], [391.3, 384.2], [398.5, 383], [405.7, 384.2], [411.8, 387.6], [416, 392.7], [417.5, 399]],
      lower: [[379.5, 399], [381, 405.3], [385.2, 410.4], [391.3, 413.8], [398.5, 415], [405.7, 413.8], [411.8, 410.4], [416, 405.3], [417.5, 399]],
      skinFromY: 370,
    },
    eyeLeft: {
      upper: [[481.5, 399], [483, 392.7], [487.2, 387.6], [493.3, 384.2], [500.5, 383], [507.7, 384.2], [513.8, 387.6], [518, 392.7], [519.5, 399]],
      lower: [[481.5, 399], [483, 405.3], [487.2, 410.4], [493.3, 413.8], [500.5, 415], [507.7, 413.8], [513.8, 410.4], [518, 405.3], [519.5, 399]],
      skinFromY: 370,
    },
    head: { cx: 446, cy: 380, rx: 160, ry: 300, pivotX: 446, pivotY: 700 },
    body: [[0, 690], [900, 690]],
    chin: [[325, 330], [325.1, 370.8], [326.1, 410.2], [328, 445.8], [330.8, 477.7], [334.6, 508.2], [339.3, 536.2], [344.9, 561.5], [351.3, 583.6], [358.8, 604], [367.3, 621.9], [374.6, 631.4], [383.4, 641.2], [396.2, 653.2], [409.4, 662.4], [422.7, 668.7], [429.4, 670.9], [436.2, 672.3], [449, 672.9], [455.3, 672.2], [461.7, 670.8], [474.7, 665.7], [488.1, 657.6], [496.7, 650.9], [505.4, 643.2], [523, 624.2], [528, 615.7], [534.1, 602.8], [541.9, 582.2], [548.6, 559.1], [554.2, 533.5], [558.9, 505.3], [562.5, 474.5], [565.1, 441.2], [566.7, 405.3], [567.3, 366.8]],
    moving: [
      { part: "arm", over: false, pivot: [235, 800], swingDeg: 2, periodMs: 3100 },
      { part: "hand", over: true, pivot: [235, 800], swingDeg: 2, periodMs: 3100 },
    ],
    drawn: { lid: [223, 176, 138], lash: [43, 39, 34], lashPx: 5, teeth: [240, 230, 212], cavity: [70, 34, 30], tongue: [176, 98, 84] },
  },
  "/brand-kit/derived/presenters/look-flow.webp": {
    width: 900,
    height: 930,
    mouthUpper: [[426, 524], [443.8, 528.5], [461.5, 530.8], [479.2, 531.5], [497, 530.8], [514.8, 528.8], [532.5, 525.4], [550.2, 520.1], [568, 512]],
    mouthLower: [[426, 524], [443.8, 528.5], [461.5, 530.8], [479.2, 531.5], [497, 530.8], [514.8, 528.8], [532.5, 525.4], [550.2, 520.1], [568, 512]],
    eyeRight: {
      upper: [[364, 376.5], [373.1, 370.6], [382.2, 365.7], [391.2, 361.9], [400.3, 359.2], [409.4, 357.5], [418.5, 356.9], [427.6, 357.4], [436.7, 359.2], [445.8, 362.3], [454.8, 367.1], [463.9, 373.7], [473, 382.8]],
      lower: [[364, 376.5], [373.1, 385.1], [382.2, 391.5], [391.2, 396.4], [400.3, 400], [409.4, 402.5], [418.5, 403.8], [427.6, 404], [436.7, 403], [445.8, 400.7], [454.8, 396.9], [463.9, 391.3], [473, 382.8]],
      skinFromY: 326,
    },
    eyeLeft: {
      upper: [[521, 387], [529.5, 379], [538, 372.6], [546.5, 367.5], [555, 363.5], [563.5, 360.6], [572, 358.7], [580.5, 357.6], [589, 357.5], [597.5, 358.3], [606, 360], [614.5, 362.6], [623, 366.4]],
      lower: [[521, 387], [529.5, 395.2], [538, 400.7], [546.5, 404.3], [555, 406.2], [563.5, 406.5], [572, 405.5], [580.5, 403], [589, 399.1], [597.5, 393.7], [606, 386.6], [614.5, 377.5], [623, 366.4]],
      skinFromY: 326,
    },
    head: { cx: 485, cy: 440, rx: 215, ry: 330, pivotX: 480, pivotY: 720 },
    body: [[0, 690], [900, 690]],
    chin: [[340, 400], [342.5, 422.5], [346.2, 444.3], [350.9, 465.4], [356.8, 485.5], [363.7, 504.7], [372.1, 523.8], [381, 540.7], [390.9, 556.4], [401.6, 570.7], [413.2, 583.5], [425.6, 594.8], [438, 603.9], [451.1, 611.5], [464.8, 617.4], [479.1, 621.6], [494, 624], [505.1, 621.2], [515.9, 616.9], [526.9, 610.9], [537.6, 603.4], [547.9, 594.6], [558.3, 583.9], [567.6, 572.5], [576.9, 559.4], [585.7, 545.1], [594.2, 529.1], [601.6, 512.9], [608.6, 495.1], [614.6, 477.5], [620, 458.4], [624.5, 438.9], [628, 420]],
    moving: [
      { part: "arm", over: true, pivot: [225, 905], swingDeg: 4, periodMs: 2500 },
    ],
    drawn: { lashPx: 26, teeth: [255, 247, 234], cavity: [84, 24, 22], tongue: [186, 84, 74] },
  },
  "/brand-kit/derived/presenters/look-soft.webp": {
    width: 900,
    height: 930,
    mouthUpper: [[340, 560], [368.8, 576.3], [397.5, 585.9], [426.2, 591.1], [455, 592.5], [483.8, 590.4], [512.5, 584.4], [541.2, 573.8], [570, 556]],
    mouthLower: [[340, 560], [368.8, 576.3], [397.5, 585.9], [426.2, 591.1], [455, 592.5], [483.8, 590.4], [512.5, 584.4], [541.2, 573.8], [570, 556]],
    eyeRight: {
      upper: [[272.5, 420], [274, 403.3], [278.4, 387.3], [285.6, 377.2], [295.2, 372.4], [306.9, 368], [320.3, 364.4], [334.9, 362.1], [350, 361], [365.1, 361.4], [379.7, 363], [393.1, 365.9], [404.8, 369.6], [414.4, 373.7], [421.6, 387.3], [426, 403.3], [427.5, 420]],
      lower: [[272.5, 420], [274, 436.7], [278.4, 452.7], [285.6, 467.5], [295.2, 480.5], [306.9, 491.1], [320.3, 499], [334.9, 503.9], [350, 505.5], [365.1, 503.9], [379.7, 499], [393.1, 491.1], [404.8, 480.5], [414.4, 467.5], [421.6, 452.7], [426, 436.7], [427.5, 420]],
      skinFromY: 330,
    },
    eyeLeft: {
      upper: [[478.5, 420], [480, 403.3], [484.4, 387.3], [491.6, 374.5], [501.2, 370.3], [512.9, 366.5], [526.3, 363.5], [540.9, 361.6], [556, 361], [571.1, 361.7], [585.7, 363.8], [599.1, 367], [610.8, 371.1], [620.4, 375.7], [627.6, 387.3], [632, 403.3], [633.5, 420]],
      lower: [[478.5, 420], [480, 436.7], [484.4, 452.7], [491.6, 467.5], [501.2, 480.5], [512.9, 491.1], [526.3, 499], [540.9, 503.9], [556, 505.5], [571.1, 503.9], [585.7, 499], [599.1, 491.1], [610.8, 480.5], [620.4, 467.5], [627.6, 452.7], [632, 436.7], [633.5, 420]],
      skinFromY: 330,
    },
    head: { cx: 452, cy: 430, rx: 300, ry: 370, pivotX: 452, pivotY: 880 },
    moving: [
      { part: "arm-right", over: false, pivot: [215, 600], swingDeg: 7, periodMs: 2100, onHead: true },
      { part: "arm-left", over: false, pivot: [715, 700], swingDeg: 5, periodMs: 2900, onHead: true },
    ],
    drawn: { lid: [213, 138, 44], lash: [122, 61, 16], lashPx: 6, teeth: [255, 240, 214], cavity: [90, 23, 18], tongue: [226, 114, 91] },
  },
};

/** Whether a face map has the parts the player reads. Checked before a saved one is used. */
export function isFaceMap(m: unknown): m is PictureFaceMap {
  if (!m || typeof m !== "object") return false;
  const f = m as Partial<PictureFaceMap>;
  const pts = (p: unknown) => Array.isArray(p) && p.length >= 2 && p.every((q) => Array.isArray(q) && q.length === 2 && q.every((n) => Number.isFinite(n)));
  const eye = (e: unknown) => !!e && typeof e === "object" && pts((e as { upper?: unknown }).upper) && pts((e as { lower?: unknown }).lower) && Number.isFinite((e as { skinFromY?: unknown }).skinFromY);
  const h = f.head as PictureFaceMap["head"] | undefined;
  return (
    Number.isFinite(f.width) &&
    Number.isFinite(f.height) &&
    (f.width ?? 0) > 0 &&
    (f.height ?? 0) > 0 &&
    pts(f.mouthUpper) &&
    pts(f.mouthLower) &&
    eye(f.eyeRight) &&
    eye(f.eyeLeft) &&
    !!h &&
    [h.cx, h.cy, h.rx, h.ry, h.pivotX, h.pivotY].every(Number.isFinite) &&
    h.rx > 0 &&
    h.ry > 0
  );
}

/** The face map of the picture an avatar shows, or null when its face must not move. */
export function faceMapFor(avatar: Pick<AvatarProfile, "kind" | "portrait" | "imageUrl" | "design" | "faceMap">): PictureFaceMap | null {
  // An uploaded portrait moves only when its owner measured its face (a private avatar's own picture).
  if (avatar.portrait) return avatar.faceMap && isFaceMap(avatar.faceMap) ? avatar.faceMap : null;
  if (avatar.design) return designUrls(avatar.design).map;
  if (!avatar.imageUrl) return null;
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
  /** ف and ڤ: the lower lip comes up under the upper teeth, 0 to 1. */
  bite: number;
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
  /** The turn and the nod in depth, for a map with `depth`: how far the nose travels, as a share of the head's half width. */
  turn: number;
  nod: number;
  /** Each brow's inner and outer end: 1 is fully raised, -1 fully lowered. */
  browRight: [inner: number, outer: number];
  browLeft: [inner: number, outer: number];
  /** Where the eyes look, from -1 to 1: to the picture's right, and down. */
  lookX: number;
  lookY: number;
  /** The tongue's tip behind the upper teeth (ل ن ت د), 0 to 1, and between the teeth (ث ذ). */
  tongue: number;
  tongueOut: number;
}

/** A flat picture shows a small turn less than a model does, so its head, brows and glances are played larger. */
const TURN_GAIN = 3;
const BROW_GAIN = 4;
const LOOK_GAIN = 1.6;
const BROW_WITH_JAW = 0.5;

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

export function faceMotion(frame: Frame): FaceMotion {
  const g = (k: string) => (Number.isFinite(frame[k]) ? frame[k] : 0);
  const both = (k: string) => (g(`face.${k}Left`) + g(`face.${k}Right`)) / 2;
  const close = clamp(Math.max(g("face.mouthClose"), both("mouthPress") * 2.2), 0, 1);
  const jaw = clamp(g("face.jawOpen"), 0, 1);
  const pucker = clamp(g("face.mouthPucker"), 0, 1);
  const funnel = clamp(g("face.mouthFunnel"), 0, 1);
  const smile = both("mouthSmile");
  const brow = (side: "Left" | "Right"): [number, number] => {
    const down = g(`face.browDown${side}`);
    // A brow also lifts a little with an open mouth, as a speaker's do on a stressed word.
    const lift = jaw * BROW_WITH_JAW;
    return [clamp((g("face.browInnerUp") - down) * BROW_GAIN + lift, -1, 1), clamp((g(`face.browOuterUp${side}`) - down * 0.6) * BROW_GAIN + lift * 0.7, -1, 1)];
  };
  return {
    drop: clamp(jaw * 0.95 + both("mouthLowerDown") * 0.18 + funnel * 0.12, 0, 0.62) * (1 - close),
    raise: clamp(jaw * 0.08 + both("mouthUpperUp") * 0.2 + funnel * 0.06, 0, 0.16) * (1 - close),
    close,
    bite: clamp(g("face.mouthRollLower") * 1.8, 0, 1) * (1 - close),
    widthScale: clamp(1 - pucker * 0.28 - funnel * 0.1 + both("mouthStretch") * 0.12 + smile * 0.08, 0.76, 1.12),
    cornerLift: clamp(smile * 0.12 - both("mouthFrown") * 0.12, -0.1, 0.1),
    blinkRight: clamp(g("face.eyeBlinkRight"), 0, 1),
    blinkLeft: clamp(g("face.eyeBlinkLeft"), 0, 1),
    // The person faces the camera: their tilt and turn to their left go to the viewer's right.
    roll: clamp(g("head.roll") * 0.7, -0.09, 0.09),
    shiftX: clamp(g("head.yaw") * 0.14, -0.05, 0.05),
    shiftY: clamp(g("head.pitch") * 0.16, -0.02, 0.03),
    turn: clamp(g("head.yaw") * TURN_GAIN, -0.3, 0.3),
    nod: clamp(g("head.pitch") * TURN_GAIN, -0.2, 0.25),
    browRight: brow("Right"),
    browLeft: brow("Left"),
    lookX: clamp(((g("face.eyeLookOutLeft") + g("face.eyeLookInRight") - g("face.eyeLookInLeft") - g("face.eyeLookOutRight")) / 2) * LOOK_GAIN, -1, 1),
    lookY: clamp((both("eyeLookDown") - both("eyeLookUp")) * LOOK_GAIN, -1, 1),
    tongue: clamp(g("face.tongueUp"), 0, 1) * (1 - close),
    tongueOut: clamp(g("face.tongueOut"), 0, 1) * (1 - close),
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
/** Height of the strip above the body line, in pixels, where the head's move fades out. */
const NECK_FADE = 60;
const CHIN_STEPS = 1024;
/** How far the chin follows the lower lip. Less over a neck that stays still, so the chin does not hide it. */
const CHIN_DROP = 0.8;
const CHIN_DROP_OVER_NECK = 0.5;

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
    // Runs for every pixel of the face, so without taking the points apart.
    const to = points[i];
    if (x <= to[0]) {
      const from = points[i - 1];
      return mix(from[1], to[1], (x - from[0]) / (to[0] - from[0]));
    }
  }
  return points[points.length - 1][1];
}

const LASH_PX = 3;
const TEETH: Rgb = [238, 230, 222];
const CAVITY: Rgb = [58, 22, 24];
const TONGUE: Rgb = [158, 76, 74];
/** In a photo the inside of the mouth is in shadow. */
const PHOTO_TEETH: Rgb = [214, 204, 192];
const PHOTO_CAVITY: Rgb = [30, 11, 12];
const PHOTO_TONGUE: Rgb = [104, 48, 48];
const PHOTO_OPEN = 0.7;
/** How much of the upper teeth shows over the lower lip in ف, in half mouth widths. */
const BITE_TEETH = 0.12;
/** Of a turn in depth, the share the whole head makes; the rest is the face's middle going further than its edge. */
const WHOLE_HEAD = 0.8;
/** How much narrower the lower face gets with the mouth wide open. */
const CHEEKS_IN = 0.035;
/** A face with depth tilts further than a flat one, up to this angle. */
const DEEP_ROLL = 2.2;
const DEEP_ROLL_MAX = 0.1;
const rollOf = (map: PictureFaceMap, m: FaceMotion) => (map.depth ? clamp(m.roll * DEEP_ROLL, -DEEP_ROLL_MAX, DEEP_ROLL_MAX) : m.roll);
/** How far a brow travels, as a share of the head's half width, and a glance, in iris radii. */
const BROW_REACH = 0.05;
const LOOK_REACH = 0.7;

/**
 * Draws the face for a motion into `out`, which has the size of `faceBox(map)`. Each pixel looks
 * up where it came from: first the head's turn is undone, then the mouth's and eyelids' moves.
 */
export function warpFace(src: Pixels, map: PictureFaceMap, m: FaceMotion, out: Uint8ClampedArray): void {
  const box = faceBox(map);
  const { data, width, height } = src;
  const { head, drawn } = map;
  const lashPx = drawn?.lashPx ?? LASH_PX;
  const teethColor = drawn?.teeth ?? (map.photo ? PHOTO_TEETH : TEETH);
  const cavity = drawn?.cavity ?? (map.photo ? PHOTO_CAVITY : CAVITY);
  const tongueColor = drawn?.tongue ?? (map.photo ? PHOTO_TONGUE : TONGUE);
  // A real mouth opens less than a drawn one while it speaks.
  if (map.photo) m = { ...m, drop: m.drop * PHOTO_OPEN, raise: m.raise * PHOTO_OPEN };
  const roll = rollOf(map, m);
  const cos = Math.cos(roll);
  const sin = Math.sin(roll);
  const shiftX = m.shiftX * head.rx;
  const shiftY = m.shiftY * head.rx;
  const still = roll === 0 && shiftX === 0 && shiftY === 0;
  // In depth: the face's middle travels, its edge stays.
  const turnX = (map.depth ?? 0) * m.turn * head.rx;
  const turnY = (map.depth ?? 0) * m.nod * head.rx;
  const brows = map.brows
    ? [
        { line: map.brows.right, eye: map.eyeRight, move: m.browRight, inner: map.brows.right[map.brows.right.length - 1][0], outer: map.brows.right[0][0] },
        { line: map.brows.left, eye: map.eyeLeft, move: m.browLeft, inner: map.brows.left[0][0], outer: map.brows.left[map.brows.left.length - 1][0] },
      ].filter((b) => b.move[0] !== 0 || b.move[1] !== 0)
    : [];
  const browPx = head.rx * BROW_REACH;
  const glances =
    map.iris && (m.lookX !== 0 || m.lookY !== 0)
      ? [
          { eye: map.eyeRight, iris: map.iris.right },
          { eye: map.eyeLeft, iris: map.iris.left },
        ]
      : [];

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
  const jawHalf = map.chin ? (map.chin[map.chin.length - 1][0] - map.chin[0][0]) / 2 : head.rx;
  const cheeksIn = map.depth ? CHEEKS_IN * (m.drop / 0.62) : 0;
  const cheekFrom = my - half;
  const chinDrop = map.depth ? CHIN_DROP : CHIN_DROP_OVER_NECK;
  // Past these, neither the lips nor the jaw move anything.
  const chin = map.chin?.map(toMouth);
  const chinFrom = chin ? chin[0][0] : 0;
  const chinTo = chin ? chin[chin.length - 1][0] : 0;
  // Read for every pixel of the lower face, so worked out once along the line.
  const chinAt = chin ? Float64Array.from({ length: CHIN_STEPS + 1 }, (_, k) => lineAt(chin, mix(chinFrom, chinTo, k / CHIN_STEPS))) : null;
  const cheek = (chinTo - chinFrom) * 0.35;
  const sideEnd = chin ? Math.max(-chinFrom, chinTo, 1.4) : drawn ? 1.4 : 2.4;
  const topEnd = drawn ? Math.min(...upperLine.map((p) => p[1])) - 0.8 : -1;
  const bottomEnd = chin ? Math.max(...chin.map((p) => p[1])) + 1 : drawn ? Math.max(...lowerLine.map((p) => p[1])) + 1.8 : 2.8;
  // Narrowing the mouth must not bend a drawing's outline or its eyes: less of it, and it reaches less far.
  const widthScale = drawn ? 1 + (m.widthScale - 1) * 0.6 : m.widthScale;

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
    if (x0 >= 0 && y0 >= 0 && x0 + 1 < width && y0 + 1 < height) {
      const i = (y0 * width + x0) * 4;
      const below = i + width * 4;
      const alphas = data[i + 3] + data[i + 7] + data[below + 3] + data[below + 7];
      if (alphas === 0) {
        rgba[0] = rgba[1] = rgba[2] = rgba[3] = 0;
        return;
      }
      if (alphas === 1020) {
        // Solid all around, which is nearly every pixel: no weighing by alpha.
        const w0 = (1 - fx) * (1 - fy);
        const w1 = fx * (1 - fy);
        const w2 = (1 - fx) * fy;
        const w3 = fx * fy;
        rgba[0] = data[i] * w0 + data[i + 4] * w1 + data[below] * w2 + data[below + 4] * w3;
        rgba[1] = data[i + 1] * w0 + data[i + 5] * w1 + data[below + 1] * w2 + data[below + 5] * w3;
        rgba[2] = data[i + 2] * w0 + data[i + 6] * w1 + data[below + 2] * w2 + data[below + 6] * w3;
        rgba[3] = 255;
        return;
      }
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

  const bodyAt = map.body && Float64Array.from({ length: box.w }, (_, i) => lineAt(map.body!, box.x + i));
  const neck = [0, 0, 0, 0];
  const lidColor = [0, 0, 0];
  const lidsFrom = Math.min(map.eyeRight.skinFromY, map.eyeLeft.skinFromY);
  const lidsTo = Math.max(...[...map.eyeRight.lower, ...map.eyeLeft.lower].map((p) => p[1])) + 1;
  const eyes = [
    { eye: map.eyeRight, shut: m.blinkRight },
    { eye: map.eyeLeft, shut: m.blinkLeft },
  ].filter((e) => e.shut > 0);

  let o = 0;
  for (let j = 0; j < box.h; j++) {
    for (let i = 0; i < box.w; i++, o += 4) {
      const dx = box.x + i;
      const dy = box.y + j;
      let x = dx;
      let y = dy;
      if (!still) {
        const ax = (dx - head.cx) / head.rx;
        const ay = (dy - head.cy) / head.ry;
        const far = ax * ax + ay * ay;
        let w = far <= 1 ? 1 : 1 - smooth(1, 1 + HEAD_FADE, Math.sqrt(far));
        if (w > 0 && bodyAt) w *= smooth(0, NECK_FADE, bodyAt[i] - dy);
        if (w > 0) {
          const qx = dx - head.pivotX - shiftX;
          const qy = dy - head.pivotY - shiftY;
          x = dx + w * (cos * qx + sin * qy + head.pivotX - dx);
          y = dy + w * (-sin * qx + cos * qy + head.pivotY - dy);
        }
      }

      if (turnX !== 0 || turnY !== 0) {
        // The whole head goes with the turn, so the face keeps its size; its middle goes further.
        const ax = (x - head.cx) / head.rx;
        const ay = (y - head.cy) / head.ry;
        const far = ax * ax + ay * ay;
        let w = far <= 1 ? 1 : 1 - smooth(1, 1 + HEAD_FADE, Math.sqrt(far));
        if (w > 0 && bodyAt) w *= smooth(0, NECK_FADE, bodyAt[i] - dy);
        if (w > 0) {
          w *= WHOLE_HEAD + (1 - WHOLE_HEAD) * (far < 1 ? Math.sqrt(1 - far) : 0);
          x -= turnX * w;
          y -= turnY * w;
        }
      }
      // Squash and stretch: as the jaw drops and the face gets longer, the cheeks come in a little.
      if (cheeksIn > 0 && y > cheekFrom) {
        const side = Math.abs(x - head.cx) / jawHalf;
        if (side < 1.15) x = head.cx + (x - head.cx) * (1 + cheeksIn * smooth(cheekFrom, cheekFrom + half, y) * (1 - smooth(0.85, 1.15, side)));
      }
      // Brows: each slides up or down with the skin around it, and the skin down to the eye stretches.
      for (const brow of brows) {
        const [x0, x1] = brow.inner < brow.outer ? [brow.inner, brow.outer] : [brow.outer, brow.inner];
        const pad = map.brows!.band * 2;
        if (x <= x0 - pad || x >= x1 + pad) continue;
        const at = lineAt(brow.line, x);
        const d = y - at;
        const band = map.brows!.band;
        const toEye = Math.max(band + 2, lineAt(brow.eye.upper, x) - at - 2);
        const w = (d > 0 ? 1 - smooth(band, toEye, d) : 1 - smooth(band, band * 4, -d)) * smooth(x0 - pad, x0, x) * (1 - smooth(x1, x1 + pad, x));
        if (w <= 0) continue;
        const along = clamp((x - brow.inner) / (brow.outer - brow.inner), 0, 1);
        y += mix(brow.move[0], brow.move[1], along) * browPx * w;
        break;
      }
      // A glance: the iris slides inside the eye's opening, and the lids' edges stay.
      for (const { eye, iris } of glances) {
        if (x <= eye.upper[0][0] || x >= eye.upper[eye.upper.length - 1][0]) continue;
        const top = lineAt(eye.upper, x);
        const bottom = lineAt(eye.lower, x);
        if (y <= top || y >= bottom) continue;
        const gx = m.lookX * iris.r * LOOK_REACH;
        const gy = m.lookY * iris.r * LOOK_REACH * 0.5;
        const w = (1 - smooth(iris.r * 1.05, iris.r * 2.4, Math.hypot(x - iris.cx - gx, y - iris.cy - gy))) * smooth(0, 3, y - top) * smooth(0, 2, bottom - y);
        x -= gx * w;
        y -= gy * w;
        break;
      }

      // Eyelids: skin from above the eye covers it down to the lid's edge, and the lashes keep
      // their size. Taken from a few pixels side by side, so a thin strip does not leave streaks.
      let lid = 0;
      if (eyes.length && y > lidsFrom && y < lidsTo) {
        for (const { eye, shut } of eyes) {
          if (x <= eye.upper[0][0] || x >= eye.upper[eye.upper.length - 1][0] || y <= eye.skinFromY) continue;
          const top = lineAt(eye.upper, x);
          const bottom = lineAt(eye.lower, x);
          const edge = mix(top, bottom - (drawn ? 0 : (bottom - top) * 0.04), shut);
          if (drawn?.lid) {
            lid = clamp(edge - y + 0.5, 0, 1) * clamp(y - top + 0.5, 0, 1);
            if (lid <= 0) continue;
            const line = drawn.lash ? smooth(edge - lashPx - 1, edge - lashPx + 1, y) * Math.min(1, shut * 4) : 0;
            for (let c = 0; c < 3; c++) lidColor[c] = mix(drawn.lid[c], drawn.lash?.[c] ?? 0, line);
            break;
          }
          lid = clamp(edge - y + 0.5, 0, 1);
          if (map.photo) {
            const x0 = eye.upper[0][0];
            const x1 = eye.upper[eye.upper.length - 1][0];
            const corner = Math.min(6, (x1 - x0) * 0.15);
            lid *= smooth(top - 3, top + 0.5, y) * smooth(x0, x0 + corner, x) * (1 - smooth(x1 - corner, x1, x));
          }
          if (lid <= 0) continue;
          const lashFrom = edge - lashPx;
          const lash = smooth(lashFrom - 1, lashFrom + 1, y);
          const skin = Math.max(0.5, (top - lashPx - eye.skinFromY) * mix(1, 0.45, shut));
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
      if (Math.abs(u) > sideEnd || v < topEnd || v > bottomEnd) {
        sample(x, y);
        out[o] = rgba[0];
        out[o + 1] = rgba[1];
        out[o + 2] = rgba[2];
        out[o + 3] = rgba[3];
        continue;
      }
      const near =
        (1 - smooth(0.9, drawn ? 1.35 : 2, Math.abs(u))) *
        (1 - (drawn ? smooth(0.1, 0.45, -v) : smooth(0.25, 0.95, -v))) *
        (1 - smooth(0.4, 1.3, v));
      u /= 1 + (widthScale - 1) * near;
      v += m.cornerLift * Math.min(1, u * u) * near;

      const inside = Math.abs(u) < 1;
      const lips = inside ? Math.pow(1 - u * u, 0.6) : 0;
      const top0 = lineAt(upperLine, u);
      const low0 = lineAt(lowerLine, u);
      const meet = mix(top0, low0, 0.45);
      const top1 = mix(top0, meet, m.close) - m.raise * lips;
      // For ف the lower lip rises to just under the upper teeth, which show as a thin line above it.
      const low1 = mix(mix(low0, meet, m.close) + m.drop * lips, top1 + BITE_TEETH * lips, m.bite);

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
        const side = chin
          ? smooth(chinFrom, chinFrom + cheek, u) * (1 - smooth(chinTo - cheek, chinTo, u))
          : drawn
            ? 0
            : 1 - smooth(0.9, 2.3, Math.abs(u));
        const move = mix(low1 - low0, m.drop * (chin ? chinDrop : CHIN_DROP) * side, smooth(0.15, 1.1, lipV - low1));
        from = lipV - (chin ? move : move * (1 - smooth(1.5, 2.7, lipV)));
        from = Math.max(from, low0 + clear);
      }
      // Under the jaw's own edge is the neck, where it always was.
      const face = chinAt && u > chinFrom && u < chinTo ? clamp((chinAt[Math.round(((u - chinFrom) / (chinTo - chinFrom)) * CHIN_STEPS)] - from) / px + 0.5, 0, 1) : 1;
      if (face < 1) {
        sample(x, y);
        neck[0] = rgba[0];
        neck[1] = rgba[1];
        neck[2] = rgba[2];
        neck[3] = rgba[3];
      }
      sample(mx + (u * ex - from * ey) * half, my + (u * ey + from * ex) * half);
      if (face < 1) {
        const a = mix(neck[3], rgba[3], face);
        for (let c = 0; c < 3; c++) rgba[c] = a ? (neck[c] * neck[3] * (1 - face) + rgba[c] * rgba[3] * face) / a : 0;
        rgba[3] = a;
      }
      let r = rgba[0];
      let g = rgba[1];
      let bl = rgba[2];
      const alpha = rgba[3];

      if (inMouth > 0) {
        const depth = v - top1;
        const rest = low0 - top0;
        // In ف only the upper teeth show, down to the lower lip.
        const teethEnd = mix(Math.min(0.2 * lips, gap * 0.5), gap, m.bite) * (1 - 0.55 * m.tongueOut);
        // The tongue lies low in an open mouth. For ل ن ت د its tip rises behind the upper teeth, and for ث ذ it
        // comes between the teeth: a rounded shape up from the lower lip.
        const lifted = Math.max(m.tongue, m.tongueOut);
        const tipAt = gap * (1 - 0.82 * lifted) + gap * 0.5 * Math.min(1, (u * u) / 0.42);
        const tip = lifted > 0 ? Math.min(1, lifted * 2.5) * smooth(tipAt - px, tipAt + px, depth) : 0;
        const tongue = Math.max(0.75 * smooth(gap * 0.5, gap, depth) * smooth(0.2, 0.45, gap) * lips, tip * (0.82 + 0.18 * smooth(tipAt, tipAt + 0.08, depth)));
        // Darker toward the corners and right under the lip.
        const light = (0.55 + 0.45 * lips) * (0.72 + 0.28 * smooth(0, 0.08, depth));
        const teeth = 1 - smooth(teethEnd - px, teethEnd + px, depth);
        let cr = mix(mix(cavity[0], tongueColor[0], tongue), teethColor[0] * light, teeth);
        let cg = mix(mix(cavity[1], tongueColor[1], tongue), teethColor[1] * light, teeth);
        let cb = mix(mix(cavity[2], tongueColor[2], tongue), teethColor[2] * light, teeth);
        if (rest > 2 * px) {
          // The picture already shows teeth: they stay with the upper jaw.
          const own = 1 - smooth(rest * 0.8 - px, rest * 0.8 + px, depth);
          if (own > 0) {
            const at = top0 + Math.max(0, depth);
            sample(mx + (u * ex - at * ey) * half, my + (u * ey + at * ex) * half);
            const under = depth > rest * 0.5 ? cavity : teethColor;
            cr = mix(under === cavity ? mix(cavity[0], tongueColor[0], tongue) : cr, rgba[0], own);
            cg = mix(under === cavity ? mix(cavity[1], tongueColor[1], tongue) : cg, rgba[1], own);
            cb = mix(under === cavity ? mix(cavity[2], tongueColor[2], tongue) : cb, rgba[2], own);
          } else {
            cr = mix(cavity[0], tongueColor[0], tongue);
            cg = mix(cavity[1], tongueColor[1], tongue);
            cb = mix(cavity[2], tongueColor[2], tongue);
          }
        }
        if (map.photo) {
          // A photo's mouth corners are in shadow: no teeth there.
          const corner = 1 - smooth(0.2, 0.45, lips);
          cr = mix(cr, cavity[0], corner);
          cg = mix(cg, cavity[1], corner);
          cb = mix(cb, cavity[2], corner);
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

/** The angle of a moving part at a time of the script, in radians. */
export function partAngle(part: Pick<MovingPart, "swingDeg" | "leanDeg" | "periodMs">, timeMs: number): number {
  const a = (timeMs / part.periodMs) * 2 * Math.PI;
  // Two waves that do not repeat together, so it does not look like a pendulum.
  return ((part.swingDeg * (0.7 * Math.sin(a) + 0.3 * Math.sin(a * 2.3)) + (part.leanDeg ?? 0)) * Math.PI) / 180;
}

/** Where a point of the turning part goes, and how much it turns there. */
function headMove(map: PictureFaceMap, m: FaceMotion, [x, y]: Point): { dx: number; dy: number; roll: number } {
  const { head } = map;
  const far = Math.hypot((x - head.cx) / head.rx, (y - head.cy) / head.ry);
  const w = 1 - smooth(1, 1 + HEAD_FADE, far);
  const turn = (map.depth ?? 0) * w * (WHOLE_HEAD + (1 - WHOLE_HEAD) * (far < 1 ? Math.sqrt(1 - far * far) : 0));
  const roll = rollOf(map, m);
  const [px, py] = [x - head.pivotX, y - head.pivotY];
  const [cos, sin] = [Math.cos(roll), Math.sin(roll)];
  return {
    dx: w * (cos * px - sin * py - px + m.shiftX * head.rx) + turn * m.turn * head.rx,
    dy: w * (sin * px + cos * py - py + m.shiftY * head.rx) + turn * m.nod * head.rx,
    roll: w * roll,
  };
}

/** An eyelash with its lid `shut` from 0 to 1: one side of its root, a curve's control point, the tip, the way back. */
export function lashShape(map: PictureFaceMap, lash: Lash, shut: number): [Point, Point, Point, Point, Point] {
  const eye = map[lash.eye];
  const { x, width } = lash;
  const y = mix(lineAt(eye.upper, x), lineAt(eye.lower, x), shut);
  const up = lash.up * mix(1, -0.75, shut);
  const [tx, ty] = [x + lash.across, y - up];
  const [cx, cy] = [x + lash.across * 0.35 + lash.bend, y - up * 0.45];
  return [[x - width / 2, y], [cx - width / 3, cy], [tx, ty], [cx + width / 3, cy], [x + width / 2, y]];
}

interface LoadedPart extends MovingPart {
  image: CanvasImageSource;
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

/**
 * The player of an avatar's picture. A look with an arm of its own loads the body and the arm
 * apart; if they cannot be read, the whole picture is used and the arm stays part of it.
 */
export async function loadPictureFace(whole: CanvasImageSource, avatar: Pick<AvatarProfile, "imageUrl" | "design">, map: PictureFaceMap): Promise<PictureFacePlayer> {
  const { imageUrl, design } = avatar;
  if (map.moving && (imageUrl || design)) {
    const drawn = design && designUrls(design);
    const file = (part: string) => (drawn ? (part === "body" ? drawn.body : drawn.parts[part]) : imageUrl!.replace(/\.webp$/, `-${part}.webp`));
    try {
      const [body, ...images] = await Promise.all(["body", ...map.moving.map((p) => p.part)].map((p) => loadImage(file(p))));
      return new PictureFacePlayer(body, map, map.moving.map((p, i) => ({ ...p, image: images[i] })));
    } catch {
      /* the whole picture below */
    }
  }
  return new PictureFacePlayer(whole, map);
}

/** Keeps a kit picture's pixels and draws it with the face of a script frame. */
export class PictureFacePlayer {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly pixels: ImageData;
  private readonly patch: ImageData;
  private readonly box: Box;

  constructor(
    image: CanvasImageSource,
    readonly map: PictureFaceMap,
    private readonly parts: readonly LoadedPart[] = []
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

  /** The whole picture at a frame and time of the script. The same canvas every time: draw it before the next call. */
  render(frame: Frame, timeMs = 0): HTMLCanvasElement {
    const motion = faceMotion(frame);
    warpFace(this.pixels, this.map, motion, this.patch.data);
    if (this.parts.length) this.ctx.putImageData(this.pixels, 0, 0); // clears the arms of the last frame
    this.ctx.putImageData(this.patch, this.box.x, this.box.y);
    if (this.map.lashes) this.drawLashes(motion);
    for (const part of this.parts) this.drawPart(part, motion, timeMs);
    return this.canvas;
  }

  private drawLashes(motion: FaceMotion) {
    const { ctx, map } = this;
    ctx.fillStyle = map.lashes!.color;
    for (const lash of map.lashes!.strokes) {
      const [a, c, tip, d, b] = lashShape(map, lash, lash.eye === "eyeRight" ? motion.blinkRight : motion.blinkLeft).map((p): Point => {
        const { dx, dy } = headMove(map, motion, p);
        return [p[0] + dx, p[1] + dy];
      });
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.quadraticCurveTo(...c, ...tip);
      ctx.quadraticCurveTo(...d, ...b);
      ctx.fill();
    }
  }

  private drawPart(part: LoadedPart, motion: FaceMotion, timeMs: number) {
    const { ctx, map } = this;
    const [x, y] = part.pivot;
    const on = part.onHead ? headMove(map, motion, part.pivot) : { dx: 0, dy: 0, roll: 0 };
    ctx.save();
    ctx.globalCompositeOperation = part.over ? "source-over" : "destination-over";
    ctx.translate(x + on.dx, y + on.dy);
    ctx.rotate(on.roll + partAngle(part, timeMs));
    ctx.drawImage(part.image, -x, -y, map.width, map.height);
    ctx.restore();
  }
}
