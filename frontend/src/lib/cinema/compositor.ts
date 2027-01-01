/**
 * Draws a project at a time. The live preview and the export both come here, and both ask
 * `evaluateProjectAtTime` what to draw, so what plays in the studio is what the file shows.
 *
 * Order, back to front: the set (wall, imported background, recorded and imported media), the
 * stage layers, annotations, titles and pinned graphics, all under the camera; then the look;
 * then what belongs to the frame: particles, lower thirds, subtitles, and last the lockup and the
 * badge, which nothing can cover, move or recolour.
 */
import type { BlueprintPreset, BuiltinLayerId, StageLayerId } from "@/types/blueprint";
import type { EffectStack } from "@/types/effects";
import type { AvatarState, LayerState, MediaState, ProjectManifest, RenderGraph, SceneState } from "@/types/cinema";
import { BRAND_TOKENS } from "@/lib/bundle/compile";
import { hexToRgb } from "@/lib/effects/chromaKey";
import { colorizeMatrix, drawnColor, layerEffects, layerEffectsCss, temperatureMatrix } from "@/lib/effects/effects";
import {
  drawContained,
  layerMotion,
  layerPainters,
  paintChrome,
  paintVignette,
  paintWall,
  roundRect,
  stageGeometry,
  withMotion,
  type Box,
  type FrameAsset,
  type Motion,
  type Paint,
  type StageAssets,
  type StageFrameOptions,
  seenOf,
} from "@/lib/export/painters";
import type { CinemaSource, ExportSource } from "@/lib/export/source";
import { STAGE_LAYERS, assetLayerId, layerAnimation, resolveStageLayout } from "@/lib/stage/layout";
import { hasFilter, scratch, type Ctx, type Tokens } from "./canvas";
import { compileManifest } from "./compile";
import { applyMatrix, blurInPlace, depthBlurPx, drawFixed, drawLook, drawParticles, drawPinned, lowerThirdBox } from "./drawEffects";
import { drawAnnotations, drawTitles, titleBox } from "./drawOverlays";
import { drawSubtitle } from "./drawSubtitles";
import { drawPhrases, phraseBoxes } from "./labels/draw";
import { drawTransition, layerTransition } from "./drawTransition";
import { drawCard, drawName, drawSkit, skitFaces, type DrawPresenter } from "@/lib/skits/draw";
import { drawStory } from "@/lib/story/draw";
import { drawWalk } from "@/lib/walk/draw";
import { evaluateProjectAtTime } from "./evaluate";
import type { CinemaAssets } from "./prepare";

const compiled = new WeakMap<CinemaSource, { key: string; analysis: unknown; motions: unknown; effects: unknown; manifest: ProjectManifest }>();

/** The source's manifest at a frame size, made once while nothing it comes from changes. */
export function manifestFor(source: ExportSource, preset: BlueprintPreset, size: { width: number; height: number }, cinema?: CinemaAssets | null): ProjectManifest | null {
  const c = source.cinema;
  if (!c) return null;
  const key = `${size.width}x${size.height}`;
  const { analysis, motions } = cinema ?? {};
  const hit = compiled.get(c);
  if (hit && hit.key === key && hit.analysis === analysis && hit.motions === motions && hit.effects === preset.effects) return hit.manifest;
  const manifest = compileManifest(c.video, { id: source.id, ...size, sceneId: c.sceneId, effects: preset.effects, analysis, motions });
  compiled.set(c, { key, analysis, motions, effects: preset.effects, manifest });
  return manifest;
}

/** What the source shows `t` seconds from its start. */
export function graphFor(source: ExportSource, preset: BlueprintPreset, size: { width: number; height: number }, t: number, cinema?: CinemaAssets | null): RenderGraph | null {
  const m = manifestFor(source, preset, size, cinema);
  return m && evaluateProjectAtTime(m, t * 1000 + source.cinema!.offsetMs);
}

const STILL: Motion = { dx: 0, dy: 0, scale: 1, alpha: 1 };

