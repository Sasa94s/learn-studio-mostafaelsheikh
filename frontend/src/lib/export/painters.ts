/**
 * The pieces a stage frame is painted from: geometry, motion, the wall, each stage layer, and the
 * lockup with the badge. They follow the stage preview (StagePreview.tsx) in percent of the frame.
 * `drawStageFrame` (frame.ts) and the cinematic compositor (lib/cinema) put them together.
 *
 * Geometry and motion are pure functions and are tested; the painters only draw them.
 */
import type { Seen } from "@/lib/avatars/handsInFrame";
import type { Room } from "@/lib/avatars/rigFraming";
import type { BlueprintPreset, BuiltinLayerId, CaptionEdge, StageAnimationStyle, StageLayerId } from "@/types/blueprint";
import type { TextLayerId } from "@/types/typography";
import type { VoiceMotionSettings } from "@/types/voiceMotion";
import { BRAND_TOKENS, wrapCaption } from "@/lib/bundle/compile";
import { captionPlacement, presenterWidthPercent, resolveStageLayout } from "@/lib/stage/layout";
import { cleanTextStyle } from "@/lib/typography/style";
import type { ExportSource } from "./source";
import type { CinemaAssets } from "@/lib/cinema/prepare";
import type { SceneState } from "@/types/cinema";

/** The kit's drone SVGs are 420 x 300. */
const DRONE_SVG_RATIO = 300 / 420;
const ASPECT_RATIO: Record<string, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };
/** Width the preview's px values (hover amplitude, slide distance, 1rem) are measured at. */
const REFERENCE_WIDTH = 1280;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface StageFrameOptions {
  theme: "light" | "dark";
  /** Which presenter is on stage. The badge does not follow it: it comes from the source. */
  presenter: "primary" | "secondary";
  reducedMotion: boolean;
}

export interface FrameAsset {
  image: CanvasImageSource;
  width: number;
  height: number;
  /** Parts of it may be see-through, so nothing is painted behind it. */
  transparent?: boolean;
}

export interface StageAssets {
  presenter: FrameAsset | null;
  /** True when the presenter image is a kit cut-out (drawn whole from the head down). */
  presenterIsCutout: boolean;
  drone: FrameAsset | null;
  /** Studio background or the preset's own background image; missing draws the brand wall. */
  background?: FrameAsset | null;
  /** Plays the timeline's animation scripts on the presenter (lib/avatars/performer.ts). */
  performer?: PresenterPerformer | null;
  /** The presenter's Cartoon version, for their part in an acted scene (lib/avatars/loadPerformer.ts). Missing: the presenter on the stage plays it. */
  actor?: Pick<StageAssets, "presenter" | "presenterIsCutout" | "performer"> | null;
  /** How the avatar moves with the voice, for scenes that follow it (lib/voiceMotion). */
  voiceMotion?: VoiceMotionSettings;
  /** The timeline's own files (video, pictures, looks, loudness), made ready by lib/cinema/prepare.ts. */
  cinema?: CinemaAssets | null;
}

/** What the presenter does at a time: a rigged model's picture, or a pose for the flat picture and, for a kit Cartoon picture, the picture with its face moved. */
export interface PresenterPerformer {
  /** It draws a rigged model, not a picture. */
  model?: boolean;
  at(
    source: ExportSource,
    t: number,
    /** `seen`: what the frame shows of the box, for a model to keep its hands in. */
    box: { w: number; h: number; seen?: Seen },
    /** The scene's state at this time, when the timeline draws it. */
    scene?: SceneState
  ): { image: CanvasImageSource; width: number; height: number; room?: Room } | { pose: { rotateDeg: number; dx: number; dy: number; scale: number }; picture?: FrameAsset } | null;
}

/** The large text box's em, in percent of the stage width per percent of box width. */
export const BOX_EM_PER_WIDTH = 0.057;

export interface Motion {
  dx: number;
  dy: number;
  scale: number;
  alpha: number;
}

const STILL: Motion = { dx: 0, dy: 0, scale: 1, alpha: 1 };

function ease(x: number): number {
  return 0.5 - Math.cos(Math.PI * Math.min(1, Math.max(0, x))) / 2;
}

/**
 * A layer's motion at time t, matching the CSS keyframes in globals.css. Distances are in px
 * at the 1280 px reference width; `unit` scales them to the frame.
 */
