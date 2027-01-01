/**
 * Draws a number beat at one moment on a canvas. The state comes from beatStateAt (./beats.ts),
 * so the stage and a picture story's export draw the same frame. Colours are brand tokens only,
 * passed in by the caller with a font function, so nothing here reads a preset or a theme.
 */
import { cinemaColor, isRtl, withAlpha, type Ctx, type Tokens } from "@/lib/cinema/canvas";
import { beatStateAt, type Beat, type BeatState } from "./beats";

export interface BeatPaint {
  tok: Tokens;
  /** A CSS font for a size in px and a weight, e.g. `fontFor(preset, "captions", px, [...], 700)`. */
  font: (px: number, weight: number) => string;
}

/** Draws `beat` at `localMs` inside `box`. Nothing is drawn outside the box. */
export function drawBeat(ctx: Ctx, beat: Beat, localMs: number, box: { x: number; y: number; w: number; h: number }, paint: BeatPaint): void {
  const st = beatStateAt(beat, localMs);
  const color = cinemaColor(beat.color, paint.tok);
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const unit = Math.min(box.w, box.h) / 100;
  const label = (y: number) => {
    if (!beat.label) return;
    ctx.font = paint.font(unit * 4.2, 600);
    ctx.fillStyle = paint.tok["ink-muted"];
    ctx.direction = isRtl(beat.label) ? "rtl" : "ltr";
    ctx.fillText(beat.label, cx, y);
  };
  const text = (value: string, x: number, y: number, px: number, weight: number, fill: string) => {
    ctx.font = paint.font(px, weight);
    ctx.fillStyle = fill;
    ctx.direction = isRtl(value) ? "rtl" : "ltr";
    ctx.fillText(value, x, y);
  };

  switch (beat.kind) {
    case "count": {
      const s = st as Extract<BeatState, { kind: "count" }>;
      text(s.text, cx, cy - box.h * 0.04, Math.min(box.h * 0.3, box.w * 0.16), 800, color);
      label(cy + box.h * 0.26);
      break;
    }
    case "bar": {
      const s = st as Extract<BeatState, { kind: "bar" }>;
      const n = beat.bars.length;
      const base = box.y + box.h * 0.82;
      const maxH = box.h * 0.58;
      const slot = (box.w * 0.84) / Math.max(1, n);
      const w = Math.min(slot * 0.6, box.w * 0.2);
      beat.bars.forEach((b, i) => {
        const x = box.x + box.w * 0.08 + slot * i + (slot - w) / 2;
        const h = Math.max(0, maxH * s.fills[i]);
        // Bar with rounded top corners, fixed on its baseline.
        ctx.fillStyle = paint.tok.raised;
        ctx.fillRect(x, base - maxH, w, maxH);
        ctx.fillStyle = color;
        const r = Math.min(4 * unit, w / 2, h);
        ctx.beginPath();
        ctx.moveTo(x, base);
        ctx.lineTo(x, base - h + r);
        ctx.arcTo(x, base - h, x + r, base - h, r);
        ctx.arcTo(x + w, base - h, x + w, base - h + r, r);
        ctx.lineTo(x + w, base);
        ctx.closePath();
        ctx.fill();
        text(`${s.shown[i]}${beat.unit ? ` ${beat.unit}` : ""}`, x + w / 2, base - maxH - box.h * 0.04, Math.min(box.h * 0.08, slot * 0.3), 700, paint.tok.ink);
        text(b.label, x + w / 2, base + box.h * 0.06, Math.min(box.h * 0.07, slot * 0.28), 500, paint.tok["ink-body"]);
      });
      label(box.y + box.h * 0.04);
      break;
    }
    case "timer": {
      const s = st as Extract<BeatState, { kind: "timer" }>;
      const r = Math.min(box.w, box.h) * 0.3;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = paint.tok.raised;
      ctx.fill();
      if (s.fraction > 0) {
        // The sector starts at the top and goes clockwise.
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * s.fraction);
        ctx.closePath();
        ctx.fillStyle = withAlpha(color, 0.9);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = paint.tok["ink-muted"];
      ctx.lineWidth = Math.max(2, unit * 0.6);
      ctx.stroke();
      text(beat.text, cx, cy + r * 1.35, Math.min(box.h * 0.1, box.w * 0.07), 700, paint.tok.ink);
      label(box.y + box.h * 0.06);
      break;
    }
    case "dial": {
      const s = st as Extract<BeatState, { kind: "dial" }>;
      const r = Math.min(box.w, box.h) * 0.3;
      // Left half is night, right half is day; canvas angles run from the right, clockwise.
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI / 2, (3 * Math.PI) / 2);
      ctx.closePath();
      // Night reads dark in both themes: the edge colour, not the ink (which is light in the dark theme).
      ctx.fillStyle = paint.tok.edge;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, r, (3 * Math.PI) / 2, Math.PI / 2);
      ctx.closePath();
      ctx.fillStyle = cinemaColor("marker", paint.tok);
      ctx.fill();
      const a = (s.angleDeg * Math.PI) / 180 - Math.PI / 2;
      ctx.beginPath();
      // The hand has a thin outline of the surface colour, so it shows on both halves.
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * r * 0.86, cy + Math.sin(a) * r * 0.86);
      ctx.lineCap = "round";
      ctx.strokeStyle = paint.tok.surface;
      ctx.lineWidth = Math.max(3, unit * 1.4) + Math.max(2, unit * 0.8);
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(3, unit * 1.4);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(3, unit * 1.6), 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      const under = cy + r + box.h * 0.08;
      text(beat.nightLabel, cx - r / 2, under, Math.min(box.h * 0.07, r * 0.3), 600, paint.tok.ink);
      text(beat.dayLabel, cx + r / 2, under, Math.min(box.h * 0.07, r * 0.3), 600, paint.tok.ink);
      label(box.y + box.h * 0.06);
      break;
    }
    case "diagram": {
      const s = st as Extract<BeatState, { kind: "diagram" }>;
      const nodes = beat.nodes;
      const n = nodes.length;
      // A row when the box is wide, a column when it is tall.
      const wide = box.w >= box.h;
      const slot = wide ? box.w / n : box.h / n;
      const nw = wide ? slot * 0.72 : box.w * 0.6;
      const nh = wide ? box.h * 0.3 : slot * 0.72;
      const centre = (i: number) => (wide ? { x: box.x + slot * (i + 0.5), y: cy } : { x: cx, y: box.y + slot * (i + 0.5) });
      const half = { x: nw / 2, y: nh / 2 };
      // The point where a line from a box's centre towards `to` leaves its edge.
      const edgeToward = (from: { x: number; y: number }, to: { x: number; y: number }) => {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const k = Math.min(dx === 0 ? Infinity : half.x / Math.abs(dx), dy === 0 ? Infinity : half.y / Math.abs(dy));
        return { x: from.x + dx * k, y: from.y + dy * k };
      };
      beat.edges.forEach(([a, b], j) => {
        const p = s.edges[j];
        if (p <= 0) return;
        const from = edgeToward(centre(a), centre(b));
        const to = edgeToward(centre(b), centre(a));
        const tip = { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p };
        const ang = Math.atan2(to.y - from.y, to.x - from.x);
        const head = unit * 2.2;
        ctx.strokeStyle = paint.tok["ink-body"];
        ctx.lineWidth = Math.max(2, unit * 0.45);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(tip.x, tip.y);
        // The arrow's head appears when the line reaches its box.
        if (p > 0.9) {
          ctx.moveTo(to.x - head * Math.cos(ang - 0.45), to.y - head * Math.sin(ang - 0.45));
          ctx.lineTo(to.x, to.y);
          ctx.lineTo(to.x - head * Math.cos(ang + 0.45), to.y - head * Math.sin(ang + 0.45));
        }
        ctx.stroke();
      });
      nodes.forEach((name, i) => {
        const g = s.nodes[i];
        if (g <= 0) return;
        const c = centre(i);
        const sc = 0.9 + 0.1 * g;
        ctx.save();
        ctx.globalAlpha = g;
        ctx.translate(c.x, c.y);
        ctx.scale(sc, sc);
        ctx.fillStyle = paint.tok.surface;
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(2, unit * 0.5);
        boxPath(ctx, -half.x, -half.y, nw, nh, unit * 1.4);
        ctx.fill();
        ctx.stroke();
        text(name, 0, 0, Math.min(nh * 0.4, nw / Math.max(1, name.length) * 1.7), 700, paint.tok.ink);
        ctx.restore();
      });
      label(box.y + box.h * 0.04);
      break;
    }
  }
  ctx.restore();
}

/** A rectangle with round corners, as a path. */
function boxPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}