interface Frame {
  preset: BlueprintPreset;
  source: ExportSource;
  assets: StageAssets;
  opts: StageFrameOptions;
  tok: Tokens;
  /** Seconds from the start of the source, for loops that run on the video's own clock. */
  t: number;
}

export function drawCinemaFrame(ctx: Ctx, preset: BlueprintPreset, source: ExportSource, assets: StageAssets, t: number, opts: StageFrameOptions): void {
  const size = { width: ctx.canvas.width, height: ctx.canvas.height };
  const graph = graphFor(source, preset, size, t, assets.cinema)!;
  if (assets.cinema?.live) void assets.cinema.load(graph);
  const f: Frame = { preset, source, assets, opts, tok: BRAND_TOKENS[opts.theme], t };
  const g = stageGeometry(preset, size, opts, assets);
  const paint: Paint = { ctx, preset, g, assets, opts };
  const [first, second] = graph.scenes;
  const tr = graph.transition;
  ctx.save();
  ctx.fillStyle = f.tok.ground;
  ctx.fillRect(0, 0, size.width, size.height);
  if (!first) paintWall(paint);
  else if (!tr || !second) drawScene(ctx, f, first);
  else if (tr.scope === "layers") drawScene(ctx, f, second, { from: first, tr });
  else {
    const a = scratch("scene-a", size.width, size.height);
    drawScene(a, f, first);
    const b = scratch("scene-b", size.width, size.height);
    drawScene(b, f, second);
    drawTransition(ctx, a.canvas, b.canvas, tr);
  }
  paintVignette(paint);
  // Words are read during a transition too: the scene that is leaving hands them over half way.
  const speaking = tr && second ? (tr.progress < 0.5 ? first : second) : first;
  if (speaking) drawWords(paint, f, speaking);
  ctx.restore();
  paintChrome(paint, source);
}

/** How much larger a presenter's 3D model is drawn in an acted scene. */
const MODEL_SCALE = 1.14;
/** Where the end of a presenter who stands above the bottom of the frame starts to fade out, down their box. */
const FADES_FROM = 0.8;

