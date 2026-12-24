/** Subtitles with words that move, kept in the safe area and clear of the face and lower thirds. */
import type { SubtitleState, SubtitleStyle } from "@/types/cinema";
import type { BlueprintPreset } from "@/types/blueprint";
import { roundRect, type Box, type StageGeometry } from "@/lib/export/painters";
import { cleanTextStyle } from "@/lib/typography/style";
import { cinemaColor, withAlpha, type Ctx, type Tokens } from "./canvas";
import { layoutSubtitle, lineRules, placeSubtitle } from "./subtitles";

/** The families a style is written in; the preset's own unless the style names one. */
export function subtitleFont(preset: BlueprintPreset, style: SubtitleStyle, px: number): string {
  const own = style.fontFamily || cleanTextStyle("captions", preset.typography?.captions).fontFamily;
  const d = preset.dialogueTheme;
  return `${style.fontWeight} ${px.toFixed(2)}px ${[own, d.arabicFont, d.latinFont].filter(Boolean).map((f) => `"${f}"`).join(", ")}, system-ui, sans-serif`;
}

const widths = new Map<string, number>();
/** Widths at 100 px by font and word: measuring is slow, and the same words come back every frame. */
function measureAt(ctx: Ctx, font: (px: number) => string) {
  const key = font(100);
  return (text: string, px: number) => {
    const id = `${key}|${text}`;
    let w = widths.get(id);
    if (w === undefined) {
      ctx.font = key;
      w = ctx.measureText(text).width;
      if (widths.size > 4000) widths.clear();
      widths.set(id, w);
    }
    return (w * px) / 100;
  };
}

/** Fonts that arrive later change the widths. */
export const forgetFontWidths = () => widths.clear();

/** Draws one subtitle and gives the box it took. */
export function drawSubtitle(ctx: Ctx, preset: BlueprintPreset, g: StageGeometry, s: SubtitleState, avoid: Box[], tok: Tokens): Box {
  const { width: W, height: H } = g;
  const st = s.style;
  // On a tall phone frame the width is small, so letters are a larger share of it.
  const fontPx = g.captionFontPx * st.sizeScale * (W / H < 0.8 ? 1.35 : 1);
  const font = (px: number) => subtitleFont(preset, st, px);
  const layout = layoutSubtitle(s.words, {
    fontPx, maxWidth: Math.min(W * 0.84, Math.max(g.captionMaxWidth, W * 0.6)), padX: fontPx * 0.6, padY: fontPx * 0.3, direction: s.direction, rules: lineRules(W / H), gap: st.motion === "box" || st.motion === "pop" ? 1.7 : 1, measure: measureAt(ctx, font),
  });
  const size = { w: layout.width, h: layout.height };
  const p = s.positionOverride;
  const wanted: Box = p
    ? { x: (p.x / 100) * W - size.w / 2, y: (p.y / 100) * H - size.h / 2, ...size }
    : g.captionEdge === "left" || g.captionEdge === "right"
      ? { x: g.captionEdge === "left" ? g.captionInset : W - g.captionInset - size.w, y: g.captionAlong - size.h / 2, ...size }
      : { x: g.captionAlong - size.w / 2, y: g.captionEdge === "top" ? g.captionInset : H - g.captionInset - size.h, ...size };
  // A place the author chose is only kept inside the frame's safe area.
  const box = placeSubtitle(wanted, { width: W, height: H }, p ? [] : avoid);
  const px = layout.fontPx;

  ctx.save();
  ctx.globalAlpha *= s.opacity;
  if (st.pillColor !== "none" && st.pillOpacity > 0) {
    ctx.fillStyle = withAlpha(cinemaColor(st.pillColor, tok), st.pillOpacity);
    roundRect(ctx, box, px * 0.35);
    ctx.fill();
  }
  ctx.font = font(px);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  const text = cinemaColor(st.textColor, tok);
  const lit = cinemaColor(st.activeColor, tok);
  const place = (i: number) => {
    const w = layout.words[i];
    return { x: box.x + w.x + w.w / 2, y: box.y + w.y, w: w.w };
  };
  if (st.motion === "box") {
    s.words.forEach((w, i) => {
      if (w.highlight <= 0) return;
      const at = place(i);
      const k = 0.85 + 0.15 * w.highlight;
      ctx.save();
      ctx.globalAlpha *= w.highlight;
      ctx.fillStyle = cinemaColor("marker", tok);
      roundRect(ctx, { x: at.x - (at.w / 2 + px * 0.16) * k, y: at.y - px * 0.62 * k, w: (at.w + px * 0.32) * k, h: px * 1.24 * k }, px * 0.22);
      ctx.fill();
      ctx.restore();
    });
  }
  // The word being said is drawn last, so a word that pops is over its neighbours.
  const order = s.words.map((_, i) => i).sort((a, b) => Number(s.words[a].state === "active") - Number(s.words[b].state === "active"));
  for (const i of order) {
    const w = s.words[i];
    if (w.opacity <= 0 || w.reveal <= 0) continue;
    const at = place(i);
    ctx.save();
    ctx.globalAlpha *= w.opacity;
    ctx.translate(at.x, at.y + w.dy * px);
    ctx.scale(w.scale, w.scale);
    // One word is one direction, so its letters join as they should.
    const rtl = /[\u0590-\u08FF]/.test(w.text);
    ctx.direction = rtl ? "rtl" : "ltr";
    const part = (share: number) => {
      const full = at.w + px;
      const x = rtl ? at.w / 2 + px * 0.05 - at.w * 1.02 * share : -at.w / 2 - px * 0.5;
      ctx.beginPath();
      ctx.rect(x, -px, rtl ? full : px * 0.5 + at.w * 1.02 * share, px * 2);
      ctx.clip();
    };
    if (w.reveal < 1) part(w.reveal);
    const paint = (color: string) => {
      ctx.fillStyle = color;
      ctx.fillText(w.text, 0, 0);
    };
    ctx.save();
    if (st.shadow > 0) {
      ctx.shadowColor = `rgba(0, 0, 0, ${0.75 * st.shadow})`;
      ctx.shadowBlur = px * 0.18;
      ctx.shadowOffsetY = px * 0.06;
    }
    if (st.strokeWidth > 0) {
      ctx.strokeStyle = cinemaColor(st.strokeColor, tok);
      ctx.lineWidth = px * st.strokeWidth * 2;
      ctx.strokeText(w.text, 0, 0);
      ctx.shadowColor = "transparent";
    }
    paint(text);
    ctx.restore();
    if (w.highlight > 0) {
      if (st.motion === "fill") part(w.highlight);
      else ctx.globalAlpha *= w.highlight;
      paint(lit);
    }
    ctx.restore();
  }
  ctx.restore();
  return box;
}
