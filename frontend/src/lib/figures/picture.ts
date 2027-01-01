/**
 * A simple figure as an avatar of the library: its still picture, its arms as parts that sway by
 * themselves, and where its face marks are, so the studio's picture player makes it speak, blink
 * and turn its head like every other avatar. The shapes are the ones the stories draw (build.ts).
 */
import type { DesignPicture } from "@/lib/avatars/designer/draw";
import type { AvatarDesign, DesignFocus } from "@/lib/avatars/designer/settings";
import { toRgb } from "@/lib/avatars/designer/shapes";
import type { MovingPart, PictureFaceMap } from "@/lib/avatars/pictureFace";
import type { FigurePart, Shape } from "./build";
import { figureFrame, placeFigure, shapesSvg } from "./draw";
import { figureLookOf } from "./look";
import type { Pt } from "./poses";

export const WIDTH = 900;
export const HEIGHT = 930;
const MARGIN = 14;
/** Poses whose hands rest on something: their arms hardly sway. */
const RESTING = ["hold-head", "hands-on-chest", "sit", "at-desk", "think", "push"];

export function figurePicture(design: AvatarDesign): DesignPicture {
  const look = figureLookOf(design);
  const frame = figureFrame(0, { look, pose: look.pose, feeling: look.feeling, still: true });
  const at = placeFigure(look, frame.shapes, { x: MARGIN, y: MARGIN, w: WIDTH - MARGIN * 2, h: HEIGHT - MARGIN - 2 }, look.mirrored);
  const px = ([x, y]: Pt): [number, number] => [Math.round((at.x + (at.mirrored ? -x : x) * at.scale) * 10) / 10, Math.round((at.y + y * at.scale) * 10) / 10];
  const svg = (shapes: readonly Shape[]) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}"><defs></defs>${shapesSvg(shapes, at)}</svg>`;
  const of = (part?: FigurePart) => frame.shapes.filter((s) => s.part === part);
  const p = frame.points;
  const dark = look.style === "silhouette";

  const [cx, cy] = px(p.head);
  const r = p.headR * at.scale;
  const lw = Math.max(3, r * 0.085 * look.marks);
  const lids = (c: Pt, half: number, tall: number) => {
    const [x, y] = px(c);
    const [w, h] = [half * at.scale + 3, tall * at.scale + lw * 0.5 + 1];
    const edge = (dir: number): [number, number][] => [-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map((k) => [x + k * w, y + dir * h * (1 - k * k)]);
    return { upper: edge(-1), lower: edge(1), skinFromY: y - h - 7 };
  };
  const eyes = p.eyes.map((e) => lids(e.c, e.half, e.tall)).sort((a, b) => a.upper[0][0] - b.upper[0][0]);
  const byX = (pts: readonly Pt[]) => pts.map(px).sort((a, b) => a[0] - b[0]);
  const mouth = byX(p.mouth);
  const shade = toRgb(look.shade);
  const shoulders = Math.max(px(p.shoulderL)[1], px(p.shoulderR)[1]);
  const arm = (part: FigurePart, joint: Pt, periodMs: number): MovingPart => ({ part, over: true, pivot: px(joint), swingDeg: RESTING.includes(look.pose) ? 0.5 : 2, periodMs });
  const map: PictureFaceMap = {
    width: WIDTH,
    height: HEIGHT,
    mouthUpper: mouth,
    mouthLower: mouth,
    eyeRight: eyes[0],
    eyeLeft: eyes[1],
    head: { cx, cy, rx: r * 1.3, ry: r * 1.35, pivotX: px(p.neck)[0], pivotY: px(p.neck)[1] },
    body: [[0, shoulders - 2], [WIDTH, shoulders - 2]],
    chin: byX(p.chin),
    moving: [arm("arm-left", p.shoulderL, 2700), arm("arm-right", p.shoulderR, 3100)],
    planted: true,
    drawn: dark
      ? { lid: shade, lash: shade, lashPx: 1, teeth: shade, cavity: shade, tongue: shade }
      : { lid: toRgb(look.headColor), lash: toRgb(look.line), lashPx: Math.round(lw), teeth: [250, 248, 240], cavity: [74, 31, 28], tongue: [201, 92, 82] },
  };
  const close = `${Math.round(cx - r * 1.7)} ${Math.round(cy - r * 1.75)} ${Math.round(r * 3.4)} ${Math.round(r * 3.4)}`;
  const views = Object.fromEntries((["face", "eyes", "nose", "mouth", "head"] as DesignFocus[]).map((f) => [f, close])) as Record<DesignFocus, string>;
  views.figure = `0 0 ${WIDTH} ${HEIGHT}`;
  return { whole: svg(frame.shapes), body: svg(of(undefined)), parts: { "arm-left": svg(of("arm-left")), "arm-right": svg(of("arm-right")) }, map, views };
}