function drawScene(ctx: Ctx, f: Frame, s: SceneState, change?: { from: SceneState; tr: NonNullable<RenderGraph["transition"]> }): void {
  const { preset, assets, opts, tok } = f;
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const g = stageGeometry(preset, { width: W, height: H }, opts, assets);
  const paint: Paint = { ctx, preset, g, assets, opts };
  const layout = resolveStageLayout(preset);
  const cam = s.camera;

  ctx.save();
  if (cam.zoom !== 1 || cam.rotate) {
    ctx.translate(W / 2, H / 2);
    ctx.rotate((cam.rotate * Math.PI) / 180);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate((-cam.x / 100) * W, (-cam.y / 100) * H);
  }
  // A walkthrough fills the frame itself: the wall behind it has no shelves or plants.
  paintWall(s.walk ? { ...paint, preset: { ...preset, background: { ...preset.background, shelvingVisible: false, plantAccents: false } } } : paint);
  const skit = s.skit;
  const presenterPart: DrawPresenter = (c, box, region) => {
    // Their Cartoon version, or the presenter as the stage draws them, in the place of their part.
    const actor = (!skit?.of.cast.some((m) => !m.look && m.asOnStage) && assets.actor) || assets;
    // A cut-out from the waist up is wider than a standing person: it is as tall as the others, so heads are level.
    const cut = actor.presenterIsCutout ? actor.presenter : null;
    // It reaches the bottom of a wide frame. In a tall one the people stand higher, so its end fades out.
    const gap = H - (box.y + box.h);
    const h = cut && gap > 0 && gap < H * 0.08 ? box.h + gap : box.h;
    const w = cut ? Math.max(box.w, Math.min(box.w * 1.4, (h * cut.width) / cut.height)) : box.w;
    const fades = !!cut && gap >= H * 0.08;
    // A model stands with air over its head, so it is drawn larger to be level with the others.
    const placeAt = (k: number): Box => ({ x: box.x + (box.w - w * k) / 2, y: box.y - h * (k - 1), w: w * k, h: h * k });
    const large = placeAt(MODEL_SCALE);
    const seen = seenOf(c, large, region);
    const act = actor.performer?.at(f.source, f.t, { ...large, seen: fades ? { ...seen, bottom: Math.min(seen.bottom, FADES_FROM) } : seen }, s) ?? null;
    const place = act && "image" in act ? large : placeAt(1);
    const paintOn = (to: Ctx) =>
      layerPainters({ ...paint, assets: { ...assets, ...actor }, ctx: to, g: { ...g, presenter: place } }, { caption: null, motion: () => STILL, act: () => act }).presenter();
    if (!fades) return paintOn(c);
    const own = scratch("skit-presenter", W, H);
    own.save();
    own.setTransform(c.getTransform());
    paintOn(own);
    const fade = own.createLinearGradient(0, place.y + place.h * FADES_FROM, 0, place.y + place.h);
    fade.addColorStop(0, "rgba(0,0,0,0)");
    fade.addColorStop(1, "rgba(0,0,0,1)");
    own.globalCompositeOperation = "destination-out";
    own.fillStyle = fade;
    own.fillRect(place.x - w, place.y + place.h * FADES_FROM, w * 3, place.h * 0.4);
    own.restore();
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(own.canvas, 0, 0);
    c.restore();
  };
  if (skit) drawSkit(ctx, skit.of, skit.state, opts.theme, tok, presenterPart, "place");
  // A picture story fills the picture itself; what the author adds on the timeline is drawn over it.
  if (s.story) drawStory(ctx, s.story.of, s.story.state, sceneStart(s, f) + s.localMs, { x: 0, y: 0, w: W, h: H }, { theme: opts.theme, font: `"${preset.dialogueTheme.arabicFont}", "${preset.dialogueTheme.latinFont}", system-ui, sans-serif` });
  for (const m of s.media) drawMedia(ctx, f, m);
  const blur = depthBlurPx(s.effects, W);
  if (blur > 0.3) blurInPlace(ctx, blur);

  const draw = (state: SceneState, layer: StageLayerId, extra: Motion | null) => {
    if (g.hidden.includes(layer) || layer === "captions") return;
    const built = (STAGE_LAYERS as StageLayerId[]).includes(layer);
    const on = state.layers[layer];
    // A stage layer shows while its clip plays; an imported item with no clip is always there.
    if (built && !on) return;
    const box = built ? (layer === "presenter" ? g.presenter : layer === "drone" ? g.drone : g.diagram) : assetBox(layout.assets ?? [], layer, W, H);
    if (!box) return;
    const style = on?.animation ?? layerAnimation(layout, layer);
    const loop = style === "idle" || style === "float" || style === "pulse";
    const own = layerMotion(layer, style, loop ? f.t : (on?.localMs ?? state.localMs) / 1000, { reducedMotion: opts.reducedMotion, unit: g.unit, hoverAmpPx: preset.droneDesign.idleHoverAmplitudePx, hoverPeriodSec: preset.droneDesign.idleHoverPeriodSec });
    const stack = on?.effects ?? layerEffects(preset, layer);
    placed(ctx, box, on, extra, () => {
      withEffects(ctx, stack, box, g.unit, preset, (c) => {
        const p: Paint = { ...paint, ctx: c };
        if (!built) {
          const pic = assets.cinema?.stage.get(layer.slice("asset:".length));
          if (pic) withMotion(c, box, own, "center", () => drawContained(c, pic, box, false));
          return;
        }
        const live = state.avatar;
        const painters = layerPainters(p, { caption: null, motion: () => own, act: (seen) => assets.performer?.at(f.source, f.t, { ...g.presenter, ...(live && live.frame !== "none" ? {} : { seen: seen() }) }, state) ?? null });
        const one = painters[layer as BuiltinLayerId];
        if (layer === "presenter" && live && (live.frame !== "none" || live.groundShadow)) drawFramedPresenter(p, live, tok, one);
        else one();
      });
    });
  };
  const changing = (layer: StageLayerId) => !!change?.tr.layerIds.includes(layer);
  for (const layer of g.layerOrder) {
    if (change && changing(layer)) draw(change.from, layer, layerTransition(change.tr, W, H, true));
    draw(s, layer, change && changing(layer) ? layerTransition(change.tr, W, H, false) : null);
  }
  if (skit) drawSkit(ctx, skit.of, skit.state, opts.theme, tok, presenterPart, "people");
  if (s.walk) {
    const { of, state } = s.walk;
    // Whoever presents stands whole in the place the walkthrough keeps for them: their Cartoon version, or the picture on the stage.
    const actor = (of.presenter === "cartoon" && assets.actor) || assets;
    drawWalk(ctx, preset, of, state, tok, {
      picture: (page) => (page.media ? assets.cinema?.pages.get(page.media.mediaId) : null),
      presenter: (c, box) => {
        const act = actor.performer?.at(f.source, f.t, { ...box, seen: seenOf(c, box) }, s) ?? null;
        layerPainters({ ...paint, assets: { ...assets, ...actor }, ctx: c, g: { ...g, presenter: box } }, { caption: null, motion: () => STILL, act: () => act }).presenter();
      },
    });
  }
  drawTitles(ctx, preset, s.titles, tok);
  drawAnnotations(ctx, preset, s.annotations, (s.annotations[0] ? sceneStart(s, f) : 0) + s.localMs, tok);
  drawPinned(ctx, preset, s.effects, tok);
  ctx.restore();

  drawLook(ctx, s.effects, assets.cinema?.luts ?? new Map());
  drawParticles(ctx, s.effects, tok);
  drawFixed(ctx, preset, s.effects, tok);
  drawPhrases(ctx, preset, s.phrases, tok);
  if (skit) drawCard(ctx, preset, skit.of, skit.state, tok);
}

