"use client";

/**
 * Draws a scene's annotations over the stage at one time in the scene, and lets the author
 * select, drag and resize them. All drawing rules (timing, sketch motion, geometry, limits)
 * live in lib/annotations so the export and the preview agree.
 */
import React, { useRef, useState } from "react";
import type { AnnotationColor, StageAnnotation } from "@/types/annotation";
import {
  MARKER_HEX,
  annotationLabel,
  arrowHeadPath,
  dragAnnotationHandle,
  isVisibleAt,
  kindDef,
  moveAnnotation,
  opacityAt,
  outlinePath,
  sketchProgress,
  type AnnotationHandle,
} from "@/lib/annotations/annotations";

type Tokens = Record<"ground" | "surface" | "raised" | "ink" | "edge" | "accent" | "danger" | "ok", string>;

interface Props {
  annotations: StageAnnotation[];
  /** Milliseconds from the start of the scene. */
  timeMs: number;
  /** The stage's brand tokens for its light or dark theme. */
  tokens: Tokens;
  /** Stage width / height. */
  aspect: number;
  /** No sketch drawing and no fades, only the finished look: reduced motion, or paused for editing. */
  still?: boolean;
  interactive?: boolean;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** One annotation being dragged; called on every move, for the preview only. */
  onChange?: (a: StageAnnotation) => void;
  /** The finished edit: the end of a drag, or a key nudge. This is the one to save. */
  onCommit?: (a: StageAnnotation) => void;
  onDelete?: (id: string) => void;
}

export function colorOf(c: AnnotationColor | undefined, t: Tokens): string {
  if (!c) return "transparent";
  return c === "marker" ? MARKER_HEX : t[c];
}

interface Drag {
  id: string;
  handle: AnnotationHandle | "move";
  x: number;
  y: number;
  start: StageAnnotation;
}