export function layerMotion(
  layer: StageLayerId,
  style: StageAnimationStyle,
  t: number,
  opts: { reducedMotion: boolean; unit: number; hoverAmpPx?: number; hoverPeriodSec?: number }
): Motion {
  if (opts.reducedMotion || style === "none") return STILL;
  const wave = (period: number) => Math.sin((2 * Math.PI * t) / period - Math.PI / 2) * 0.5 + 0.5; // 0 at t=0, 1 at half period
  switch (style) {
    case "idle":
      if (layer === "drone") return { ...STILL, dy: -(opts.hoverAmpPx ?? 4) * opts.unit * wave(opts.hoverPeriodSec ?? 6) };
      if (layer === "presenter") return { ...STILL, scale: 1 + 0.008 * wave(6) };
      return STILL;
    case "float":
      return { ...STILL, dy: -4 * opts.unit * wave(5) };
    case "pulse": {
      const phase = (t % 2.4) / 2.4;
      const k = phase < 0.35 ? ease(phase / 0.35) : 1 - ease((phase - 0.35) / 0.65);
      return { ...STILL, scale: 1 + 0.03 * k };
    }
    // The box opens as the drone arrives; the export draws the opening as a fade.
    case "drone-presents":
    case "fade-in":
      return { ...STILL, alpha: Math.min(1, Math.max(0, t / 0.7)) };
    case "slide-in": {
      const k = 1 - Math.pow(1 - Math.min(1, Math.max(0, t / 0.6)), 3);
      return { ...STILL, alpha: k, dy: 12 * opts.unit * (1 - k) };
    }
    default:
      return STILL;
  }
}

export interface StageGeometry {
  width: number;
  height: number;
  /** px per preview px (frame width / 1280). */
  unit: number;
  presenter: Box;
  drone: Box;
  diagram: Box;
  /** The edge the subtitles sit on, their distance from it and centre along it (px), and max width. */
  captionEdge: CaptionEdge;
  captionInset: number;
  captionAlong: number;
  captionMaxWidth: number;
  captionFontPx: number;
  badgeFontPx: number;
  lockupFontPx: number;
  diagramFontPx: number;
  badgeSide: "left" | "right";
  layerOrder: StageLayerId[];
  hidden: StageLayerId[];
}

/** cqw-based size from the preview: max(px*0.8, px/5.6 cqw). */
function fsPx(px: number, width: number): number {
  return Math.max(px * 0.8 * (width / REFERENCE_WIDTH), ((px / 5.6) * width) / 100);
}

function textScale(preset: BlueprintPreset, layer: TextLayerId): number {
  return cleanTextStyle(layer, preset.typography?.[layer]).fontSizeScale ?? 1;
}