/** The scene's start in the manifest: its annotations carry times from there. */
function sceneStart(s: SceneState, f: Frame): number {
  return compiled.get(f.source.cinema!)?.manifest.scenes.find((x) => x.id === s.sceneId)?.startMs ?? 0;
}

function assetBox(assets: { id: string; xPercent: number; yPercent: number; widthPercent: number; aspect: number; role?: string }[], layer: StageLayerId, W: number, H: number): Box | null {
  const a = assets.find((x) => assetLayerId(x.id) === layer);
  if (!a || a.role === "background") return null;
  const w = (a.widthPercent / 100) * W;
  const h = w / a.aspect;
  return { x: (a.xPercent / 100) * W - w / 2, y: (a.yPercent / 100) * H - h / 2, w, h };
}

/** Applies a layer's keyframes, path and behavior, and a transition's move, around the middle of its box. */
function placed(ctx: Ctx, box: Box, at: LayerState | undefined, extra: Motion | null, draw: () => void) {
  const e = extra ?? STILL;
  const alpha = (at?.opacity ?? 1) * e.alpha;
  const scale = (at?.scale ?? 1) * e.scale;
  if (alpha <= 0 || scale <= 0) return;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(cx + ((at?.x ?? 0) / 100) * ctx.canvas.width + e.dx, cy + ((at?.y ?? 0) / 100) * ctx.canvas.height + e.dy);
  ctx.rotate(((at?.rotate ?? 0) * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
  draw();
  ctx.restore();
}

/** Draws a layer through its stack of effects, as the stage does with CSS. */
function withEffects(ctx: Ctx, stack: EffectStack, box: Box, unit: number, preset: BlueprintPreset, draw: (ctx: Ctx) => void) {
  const on = stack.filter((e) => e.enabled && e.kind !== "background-removal" && e.kind !== "device-frame");
  if (!on.length) return draw(ctx);
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const allowNeon = !preset.background.forbidBluePurpleNeon;
  const css = layerEffectsCss(on, { allowNeon, scope: "canvas" });
  const layer = scratch("layer", W, H);
  layer.setTransform(ctx.getTransform());
  const corners = on.find((e) => e.kind === "corners");
  if (corners?.kind === "corners") {
    roundRect(layer, box, (corners.radiusPercent / 100) * Math.min(box.w, box.h) * 2);
    layer.clip();
  }
  draw(layer);
  for (const e of on) {
    if (e.kind !== "border") continue;
    layer.strokeStyle = drawnColor(e, allowNeon);
    layer.lineWidth = e.widthPx * unit * 2;
    const r = corners?.kind === "corners" ? (corners.radiusPercent / 100) * Math.min(box.w, box.h) * 2 : 0;
    layer.save();
    roundRect(layer, box, r);
    layer.clip();
    layer.stroke();
    layer.restore();
  }
  for (const e of on) {
    const values = e.kind === "color" ? temperatureMatrix(e.temperature) : e.kind === "colorize" && e.amount > 0 ? colorizeMatrix(drawnColor(e, allowNeon), e.amount) : null;
    if (!values) continue;
    const img = layer.getImageData(0, 0, W, H);
    applyMatrix(img.data, values);
    layer.putImageData(img, 0, 0);
  }
  const filters = String(css.picture.filter ?? "").replace(/url\([^)]*\)/g, "").replace(/blur\(([\d.]+)px\)/g, (_, r) => `blur(${(Number(r) * unit).toFixed(2)}px)`).trim();
  const paint = (c: Ctx, from: CanvasImageSource) => {
    c.save();
    if (filters && hasFilter(c)) c.filter = filters;
    c.drawImage(from, 0, 0);
    c.restore();
  };
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const e of on) {
    if (e.kind !== "reflection" || e.opacity <= 0) continue;
    const under = scratch("reflection", W, H);
    const m = ctx.getTransform();
    const foot = layer.getTransform().transformPoint({ x: box.x, y: box.y + box.h }).y;
    const gap = e.gapPx * unit;
    under.setTransform(1, 0, 0, -1, 0, foot * 2 + gap);
    paint(under, layer.canvas);
    under.setTransform(m);
    under.globalCompositeOperation = "destination-in";
    const fade = under.createLinearGradient(0, foot + gap, 0, foot + gap + box.h);
    fade.addColorStop(0, `rgba(0,0,0,${e.opacity})`);
    fade.addColorStop(Math.min(1, Math.max(0.05, e.opacity)), "rgba(0,0,0,0)");
    under.fillStyle = fade;
    under.fillRect(0, 0, W, H);
    ctx.drawImage(under.canvas, 0, 0);
  }
  for (const e of on) {
    if (e.kind !== "shadow" || e.opacity <= 0) continue;
    const [r, gr, b] = hexToRgb(drawnColor(e, allowNeon));
    ctx.shadowColor = `rgba(${r}, ${gr}, ${b}, ${e.opacity})`;
    // CSS counts a shadow's blur as the spread of its edge, a canvas as twice that.
    ctx.shadowBlur = e.blurPx * unit * 2;
    ctx.shadowOffsetX = e.offsetXPx * unit;
    ctx.shadowOffsetY = e.offsetYPx * unit;
  }
  if (filters && hasFilter(ctx)) ctx.filter = filters;
  ctx.drawImage(layer.canvas, 0, 0);
  ctx.restore();
}

