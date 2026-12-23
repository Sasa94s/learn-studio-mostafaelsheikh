"use client";

/**
 * The lesson video being edited on the canvas: the scenes of the selected lesson, the current
 * scene, the playhead and undo/redo. BlueprintStudio provides it; every canvas panel and stage
 * layer that works in time (timeline, annotations, recording, captions, comments) reads it
 * with `useStudioScene()` instead of taking its own props.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Lesson } from "@/types/course";
import type { BlueprintPreset } from "@/types/blueprint";
import { seedProjectVideo } from "@/lib/stage/scriptScenes";
import { playClock, playheadJumped } from "@/lib/audio/playbackGate";
import { resumeTimeline, type CanvasMemory } from "@/lib/project/canvasMemory";
import type { LessonVideo, Scene } from "@/types/timeline";
import { canRedo, canUndo, createHistory, createScene, pushHistory, redo, undo, type History } from "@/lib/timeline";
import "@/lib/timeline/kinds";

export interface StudioScene {
  lesson: Lesson | null;
  /** The lesson's video, cleaned; an empty video when the lesson has none. */
  video: LessonVideo;
  scene: Scene | null;
  sceneId: string | null;
  selectScene: (id: string) => void;
  /** Playhead in milliseconds from the scene start. */
  timeMs: number;
  setTimeMs: (ms: number) => void;
  playing: boolean;
  setPlaying: (playing: boolean) => void;
  /** Replaces the whole video as one undoable step and saves it. */
  setVideo: (next: LessonVideo) => void;
  /** Shows more on the timeline without editing: no undo step, and saved only with the next edit. */
  showVideo: (from: LessonVideo, next: LessonVideo) => void;
  /** Edits the current scene as one undoable step and saves it. An edit that returns the same scene does nothing. */
  editScene: (fn: (scene: Scene) => Scene) => void;
  /** Adds the first scene when the lesson has none. */
  ensureScene: () => void;
  canEdit: boolean;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

const Ctx = createContext<StudioScene | null>(null);

export function useStudioScene(): StudioScene {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStudioScene must be used inside <StudioSceneProvider>");
  return v;
}

interface ProviderProps {
  lesson: Lesson | null;
  /**
   * The open preset. A lesson whose video has no scenes opens with the timeline made from its
   * script (what the stage preview plays), shown without saving until the first edit.
   */
  preset?: BlueprintPreset | null;
  canEdit: boolean;
  /** Where undo, the scene and the playhead are kept while another project's tab is shown. */
  memory?: CanvasMemory;
  /** Saves the lesson's new video (governance applies on save). */
  onChangeLessonVideo?: (lessonId: string, video: LessonVideo) => void;
  children: React.ReactNode;
}

export function StudioSceneProvider({ lesson, preset, canEdit, memory, onChangeLessonVideo, children }: ProviderProps) {
  const lessonId = lesson?.id ?? null;
  const [resumed] = useState(() => resumeTimeline(memory?.timeline, lesson));
  const [history, setHistory] = useState<History<LessonVideo>>(() => resumed?.history ?? createHistory(seedProjectVideo(preset, lesson)));
  const [sceneId, setSceneId] = useState<string | null>(resumed?.sceneId ?? null);
  const [timeMs, setTimeRaw] = useState(resumed?.timeMs ?? 0);
  const [playing, setPlaying] = useState(false);
  const loadedFor = useRef<string | null>(lessonId);

  const saved = useRef<LessonVideo | undefined>(resumed ? resumed.saved : history.present);

  // A different lesson starts a fresh history.
  useEffect(() => {
    if (loadedFor.current === lessonId) return;
    loadedFor.current = lessonId;
    const video = seedProjectVideo(preset, lesson);
    saved.current = video;
    setHistory(createHistory(video));
    setSceneId(null);
    setTimeRaw(0);
    setPlaying(false);
  }, [lessonId, lesson, preset]);

  useEffect(() => {
    if (memory) memory.timeline = { lessonId: loadedFor.current, history, saved: saved.current, sceneId, timeMs };
  }, [memory, history, sceneId, timeMs]);

  const video = history.present;
  const scene = video.scenes.find((s) => s.id === sceneId) ?? video.scenes[0] ?? null;
  const durationMs = scene?.durationMs ?? 0;

  // Playback: the playhead follows the clock and stops at the end of the scene.
  useEffect(() => {
    if (!playing) return;
    let last = playClock();
    let raf = 0;
    // The playhead is in whole milliseconds. What rounding leaves over goes to the next frame, or the
    // picture would run up to 4% off the sound.
    let left = 0;
    const tick = () => {
      const now = playClock();
      const passed = now - last + left;
      const dt = Math.round(passed);
      left = passed - dt;
      last = now;
      let done = false;
      setTimeRaw((t) => {
        const next = t + dt;
        if (next >= durationMs) {
          done = true;
          return durationMs;
        }
        return next;
      });
      if (done) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, durationMs]);

  const commit = useCallback(
    (h: History<LessonVideo>) => {
      setHistory(h);
      saved.current = h.present;
      if (lessonId && onChangeLessonVideo) onChangeLessonVideo(lessonId, h.present);
    },
    [lessonId, onChangeLessonVideo]
  );

  const setVideo = useCallback(
    (next: LessonVideo) => {
      if (!canEdit) return;
      const h = pushHistory(history, next);
      if (h !== history) commit(h);
    },
    [canEdit, history, commit]
  );

  const showVideo = useCallback((from: LessonVideo, next: LessonVideo) => setHistory((h) => (h.present === from ? { ...h, present: next } : h)), []);

  const editScene = useCallback(
    (fn: (s: Scene) => Scene) => {
      if (!canEdit || !scene) return;
      const next = fn(scene);
      if (next === scene) return;
      setVideo({ ...video, scenes: video.scenes.map((s) => (s.id === scene.id ? next : s)) });
    },
    [canEdit, scene, video, setVideo]
  );

  const ensureScene = useCallback(() => {
    if (!canEdit || video.scenes.length) return;
    const first = createScene({ title: "Scene 1", presetId: lesson?.presetId });
    setVideo({ ...video, scenes: [first] });
    setSceneId(first.id);
  }, [canEdit, video, lesson?.presetId, setVideo]);

  const value = useMemo<StudioScene>(
    () => ({
      lesson,
      video,
      scene,
      sceneId: scene?.id ?? null,
      selectScene: (id) => {
        setSceneId(id);
        setTimeRaw(0);
      },
      timeMs: Math.min(timeMs, scene?.durationMs ?? 0),
      setTimeMs: (ms) => {
        playheadJumped();
        setTimeRaw(Math.max(0, Math.round(ms)));
      },
      playing,
      setPlaying: (p) => {
        // Playing from the end starts again from the beginning.
        if (p && scene && timeMs >= scene.durationMs) setTimeRaw(0);
        setPlaying(p);
      },
      setVideo,
      showVideo,
      editScene,
      ensureScene,
      canEdit,
      undo: () => canUndo(history) && commit(undo(history)),
      redo: () => canRedo(history) && commit(redo(history)),
      canUndo: canUndo(history),
      canRedo: canRedo(history),
    }),
    [lesson, video, scene, timeMs, playing, setVideo, showVideo, editScene, ensureScene, canEdit, history, commit]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