export function AnnotationLayer({
  annotations,
  timeMs: time,
  tokens,
  aspect,
  still = false,
  interactive = false,
  selectedId = null,
  onSelect,
  onChange,
  onCommit,
  onDelete,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const last = useRef<StageAnnotation | null>(null);
  const [dragging, setDragging] = useState(false);
  const viewH = 100 / aspect;
  const visible = annotations.filter((a) => isVisibleAt(a, time) || (interactive && a.id === selectedId));
  if (!visible.length) return null;

  /** Opacity now; an off-time annotation shows as a faint ghost only while it is selected for editing. */
  const alpha = (a: StageAnnotation) => {
    if (!isVisibleAt(a, time)) return a.opacity * 0.35;
    return still ? a.opacity : opacityAt(a, time);
  };
  const progress = (a: StageAnnotation) => (still || !isVisibleAt(a, time) ? 1 : sketchProgress(a, time));

  const startDrag = (a: StageAnnotation, handle: Drag["handle"]) => (e: React.PointerEvent) => {
    if (!interactive || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect?.(a.id);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag.current = { id: a.id, handle, x: e.clientX, y: e.clientY, start: a };
    setDragging(true);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const box = ref.current?.getBoundingClientRect();
    if (!d || !box || !box.width) return;
    const dx = ((e.clientX - d.x) / box.width) * 100;
    const dy = ((e.clientY - d.y) / box.height) * 100;
    const next = d.handle === "move" ? moveAnnotation(d.start, dx, dy) : dragAnnotationHandle(d.start, d.handle, dx, dy);
    last.current = next;
    onChange?.(next);
  };
  const endDrag = () => {
    if (drag.current && last.current) onCommit?.(last.current);
    drag.current = null;
    last.current = null;
    setDragging(false);
  };
  const onKey = (a: StageAnnotation) => (e: React.KeyboardEvent) => {
    if (!interactive) return;
    const step = e.shiftKey ? 5 : 1;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (arrows[e.key]) {
      e.preventDefault();
      e.stopPropagation();
      const [dx, dy] = arrows[e.key];
      onCommit?.(e.altKey ? dragAnnotationHandle(a, "resize", dx, dy) : moveAnnotation(a, dx, dy));
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      e.stopPropagation();
      onDelete?.(a.id);
    } else if (e.key === "Escape") {
      e.stopPropagation();
      onSelect?.(null);
    }
  };

  const svgShapes = visible.filter((a) => ["arrow", "line", "rectangle", "ellipse"].includes(a.kind));

  return (
    <div
      ref={ref}
      className="pointer-events-none absolute inset-0 z-[32]"
      data-annotations=""
      onPointerMove={dragging ? onMove : undefined}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      {/* Box annotations drawn with HTML: spotlight, blur, pixelate, highlight, callouts. */}
      {visible
        .filter((a) => !svgShapes.includes(a))
        .map((a) => {
          const box: React.CSSProperties = { left: `${a.x}%`, top: `${a.y}%`, width: `${a.w}%`, height: `${a.h}%`, opacity: alpha(a) };
          if (a.kind === "spotlight") {
            return (
              <div
                key={a.id}
                className="absolute rounded-[1.2cqw]"
                style={{ ...box, opacity: 1, boxShadow: `0 0 0 300cqw rgba(0, 0, 0, ${(a.dim ?? 0.6) * (alpha(a) / a.opacity || 0)})` }}
              />
            );
          }
          if (a.kind === "blur" || a.kind === "pixelate") {
            const amt = `${a.amount ?? 1.2}cqw`;
            return (
              <div
                key={a.id}
                className="absolute overflow-hidden"
                style={{
                  ...box,
                  opacity: 1,
                  backdropFilter: `blur(${a.kind === "blur" ? amt : `calc(${amt} * 0.8)`})`,
                  WebkitBackdropFilter: `blur(${a.kind === "blur" ? amt : `calc(${amt} * 0.8)`})`,
                  // Pixelate in the preview: a heavy blur under a block grid. The video renderer draws real blocks.
                  backgroundImage:
                    a.kind === "pixelate"
                      ? `linear-gradient(rgba(0,0,0,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(0,0,0,0.08) 1px, transparent 1px)`
                      : undefined,
                  backgroundSize: a.kind === "pixelate" ? `${amt} ${amt}` : undefined,
                }}
              />
            );
          }
          if (a.kind === "highlight") {
            return <div key={a.id} className="absolute rounded-[0.3cqw]" style={{ ...box, background: colorOf(a.color, tokens), mixBlendMode: "multiply" }} />;
          }
          // Callout
          const style = a.calloutStyle ?? "speech";
          const fill = style === "text" ? "transparent" : colorOf(a.fill ?? "surface", tokens);
          const tail = a.calloutTail ?? "bottom-left";
          return (
            <div
              key={a.id}
              className="absolute flex items-center justify-center"
              style={{
                ...box,
                background: fill,
                color: colorOf(a.color, tokens),
                border: style === "text" ? undefined : `${Math.max(0.1, a.stroke * 0.5)}cqw solid ${colorOf(a.color, tokens)}`,
                borderRadius: style === "pill" ? "999px" : style === "box" ? "0.4cqw" : "1.4cqw",
                padding: "0.6cqw 1.2cqw",
                fontSize: `${a.fontSize ?? 2.4}cqw`,
                lineHeight: 1.35,
                fontWeight: 600,
                textAlign: "center",
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
                boxShadow: style === "text" ? undefined : "0 0.6cqw 1.6cqw rgba(0,0,0,0.18)",
                textShadow: style === "text" ? "0 0.15cqw 0.5cqw rgba(0,0,0,0.35)" : undefined,
              }}
            >
              <span dir="auto">{a.text}</span>
              {style === "speech" && (
                <span
                  aria-hidden
                  className="absolute h-[1.6cqw] w-[1.6cqw] rotate-45"
                  style={{
                    background: fill,
                    [tail.startsWith("bottom") ? "bottom" : "top"]: "-0.85cqw",
                    [tail.endsWith("left") ? "left" : "right"]: "18%",
                    borderRight: tail.startsWith("bottom") ? `${Math.max(0.1, a.stroke * 0.5)}cqw solid ${colorOf(a.color, tokens)}` : undefined,
                    borderBottom: tail.startsWith("bottom") ? `${Math.max(0.1, a.stroke * 0.5)}cqw solid ${colorOf(a.color, tokens)}` : undefined,
                    borderLeft: tail.startsWith("top") ? `${Math.max(0.1, a.stroke * 0.5)}cqw solid ${colorOf(a.color, tokens)}` : undefined,
                    borderTop: tail.startsWith("top") ? `${Math.max(0.1, a.stroke * 0.5)}cqw solid ${colorOf(a.color, tokens)}` : undefined,
                  }}
                />
              )}
            </div>
          );
        })}

      {/* Arrows, lines and outline shapes, with sketch motion drawn by the stroke dash. */}
      {svgShapes.length > 0 && (
        <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 100 ${viewH}`} preserveAspectRatio="none" aria-hidden>
          {svgShapes.map((a) => {
            const p = progress(a);
            const color = colorOf(a.color, tokens);
            const common = {
              stroke: color,
              strokeWidth: a.stroke,
              strokeLinecap: "round" as const,
              strokeLinejoin: "round" as const,
            };
            const head = arrowHeadPath(a, viewH);
            return (
              <g key={a.id} opacity={alpha(a)}>
                {a.fill && kindDef(a.kind).shape === "box" && (
                  <path d={outlinePath({ ...a, sketch: false }, viewH)} fill={colorOf(a.fill, tokens)} fillOpacity={0.18 * p} stroke="none" />
                )}
                <path
                  d={outlinePath(a, viewH)}
                  fill="none"
                  {...common}
                  pathLength={1}
                  strokeDasharray={p < 1 ? "1 1" : undefined}
                  strokeDashoffset={p < 1 ? 1 - p : undefined}
                />
                {head && <path d={head} fill="none" {...common} opacity={p >= 0.92 ? 1 : 0} />}
              </g>
            );
          })}
        </svg>
      )}

      {/* Hit areas, outlines and handles for editing. */}
      {interactive &&
        visible.map((a) => {
          const selected = a.id === selectedId;
          const line = kindDef(a.kind).shape === "line";
          const left = Math.min(a.x, a.x + a.w);
          const top = Math.min(a.y, a.y + a.h);
          const hit: React.CSSProperties = line
            ? { left: `${left - 1}%`, top: `${top - 1.6}%`, width: `${Math.abs(a.w) + 2}%`, height: `${Math.abs(a.h) + 3.2}%` }
            : { left: `${a.x}%`, top: `${a.y}%`, width: `${a.w}%`, height: `${a.h}%` };
          const handle = (h: AnnotationHandle, x: number, y: number) => (
            <span
              key={h}
              role="presentation"
              onPointerDown={startDrag(a, h)}
              className="pointer-events-auto absolute z-[2] h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-sm border border-accent-ink bg-accent"
              style={{ left: `${x}%`, top: `${y}%`, cursor: h === "resize" ? "nwse-resize" : "crosshair" }}
            />
          );
          return (
            <React.Fragment key={a.id}>
              <div
                role="button"
                tabIndex={0}
                aria-label={`${annotationLabel(a)} annotation${selected ? ", selected" : ""}`}
                aria-pressed={selected}
                data-annotation={a.id}
                title={`${annotationLabel(a)}: drag to move`}
                onPointerDown={startDrag(a, "move")}
                onKeyDown={onKey(a)}
                onFocus={() => !selected && onSelect?.(a.id)}
                className={`pointer-events-auto absolute outline-none ${dragging && selected ? "cursor-grabbing" : "cursor-grab"}`}
                style={{
                  ...hit,
                  outline: selected ? "1.5px solid var(--accent)" : undefined,
                  outlineOffset: 2,
                  borderRadius: 4,
                }}
              />
              {selected &&
                (line
                  ? [handle("start", a.x, a.y), handle("end", a.x + a.w, a.y + a.h)]
                  : [handle("resize", a.x + a.w, a.y + a.h)])}
            </React.Fragment>
          );
        })}
    </div>
  );
}