/** The presenter in a round or rounded picture-in-picture frame, or standing on a shadow. */
function presenterFrame(box: Box, frame: AvatarState["frame"], cutout: boolean): Box {
  // A cut-out is a whole figure, so its frame holds the head and shoulders.
  const w = cutout ? Math.min(box.w, box.h * 0.36) : box.w;
  const h = frame === "circle" ? w : w * 1.1;
  return { x: box.x + (box.w - w) / 2, y: box.y - (cutout ? w * 0.05 : 0), w, h };
}

function drawFramedPresenter({ ctx, g, assets }: Paint, live: AvatarState, tok: Tokens, draw: () => void) {
  const b = g.presenter;
  const unit = g.unit;
  if (live.frame === "none") {
    // A soft pool on the floor, then the figure's own shade behind it.
    const foot = Math.min(b.y + b.h, g.height * 0.985);
    const r = b.w * 0.34;
    ctx.save();
    ctx.translate(b.x + b.w / 2, foot);
    ctx.scale(1, 0.14);
    const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    pool.addColorStop(0, "rgba(0,0,0,0.5)");
    pool.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = pool;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();
    const own = redirect(ctx, scratch("presenter", ctx.canvas.width, ctx.canvas.height), draw);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // The figure was drawn with the layer's own opacity already.
    ctx.globalAlpha = 1;
    ctx.shadowColor = "rgba(0,0,0,0.38)";
    ctx.shadowBlur = 26 * unit;
    ctx.shadowOffsetX = 8 * unit;
    ctx.shadowOffsetY = 10 * unit;
    ctx.drawImage(own.canvas, 0, 0);
    ctx.restore();
    return;
  }
  const f = presenterFrame(b, live.frame, assets.presenterIsCutout);
  const r = live.frame === "circle" ? f.w / 2 : f.w * 0.12;
  ctx.save();
  if (live.groundShadow) {
    ctx.shadowColor = "rgba(0,0,0,0.4)";
    ctx.shadowBlur = 24 * unit;
    ctx.shadowOffsetY = 9 * unit;
  }
  ctx.fillStyle = tok.raised;
  roundRect(ctx, f, r);
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, f, r);
  ctx.clip();
  draw();
  ctx.restore();
  ctx.strokeStyle = tok.accent;
  ctx.lineWidth = 3 * unit;
  roundRect(ctx, f, r);
  ctx.stroke();
}

