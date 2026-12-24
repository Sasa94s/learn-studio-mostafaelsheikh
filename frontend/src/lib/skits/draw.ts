/** Puts an acted scene in the frame: its place, its people, the split screen, the card and the names. */
import type { FigurePose, HandPlace, ManifestSkit, SkitState } from "@/types/skit";
import type { BlueprintPreset } from "@/types/blueprint";
import type { Seen } from "@/lib/avatars/handsInFrame";
import { roundRect, seenOf, type Box } from "@/lib/export/painters";
import { clamp, lerp } from "@/lib/cinema/interpolate";
import { isRtl, scratch, withAlpha, wrapText, type Ctx, type Tokens } from "@/lib/cinema/canvas";
import { ease } from "@/lib/motion/easing";
import { bodyOf } from "./acting";
import { drawFigure } from "./figure";
import { lookColor } from "./looks";
import { drawPlace } from "./places";
import { faceUp, stagePlaces } from "./stagePlan";

type Theme = "light" | "dark";
/** Draws the presenter in a box, for the part they play. They are seen in `region` of the frame. */
export type DrawPresenter = (ctx: Ctx, box: Box, region: Box) => void;

interface Spot {
  /** The feet, and px per hundredth of an adult's height. */
  x: number;
  y: number;
  unit: number;
  /** The part of the frame this person is seen in. */
  region: Box;
  headY: number;
}

/** Where each person is in the frame, in px before the camera. */
export function spotsOf(skit: ManifestSkit, s: SkitState, W: number, H: number): Spot[] {
  const bodies = skit.cast.map(bodyOf);
  if (skit.layout !== "split")
    return stagePlaces(bodies, W / H).map((p) => ({ x: (p.x / 100) * W, y: (p.feetY / 100) * H, unit: (p.height * H) / 100, headY: (p.headY / 100) * H, region: { x: 0, y: 0, w: W, h: H } }));
  // Each has half the frame, side by side or, in a tall frame, one over the other. With the card up,
  // the one who says it gets the whole frame.
  const rows = W / H < 0.9;
  const speaks = s.card ? skit.cast.findIndex((m) => m.id === s.card!.who) : -1;
  const show = s.card ? ease("ease-in-out", s.card.show) : 0;
  const first = lerp(0.5, speaks === 0 ? 1 : 0, speaks < 0 ? 0 : show);
  return bodies.map((b, i) => {
    const share = i ? 1 - first : first;
    const at = i ? first : 0;
    const region: Box = rows ? { x: 0, y: at * H, w: W, h: share * H } : { x: at * W, y: 0, w: share * W, h: H };
    const own = i === speaks ? show : 0;
    const unit = (rows ? lerp(0.62, 0.72, own) * H : Math.min(0.92 * H, W * 0.62)) / 100;
    const x = rows ? W / 2 : region.x + region.w / 2 + own * (i ? 0.23 : -0.23) * W;
    const head = faceUp(b.size, b.head) * unit;
    const headY = rows ? region.y + lerp(0.5 * region.h, 0.56 * H, own) - unit * 4 : H * 0.98 - Math.min(H * 0.64, head);
    return { x, y: headY + head, unit, headY, region };
  });
}

/** From the middle of a drawn hand to its fingertips, with some air, in hundredths of an adult's height. */
const HAND = 7;
/** A frame's side this close to the middle of a person is moving past them, and their arm goes out with them. */
const PASSING = [12, 20] as const;
/** A shot that starts this far up a person shows their face only, so the arms hang out of it. */
const FACE_SHOT = [0.68, 0.76] as const;

const over = (d: number) => (d + Math.sqrt(d * d + 1)) / 2;
const rise = ([a, b]: readonly [number, number], v: number) => ease("ease-in-out", clamp((v - a) / (b - a), 0, 1));

/** Keeps a drawn person's hands whole inside what is seen of them: the arms bend, the person and the shot stay as they are. */
export function handsIn(pose: FigurePose, seen: Seen, tall: number): FigurePose {
  const floor = -seen.bottom;
  const strength = 1 - rise(FACE_SHOT, floor / tall);
  if (strength <= 0) return pose;
  const [left, right] = [rise(PASSING, -seen.left), rise(PASSING, seen.right)];
  const keep = (h: HandPlace): HandPlace => ({
    ...h,
    x: h.x + (over(seen.left + HAND - h.x) * left - over(h.x + HAND - seen.right) * right) * strength,
    y: h.y + (over(floor + HAND - h.y) - over(h.y + HAND + seen.top)) * strength,
  });
  return { ...pose, left: keep(pose.left), right: keep(pose.right) };
}

