/** Annotations and title cards on the canvas, with the same geometry and timing as on the stage. */
import type { SceneState } from "@/types/cinema";
import type { StageAnnotation } from "@/types/annotation";
import type { BlueprintPreset } from "@/types/blueprint";
import { arrowHeadPath, kindDef, opacityAt, outlinePath, sketchProgress } from "@/lib/annotations/annotations";
import { fontFor, roundRect, type Box } from "@/lib/export/painters";
import { titleTemplate } from "@/lib/media/titleTemplates";
import { cinemaColor, drawBlurred, isRtl, scratch, withAlpha, wrapText, type Ctx, type Tokens } from "./canvas";
import { clamp } from "./interpolate";

export function drawAnnotations(ctx: Ctx, preset: BlueprintPreset, list: SceneState["annotations"], t: number, tok: Tokens): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const cqw = W / 100;
  for (const item of list) {
    const a: StageAnnotation = { ...item.annotation, id: item.clipId, trackId: "", startMs: item.startMs, durationMs: item.durationMs, name: "" };
    const alpha = opacityAt(a, t);
    if (alpha <= 0) continue;
    const box: Box = { x: (a.x / 100) * W, y: (a.y / 100) * H, w: (a.w / 100) * W, h: (a.h / 100) * H };
    ctx.save();
    if (kindDef(a.kind).shape === "line" || a.kind === "rectangle" || a.kind === "ellipse") {
      const viewH = (100 * H) / W;
      const p = sketchProgress(a, t);
      ctx.globalAlpha *= alpha;
      ctx.scale(cqw, cqw);
      ctx.strokeStyle = cinemaColor(a.color, tok);
      ctx.lineWidth = a.stroke;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (a.fill && kindDef(a.kind).shape === "box") {
        ctx.save();
        ctx.globalAlpha *= 0.18 * p;
        ctx.fillStyle = cinemaColor(a.fill, tok);
        ctx.fill(new Path2D(outlinePath({ ...a, sketch: false }, viewH)));
        ctx.restore();
      }
      if (p < 1) {
        // Longer than any outline here, so one dash draws it from its start.
        const length = 2.6 * (Math.abs(a.w) + (Math.abs(a.h) * viewH) / 100) + 1;
        ctx.setLineDash([length * p, length]);
      }
      if (p > 0) ctx.stroke(new Path2D(outlinePath(a, viewH)));
      ctx.setLineDash([]);
      const head = arrowHeadPath(a, viewH);
      if (head && p >= 0.92) ctx.stroke(new Path2D(head));
    } else if (a.kind === "spotlight") {
      ctx.fillStyle = `rgba(0, 0, 0, ${(a.dim ?? 0.6) * (alpha / a.opacity)})`;
      roundRect(ctx, box, 1.2 * cqw);
      // Far past the frame, so a zoomed camera never shows its edge.
      ctx.rect(4 * W, -3 * H, -7 * W, 7 * H);
      ctx.fill("evenodd");
    } else if (a.kind === "blur" || a.kind === "pixelate") {
      const amount = (a.amount ?? 1.2) * cqw;
      const m = ctx.getTransform();
      ctx.beginPath();
      ctx.rect(box.x, box.y, box.w, box.h);
      ctx.clip();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (a.kind === "blur") {
        const copy = scratch("redact", W, H);
        copy.drawImage(ctx.canvas, 0, 0);
        drawBlurred(ctx, copy.canvas, W, H, amount * m.a);
      } else {
        const block = Math.max(2, amount * m.a);
        const small = scratch("redact", Math.max(1, Math.round(W / block)), Math.max(1, Math.round(H / block)));
        small.imageSmoothingQuality = "high";
        small.drawImage(ctx.canvas, 0, 0, small.canvas.width, small.canvas.height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(small.canvas, 0, 0, W, H);
      }
    } else if (a.kind === "highlight") {
      ctx.globalAlpha *= alpha;
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = cinemaColor(a.color, tok);
      roundRect(ctx, box, 0.3 * cqw);
      ctx.fill();
    } else drawCallout(ctx, preset, a, box, alpha, tok);
    ctx.restore();
  }
}

function drawCallout(ctx: Ctx, preset: BlueprintPreset, a: StageAnnotation, box: Box, alpha: number, tok: Tokens) {
  const cqw = ctx.canvas.width / 100;
  const style = a.calloutStyle ?? "speech";
  const ink = cinemaColor(a.color, tok);
  ctx.globalAlpha *= alpha;
  if (style !== "text") {
    const line = Math.max(0.1, a.stroke * 0.5) * cqw;
    const r = style === "pill" ? box.h / 2 : style === "box" ? 0.4 * cqw : Math.min(1.4 * cqw, box.h / 2);
    const tail = a.calloutTail ?? "bottom-left";
    ctx.fillStyle = cinemaColor(a.fill ?? "surface", tok);
    ctx.strokeStyle = ink;
    ctx.lineWidth = line;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.18)";
    ctx.shadowBlur = 1.6 * cqw;
    ctx.shadowOffsetY = 0.6 * cqw;
    roundRect(ctx, box, r);
    ctx.fill();
    ctx.restore();
    ctx.stroke();
    if (style === "speech") {
      const bottom = tail.startsWith("bottom");
      const x = tail.endsWith("left") ? box.x + 0.18 * box.w + 0.8 * cqw : box.x + 0.82 * box.w - 0.8 * cqw;
      const y = bottom ? box.y + box.h : box.y;
      const d = 1.1 * cqw;
      ctx.beginPath();
      ctx.moveTo(x - d, y);
      ctx.lineTo(x, y + (bottom ? d : -d));
      ctx.lineTo(x + d, y);
      ctx.fill();
      ctx.stroke();
      // Opens the box's edge under the tail.
      ctx.fillRect(x - d, y - line, 2 * d, line * (bottom ? 1.5 : 2));
    }
  } else {
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 0.5 * cqw;
    ctx.shadowOffsetY = 0.15 * cqw;
  }
  const px = (a.fontSize ?? 2.4) * cqw;
  ctx.font = fontFor(preset, "captions", px, [preset.dialogueTheme.arabicFont, preset.dialogueTheme.latinFont], 600);
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = isRtl(a.text ?? "") ? "rtl" : "ltr";
  const lines = wrapText(ctx, a.text ?? "", box.w - 2.4 * cqw);
  lines.forEach((l, i) => ctx.fillText(l, box.x + box.w / 2, box.y + box.h / 2 + (i - (lines.length - 1) / 2) * px * 1.35));
}