/** Runs a drawing made for `ctx` on another canvas, by lending it the picture afterwards. */
function redirect(ctx: Ctx, to: Ctx, draw: () => void): Ctx {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  // The painter draws on its own context, so what is there is put aside and brought back.
  const kept = scratch("kept", W, H);
  kept.drawImage(ctx.canvas, 0, 0);
  const m = ctx.getTransform();
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.setTransform(m);
  draw();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  to.drawImage(ctx.canvas, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "copy";
  ctx.drawImage(kept.canvas, 0, 0);
  ctx.restore();
  return to;
}

function drawInBox(ctx: Ctx, pic: FrameAsset, box: Box, fit: "contain" | "cover") {
  if (fit === "contain") return drawContained(ctx, pic, box, false);
  const k = Math.max(box.w / pic.width, box.h / pic.height);
  const w = box.w / k;
  const h = box.h / k;
  ctx.drawImage(pic.image, (pic.width - w) / 2, (pic.height - h) / 2, w, h, box.x, box.y, box.w, box.h);
}

function drawMedia(ctx: Ctx, f: Frame, m: MediaState) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const { rect, look } = m.video;
  let box: Box = { x: (rect.x / 100) * W, y: (rect.y / 100) * H, w: (rect.w / 100) * W, h: (rect.h / 100) * H };
  const frame = look?.frame ?? "none";
  if (frame === "circle") {
    const d = Math.min(box.w, box.h);
    box = { x: box.x + (box.w - d) / 2, y: box.y + (box.h - d) / 2, w: d, h: d };
  }
  const r = frame === "circle" ? box.w / 2 : frame === "rounded" ? Math.min(box.w, box.h) * 0.08 : (m.video.radiusPercent / 100) * box.w;
  const pic = f.assets.cinema?.frames.get(m.clipId);
  ctx.save();
  ctx.globalAlpha *= m.opacity;
  if (m.blendMode !== "normal") ctx.globalCompositeOperation = m.blendMode;
  const seeThrough = !!look?.chroma || m.video.mediaType === "image";
  if (look?.shadow && !seeThrough) {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.4)";
    ctx.shadowBlur = 0.02 * W;
    ctx.shadowOffsetY = 0.008 * W;
    ctx.fillStyle = "#000000";
    roundRect(ctx, box, r);
    ctx.fill();
    ctx.restore();
  }
  if (r > 0) {
    roundRect(ctx, box, r);
    ctx.clip();
  }
  if (pic) {
    if (look?.shadow && seeThrough) {
      ctx.shadowColor = "rgba(0,0,0,0.4)";
      ctx.shadowBlur = 0.02 * W;
      ctx.shadowOffsetY = 0.008 * W;
    } else if (!seeThrough && !pic.transparent) {
      ctx.fillStyle = "#000000";
      ctx.fillRect(box.x, box.y, box.w, box.h);
    }
    drawInBox(ctx, pic, box, frame === "none" ? m.video.fit : "cover");
  } else if (pic === null) placeholder(ctx, box, f.tok);
  ctx.restore();
}