/** The place and the people, under the camera. */
export function drawSkit(ctx: Ctx, skit: ManifestSkit, s: SkitState, theme: Theme, tok: Tokens, presenter: DrawPresenter | null, part: "place" | "people"): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const spots = spotsOf(skit, s, W, H);
  const split = skit.layout === "split";
  const people = (only?: number) =>
    skit.cast.forEach((m, i) => {
      const { opacity, pose } = s.members[i];
      if (opacity <= 0.01 || (only !== undefined && only !== i)) return;
      const at = spots[i];
      const c = opacity < 1 ? scratch("skit-person", W, H) : ctx;
      if (c !== ctx) c.setTransform(ctx.getTransform());
      if (m.look) {
        const body = bodyOf(m);
        const seen = seenOf(c, { x: at.x, y: at.y, w: at.unit, h: at.unit }, at.region);
        c.save();
        c.translate(at.x, at.y);
        drawFigure(c, split ? { ...m.look, prop: "phone" } : m.look, body, handsIn(pose, seen, faceUp(body.size, body.head)), at.unit);
        c.restore();
      } else presenter?.(c, { x: at.x - at.unit * 34, y: at.y - at.unit * 99, w: at.unit * 68, h: at.unit * 101 }, at.region);
      if (c === ctx) return;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha *= opacity;
      ctx.drawImage(c.canvas, 0, 0);
      ctx.restore();
    });
  if (!split) {
    if (part === "place") stillPlace(ctx, skit.place, theme);
    else people();
    return;
  }
  if (part === "place") return;
  const rows = W / H < 0.9;
  spots.forEach(({ region }, i) => {
    if (region.w < 1 || region.h < 1) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(region.x, region.y, region.w, region.h);
    ctx.clip();
    ctx.save();
    // The middle of the place is in the middle of its half.
    ctx.translate(rows ? 0 : region.x + region.w / 2 - W / 2, rows ? region.y + region.h * 0.5 - H * 0.5 : 0);
    stillPlace(ctx, i ? skit.place2 : skit.place, theme);
    ctx.restore();
    people(i);
    ctx.restore();
  });
  const edge = rows ? spots[1].region.y : spots[1].region.x;
  const thick = Math.max(3, H * 0.008);
  ctx.fillStyle = tok.accent;
  if (edge > 1 && edge < (rows ? H : W) - 1) ctx.fillRect(rows ? 0 : edge - thick / 2, rows ? edge - thick / 2 : 0, rows ? W : thick, rows ? thick : H);
}

const pictures = new Map<string, CanvasImageSource & { width: number; height: number }>();
/** A place never moves, so it is drawn once for each size and kept. */
function stillPlace(ctx: Ctx, place: ManifestSkit["place"], theme: Theme) {
  if (place === "studio") return;
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  // A little sharper than the frame, for close shots.
  const k = Math.min(1.5, 2400 / Math.max(W, H));
  const key = `${place}|${theme}|${W}x${H}`;
  let pic = pictures.get(key);
  if (!pic) {
    const w = Math.round(W * k);
    const h = Math.round(H * k);
    const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
    drawPlace(canvas.getContext("2d") as Ctx, place, w, h, theme);
    pic = canvas as CanvasImageSource & { width: number; height: number };
    // Two places, in the two sizes the stage changes between.
    if (pictures.size >= 4) pictures.delete(pictures.keys().next().value!);
    pictures.set(key, pic);
  }
  ctx.drawImage(pic, 0, 0, W, H);
}

/** Faces in the frame, through the camera, for subtitles to stay clear of. */
export function skitFaces(skit: ManifestSkit, s: SkitState, camera: { x: number; y: number; zoom: number }, W: number, H: number): Box[] {
  return spotsOf(skit, s, W, H).flatMap((p, i) => {
    if (s.members[i].opacity < 0.5) return [];
    const b = bodyOf(skit.cast[i]);
    const rx = 11 * b.head * b.size * p.unit;
    const ry = 13 * b.head * b.size * p.unit;
    const x = W / 2 + (p.x - rx - (camera.x / 100) * W) * camera.zoom;
    const y = H / 2 + (p.headY - ry - (camera.y / 100) * H) * camera.zoom;
    const box = { x, y, w: rx * 2 * camera.zoom, h: ry * 2 * camera.zoom };
    return box.x < W && box.x + box.w > 0 && box.y < H && box.y + box.h > 0 ? [box] : [];
  });
}

