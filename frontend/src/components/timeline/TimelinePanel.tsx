"use client";

/**
 * The Timeline panel: the lesson's scenes, and the current scene's tracks and clips. Click the
 * ruler to move the playhead, drag a clip to move it, drag its edges to trim it. Edits snap
 * to clip edges, markers and the playhead, and each one is a single undo step.
 */
import React, { useEffect, useRef, useState } from "react";
import type { MediaItem } from "@/types/media";
import { MEDIA_DRAG_TYPE, dropItem } from "@/lib/media/timelineClips";
import { ChevronLeft, ChevronRight, Eye, EyeOff, Flag, Lock, Pause, Play, Plus, Redo2, Scissors, Snowflake, Trash2, Undo2, Unlock, Volume2, VolumeX } from "lucide-react";
import type { Clip, Marker, Scene, Track, TransitionType } from "@/types/timeline";
import {
  TRANSITION_TYPES, addScene, clipEnd, createScene, insertFreezeFrame, locateClip, moveClip, moveScene, newId, removeScene,
  rippleDeleteClip, setClipSpeed, snapTime, splitClip, trimClip, updateScene, updateTrack,
} from "@/lib/timeline";
import { LAYER_LABELS } from "@/lib/stage/layout";
import type { BuiltinLayerId } from "@/types/blueprint";
import { useStudioScene } from "./useStudioScene";

const LABEL_W = 132;
const SNAP_PX = 6;
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