export function stageGeometry(
  preset: BlueprintPreset,
  size: { width: number; height: number },
  opts: Pick<StageFrameOptions, "presenter">,
  assets: Pick<StageAssets, "presenter" | "presenterIsCutout" | "drone">
): StageGeometry {
  const { width: W, height: H } = size;
  const p = preset.primaryChar;
  const s = preset.secondaryChar;
  const bg = preset.background;
  const d = preset.droneDesign;
  const dlg = preset.dialogueTheme;
  const layout = resolveStageLayout(preset);
  const frameRatio = ASPECT_RATIO[p.aspectRatio] ?? 16 / 9;
  const unit = W / REFERENCE_WIDTH;

  const isPrimary = opts.presenter === "primary";
  const centerX = isPrimary || s.syncCameraWithPrimary ? p.subjectCenterXPercent : 60;
  const presenterW = presenterWidthPercent(preset);
  const headTop = Math.max(bg.topChromeSafePercent + 2, p.eyeLineYPercent - 9 * (presenterW / 30));

  let presenter: Box;
  if (assets.presenterIsCutout) {
    const hPct = presenterW * 2.9;
    const top = headTop - 11 * (presenterW / 30);
    const wPct = hPct / frameRatio;
    presenter = { x: ((centerX - wPct / 2) / 100) * W, y: (top / 100) * H, w: (wPct / 100) * W, h: (hPct / 100) * H };
  } else {
    const w = (presenterW / 100) * W;
    const ratio = assets.presenter ? assets.presenter.height / assets.presenter.width : 1.25;
    const y = (headTop / 100) * H;
    presenter = { x: (centerX / 100) * W - w / 2, y, w, h: Math.max(H - y, w * ratio) };
  }

  const droneRatio = assets.drone ? assets.drone.height / assets.drone.width : DRONE_SVG_RATIO;
  const droneW = (d.scalePercentOfFrame / 100) * W;
  const droneH = droneW * droneRatio;
  const drone = { x: (d.anchorXPercent / 100) * W - droneW / 2, y: (d.anchorYPercent / 100) * H - droneH / 2, w: droneW, h: droneH };

  const diagramFontPx = fsPx(11, W) * textScale(preset, "diagram");
  const diagramW = (bg.diagramZoneWidthPercent / 100) * W;
  const pad = diagramW * 0.024 * 2;
  const boxEm = ((bg.diagramZoneWidthPercent * BOX_EM_PER_WIDTH) / 100) * W * textScale(preset, "diagram");
  const diagram = {
    x: (bg.diagramZoneXPercent / 100) * W,
    y: (layout.diagramTopPercent / 100) * H,
    w: diagramW,
    h: layout.components?.box ? boxEm * BOX_HEIGHT_EM : pad * 2 + diagramFontPx * 1.5 + diagramFontPx * 0.91 * 1.5 + diagramFontPx * 0.5,
  };

  const captionFontPx = Math.max(11 * unit, (dlg.captionFontSizePx * 0.11 * W) / 100) * textScale(preset, "captions");
  const cap = captionPlacement(preset);
  const vertical = cap.edge === "left" || cap.edge === "right";
  return {
    width: W,
    height: H,
    unit,
    presenter,
    drone,
    diagram,
    captionEdge: cap.edge,
    captionInset: (cap.inset / 100) * (vertical ? W : H),
    captionAlong: (cap.along / 100) * (vertical ? H : W),
    captionMaxWidth: (cap.width / 100) * W,
    captionFontPx,
    badgeFontPx: fsPx(12, W) * textScale(preset, "badge"),
    lockupFontPx: fsPx(12, W) * textScale(preset, "lockup"),
    diagramFontPx: layout.components?.box ? boxEm : diagramFontPx,
    badgeSide: dlg.badgePlacement === "top-right" ? "right" : "left",
    layerOrder: layout.layerOrder,
    hidden: layout.hiddenLayers,
  };
}

/** The text the badge pill shows on every frame. */
export function frameBadge(source: ExportSource): { text: string; ai: boolean } {
  return { text: source.badgeAr, ai: source.contentSource !== "human-supervised" };
}

export function fontFor(preset: BlueprintPreset, layer: TextLayerId, sizePx: number, fallback: string[], weight = 400): string {
  const st = cleanTextStyle(layer, preset.typography?.[layer]);
  const fams = [st.fontFamily, ...fallback].filter(Boolean).map((f) => `"${f}"`);
  return `${st.fontWeight ?? weight} ${sizePx.toFixed(2)}px ${[...fams, "system-ui", "sans-serif"].join(", ")}`;
}

export function roundRect(ctx: CanvasRenderingContext2D, b: Box, r: number) {
  const rr = Math.max(0, Math.min(r, b.w / 2, b.h / 2));
  ctx.beginPath();
  ctx.moveTo(b.x + rr, b.y);
  ctx.arcTo(b.x + b.w, b.y, b.x + b.w, b.y + b.h, rr);
  ctx.arcTo(b.x + b.w, b.y + b.h, b.x, b.y + b.h, rr);
  ctx.arcTo(b.x, b.y + b.h, b.x, b.y, rr);
  ctx.arcTo(b.x, b.y, b.x + b.w, b.y, rr);
  ctx.closePath();
}

