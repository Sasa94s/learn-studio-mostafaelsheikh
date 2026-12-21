"use client";

/**
 * The Annotations panel: add callouts, arrows, shapes, highlights, spotlights and blur or
 * pixelate boxes, set when each one is on screen, and edit the selected one. The playhead here
 * is the scene time the stage shows; the timeline replaces it when it lands.
 */
import React from "react";
import { ArrowDown, ArrowUp, Copy, Pause, Play, Plus, SkipBack, Trash2 } from "lucide-react";
import type { AnnotationColor, AnnotationKind, AnnotationPayload, StageAnnotation } from "@/types/annotation";
import {
  ANNOTATION_COLORS,
  ANNOTATION_KINDS,
  ANNOTATION_LIMITS,
  CALLOUT_STYLES,
  annotationEnd,
  annotationLabel,
  formatTime,
  graphemes,
  isVisibleAt,
  kindDef,
} from "@/lib/annotations/annotations";

interface Props {
  /** The scene's annotations, back to front. */
  annotations: StageAnnotation[];
  /** Why there is nothing to annotate (no lesson picked), or null. */
  unavailable?: string | null;
  sceneTitle?: string;
  onAdd: (kind: AnnotationKind) => void;
  onUpdate: (id: string, patch: Partial<AnnotationPayload> & { name?: string }) => void;
  onTiming: (id: string, startMs: number, durationMs: number) => void;
  onRemove: (id: string) => void;
  onDuplicate: (id: string) => void;
  onRestack: (id: string, dir: 1 | -1) => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Playhead, in ms from the scene start, and the playhead's range. */
  timeMs: number;
  spanMs: number;
  onTime: (ms: number) => void;
  playing: boolean;
  onPlay: (playing: boolean) => void;
  canWrite: boolean;
}

const input = "w-full rounded border border-edge bg-raised px-1.5 py-1 text-xs text-ink";
const btn = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-1.5 py-1 text-xs text-ink hover:border-accent disabled:opacity-40";

function Num({
  label,
  value,
  min,
  max,
  step = 0.1,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  return (
    <label className="block text-[11px] text-ink-muted">
      {label}
      <input
        type="number"
        className={input}
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => e.target.value !== "" && onChange(Number(e.target.value))}
      />
    </label>
  );
}

