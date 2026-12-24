"use client";

/**
 * The timeline, docked under the stage (or at its side, see TimelineDock) like the timeline of a video editor (Final Cut Pro,
 * Premiere Pro, DaVinci Resolve, CapCut). The header holds the scenes and the transport; the
 * toolbar holds the editing tools; below are the timecode ruler with the playhead and the
 * tracks, with their headers on the left.
 *
 * Editing follows the editors' standards: the Select (A) and Blade (B) tools, snapping (N),
 * split at the playhead (Cmd+B), Delete leaves a gap and Shift+Delete closes it (ripple), a
 * freeze frame (Option+F), markers (M), K / L to pause and play, arrow keys to step by frame,
 * Slip (Y) to move what a clip shows, Cmd+D to duplicate,
 * and Cmd+= / Cmd+- / Shift+Z to zoom the timeline. Keys work while the timeline
 * has focus, so the same keys keep their canvas meaning elsewhere (H is the Hand tool on the stage).
 * Space plays and pauses from anywhere in the studio (SpacePlayback). Every edit is a single undo step.
 */
import React, { useEffect, useRef, useState } from "react";
import type { EmotionSettings } from "@/types/animationScript";
import type { MediaItem } from "@/types/media";
import { AUTO_EMOTIONS } from "@/lib/avatars/emotions";
import { EmotionControls } from "@/components/avatars/EmotionControls";
import { MEDIA_DRAG_TYPE, dropItem } from "@/lib/media/timelineClips";
import {
  ArrowLeftRight, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, Eye, EyeOff, Flag, Lock, Magnet, Mic, MousePointer2, Pause, Play, Plus, Redo2,
  Scissors, SkipBack, SkipForward, Snowflake, StepBack, StepForward, Trash2, PanelBottom, PanelLeft, PanelRight, Undo2, Unlock, Volume2, VolumeX, X,
} from "lucide-react";
import type { Clip, Marker, Scene, Track, TransitionType } from "@/types/timeline";
import {
  FOLLOW_MODES, TRANSITION_TYPES, addScene, canSlip, followScroll, type FollowMode, clampZoom, clipEnd, createScene, duplicateClip, fitZoom, formatTimecode, insertFreezeFrame, locateClip, moveClip,
  moveScene, newId, removeClip, removeScene, rippleDeleteClip, rulerTicks, setClipSpeed, slipClip, snapTime, splitClip, stepFrames,
  trimClip, updateClip, updateScene, updateTrack, zoomStep,
} from "@/lib/timeline";
import { ANIMATION_STYLES, LAYER_LABELS, animationStylesFor } from "@/lib/stage/layout";
import type { BuiltinLayerId, StageAnimationStyle } from "@/types/blueprint";
import { VoiceNotice } from "@/components/voice/VoiceNotice";
import { ClipWave } from "./ClipWave";
import { Still } from "./Still";
import { TIMELINE_EDGES, type TimelineEdge } from "@/lib/workspace/panels";
import { WindowButtons, type WindowMode } from "@/components/workspace/WindowButtons";
import { openCaptionTakes } from "@/components/recording/captionTakesStore";
import "@/lib/recording/captionTakes";
import { useStudioScene } from "./useStudioScene";

/** Width of the track names: at the bottom, and in the narrow column at a side. */
const LABEL_W = { wide: 148, narrow: 108 } as const;
const EDGE_BUTTONS: Record<TimelineEdge, [string, typeof PanelLeft]> = {
  left: ["on the left", PanelLeft],
  bottom: ["at the bottom", PanelBottom],
  right: ["on the right", PanelRight],
};
const SNAP_PX = 8;
const TRACK_H = 40;
const FOLLOW_STORAGE_KEY = "learn-studio.timeline.follow";
const FOLLOW_LABELS: Record<FollowMode, string> = { page: "Page", smooth: "Smooth", off: "Off" };
/** Even steps the edges snap to, in ms; 0 is no grid. */
const GRIDS = [0, 100, 250, 500, 1000];
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

/** Kept for other modules that show short times. */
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
  if (clip.kind === "stage-layer") {
    const { layerId, animation } = (clip as Clip<"stage-layer">).payload;
    const name = LAYER_LABELS[layerId as BuiltinLayerId] ?? layerId;
    const style = animation ? ANIMATION_STYLES.find((a) => a.id === animation)?.label ?? animation : null;
    return [clip.label ?? name, style].filter(Boolean).join(" · ");
  }
  if (clip.label) return clip.label;
  if (clip.kind === "caption") return (clip as Clip<"caption">).payload.text || "Caption";
  return clip.kind;
}