export function formatTime(ms: number): string {
  const t = Math.max(0, Math.round(ms));
  const m = Math.floor(t / 60000);
  const s = Math.floor((t % 60000) / 1000);
  const cs = Math.floor((t % 1000) / 10);
  return `${m}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function trackLabel(track: Track): string {
  if (track.kind === "stage-layer") {
    const first = track.clips[0];
    const layer = first?.kind === "stage-layer" ? (first as Clip<"stage-layer">).payload.layerId : null;
    if (layer) return LAYER_LABELS[layer as BuiltinLayerId] ?? layer;
  }
  return track.name;
}

function clipLabel(clip: Clip): string {
  if (clip.label) return clip.label;
  if (clip.kind === "stage-layer") { const id = (clip as Clip<"stage-layer">).payload.layerId; return LAYER_LABELS[id as BuiltinLayerId] ?? id; }
  if (clip.kind === "caption") return (clip as Clip<"caption">).payload.text || "Caption";
  return clip.kind;
}

type Drag = { clipId: string; mode: "move" | "start" | "end"; x0: number; startMs: number; endMs: number; trackId: string; dx: number };

export function TimelinePanel({ mediaItems = [] }: { mediaItems?: MediaItem[] } = {}) {
  const st = useStudioScene();
  const { scene, video, timeMs, canEdit } = st;
  const [pxPerSec, setPxPerSec] = useState(80);
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const msToPx = (ms: number) => (ms / 1000) * pxPerSec;
  const pxToMs = (px: number) => Math.round((px / pxPerSec) * 1000);
  const threshold = pxToMs(SNAP_PX);

  // Undo and redo work anywhere on the canvas, except while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [st]);

  if (!st.lesson) return <p className="p-3 text-xs text-ink-muted">Select a lesson in Course &amp; Concepts to edit its video.</p>;

  if (!scene) {
    return (
      <div className="space-y-2 p-3 text-xs text-ink-muted">
        <p>This lesson has no scenes yet. A scene is one part of the lesson video, with its own tracks and clips.</p>
        {canEdit ? (
          <button type="button" className="rounded border border-edge bg-raised px-2 py-1 text-ink hover:border-accent" onClick={st.ensureScene}>
            <Plus className="mr-1 inline h-3 w-3" />
            Add the first scene
          </button>
        ) : null}
      </div>
    );
  }

  const sceneIndex = video.scenes.findIndex((s) => s.id === scene.id);
  const sel = selected ? locateClip(scene, selected) : null;
  const widthPx = msToPx(scene.durationMs) + 40;
  const btn = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-1.5 py-0.5 text-[11px] text-ink hover:border-accent disabled:opacity-40 disabled:hover:border-edge";

  const edit = (fn: (s: Scene) => Scene) => st.editScene(fn);

  const onClipPointerDown = (e: React.PointerEvent, clip: Clip, track: Track, mode: Drag["mode"]) => {
    e.stopPropagation();
    setSelected(clip.id);
    if (!canEdit || track.locked || e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ clipId: clip.id, mode, x0: e.clientX, startMs: clip.startMs, endMs: clipEnd(clip), trackId: track.id, dx: 0 });
  };

  const dragPreview = (clip: Clip): { startMs: number; endMs: number } => {
    if (!drag || drag.clipId !== clip.id) return { startMs: clip.startMs, endMs: clipEnd(clip) };
    const d = pxToMs(drag.dx);
    if (drag.mode === "move") {
      const s = snapTime(scene, Math.max(0, drag.startMs + d), threshold, { playheadMs: timeMs, ignoreClipId: clip.id });
      return { startMs: s, endMs: s + (drag.endMs - drag.startMs) };
    }
    if (drag.mode === "start") return { startMs: snapTime(scene, Math.max(0, drag.startMs + d), threshold, { playheadMs: timeMs, ignoreClipId: clip.id }), endMs: drag.endMs };
    return { startMs: drag.startMs, endMs: snapTime(scene, drag.endMs + d, threshold, { playheadMs: timeMs, ignoreClipId: clip.id }) };
  };

  const finishDrag = () => {
    if (!drag) return;
    const at = locateClip(scene, drag.clipId);
    if (at && drag.dx !== 0) {
      const p = dragPreview(at.clip);
      if (drag.mode === "move") edit((s) => moveClip(s, drag.clipId, p.startMs));
      else if (drag.mode === "start") edit((s) => trimClip(s, drag.clipId, "start", p.startMs));
      else edit((s) => trimClip(s, drag.clipId, "end", p.endMs));
    }
    setDrag(null);
  };

  const seekFromEvent = (e: React.PointerEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    st.setTimeMs(Math.min(scene.durationMs, pxToMs(e.clientX - rect.left)));
  };

  const splitAtPlayhead = () => {
    if (!sel) return;
    edit((s) => splitClip(s, sel.clip.id, timeMs).scene);
  };

  const addMarker = () =>
    edit((s) => ({ ...s, markers: [...s.markers, { id: newId("marker"), kind: "marker", timeMs, label: `Marker ${s.markers.length + 1}`, payload: {} } as Marker].sort((a, b) => a.timeMs - b.timeMs) }));

  const setTransition = (type: TransitionType) =>
    edit((s) => {
      if (type === "cut") {
        const { transitionIn: _drop, ...rest } = s;
        void _drop;
        return rest;
      }
      return { ...s, transitionIn: { type, durationMs: s.transitionIn?.durationMs || 500, scope: s.transitionIn?.scope ?? "scene", layerIds: s.transitionIn?.layerIds } };
    });

  const newScene = () => {
    const s = createScene({ title: `Scene ${video.scenes.length + 1}`, presetId: scene.presetId ?? st.lesson?.presetId });
    st.setVideo(addScene(video, s, sceneIndex + 1));
    st.selectScene(s.id);
  };

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className="flex h-full min-h-0 flex-col text-xs outline-none"
      onKeyDown={(e) => {
        if (!sel || !canEdit) return;
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          edit((s) => rippleDeleteClip(s, sel.clip.id));
          setSelected(null);
        } else if (e.key.toLowerCase() === "s" && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          splitAtPlayhead();
        }
      }}
    >
      {/* Scenes */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-edge px-2 py-1" role="tablist" aria-label="Scenes">
        {video.scenes.map((s, i) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={s.id === scene.id}
            type="button"
            onClick={() => st.selectScene(s.id)}
            className={`shrink-0 rounded px-2 py-0.5 ${s.id === scene.id ? "bg-accent text-accent-ink" : "bg-raised text-ink hover:border-accent"} border border-edge`}
            title={`${s.title} (${formatTime(s.durationMs)})`}
          >
            {i + 1}. {s.title}
          </button>
        ))}
        {canEdit ? (
          <>
            <button type="button" className={btn} onClick={newScene} title="Add a scene after this one">
              <Plus className="h-3 w-3" /> Scene
            </button>
            <button type="button" className={btn} disabled={sceneIndex <= 0} onClick={() => st.setVideo(moveScene(video, scene.id, sceneIndex - 1))} aria-label="Move scene left">
              <ChevronLeft className="h-3 w-3" />
            </button>
            <button type="button" className={btn} disabled={sceneIndex >= video.scenes.length - 1} onClick={() => st.setVideo(moveScene(video, scene.id, sceneIndex + 1))} aria-label="Move scene right">
              <ChevronRight className="h-3 w-3" />
            </button>
            <input
              aria-label="Scene title"
              className="w-28 rounded border border-edge bg-surface px-1 py-0.5 text-ink"
              value={scene.title}
              onChange={(e) => st.setVideo(updateScene(video, scene.id, (s) => ({ ...s, title: e.target.value.slice(0, 80) })))}
            />
            <button type="button" className={btn} onClick={() => st.setVideo(removeScene(video, scene.id))} aria-label="Delete scene" title="Delete scene">
              <Trash2 className="h-3 w-3" />
            </button>
          </>
        ) : null}
      </div>

      {/* Transport and tools */}
      <div className="flex flex-wrap items-center gap-1 border-b border-edge px-2 py-1">
        <button type="button" className={btn} onClick={() => st.setPlaying(!st.playing)} aria-label={st.playing ? "Pause" : "Play"}>
          {st.playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
        </button>
        <span className="font-mono tabular-nums text-ink" aria-label="Playhead">
          {formatTime(timeMs)} / {formatTime(scene.durationMs)}
        </span>
        <span className="mx-1 h-4 w-px bg-edge" />
        <button type="button" className={btn} disabled={!st.canUndo} onClick={st.undo} title="Undo (⌘Z / Ctrl+Z)" aria-label="Undo">
          <Undo2 className="h-3 w-3" />
        </button>
        <button type="button" className={btn} disabled={!st.canRedo} onClick={st.redo} title="Redo (⇧⌘Z / Ctrl+Shift+Z)" aria-label="Redo">
          <Redo2 className="h-3 w-3" />
        </button>
        <button type="button" className={btn} disabled={!canEdit || !sel} onClick={splitAtPlayhead} title="Split the selected clip at the playhead (S)">
          <Scissors className="h-3 w-3" /> Split
        </button>
        <button
          type="button"
          className={btn}
          disabled={!canEdit || !sel}
          onClick={() => {
            if (!sel) return;
            edit((s) => rippleDeleteClip(s, sel.clip.id));
            setSelected(null);
          }}
          title="Delete the selected clip and close the gap (Delete)"
        >
          <Trash2 className="h-3 w-3" /> Ripple delete
        </button>
        <label className="inline-flex items-center gap-1 text-ink-muted">
          Speed
          <select
            className="rounded border border-edge bg-surface px-1 py-0.5 text-ink"
            disabled={!canEdit || !sel || sel.clip.kind === "stage-layer" || !!sel.clip.freeze}
            value={sel ? String(sel.clip.speed) : "1"}
            onChange={(e) => sel && edit((s) => setClipSpeed(s, sel.clip.id, Number(e.target.value)))}
          >
            {(sel && !SPEEDS.includes(sel.clip.speed) ? [...SPEEDS, sel.clip.speed].sort((a, b) => a - b) : SPEEDS).map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={btn}
          disabled={!canEdit || !sel || sel.clip.kind === "stage-layer"}
          onClick={() => sel && edit((s) => insertFreezeFrame(s, sel.clip.id, timeMs, 1000))}
          title="Hold the frame at the playhead for 1 second"
        >
          <Snowflake className="h-3 w-3" /> Freeze 1s
        </button>
        <button type="button" className={btn} disabled={!canEdit} onClick={addMarker} title="Add a marker at the playhead">
          <Flag className="h-3 w-3" /> Marker
        </button>
        <label className="inline-flex items-center gap-1 text-ink-muted" title="How this scene comes in from the previous one">
          In
          <select
            className="rounded border border-edge bg-surface px-1 py-0.5 text-ink"
            disabled={!canEdit || sceneIndex === 0}
            value={scene.transitionIn?.type ?? "cut"}
            onChange={(e) => setTransition(e.target.value as TransitionType)}
          >
            {TRANSITION_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="ml-auto inline-flex items-center gap-1 text-ink-muted">
          Zoom
          <input type="range" min={20} max={400} value={pxPerSec} onChange={(e) => setPxPerSec(Number(e.target.value))} aria-label="Timeline zoom" />
        </label>
      </div>

      {/* Ruler and tracks */}
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="relative" style={{ width: LABEL_W + widthPx }}>
          <div className="sticky top-0 z-10 flex h-6 border-b border-edge bg-surface">
            <div className="sticky left-0 z-10 shrink-0 border-r border-edge bg-surface" style={{ width: LABEL_W }} />
            <div
              className="relative flex-1 cursor-text"
              onPointerDown={(e) => {
                seekFromEvent(e);
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => e.buttons === 1 && seekFromEvent(e)}
              aria-label="Timeline ruler"
            >
              {Array.from({ length: Math.ceil(scene.durationMs / 1000) + 1 }, (_, i) => (
                <span key={i} className="absolute top-0 h-full border-l border-edge pl-0.5 text-[10px] text-ink-muted" style={{ left: msToPx(i * 1000) }}>
                  {pxPerSec >= 40 || i % 5 === 0 ? `${i}s` : ""}
                </span>
              ))}
              {scene.markers.map((m) => (
                <span key={m.id} className="absolute top-0 h-full w-0 border-l-2 border-accent" style={{ left: msToPx(m.timeMs) }} title={`${m.label} (${m.kind}) ${formatTime(m.timeMs)}`} />
              ))}
            </div>
          </div>

          {[...scene.tracks].reverse().map((track) => (
            <div key={track.id} className={`flex h-9 border-b border-edge ${track.hidden ? "opacity-50" : ""}`}>
              <div className="sticky left-0 z-10 flex shrink-0 items-center gap-0.5 border-r border-edge bg-surface px-1" style={{ width: LABEL_W }}>
                <span className="min-w-0 flex-1 truncate text-ink" title={`${trackLabel(track)} (${track.kind})`}>
                  {trackLabel(track)}
                </span>
                <button type="button" disabled={!canEdit} onClick={() => edit((s) => updateTrack(s, track.id, { hidden: !track.hidden }))} aria-label={track.hidden ? "Show track" : "Hide track"} className="p-0.5 text-ink-muted hover:text-ink">
                  {track.hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                </button>
                <button type="button" disabled={!canEdit} onClick={() => edit((s) => updateTrack(s, track.id, { locked: !track.locked }))} aria-label={track.locked ? "Unlock track" : "Lock track"} className="p-0.5 text-ink-muted hover:text-ink">
                  {track.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                </button>
                {track.kind === "audio" || track.kind === "video" ? (
                  <button type="button" disabled={!canEdit} onClick={() => edit((s) => updateTrack(s, track.id, { muted: !track.muted }))} aria-label={track.muted ? "Unmute track" : "Mute track"} className="p-0.5 text-ink-muted hover:text-ink">
                    {track.muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                  </button>
                ) : null}
              </div>
              <div
                className="relative flex-1"
                onPointerDown={() => setSelected(null)}
                onDragOver={(e) => {
                  if (canEdit && e.dataTransfer.types.includes(MEDIA_DRAG_TYPE)) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "copy";
                  }
                }}
                onDrop={(e) => {
                  const item = mediaItems.find((i) => i.id === e.dataTransfer.getData(MEDIA_DRAG_TYPE));
                  if (!canEdit || !item) return;
                  e.preventDefault();
                  const at = pxToMs(e.clientX - e.currentTarget.getBoundingClientRect().left);
                  edit((s) => dropItem(s, track.id, item, snapTime(s, Math.max(0, at), threshold, { playheadMs: timeMs })));
                }}
              >
                {track.clips.map((clip) => {
                  const p = dragPreview(clip);
                  const isSel = clip.id === selected;
                  return (
                    <div
                      key={clip.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSel}
                      aria-label={`${clipLabel(clip)}, ${formatTime(p.startMs)} to ${formatTime(p.endMs)}`}
                      className={`absolute top-1 bottom-1 flex items-center overflow-hidden rounded border text-[10px] ${
                        isSel ? "border-accent bg-raised ring-2 ring-accent" : "border-edge bg-raised"
                      } ${track.locked ? "cursor-not-allowed" : "cursor-grab"} ${clip.freeze ? "bg-[repeating-linear-gradient(45deg,transparent,transparent_4px,rgba(0,0,0,0.06)_4px,rgba(0,0,0,0.06)_8px)]" : ""}`}
                      style={{ left: msToPx(p.startMs), width: Math.max(4, msToPx(p.endMs - p.startMs)) }}
                      onPointerDown={(e) => onClipPointerDown(e, clip, track, "move")}
                      onPointerMove={(e) => drag && drag.clipId === clip.id && setDrag({ ...drag, dx: e.clientX - drag.x0 })}
                      onPointerUp={finishDrag}
                      onFocus={() => setSelected(clip.id)}
                    >
                      <span
                        className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-edge"
                        onPointerDown={(e) => onClipPointerDown(e, clip, track, "start")}
                        onPointerMove={(e) => drag && drag.clipId === clip.id && setDrag({ ...drag, dx: e.clientX - drag.x0 })}
                        onPointerUp={finishDrag}
                        aria-hidden
                      />
                      <span className="truncate px-2 text-ink">
                        {clipLabel(clip)}
                        {clip.speed !== 1 && !clip.freeze ? ` ${clip.speed}×` : ""}
                        {clip.freeze ? " (freeze)" : ""}
                      </span>
                      <span
                        className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-edge"
                        onPointerDown={(e) => onClipPointerDown(e, clip, track, "end")}
                        onPointerMove={(e) => drag && drag.clipId === clip.id && setDrag({ ...drag, dx: e.clientX - drag.x0 })}
                        onPointerUp={finishDrag}
                        aria-hidden
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Playhead */}
          <div className="pointer-events-none absolute top-0 bottom-0 z-20 w-0 border-l-2 border-danger" style={{ left: LABEL_W + msToPx(timeMs) }} aria-hidden />
        </div>
      </div>
    </div>
  );
}