function fontOf(preset: BlueprintPreset, weight: number, px: number) {
  const d = preset.dialogueTheme;
  return `${weight} ${px.toFixed(2)}px "${d.arabicFont}", "${d.latinFont}", system-ui, sans-serif`;
}

/** The information, on the side the speaker is not on; over their head in a tall frame. */
export function drawCard(ctx: Ctx, preset: BlueprintPreset, skit: ManifestSkit, s: SkitState, tok: Tokens): void {
  if (!s.card || s.card.show <= 0.01) return;
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const tall = W / H < 1.2;
  const who = skit.cast.findIndex((m) => m.id === s.card!.who);
  const left = skit.layout === "split" ? who === 1 : stagePlaces(skit.cast.map(bodyOf), W / H)[who].x > 50;
  const base = Math.min(W, H * 1.2);
  const w = tall ? W * 0.84 : W * 0.4;
  let px = base * (tall ? 0.056 : 0.043);
  const pad = () => px * 0.95;
  let lines: string[] = [];
  for (;; px *= 0.93) {
    ctx.font = fontOf(preset, 700, px);
    lines = wrapText(ctx, s.card.text, w - pad() * 2);
    if (lines.length * px * 1.5 < H * (tall ? 0.17 : 0.4) || px < base * 0.018) break;
  }
  const head = px * 0.62;
  const h = pad() * 1.7 + head * 1.9 + lines.length * px * 1.5;
  const p = ease("brand", s.card.show);
  const x = tall ? (W - w) / 2 : left ? W * 0.06 : W * 0.94 - w;
  const y = (tall ? H * 0.11 : H * 0.42 - h / 2) + (1 - p) * H * 0.04;
  const rtl = isRtl(s.card.text);
  ctx.save();
  ctx.globalAlpha *= clamp(p, 0, 1);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.3)";
  ctx.shadowBlur = px * 0.9;
  ctx.shadowOffsetY = px * 0.25;
  ctx.fillStyle = tok.surface;
  roundRect(ctx, { x, y, w, h }, px * 0.5);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = tok.accent;
  roundRect(ctx, { x: rtl ? x + w - px * 0.24 : x, y: y + px * 0.5, w: px * 0.24, h: h - px }, px * 0.12);
  ctx.fill();
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textAlign = rtl ? "right" : "left";
  ctx.textBaseline = "middle";
  const tx = rtl ? x + w - pad() : x + pad();
  ctx.font = fontOf(preset, 700, head);
  ctx.fillStyle = tok.accent;
  ctx.fillText(rtl ? "المعلومة" : "The point", tx, y + pad() + head * 0.4);
  ctx.font = fontOf(preset, 700, px);
  ctx.fillStyle = tok.ink;
  lines.forEach((l, i) => ctx.fillText(l, tx, y + pad() + head * 1.9 + px * 1.5 * (i + 0.45)));
  ctx.restore();
}

/** The speaker's name on the corner of their caption, in the color they wear. */
export function drawName(ctx: Ctx, preset: BlueprintPreset, skit: ManifestSkit, who: string, caption: Box, fontPx: number, opacity: number, tok: Tokens): void {
  const m = skit.cast.find((x) => x.id === who);
  if (!m || !skit.names) return;
  const px = fontPx * 0.7;
  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.font = fontOf(preset, 700, px);
  const w = ctx.measureText(m.name).width + px * 1.3;
  const h = px * 1.7;
  const rtl = isRtl(m.name);
  const box: Box = { x: rtl ? caption.x + caption.w - w - px * 0.4 : caption.x + px * 0.4, y: caption.y - h * 0.78, w, h };
  const color = m.look ? lookColor(m.look.color) : tok.accent;
  const n = parseInt(color.slice(1), 16);
  const bright = ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255;
  ctx.fillStyle = color;
  roundRect(ctx, box, h * 0.32);
  ctx.fill();
  ctx.strokeStyle = withAlpha("#0e0f0c", 0.25);
  ctx.lineWidth = Math.max(1, px * 0.05);
  ctx.stroke();
  ctx.fillStyle = m.look ? (bright > 0.58 ? "#1b1c18" : "#fbfaf4") : tok["accent-ink" as keyof Tokens] ?? "#fbfaf4";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.fillText(m.name, box.x + w / 2, box.y + h * 0.54);
  ctx.restore();
}