/** A colour edge per kind of track, from the brand tokens. */
function kindEdge(kind: string): string {
  if (kind === "stage-layer") return "border-l-accent";
  if (kind === "video" || kind === "media") return "border-l-ok";
  if (kind === "audio") return "border-l-ink-muted";
  return "border-l-edge";
}

type Tool = "select" | "blade" | "slip";
type Drag = { clipId: string; mode: "move" | "start" | "end" | "slip"; x0: number; startMs: number; endMs: number; dx: number; noSnap: boolean; /** The track the pointer is over, when a clip may move to it. */ over?: string };

interface Props {
  mediaItems?: MediaItem[];
  /** The dock: the edge it is at, its size, and hiding it. */
  edge?: TimelineEdge;
  onEdge?: (edge: TimelineEdge) => void;
  /** Minimized shows only the header (a thin strip at a side). */
  mode?: WindowMode;
  onMode?: (mode: WindowMode) => void;
  onHide?: () => void;
  /** The lesson preview is playing this scene. */
  previewing?: boolean;
  /** The owner: the voice notice may use their own voice. */
  canManageVoices?: boolean;
}

export function TimelinePanel({ mediaItems = [], edge = "bottom", onEdge, mode = "normal", onMode, onHide, previewing = false, canManageVoices = false }: Props = {}) {
  const st = useStudioScene();
  const collapsed = mode === "min";
  const big = mode === "max" || mode === "full";
  const narrow = edge !== "bottom" && !big;
  const labelW = narrow ? LABEL_W.narrow : LABEL_W.wide;
  const { scene, video, timeMs, canEdit } = st;
  const [pxPerSec, setPxPerSec] = useState(80);
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [snapping, setSnapping] = useState(true);
  const [gridMs, setGridMs] = useState(0);
  const [bladeAt, setBladeAt] = useState<number | null>(null);
  /** The playhead for handlers of tracks that are not drawn again while it moves. */
  const playheadRef = useRef(timeMs);
  playheadRef.current = timeMs;
  const tracksRef = useRef<HTMLDivElement>(null);
  const [follow, setFollow] = useState<FollowMode>("page");

  // The follow mode is a per-browser preference, like the editors' timeline settings.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(FOLLOW_STORAGE_KEY) as FollowMode | null;
      if (saved && FOLLOW_MODES.includes(saved)) setFollow(saved);
    } catch {
      /* storage blocked: keep the default */
    }
  }, []);
  const changeFollow = (mode: FollowMode) => {
    setFollow(mode);
    try {
      window.localStorage.setItem(FOLLOW_STORAGE_KEY, mode);
    } catch {
      /* storage blocked: the choice holds for this visit */
    }
  };

  // The timeline scrolls with the playhead while it plays, and brings it back into view after
  // a seek or a frame step, as video editors do.
  useEffect(() => {
    const el = tracksRef.current;
    if (!el || !scene) return;
    const x = (Math.min(timeMs, scene.durationMs) / 1000) * pxPerSec;
    const next = followScroll(follow, st.playing, x, el.scrollLeft, el.clientWidth - labelW);
    if (next !== null) el.scrollLeft = next;
  }, [timeMs, st.playing, follow, pxPerSec, scene, labelW]);

  const msToPx = (ms: number) => (ms / 1000) * pxPerSec;
  const pxToMs = (px: number) => Math.round((px / pxPerSec) * 1000);
  const threshold = snapping ? pxToMs(SNAP_PX) : 0;

  // Undo and redo work anywhere on the canvas, except while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [st]);

  const btn =
    "inline-flex items-center gap-1 rounded border border-edge bg-raised px-1.5 py-0.5 text-[11px] text-ink hover:border-accent disabled:opacity-40 disabled:hover:border-edge";
  const iconBtn = "rounded p-1 text-ink-muted hover:bg-raised hover:text-ink disabled:opacity-40";
  const toggleBtn = (on: boolean) => `${btn} ${on ? "border-accent bg-accent text-accent-ink" : ""}`;

  const dockControls = (
    <span className="ml-auto flex items-center gap-0.5">
      {onEdge && !big
        ? TIMELINE_EDGES.filter((e) => e !== edge).map((e) => {
            const [where, Icon] = EDGE_BUTTONS[e];
            return (
              <button key={e} type="button" className={iconBtn} onClick={() => onEdge(e)} aria-label={`Dock the timeline ${where}`} title={`Dock ${where} (or drag the header there)`}>
                <Icon className="h-3.5 w-3.5" />
              </button>
            );
          })
        : null}
      {onMode ? <WindowButtons name="timeline" mode={mode} onMode={onMode} keys className={iconBtn} /> : null}
      {onHide ? (
        <button type="button" className={iconBtn} onClick={onHide} aria-label="Hide timeline" title="Hide (Alt+9)">
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </span>
  );

  // At a side, minimized is a thin strip, as the panel docks fold to icons.
  if (collapsed && narrow && onMode) {
    return (
      <div className="flex h-full cursor-grab touch-none flex-col items-center gap-1.5 py-1.5 text-xs" data-timeline-header>
        <button type="button" className={iconBtn} onClick={() => onMode("normal")} aria-label="Restore timeline" title="Open the timeline">
          {edge === "left" ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
        </button>
        {scene ? (
          <button type="button" className={iconBtn} onClick={() => st.setPlaying(!st.playing)} aria-label={st.playing ? "Pause" : "Play"} title="Play / Pause">
            {st.playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
        ) : null}
        <strong className="text-ink [writing-mode:vertical-rl]">Timeline</strong>
      </div>
    );
  }

  if (!st.lesson || !scene) {
    return (
      <div className="flex h-full flex-col text-xs">
        <div data-timeline-header className="flex h-9 shrink-0 cursor-grab touch-none items-center gap-2 border-b border-edge px-2">
          <strong className="text-ink">Timeline</strong>
          {dockControls}
        </div>
        {!collapsed ? (
          <div className="space-y-2 p-3 text-ink-muted">
            {!st.lesson ? (
              <p>Select a lesson in Course &amp; Concepts to edit its video.</p>
            ) : (
              <>
                <p>This lesson has no scenes yet. A scene is one part of the lesson video, with its own tracks and clips.</p>
                {canEdit ? (
                  <button type="button" className={btn} onClick={st.ensureScene}>
                    <Plus className="h-3 w-3" /> Add the first scene
                  </button>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </div>
    );
  }

  const sceneIndex = video.scenes.findIndex((s) => s.id === scene.id);
  const sel = selected ? locateClip(scene, selected) : null;
  const widthPx = msToPx(scene.durationMs) + 80;
  const edit = (fn: (s: Scene) => Scene) => st.editScene(fn);
  const snap = (ms: number, ignoreClipId?: string, noSnap = false) =>
    noSnap || !snapping ? Math.max(0, Math.round(ms)) : snapTime(scene, Math.max(0, ms), threshold, { playheadMs: playheadRef.current, ignoreClipId, gridMs });
  const fit = () => setPxPerSec(fitZoom(scene.durationMs, (tracksRef.current?.clientWidth ?? 800) - labelW - 32));
  const seek = (ms: number) => st.setTimeMs(Math.min(scene.durationMs, Math.max(0, ms)));

  const splitSelectedAt = (ms: number) => {
    if (sel) edit((s) => splitClip(s, sel.clip.id, ms).scene);
  };
  const lift = () => {
    if (!sel) return;
    edit((s) => removeClip(s, sel.clip.id));
    setSelected(null);
  };
  const ripple = () => {
    if (!sel) return;
    edit((s) => rippleDeleteClip(s, sel.clip.id));
    setSelected(null);
  };
  const duplicate = () => {
    if (!sel) return;
    const made = duplicateClip(scene, sel.clip.id);
    if (!made.copyId) return;
    edit(() => made.scene);
    setSelected(made.copyId);
  };
  const freeze = () => {
    if (sel && sel.clip.kind !== "stage-layer") edit((s) => insertFreezeFrame(s, sel.clip.id, timeMs, 1000));
  };
  /** The caption whose takes the selected clip opens: itself, or the one it was recorded for. */
  const takesOf = sel?.clip.kind === "caption" ? sel.clip.id : (sel?.clip.captionTake?.captionId ?? null);
  const clipEmotions = sel?.clip.kind === "performance" ? (sel.clip as Clip<"performance">).payload.emotions : undefined;
  const setClipEmotions = (emotions: EmotionSettings | undefined) =>
    sel &&
    edit((s) =>
      updateClip(s, sel.clip.id, (c) => {
        const { emotions: _old, ...rest } = (c as Clip<"performance">).payload;
        void _old;
        return { ...c, payload: emotions ? { ...rest, emotions } : rest } as Clip;
      })
    );
  const addMarker = () =>
    edit((s) => ({
      ...s,
      markers: [...s.markers, { id: newId("marker"), kind: "marker", timeMs, label: `Marker ${s.markers.length + 1}`, payload: {} } as Marker].sort(
        (a, b) => a.timeMs - b.timeMs
      ),
    }));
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

  /** Editor keys, only while the timeline has focus; handled keys stop here. */
  const onKeyDown = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    let handled = true;
    if (key === "k" && !mod) st.setPlaying(false);
    else if (key === "l" && !mod) st.setPlaying(true);
    else if (e.key === "ArrowLeft") seek(stepFrames(timeMs, -1, scene.durationMs, e.shiftKey));
    else if (e.key === "ArrowRight") seek(stepFrames(timeMs, 1, scene.durationMs, e.shiftKey));
    else if (e.key === "Home") seek(0);
    else if (e.key === "End") seek(scene.durationMs);
    else if ((key === "a" || key === "v") && !mod) setTool("select");
    else if (key === "b" && !mod) setTool("blade");
    else if (key === "y" && !mod) setTool("slip");
    else if (key === "d" && mod && canEdit) duplicate();
    else if (key === "n" && !mod) setSnapping((v) => !v);
    else if (key === "m" && !mod && canEdit) addMarker();
    else if ((key === "b" && mod) || (key === "s" && !mod)) splitSelectedAt(timeMs);
    else if ((e.key === "Delete" || e.key === "Backspace") && canEdit) (e.shiftKey ? ripple : lift)();
    else if (e.altKey && e.code === "KeyF" && canEdit) freeze();
    else if (mod && (e.key === "=" || e.key === "+")) setPxPerSec((z) => zoomStep(z, 1));
    else if (mod && (e.key === "-" || e.key === "_")) setPxPerSec((z) => zoomStep(z, -1));
    else if (key === "z" && e.shiftKey && !mod) fit();
    else handled = false;
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const startClipDrag = (e: React.PointerEvent, clip: Clip, track: Track, mode: Drag["mode"]) => {
    e.stopPropagation();
    setSelected(clip.id);
    if (!canEdit || track.locked || e.button !== 0) return;
    if (tool === "blade" && mode === "move") {
      const rect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
      const at = snap(pxToMs(e.clientX - rect.left), clip.id, e.metaKey || e.ctrlKey);
      edit((s) => splitClip(s, clip.id, at).scene);
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (tool === "slip" && !canSlip(clip)) return;
    setDrag({ clipId: clip.id, mode: tool === "slip" ? "slip" : mode, x0: e.clientX, startMs: clip.startMs, endMs: clipEnd(clip), dx: 0, noSnap: false });
  };

  const dragMove = (e: React.PointerEvent, clipId: string) => {
    if (!drag || drag.clipId !== clipId) return;
    // Over another track of the same kind, the clip moves there.
    const lane = drag.mode === "move" ? document.elementsFromPoint(e.clientX, e.clientY).find((el) => el instanceof HTMLElement && el.dataset.trackId) : null;
    setDrag({ ...drag, dx: e.clientX - drag.x0, noSnap: e.metaKey || e.ctrlKey, over: (lane as HTMLElement | null)?.dataset.trackId });
  };

  const dragPreview = (clip: Clip): { startMs: number; endMs: number } => {
    if (!drag || drag.clipId !== clip.id) return { startMs: clip.startMs, endMs: clipEnd(clip) };
    if (drag.mode === "slip") return { startMs: drag.startMs, endMs: drag.endMs };
    const d = pxToMs(drag.dx);
    const len = drag.endMs - drag.startMs;
    if (drag.mode === "move") {
      // Snap whichever edge of the clip is nearer to a snap point.
      const s = snap(drag.startMs + d, clip.id, drag.noSnap);
      const e2 = snap(drag.endMs + d, clip.id, drag.noSnap);
      const useEnd = Math.abs(e2 - (drag.endMs + d)) > 0 && Math.abs(e2 - (drag.endMs + d)) < Math.abs(s - (drag.startMs + d) || Infinity);
      const start = Math.max(0, useEnd ? e2 - len : s);
      return { startMs: start, endMs: start + len };
    }
    if (drag.mode === "start") return { startMs: snap(drag.startMs + d, clip.id, drag.noSnap), endMs: drag.endMs };
    return { startMs: drag.startMs, endMs: snap(drag.endMs + d, clip.id, drag.noSnap) };
  };

  const finishDrag = () => {
    if (!drag) return;
    const at = locateClip(scene, drag.clipId);
    if (at && (drag.dx !== 0 || (drag.over && drag.over !== at.track.id))) {
      const p = dragPreview(at.clip);
      if (drag.mode === "slip") edit((s) => slipClip(s, drag.clipId, -pxToMs(drag.dx)));
      else if (drag.mode === "move") edit((s) => {
          // A track that cannot take the clip leaves it on its own.
          const there = drag.over ? moveClip(s, drag.clipId, p.startMs, drag.over) : s;
          return there === s ? moveClip(s, drag.clipId, p.startMs) : there;
        });
      else if (drag.mode === "start") edit((s) => trimClip(s, drag.clipId, "start", p.startMs));
      else edit((s) => trimClip(s, drag.clipId, "end", p.endMs));
    }
    setDrag(null);
  };

  const rulerSeek = (e: React.PointerEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    seek(snap(pxToMs(e.clientX - rect.left), undefined, !snapping || e.metaKey || e.ctrlKey));
  };

  return (
    <div className="flex h-full min-h-0 flex-col text-xs outline-none" tabIndex={-1} onKeyDown={onKeyDown} role="region" aria-label="Timeline">
      {/* Header: scenes, transport and timecode */}
      <div data-timeline-header title="Drag to the left, right or bottom edge to move the timeline" className={`flex shrink-0 cursor-grab touch-none items-center gap-1 border-b border-edge px-2 ${narrow ? "flex-wrap py-1" : "h-9"}`}>
        <strong className="mr-1 text-ink">Timeline</strong>
        <div className={`flex min-w-0 items-center gap-1 overflow-x-auto ${narrow ? "order-1 w-full" : ""}`} role="tablist" aria-label="Scenes">
          {video.scenes.map((s, i) => (
            <button
              key={s.id}
              role="tab"
              aria-selected={s.id === scene.id}
              type="button"
              onClick={() => st.selectScene(s.id)}
              className={`shrink-0 rounded border border-edge px-2 py-0.5 ${s.id === scene.id ? "bg-accent text-accent-ink" : "bg-raised text-ink hover:border-accent"}`}
              title={`${s.title} (${formatTimecode(s.durationMs)})`}
            >
              {i + 1}. {s.title}
            </button>
          ))}
          {canEdit ? (
            <button type="button" className={btn} onClick={newScene} title="Add a scene after this one">
              <Plus className="h-3 w-3" /> Scene
            </button>
          ) : null}
        </div>
        <div className={`flex shrink-0 items-center gap-0.5 ${narrow ? "order-2" : "mx-auto"}`} aria-label="Transport">
          <button type="button" className={iconBtn} onClick={() => seek(0)} aria-label="Go to start" title="Go to start (Home)">
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button type="button" className={iconBtn} onClick={() => seek(stepFrames(timeMs, -1, scene.durationMs))} aria-label="Previous frame" title="Previous frame (←)">
            <StepBack className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className="rounded-full border border-edge bg-raised p-1.5 text-ink hover:border-accent"
            onClick={() => st.setPlaying(!st.playing)}
            aria-label={st.playing ? "Pause" : "Play"}
            title="Play / Pause (Space, K, L)"
          >
            {st.playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button type="button" className={iconBtn} onClick={() => seek(stepFrames(timeMs, 1, scene.durationMs))} aria-label="Next frame" title="Next frame (→)">
            <StepForward className="h-3.5 w-3.5" />
          </button>
          <button type="button" className={iconBtn} onClick={() => seek(scene.durationMs)} aria-label="Go to end" title="Go to end (End)">
            <SkipForward className="h-3.5 w-3.5" />
          </button>
          <span className="ml-1 rounded bg-raised px-1.5 py-0.5 font-mono tabular-nums text-ink" aria-label="Playhead">
            {formatTimecode(timeMs)}
          </span>
          <span className="font-mono tabular-nums text-ink-muted">/ {formatTimecode(scene.durationMs)}</span>
        </div>
        {dockControls}
      </div>
      <VoiceNotice playing={st.playing || previewing} canManageVoices={canManageVoices} />

      {!collapsed ? (
        <>
          {/* Tools */}
          <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-edge px-2 py-1">
            <span className="inline-flex gap-0.5" role="group" aria-label="Tools">
              <button type="button" className={toggleBtn(tool === "select")} aria-pressed={tool === "select"} onClick={() => setTool("select")} title="Select (A)" aria-label="Select tool">
                <MousePointer2 className="h-3 w-3" />
              </button>
              <button type="button" className={toggleBtn(tool === "blade")} aria-pressed={tool === "blade"} onClick={() => setTool("blade")} title="Blade: click a clip to cut it (B)" aria-label="Blade tool">
                <Scissors className="h-3 w-3" />
              </button>
              <button type="button" className={toggleBtn(tool === "slip")} aria-pressed={tool === "slip"} onClick={() => setTool("slip")} title="Slip: drag a sound or video clip to change which part of its file it plays (Y)" aria-label="Slip tool">
                <ArrowLeftRight className="h-3 w-3" />
              </button>
            </span>
            <button type="button" className={toggleBtn(snapping)} aria-pressed={snapping} onClick={() => setSnapping((v) => !v)} title="Snapping (N); hold ⌘ or Ctrl while dragging to skip it">
              <Magnet className="h-3 w-3" /> Snap
            </button>
            <label className="inline-flex items-center gap-1 text-ink-muted" title="Clip edges also snap to even steps of time">
              Grid
              <select aria-label="Snap grid" className="rounded border border-edge bg-surface px-1 py-0.5 text-ink" disabled={!snapping} value={gridMs} onChange={(e) => setGridMs(Number(e.target.value))}>
                {GRIDS.map((g) => (
                  <option key={g} value={g}>
                    {g ? `${g / 1000} s` : "Off"}
                  </option>
                ))}
              </select>
            </label>
            <span className="mx-1 h-4 w-px bg-edge" />
            <button type="button" className={btn} disabled={!st.canUndo} onClick={st.undo} title="Undo (⌘Z / Ctrl+Z)" aria-label="Undo">
              <Undo2 className="h-3 w-3" />
            </button>
            <button type="button" className={btn} disabled={!st.canRedo} onClick={st.redo} title="Redo (⇧⌘Z / Ctrl+Shift+Z)" aria-label="Redo">
              <Redo2 className="h-3 w-3" />
            </button>
            <button type="button" className={btn} disabled={!canEdit || !sel} onClick={() => splitSelectedAt(timeMs)} title="Split the selected clip at the playhead (⌘B or S)">
              <Scissors className="h-3 w-3" /> Split
            </button>
            <button type="button" className={btn} disabled={!canEdit || !sel} onClick={duplicate} title="Copy the selected clip into the next free place (⌘D)">
              <Copy className="h-3 w-3" /> Duplicate
            </button>
            <button type="button" className={btn} disabled={!canEdit || !sel} onClick={lift} title="Delete the selected clip and leave a gap (Delete)">
              <Trash2 className="h-3 w-3" /> Delete
            </button>
            <button type="button" className={btn} disabled={!canEdit || !sel} onClick={ripple} title="Delete the selected clip and close the gap (⇧Delete)">
              <Trash2 className="h-3 w-3" /> Ripple delete
            </button>
            <button type="button" className={btn} disabled={!canEdit || !sel || sel.clip.kind === "stage-layer"} onClick={freeze} title="Hold the frame at the playhead for 1 second (⌥F)">
              <Snowflake className="h-3 w-3" /> Freeze
            </button>
            <button type="button" className={btn} disabled={!canEdit} onClick={addMarker} title="Add a marker at the playhead (M)">
              <Flag className="h-3 w-3" /> Marker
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
            {sel && sel.clip.kind === "stage-layer" ? (
              <label className="inline-flex items-center gap-1 text-ink-muted" title="The layer's animation during this clip; Preset style follows the stage layout">
                Animation
                <select
                  aria-label="Clip animation"
                  className="rounded border border-edge bg-surface px-1 py-0.5 text-ink"
                  disabled={!canEdit || sel.track.locked}
                  value={(sel.clip as Clip<"stage-layer">).payload.animation ?? ""}
                  onChange={(e) =>
                    edit((s) =>
                      updateClip(s, sel.clip.id, (c) => {
                        const { animation: _old, ...rest } = (c as Clip<"stage-layer">).payload;
                        void _old;
                        const v = e.target.value as StageAnimationStyle | "";
                        return { ...c, payload: v ? { ...rest, animation: v } : rest } as Clip;
                      })
                    )
                  }
                >
                  <option value="">Preset style</option>
                  {animationStylesFor((sel.clip as Clip<"stage-layer">).payload.layerId).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {takesOf ? (
              <button type="button" className={btn} disabled={!canEdit} onClick={() => openCaptionTakes(takesOf)} title="Record this caption several times, compare the takes, and use one or the best part of each">
                <Mic className="h-3.5 w-3.5" /> Takes
              </button>
            ) : null}
            {sel && sel.clip.kind === "performance" ? (
              <label className="inline-flex items-center gap-1 text-ink-muted" title="The emotions the presenter may show during this clip">
                Emotions
                <select
                  aria-label="Clip emotions"
                  className="rounded border border-edge bg-surface px-1 py-0.5 text-ink"
                  disabled={!canEdit || sel.track.locked}
                  value={clipEmotions?.mode ?? ""}
                  onChange={(e) => {
                    const mode = e.target.value as EmotionSettings["mode"] | "";
                    setClipEmotions(mode ? { ...(clipEmotions ?? AUTO_EMOTIONS), mode } : undefined);
                  }}
                >
                  <option value="">Avatar&apos;s setting</option>
                  <option value="auto">Auto, for teaching</option>
                  <option value="custom">Custom</option>
                </select>
              </label>
            ) : null}
            <label className="inline-flex items-center gap-1 text-ink-muted" title="How this scene comes in from the previous one">
              Scene in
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
            {canEdit ? (
              <span className="inline-flex items-center gap-1">
                <input
                  aria-label="Scene title"
                  className="w-28 rounded border border-edge bg-surface px-1 py-0.5 text-ink"
                  value={scene.title}
                  onChange={(e) => st.setVideo(updateScene(video, scene.id, (s) => ({ ...s, title: e.target.value.slice(0, 80) })))}
                />
                <button type="button" className={iconBtn} disabled={sceneIndex <= 0} onClick={() => st.setVideo(moveScene(video, scene.id, sceneIndex - 1))} aria-label="Move scene left">
                  <ChevronLeft className="h-3 w-3" />
                </button>
                <button type="button" className={iconBtn} disabled={sceneIndex >= video.scenes.length - 1} onClick={() => st.setVideo(moveScene(video, scene.id, sceneIndex + 1))} aria-label="Move scene right">
                  <ChevronRight className="h-3 w-3" />
                </button>
                <button type="button" className={iconBtn} onClick={() => st.setVideo(removeScene(video, scene.id))} aria-label="Delete scene" title="Delete scene">
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ) : null}
            <label className="ml-auto inline-flex items-center gap-1 text-ink-muted" title="How the timeline scrolls with the playhead while playing: Page turns a page at the edge, Smooth keeps the playhead in the middle">
              Follow
              <select
                aria-label="Follow the playhead"
                className="rounded border border-edge bg-surface px-1 py-0.5 text-ink"
                value={follow}
                onChange={(e) => changeFollow(e.target.value as FollowMode)}
              >
                {FOLLOW_MODES.map((m) => (
                  <option key={m} value={m}>
                    {FOLLOW_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>
            <span className="inline-flex items-center gap-1 text-ink-muted">
              <button type="button" className={iconBtn} onClick={() => setPxPerSec((z) => zoomStep(z, -1))} aria-label="Zoom out" title="Zoom out (⌘−)">
                −
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round((Math.log(pxPerSec / 4) / Math.log(800 / 4)) * 100)}
                onChange={(e) => setPxPerSec(clampZoom(4 * Math.pow(800 / 4, Number(e.target.value) / 100)))}
                aria-label="Timeline zoom"
                className="w-24"
              />
              <button type="button" className={iconBtn} onClick={() => setPxPerSec((z) => zoomStep(z, 1))} aria-label="Zoom in" title="Zoom in (⌘=)">
                +
              </button>
              <button type="button" className={btn} onClick={fit} title="Fit the scene (⇧Z)" aria-label="Fit the timeline to the scene">
                Fit
              </button>
            </span>
          </div>

          {clipEmotions ? (
            <div className="max-h-32 shrink-0 overflow-auto border-b border-edge px-2 py-1.5 text-[11px]">
              <EmotionControls slidersOnly value={clipEmotions} disabled={!canEdit || sel?.track.locked} onChange={setClipEmotions} />
            </div>
          ) : null}

          {/* Ruler and tracks */}
          <div
            ref={tracksRef}
            className="min-h-0 flex-1 overflow-auto"
            onWheel={(e) => {
              // Ctrl or Option + scroll (or a pinch) zooms the timeline, like the editors.
              if (!e.ctrlKey && !e.altKey && !e.metaKey) return;
              e.preventDefault();
              setPxPerSec((z) => clampZoom(z * Math.exp(-e.deltaY * 0.005)));
            }}
          >
            <div className="relative" style={{ width: labelW + widthPx, minWidth: "100%" }}>
              <div className="sticky top-0 z-20 flex h-6 border-b border-edge bg-surface">
                <div className="sticky left-0 z-10 shrink-0 border-r border-edge bg-surface" style={{ width: labelW }} />
                <div
                  className="relative flex-1 cursor-pointer select-none"
                  onPointerDown={(e) => {
                    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    rulerSeek(e);
                  }}
                  onPointerMove={(e) => e.buttons === 1 && rulerSeek(e)}
                  aria-label="Timeline ruler"
                >
                  {rulerTicks(scene.durationMs, pxPerSec).map((t) => (
                    <span key={t.ms} className={`absolute bottom-0 border-l border-edge ${t.major ? "h-full" : "h-1.5"}`} style={{ left: msToPx(t.ms) }}>
                      {t.major ? <span className="absolute left-0.5 top-0 whitespace-nowrap font-mono text-[9px] text-ink-muted">{formatTimecode(t.ms)}</span> : null}
                    </span>
                  ))}
                  {scene.markers.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className="absolute top-0.5 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border border-accent bg-accent"
                      style={{ left: msToPx(m.timeMs) }}
                      title={`${m.label} (${m.kind}) ${formatTimecode(m.timeMs)}`}
                      aria-label={`Marker ${m.label} at ${formatTimecode(m.timeMs)}`}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        seek(m.timeMs);
                      }}
                    />
                  ))}
                  {/* Playhead head */}
                  <span
                    className="pointer-events-none absolute bottom-0 h-3 w-3 -translate-x-1/2 bg-danger"
                    style={{ left: msToPx(timeMs), clipPath: "polygon(0 0, 100% 0, 50% 100%)" }}
                    aria-hidden
                  />
                </div>
              </div>

              <Still deps={[scene, pxPerSec, selected, drag, tool, bladeAt, snapping, gridMs, canEdit, mediaItems, st.setVideo]}>
              {[...scene.tracks].reverse().map((track) => (
                <div key={track.id} className={`flex border-b border-edge ${track.hidden ? "opacity-50" : ""}`} style={{ height: TRACK_H }}>
                  <div className="sticky left-0 z-10 flex shrink-0 items-center gap-0.5 border-r border-edge bg-surface px-1.5" style={{ width: labelW }}>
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
                    data-track-id={track.id}
                    className={`relative flex-1 ${tool === "blade" ? "cursor-crosshair" : ""} ${drag?.mode === "move" && drag.over === track.id && !track.clips.some((c) => c.id === drag.clipId) ? "bg-raised" : ""}`}
                    onPointerDown={() => setSelected(null)}
                    onPointerMove={(e) => tool === "blade" && setBladeAt(e.clientX - e.currentTarget.getBoundingClientRect().left)}
                    onPointerLeave={() => setBladeAt(null)}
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
                      edit((s) => dropItem(s, track.id, item, snapTime(s, Math.max(0, at), threshold, { playheadMs: playheadRef.current, gridMs })));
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
                          aria-label={`${clipLabel(clip)}, ${formatTimecode(p.startMs)} to ${formatTimecode(p.endMs)}`}
                          className={`absolute top-1 bottom-1 flex items-center overflow-hidden rounded border border-l-4 text-[10px] ${kindEdge(track.kind)} ${
                            isSel ? "border-accent bg-raised ring-2 ring-accent" : "border-edge bg-raised"
                          } ${track.locked ? "cursor-not-allowed" : tool === "blade" ? "cursor-crosshair" : tool === "slip" ? (canSlip(clip) ? "cursor-ew-resize" : "cursor-not-allowed") : "cursor-grab"} ${
                            clip.freeze ? "bg-[repeating-linear-gradient(45deg,transparent,transparent_4px,rgba(0,0,0,0.06)_4px,rgba(0,0,0,0.06)_8px)]" : ""
                          }`}
                          style={{ left: msToPx(p.startMs), width: Math.max(4, msToPx(p.endMs - p.startMs)) }}
                          onPointerDown={(e) => startClipDrag(e, clip, track, "move")}
                          onPointerMove={(e) => dragMove(e, clip.id)}
                          onPointerUp={finishDrag}
                          onFocus={() => setSelected(clip.id)}
                        >
                          {tool === "select" ? (
                            <span
                              className="absolute inset-y-0 left-0 z-10 w-2 cursor-ew-resize hover:bg-accent"
                              onPointerDown={(e) => startClipDrag(e, clip, track, "start")}
                              onPointerMove={(e) => dragMove(e, clip.id)}
                              onPointerUp={finishDrag}
                              aria-hidden
                            />
                          ) : null}
                          {clip.kind === "audio" ? (
                            <ClipWave
                              clip={clip as Clip<"audio">}
                              sourceInMs={drag?.mode === "slip" && drag.clipId === clip.id ? Math.max(0, clip.sourceInMs - pxToMs(drag.dx) * clip.speed) : clip.sourceInMs}
                              widthPx={msToPx(clip.durationMs)}
                            />
                          ) : null}
                          <span className="relative truncate px-2 text-ink">
                            {clipLabel(clip)}
                            {clip.speed !== 1 && !clip.freeze ? ` ${clip.speed}×` : ""}
                            {clip.freeze ? " (freeze)" : ""}
                          </span>
                          {tool === "select" ? (
                            <span
                              className="absolute inset-y-0 right-0 z-10 w-2 cursor-ew-resize hover:bg-accent"
                              onPointerDown={(e) => startClipDrag(e, clip, track, "end")}
                              onPointerMove={(e) => dragMove(e, clip.id)}
                              onPointerUp={finishDrag}
                              aria-hidden
                            />
                          ) : null}
                        </div>
                      );
                    })}
                    {tool === "blade" && bladeAt !== null ? (
                      <span className="pointer-events-none absolute inset-y-0 w-0 border-l border-dashed border-danger" style={{ left: bladeAt }} aria-hidden />
                    ) : null}
                  </div>
                </div>
              ))}
              </Still>

              {/* Playhead line */}
              <div className="pointer-events-none absolute top-0 bottom-0 z-30 w-0 border-l-2 border-danger" style={{ left: labelW + msToPx(timeMs) }} aria-hidden />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