function ColorSelect({
  label,
  value,
  onChange,
  allowNone,
  disabled,
}: {
  label: string;
  value: AnnotationColor | undefined;
  onChange: (v: AnnotationColor | undefined) => void;
  allowNone?: boolean;
  disabled?: boolean;
}) {
  return (
    <label className="block text-[11px] text-ink-muted">
      {label}
      <select
        className={input}
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value ? (e.target.value as AnnotationColor) : undefined)}
      >
        {allowNone && <option value="">None</option>}
        {ANNOTATION_COLORS.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AnnotationsPanel({
  annotations,
  unavailable = null,
  sceneTitle,
  onAdd,
  onUpdate,
  onTiming,
  onRemove,
  onDuplicate,
  onRestack,
  selectedId,
  onSelect,
  timeMs: time,
  spanMs: span,
  onTime,
  playing,
  onPlay,
  canWrite,
}: Props) {
  const sel = annotations.find((a) => a.id === selectedId) ?? null;
  const full = annotations.length >= ANNOTATION_LIMITS.count;
  const L = ANNOTATION_LIMITS;
  const patch = (p: Partial<AnnotationPayload> & { name?: string }) => sel && onUpdate(sel.id, p);
  const sec = (ms: number) => Math.round(ms / 100) / 10;

  if (unavailable) return <p className="text-xs text-ink-muted">{unavailable}</p>;

  return (
    <div className="space-y-3 text-xs">
      {sceneTitle && (
        <div className="text-ink-muted">
          Scene: <strong className="text-ink">{sceneTitle}</strong>
        </div>
      )}
      {/* Playhead */}
      <div className="space-y-1">
        <div className="flex items-center gap-1.5">
          <button type="button" className={btn} aria-label="Back to the start" title="Back to the start" onClick={() => onTime(0)}>
            <SkipBack className="h-3 w-3" />
          </button>
          <button
            type="button"
            className={btn}
            aria-label={playing ? "Pause" : "Play the annotations"}
            title={playing ? "Pause" : "Play the annotations"}
            onClick={() => onPlay(!playing)}
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          </button>
          <span className="font-mono text-ink">
            {formatTime(time)} / {formatTime(span)}
          </span>
        </div>
        <input
          type="range"
          aria-label="Scene time"
          className="w-full accent-[var(--accent)]"
          min={0}
          max={span}
          step={50}
          value={Math.min(time, span)}
          onChange={(e) => onTime(Number(e.target.value))}
        />
      </div>

      {/* Add */}
      <div>
        <div className="mb-1 font-medium text-ink-muted">Add at {formatTime(time)}</div>
        <div className="flex flex-wrap gap-1">
          {ANNOTATION_KINDS.map((k) => (
            <button key={k.id} type="button" className={btn} title={k.note} disabled={!canWrite || full} onClick={() => onAdd(k.id)}>
              <Plus className="h-3 w-3" />
              {k.label}
            </button>
          ))}
        </div>
        {full && <p className="mt-1 text-ink-muted">This scene has the most annotations it can hold ({L.count}).</p>}
      </div>

      {/* List */}
      <ul className="max-h-40 space-y-0.5 overflow-auto rounded border border-line p-1" aria-label="Annotations, back to front">
        {annotations.length === 0 && <li className="p-1 text-ink-muted">No annotations yet.</li>}
        {annotations.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              onClick={() => {
                onSelect(a.id);
                if (!isVisibleAt(a, time)) onTime(a.startMs);
              }}
              aria-pressed={a.id === selectedId}
              className={`flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left ${
                a.id === selectedId ? "bg-accent text-accent-ink" : "text-ink hover:bg-raised"
              }`}
            >
              <span className="truncate" dir="auto">
                {annotationLabel(a)}
              </span>
              <span className="shrink-0 font-mono opacity-80">
                {formatTime(a.startMs)}–{formatTime(annotationEnd(a))}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {/* Inspector */}
      {sel && (
        <fieldset className="space-y-2 rounded border border-line p-2" disabled={!canWrite}>
          <legend className="px-1 font-medium text-ink">{kindDef(sel.kind).label}</legend>
          <div className="flex flex-wrap gap-1">
            <button type="button" className={btn} onClick={() => onDuplicate(sel.id)} disabled={full}>
              <Copy className="h-3 w-3" /> Duplicate
            </button>
            <button type="button" className={btn} title="Bring forward" aria-label="Bring forward" onClick={() => onRestack(sel.id, 1)}>
              <ArrowUp className="h-3 w-3" />
            </button>
            <button type="button" className={btn} title="Send backward" aria-label="Send backward" onClick={() => onRestack(sel.id, -1)}>
              <ArrowDown className="h-3 w-3" />
            </button>
            <button
              type="button"
              className={btn}
              onClick={() => {
                onRemove(sel.id);
                onSelect(null);
              }}
            >
              <Trash2 className="h-3 w-3" /> Delete
            </button>
          </div>
          <label className="block text-[11px] text-ink-muted">
            Name
            <input
              className={input}
              defaultValue={sel.name}
              key={sel.id}
              maxLength={L.nameChars * 4}
              placeholder={kindDef(sel.kind).label}
              onBlur={(e) => e.target.value !== sel.name && patch({ name: e.target.value })}
            />
          </label>
          {sel.kind === "callout" && (
            <>
              <label className="block text-[11px] text-ink-muted">
                Text ({graphemes(sel.text ?? "").length}/{L.textChars})
                <textarea
                  className={`${input} min-h-[3.5rem]`}
                  dir="auto"
                  value={sel.text ?? ""}
                  onChange={(e) => patch({ text: e.target.value })}
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-[11px] text-ink-muted">
                  Style
                  <select className={input} value={sel.calloutStyle} onChange={(e) => patch({ calloutStyle: e.target.value as StageAnnotation["calloutStyle"] })}>
                    {CALLOUT_STYLES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                {sel.calloutStyle === "speech" && (
                  <label className="block text-[11px] text-ink-muted">
                    Tail
                    <select className={input} value={sel.calloutTail} onChange={(e) => patch({ calloutTail: e.target.value as StageAnnotation["calloutTail"] })}>
                      <option value="bottom-left">Bottom left</option>
                      <option value="bottom-right">Bottom right</option>
                      <option value="top-left">Top left</option>
                      <option value="top-right">Top right</option>
                    </select>
                  </label>
                )}
                <Num label="Text size (% of width)" value={sel.fontSize ?? 2.4} min={L.fontSize.min} max={L.fontSize.max} onChange={(v) => patch({ fontSize: v })} />
              </div>
            </>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Num label="Start (s)" value={sec(sel.startMs)} min={0} max={L.maxMs / 1000} onChange={(v) => onTiming(sel.id, v * 1000, sel.durationMs)} />
            <Num label="Duration (s)" value={sec(sel.durationMs)} min={0.2} max={L.maxMs / 1000} onChange={(v) => onTiming(sel.id, sel.startMs, v * 1000)} />
            <Num label="Fade (s)" value={sec(sel.fadeMs)} min={0} max={L.fadeMs.max / 1000} onChange={(v) => patch({ fadeMs: v * 1000 })} />
            <Num label="Opacity" value={sel.opacity} min={L.opacity.min} max={1} step={0.05} onChange={(v) => patch({ opacity: v })} />
            {sel.kind !== "blur" && sel.kind !== "pixelate" && sel.kind !== "spotlight" && (
              <ColorSelect label={sel.kind === "callout" ? "Text and border" : "Color"} value={sel.color} onChange={(v) => v && patch({ color: v })} />
            )}
            {(sel.kind === "callout" || sel.kind === "rectangle" || sel.kind === "ellipse") && (
              <ColorSelect label="Fill" value={sel.fill} allowNone={sel.kind !== "callout"} onChange={(v) => patch({ fill: v })} />
            )}
            {["arrow", "line", "rectangle", "ellipse", "callout"].includes(sel.kind) && (
              <Num label="Stroke (% of width)" value={sel.stroke} min={L.stroke.min} max={L.stroke.max} step={0.05} onChange={(v) => patch({ stroke: v })} />
            )}
            {(sel.kind === "blur" || sel.kind === "pixelate") && (
              <Num label={sel.kind === "blur" ? "Blur (% of width)" : "Block size (% of width)"} value={sel.amount ?? 1.2} min={L.amount.min} max={L.amount.max} onChange={(v) => patch({ amount: v })} />
            )}
            {sel.kind === "spotlight" && <Num label="Dim the rest" value={sel.dim ?? 0.6} min={L.dim.min} max={L.dim.max} step={0.05} onChange={(v) => patch({ dim: v })} />}
          </div>
          {kindDef(sel.kind).sketchable && (
            <div className="grid grid-cols-2 items-end gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-ink">
                <input type="checkbox" checked={sel.sketch === true} onChange={(e) => patch({ sketch: e.target.checked })} />
                Sketch motion
              </label>
              {sel.sketch && (
                <Num label="Draw in (s)" value={sec(sel.sketchMs ?? 800)} min={L.sketchMs.min / 1000} max={L.sketchMs.max / 1000} onChange={(v) => patch({ sketchMs: v * 1000 })} />
              )}
            </div>
          )}
          <p className="text-[11px] text-ink-muted">
            Drag on the stage to move it{kindDef(sel.kind).shape === "line" ? ", or drag an end" : ", or the corner to resize"}. Arrow keys nudge (Shift: 5%), Alt+arrows
            resize, Delete removes.
          </p>
        </fieldset>
      )}
    </div>
  );
}