/** Where a title card is now, for subtitles to keep clear of. */
export function titleBox(templateId: string, W: number, H: number): Box | null {
  const tpl = titleTemplate(templateId);
  return tpl ? { x: (tpl.box.x / 100) * W, y: (tpl.box.y / 100) * H, w: (tpl.box.w / 100) * W, h: (tpl.box.h / 100) * H } : null;
}

export function drawTitles(ctx: Ctx, preset: BlueprintPreset, list: SceneState["titles"], tok: Tokens): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const base = Math.max(8, W / 64);
  for (const item of list) {
    const tpl = titleTemplate(item.title.templateId);
    const room = titleBox(item.title.templateId, W, H);
    if (!tpl || !room) continue;
    const enter = item.enterMs > 0 ? clamp(item.localMs / item.enterMs, 0, 1) : 1;
    const e = 1 - (1 - enter) ** 3;
    const rtl = item.title.direction === "rtl";
    const start = tpl.look === "band";
    const padX = base * 1.4;
    const font = (px: number, weight: number) => fontFor(preset, "captions", px, [preset.dialogueTheme.arabicFont, preset.dialogueTheme.latinFont], weight);
    const heading = { px: base * tpl.headingScale, line: 1.25, weight: 700, color: tok.ink, lines: [] as string[] };
    const sub = { px: base * 1.05, line: 1.4, weight: 500, color: tpl.look === "plain" ? tok.accent : tok["ink-body"], lines: [] as string[] };
    ctx.save();
    ctx.direction = item.title.direction;
    ctx.font = font(heading.px, 700);
    heading.lines = wrapText(ctx, item.title.heading, room.w - padX * 2);
    if (item.title.subheading) {
      ctx.font = font(sub.px, 500);
      sub.lines = wrapText(ctx, item.title.subheading, room.w - padX * 2);
    }
    const gap = sub.lines.length ? base * 0.4 : 0;
    const textH = heading.lines.length * heading.px * heading.line + gap + sub.lines.length * sub.px * sub.line;
    const box = { ...room, h: Math.max(room.h, textH + base * 1.2) };
    ctx.globalAlpha *= enter < 1 && item.enterType ? e : 1;
    if (enter < 1 && item.enterType === "slide") ctx.translate((1 - e) * 0.08 * box.w, 0);
    if (enter < 1 && item.enterType === "zoom") {
      const k = 0.9 + 0.1 * e;
      ctx.translate(box.x + box.w / 2, box.y + box.h / 2);
      ctx.scale(k, k);
      ctx.translate(-box.x - box.w / 2, -box.y - box.h / 2);
    }
    if (tpl.look !== "plain") {
      ctx.save();
      if (tpl.look === "panel") {
        ctx.shadowColor = "rgba(0,0,0,0.22)";
        ctx.shadowBlur = base * 1.5;
        ctx.shadowOffsetY = base * 0.5;
      }
      ctx.fillStyle = withAlpha(tok.surface, tpl.look === "panel" ? 0.92 : 0.94);
      roundRect(ctx, box, base * 0.8);
      ctx.fill();
      ctx.restore();
      if (tpl.look === "panel") {
        ctx.strokeStyle = tok.edge;
        ctx.lineWidth = Math.max(1, W / 1280);
        ctx.stroke();
      } else {
        ctx.save();
        ctx.clip();
        ctx.fillStyle = tok.accent;
        const w = Math.max(3, base * 0.35);
        ctx.fillRect(rtl ? box.x + box.w - w : box.x, box.y, w, box.h);
        ctx.restore();
      }
    }
    ctx.textBaseline = "middle";
    ctx.textAlign = start ? "start" : "center";
    const x = start ? (rtl ? box.x + box.w - padX : box.x + padX) : box.x + box.w / 2;
    let y = box.y + (box.h - textH) / 2;
    for (const part of [heading, sub]) {
      ctx.font = font(part.px, part.weight);
      ctx.fillStyle = part.color;
      for (const l of part.lines) {
        ctx.fillText(l, x, y + (part.px * part.line) / 2);
        y += part.px * part.line;
      }
      y += gap;
    }
    ctx.restore();
  }
}