/** Stands in for a file this device does not have, or cannot read. */
function placeholder(ctx: Ctx, box: Box, tok: Tokens) {
  ctx.fillStyle = tok.raised;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.strokeStyle = tok.edge;
  ctx.lineWidth = Math.max(1, box.w * 0.004);
  ctx.strokeRect(box.x, box.y, box.w, box.h);
  const px = Math.max(8, box.w * 0.035);
  ctx.font = `600 ${px.toFixed(1)}px system-ui, sans-serif`;
  ctx.fillStyle = tok["ink-muted"];
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = "ltr";
  ctx.fillText("Media file not on this device", box.x + box.w / 2, box.y + box.h / 2);
}

/** Subtitles: the preset's own caption box, or words that move. They never zoom with the camera. */
function drawWords(paint: Paint, f: Frame, s: SceneState) {
  const { ctx, g, preset, opts } = paint;
  if (g.hidden.includes("captions")) return;
  const W = g.width;
  const H = g.height;
  const layer = s.layers.captions;
  const box: Box = { x: g.captionAlong - g.captionMaxWidth / 2, y: H - g.captionInset - g.captionFontPx * 2, w: g.captionMaxWidth, h: g.captionFontPx * 2 };
  const plain = s.subtitles.find((x) => x.style.presetId === "studio");
  if (plain && layer) {
    const style = layer.animation ?? layerAnimation(resolveStageLayout(preset), "captions");
    const loop = style === "idle" || style === "float" || style === "pulse";
    const motion = layerMotion("captions", style, loop ? f.t : layer.localMs / 1000, { reducedMotion: opts.reducedMotion, unit: g.unit });
    placed(ctx, box, layer, null, () => withEffects(ctx, layer.effects, box, g.unit, preset, (c) => layerPainters({ ...paint, ctx: c }, { caption: plain.text, motion: () => motion, act: () => null }).captions()));
  }
  const styled = s.subtitles.filter((x) => x !== plain);
  if (!styled.length) return;
  const avoid: Box[] = s.effects.filter((e) => e.type === "lower-third").map((e) => lowerThirdBox(e, W, H));
  for (const t of s.titles) {
    const b = titleBox(t.title.templateId, W, H);
    if (b) avoid.push(b);
  }
  const who = s.layers.presenter;
  if (who && !g.hidden.includes("presenter")) {
    const b = g.presenter;
    // The whole frame of a picture-in-picture; of a standing figure, the face.
    const face = s.avatar && s.avatar.frame !== "none" ? presenterFrame(b, s.avatar.frame, paint.assets.presenterIsCutout) : { x: b.x + b.w * 0.2, y: b.y, w: b.w * 0.6, h: b.h * (paint.assets.presenterIsCutout ? 0.2 : 0.55) };
    const cam = s.camera;
    const x = face.x + (who.x / 100) * W;
    const y = face.y + (who.y / 100) * H;
    avoid.push({ x: W / 2 + (x - (cam.x / 100) * W) * cam.zoom, y: H / 2 + (y - (cam.y / 100) * H) * cam.zoom, w: face.w * cam.zoom, h: face.h * cam.zoom });
  }
  avoid.push(...phraseBoxes(ctx, preset, s.phrases, f.tok));
  let named = false;
  if (s.skit) avoid.push(...skitFaces(s.skit.of, s.skit.state, s.camera, W, H));
  for (const sub of styled) {
    if (layer && layer.opacity < 1) {
      ctx.save();
      ctx.globalAlpha *= layer.opacity;
    }
    const box = drawSubtitle(ctx, preset, g, sub, avoid, f.tok);
    avoid.push(box);
    if (s.skit?.state.speaker && !named) {
      named = true;
      drawName(ctx, preset, s.skit.of, s.skit.state.speaker, box, g.captionFontPx * sub.style.sizeScale * (W / H < 0.8 ? 1.35 : 1), sub.opacity, f.tok);
    }
    if (layer && layer.opacity < 1) ctx.restore();
  }
}