export function withMotion(ctx: CanvasRenderingContext2D, box: Box, m: Motion, origin: "center" | "bottom", draw: () => void) {
  if (m.alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= m.alpha;
  const ox = box.x + box.w / 2;
  const oy = origin === "bottom" ? box.y + box.h : box.y + box.h / 2;
  ctx.translate(ox + m.dx, oy + m.dy);
  ctx.scale(m.scale, m.scale);
  ctx.translate(-ox, -oy);
  draw();
  ctx.restore();
}

export function drawContained(ctx: CanvasRenderingContext2D, a: FrameAsset, box: Box, alignBottom: boolean) {
  const k = Math.min(box.w / a.width, box.h / a.height);
  const w = a.width * k;
  const h = a.height * k;
  ctx.drawImage(a.image, box.x + (box.w - w) / 2, alignBottom ? box.y + box.h - h : box.y + (box.h - h) / 2, w, h);
}

/** Height of the large text box in em: its padding, the check mark and the result under it. */
const BOX_HEIGHT_EM = 6.77;

/** The lesson frames' text box, drawn like the preview's FrameBox. */
function drawFrameBox(ctx: CanvasRenderingContext2D, preset: BlueprintPreset, g: StageGeometry, tone: "light" | "dark") {
  const t = BRAND_TOKENS[tone];
  const dark = tone === "dark";
  const dlg = preset.dialogueTheme;
  const b = g.diagram;
  const em = g.diagramFontPx;
  const line = 1.5 * g.unit;
  const left = b.x + 1.2 * em;
  const right = b.x + b.w - 1.2 * em;
  const cy = b.y + b.h / 2;
  ctx.save();
  ctx.fillStyle = t.surface;
  ctx.strokeStyle = t.line;
  ctx.lineWidth = line;
  roundRect(ctx, b, dlg.diagramCardRadiusPx * g.unit);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.18)";
  ctx.shadowBlur = 0.8 * em;
  ctx.shadowOffsetY = 0.3 * em;
  ctx.fill();
  ctx.restore();
  ctx.stroke();

  ctx.direction = "ltr";
  ctx.textBaseline = "middle";
  // Result: a check mark over its label, on the right.
  ctx.font = fontFor(preset, "diagram", em * 0.85, [dlg.latinFont], 700);
  const label = "1x Charge";
  const resultW = Math.max(1.9 * em, ctx.measureText(label).width);
  const rx = right - resultW / 2;
  ctx.fillStyle = t.ok;
  ctx.textAlign = "center";
  ctx.fillText(label, rx, cy + 1.18 * em);
  const r = (1.9 * em * 11) / 24;
  const check = cy - 0.74 * em;
  const u = (1.9 * em) / 24;
  ctx.strokeStyle = t.ok;
  ctx.lineWidth = 1.6 * u;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.ellipse(rx, check, r, r, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(rx - 5 * u, check + 0.4 * u);
  ctx.lineTo(rx - 1.6 * u, check + 3.8 * u);
  ctx.lineTo(rx + 5 * u, check - 3 * u);
  ctx.stroke();

  // Request: chip, path and arrow, with the key under them.
  const rowY = cy - 0.69 * em;
  ctx.font = fontFor(preset, "diagram", em, [dlg.latinFont], 700);
  ctx.textAlign = "left";
  const chipW = ctx.measureText("POST").width + em;
  ctx.fillStyle = dark ? t.raised : t.ink;
  ctx.strokeStyle = dark ? t.edge : t.ink;
  ctx.lineWidth = g.unit;
  roundRect(ctx, { x: left, y: rowY - 0.85 * em, w: chipW, h: 1.7 * em }, 0.3 * em);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = dark ? t.ink : t.surface;
  ctx.fillText("POST", left + 0.5 * em, rowY);
  ctx.fillStyle = t.ink;
  const pathX = left + chipW + 0.5 * em;
  ctx.fillText("/pay", pathX, rowY);
  const from = pathX + ctx.measureText("/pay").width + 0.5 * em;
  const to = right - resultW - 0.7 * em;
  if (to > from) {
    ctx.strokeStyle = t.accent;
    ctx.lineWidth = 0.12 * em;
    ctx.beginPath();
    ctx.moveTo(from, rowY);
    ctx.lineTo(to, rowY);
    ctx.moveTo(to - 0.4 * em, rowY - 0.35 * em);
    ctx.lineTo(to, rowY);
    ctx.lineTo(to - 0.4 * em, rowY + 0.35 * em);
    ctx.stroke();
  }
  ctx.fillStyle = t.ink;
  ctx.font = fontFor(preset, "diagram", em * 0.6, [dlg.monoFont]);
  ctx.fillText("Idempotency-Key: pay_9481", left, cy + 1.18 * em);
  ctx.restore();
}

/** What the painters of one frame share. */
export interface Paint {
  ctx: CanvasRenderingContext2D;
  preset: BlueprintPreset;
  g: StageGeometry;
  assets: StageAssets;
  opts: StageFrameOptions;
}

export function paintWall({ ctx, preset, g, assets, opts }: Paint): void {
  const { width: W, height: H } = g;
  const tok = BRAND_TOKENS[opts.theme];
  const bg = preset.background;
  if (assets.background) {
    // Fills the frame and crops the overflow, like the preview's object-fit: cover.
    const b = assets.background;
    const k = Math.max(W / b.width, H / b.height);
    ctx.drawImage(b.image, (W - b.width * k) / 2, (H - b.height * k) / 2, b.width * k, b.height * k);
  } else {
    // Studio wall
    ctx.save();
    const wall = ctx.createLinearGradient(0, 0, W, H);
    wall.addColorStop(0, tok.surface);
    wall.addColorStop(1, tok.ground);
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, W, H);
    const warm = Math.max(0, Math.min(1, (6500 - (opts.theme === "dark" ? bg.keyLightKelvinDarkTheme : bg.keyLightKelvinLightTheme)) / 3700));
    const lx = ((50 + (bg.keyLightAngleDeg - 40) * 0.6) / 100) * W;
    const key = ctx.createRadialGradient(lx, 0.3 * H, 0, lx, 0.3 * H, Math.max(W, H) * 0.6);
    key.addColorStop(0, `rgba(255, ${Math.round(214 - warm * 40)}, ${Math.round(170 - warm * 90)}, ${0.06 + warm * 0.1})`);
    key.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = key;
    ctx.fillRect(0, 0, W, H);
    const fill = ctx.createLinearGradient(0, 0, W * 0.45, 0);
    fill.addColorStop(0, `rgba(0,0,0,${(1 - bg.fillLightRatio) * (opts.theme === "dark" ? 0.35 : 0.12)})`);
    fill.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.6;
    if (bg.shelvingVisible) {
      ctx.fillStyle = tok.edge;
      for (let i = 0; i < 3; i++) ctx.fillRect(0.72 * W, 0.22 * H + i * (0.22 * W * 0.18 + 3), 0.22 * W, Math.max(2, 3 * (W / REFERENCE_WIDTH)));
    }
    if (bg.plantAccents) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = tok.ok;
      const pw = 0.05 * W;
      const ph = 0.16 * H;
      roundRect(ctx, { x: 0.03 * W, y: H * 0.82 - ph, w: pw, h: ph }, pw / 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/** What the canvas shows of a box, through the camera and the moves it is drawn with. `within`: the part of the picture it is drawn in, such as half of a split frame. */
export function seenOf(ctx: CanvasRenderingContext2D, box: Box, within?: Box): Seen {
  const { width: W, height: H } = ctx.canvas;
  const back = ctx.getTransform().inverse();
  const at = (x: number, y: number) => ({ x: x * back.a + y * back.c + back.e, y: x * back.b + y * back.d + back.f });
  const [tl, tr, bl, br] = [at(0, 0), at(W, 0), at(0, H), at(W, H)];
  // Of a tilted frame, the upright part inside it.
  const [left, right] = [Math.max(tl.x, bl.x, within?.x ?? -Infinity), Math.min(tr.x, br.x, within ? within.x + within.w : Infinity)];
  const [top, bottom] = [Math.max(tl.y, tr.y, within?.y ?? -Infinity), Math.min(bl.y, br.y, within ? within.y + within.h : Infinity)];
  return { left: (left - box.x) / box.w, right: (right - box.x) / box.w, top: (top - box.y) / box.h, bottom: (bottom - box.y) / box.h };
}

/** Draws each stage layer in its place. `motion` says how the layer moves now, `caption` what it says, `act` what the presenter does. */
export function layerPainters(
  { ctx, preset, g, assets, opts }: Paint,
  now: { caption: string | null; motion: (layer: BuiltinLayerId) => Motion; act: (seen: () => Seen) => ReturnType<PresenterPerformer["at"]> }
): Record<BuiltinLayerId, () => void> {
  const { width: W, height: H } = g;
  const tok = BRAND_TOKENS[opts.theme];
  const dlg = preset.dialogueTheme;
  const parts = resolveStageLayout(preset).components ?? {};
  const { caption, motion } = now;
  return {
    diagram: () =>
      withMotion(ctx, g.diagram, motion("diagram"), "center", () => {
        if (parts.box) return drawFrameBox(ctx, preset, g, parts.box);
        const pad = g.diagram.w * 0.048;
        const fpx = g.diagramFontPx;
        ctx.textBaseline = "top";
        ctx.direction = "ltr";
        ctx.textAlign = "left";
        ctx.font = fontFor(preset, "diagram", fpx, [dlg.monoFont], 700);
        const y1 = g.diagram.y + pad;
        // The first row flows left to right like the preview (chip, path, arrow, result) and
        // wraps when the card is narrow; the card grows to fit.
        const gap = fpx * 0.6;
        const chip = ctx.measureText("POST").width + fpx * 0.6;
        const right = g.diagram.x + g.diagram.w - pad;
        const placed: { text: string; color: string; x: number; y: number }[] = [];
        let x = g.diagram.x + pad + chip + gap;
        let y = y1;
        for (const [text, color] of [["/pay", tok.ink], ["───▶", tok.accent], ["✓ 1x Charge", tok.ok]] as const) {
          const w = ctx.measureText(text).width;
          if (x + w > right && x > g.diagram.x + pad + chip + gap) {
            x = g.diagram.x + pad;
            y += fpx * 1.5;
          }
          placed.push({ text, color, x, y });
          x += w + gap;
        }
        const card = { ...g.diagram, h: g.diagram.h + (y - y1) };
        ctx.fillStyle = tok.surface;
        ctx.strokeStyle = tok.line;
        ctx.lineWidth = Math.max(1, g.unit);
        roundRect(ctx, card, dlg.diagramCardRadiusPx * g.unit);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = opts.theme === "dark" ? tok.raised : tok.ink;
        roundRect(ctx, { x: g.diagram.x + pad, y: y1 - fpx * 0.15, w: chip, h: fpx * 1.4 }, fpx * 0.2);
        ctx.fill();
        ctx.fillStyle = opts.theme === "dark" ? tok.ink : tok.surface;
        ctx.fillText("POST", g.diagram.x + pad + fpx * 0.3, y1);
        for (const it of placed) {
          ctx.fillStyle = it.color;
          ctx.fillText(it.text, it.x, it.y);
        }
        ctx.globalAlpha *= 0.8;
        ctx.fillStyle = tok.ink;
        ctx.font = fontFor(preset, "diagram", fpx * 0.91, [dlg.monoFont]);
        ctx.fillText("Idempotency-Key: pay_9481", g.diagram.x + pad, y + fpx * 2);
      }),
    presenter: () =>
      withMotion(ctx, g.presenter, motion("presenter"), "bottom", () => {
        const act = now.act(() => seenOf(ctx, g.presenter));
        if (act && "image" in act) {
          // A rigged model, drawn from the bottom of the box like a cut-out.
          const { x, y, w, h } = g.presenter;
          const { side, top } = act.room ?? { side: 0, top: 0 };
          drawContained(ctx, act, { x: x - w * side, y: y - h * top, w: w * (1 + side * 2), h: h * (1 + top) }, true);
        } else if (assets.presenter) {
          if (act && "pose" in act) {
            const b = g.presenter;
            const ox = b.x + b.w / 2;
            const oy = b.y + b.h;
            ctx.translate(ox + act.pose.dx * b.w, oy + act.pose.dy * b.h);
            ctx.rotate((act.pose.rotateDeg * Math.PI) / 180);
            ctx.scale(act.pose.scale, act.pose.scale);
            ctx.translate(-ox, -oy);
          }
          drawContained(ctx, (act && "pose" in act && act.picture) || assets.presenter, g.presenter, assets.presenterIsCutout);
        } else {
          ctx.fillStyle = tok.raised;
          roundRect(ctx, g.presenter, g.presenter.w * 0.42);
          ctx.fill();
        }
      }),
    drone: () =>
      withMotion(ctx, g.drone, motion("drone"), "center", () => {
        if (assets.drone) {
          drawContained(ctx, assets.drone, g.drone, false);
        } else {
          ctx.fillStyle = opts.theme === "dark" ? preset.droneDesign.shellHexDark : preset.droneDesign.shellHexLight;
          ctx.beginPath();
          ctx.ellipse(g.drone.x + g.drone.w / 2, g.drone.y + g.drone.h / 2, g.drone.w / 2, g.drone.h / 2, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }),
    captions: () => {
      if (!caption?.trim()) return;
      const lines = wrapCaption(caption, dlg.maxCharsPerCaptionLine);
      const fpx = g.captionFontPx;
      const st = cleanTextStyle("captions", preset.typography?.captions);
      const lh = fpx * (st.lineHeight ?? 1.375);
      ctx.save();
      ctx.font = fontFor(preset, "captions", fpx, [dlg.arabicFont, dlg.latinFont]);
      const padX = 12 * g.unit;
      const padY = 6 * g.unit;
      const textW = Math.min(g.captionMaxWidth - padX * 2, Math.max(...lines.map((l) => ctx.measureText(l).width)));
      const boxW = textW + padX * 2;
      const boxH = lines.length * lh + padY * 2;
      // Placed like the preview: centred on `along`, `inset` away from its edge.
      const box =
        g.captionEdge === "left" || g.captionEdge === "right"
          ? { x: g.captionEdge === "left" ? g.captionInset : W - g.captionInset - boxW, y: g.captionAlong - boxH / 2, w: boxW, h: boxH }
          : { x: g.captionAlong - boxW / 2, y: g.captionEdge === "top" ? g.captionInset : H - g.captionInset - boxH, w: boxW, h: boxH };
      const m = motion("captions");
      withMotion(ctx, box, m, "center", () => {
        ctx.fillStyle = `rgba(14, 15, 12, ${dlg.captionBgOpacity})`;
        roundRect(ctx, box, 6 * g.unit);
        ctx.fill();
        ctx.fillStyle = st.colorHex ?? "#f2f3ee";
        ctx.textBaseline = "middle";
        const rtl = (dlg.defaultDirection ?? "rtl") === "rtl";
        ctx.direction = rtl ? "rtl" : "ltr";
        ctx.textAlign = "center";
        lines.forEach((line, i) => ctx.fillText(line, box.x + box.w / 2, box.y + padY + lh * (i + 0.5), textW));
      });
      ctx.restore();
    },
  };
}

export function paintVignette({ ctx, preset, g }: Paint): void {
  const { width: W, height: H } = g;
  ctx.save();
  const vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) / 2);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, `rgba(0,0,0,${preset.background.vignetteOpacity})`);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** The lockup and the content-source badge: always on top, never hidden, never moved by the camera. */
export function paintChrome({ ctx, preset, g, opts }: Paint, source: ExportSource): void {
  const { width: W, height: H } = g;
  const dlg = preset.dialogueTheme;
  const parts = resolveStageLayout(preset).components ?? {};
  const chromeTok = BRAND_TOKENS[parts.chrome ?? opts.theme];
  const margin = parts.chrome ? 0.05 * W : 16 * g.unit;
  const top = parts.chrome ? 0.085 * H : 12 * g.unit;
  ctx.save();
  ctx.textBaseline = "top";
  ctx.direction = "ltr";
  ctx.font = fontFor(preset, "lockup", g.lockupFontPx, [dlg.latinFont, dlg.arabicFont], 700);
  const lockup: [string, string][] = [["Mostafa ElSheikh ", chromeTok.ink], ["| ", chromeTok.accent], ["Learn", parts.chrome ? chromeTok.ink : chromeTok.accent]];
  const boldFont = ctx.font;
  const lightFont = fontFor(preset, "lockup", g.lockupFontPx, [dlg.latinFont, dlg.arabicFont], 400);
  /** The lesson frames set "Learn" in regular weight, like the preview. */
  const fontOf = (txt: string) => (parts.chrome && txt === "Learn" ? lightFont : boldFont);
  const lockupW = lockup.reduce((sum, [txt]) => {
    ctx.font = fontOf(txt);
    return sum + ctx.measureText(txt).width;
  }, 0);
  let lx2 = g.badgeSide === "right" ? margin : W - margin - lockupW;
  ctx.textAlign = "left";
  for (const [txt, color] of lockup) {
    ctx.font = fontOf(txt);
    ctx.fillStyle = color;
    ctx.fillText(txt, lx2, top + 4 * g.unit);
    lx2 += ctx.measureText(txt).width;
  }
  const badge = frameBadge(source);
  ctx.font = fontFor(preset, "badge", g.badgeFontPx, [dlg.arabicFont], 600);
  ctx.direction = "rtl";
  const bw = ctx.measureText(badge.text).width + 24 * g.unit;
  const bh = g.badgeFontPx * 1.5 + 8 * g.unit;
  const bx = g.badgeSide === "right" ? W - margin - bw : margin;
  ctx.fillStyle = badge.ai ? chromeTok.raised : chromeTok.accent;
  ctx.strokeStyle = chromeTok.accent;
  ctx.lineWidth = 1.5 * g.unit;
  roundRect(ctx, { x: bx, y: top, w: bw, h: bh }, bh / 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = badge.ai ? chromeTok.ink : chromeTok["accent-ink"];
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(badge.text, bx + bw / 2, top + bh / 2);
  ctx.restore();
}
