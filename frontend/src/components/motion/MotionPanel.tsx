"use client";

import React from "react";
import { Diamond, Pause, Play, SkipBack, SkipForward, Trash2, UserRound, ZoomIn, Wand2 } from "lucide-react";
import type { BlueprintPreset, StageLayerId } from "@/types/blueprint";
import type { BehaviorDuring, BehaviorIn, BehaviorOut, CameraClipPayload, CameraFocus, ClipMotion, MotionEasing, MotionProperty } from "@/types/motion";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { layerLabel, resolveStageLayout } from "@/lib/stage/layout";
import { clipEnd, removeClip } from "@/lib/timeline";
import { BEHAVIOR_DURING, BEHAVIOR_IN, BEHAVIOR_OUT, DEFAULT_BEHAVIOR } from "@/lib/motion/behaviors";
import { Range } from "@/components/cinema/fields";
import { EASINGS, EASING_POINTS } from "@/lib/motion/easing";
import { DEFAULT_SPRING, SPRING_LIMITS } from "@/lib/motion/spring";
import { KEY_EPSILON_MS } from "@/lib/motion/keyframes";
import {
  MOTION_PROPERTIES,
  captureKeyframes,
  keyTimes,
  keyedValues,
  removeKeyframesAt,
  setBehavior,
  setKeyEasing,
  setKeyframe,
  setPath,
} from "@/lib/motion/layer";
import { PATH_TEMPLATES, templatePath } from "@/lib/motion/motionPath";
import { SAMPLE_CURSOR_TRACK } from "@/lib/motion/smartFocus";
import { deliverTarget } from "@/lib/motion/anchors";
import { Lookers } from "@/components/skits/Lookers";
import { focusFor } from "@/lib/skits/focus";
import {
  addCameraClip,
  applySmartFocus,
  cameraTrack,
  layerClipAt,
  setCameraPayload,
  setClipMotion,
  type CameraClip,
} from "@/lib/motion/timeline";

interface Props {
  preset: BlueprintPreset;
  selectedLayer: StageLayerId | null;
  reducedMotion: boolean;
  onStatus?: (msg: string) => void;
}

const fmt = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

const field = "w-full rounded border border-edge bg-surface px-1.5 py-1 text-ink";
const btn = "inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent disabled:opacity-40";

/**
 * Motion over time for the current scene: a playhead, keyframes for the selected layer,
 * behaviors (in, during, out), motion paths, zoom-and-pan camera clips and SmartFocus.
 * Every change is one undoable step on the lesson's timeline.
 */
export function MotionPanel({ preset, selectedLayer, reducedMotion, onStatus }: Props) {
  const { lesson, scene, timeMs, setTimeMs, playing, setPlaying, editScene, ensureScene, canEdit } = useStudioScene();

  if (!lesson) {
    return <p className="text-xs text-ink-muted">Pick a lesson in the studio to animate its scenes.</p>;
  }
  if (!scene) {
    return (
      <div className="space-y-2 text-xs">
        <p className="text-ink-muted">This lesson has no scene yet. A scene gives every stage layer a clip to animate.</p>
        <button type="button" className={btn} disabled={!canEdit} onClick={ensureScene}>
          Add the first scene
        </button>
      </div>
    );
  }

  const clip = selectedLayer ? layerClipAt(scene, selectedLayer, timeMs) : undefined;
  const local = clip ? timeMs - clip.startMs : 0;
  const motion = clip?.motion;
  const times = keyTimes(motion).map((t) => t + (clip?.startMs ?? 0));
  const values = keyedValues(motion, local);
  const keyHere = (prop: MotionProperty) => Boolean(motion?.tracks[prop]?.some((k) => Math.abs(k.tMs - local) < KEY_EPSILON_MS));
  const anyKeyHere = times.some((t) => Math.abs(t - timeMs) < KEY_EPSILON_MS);
  const keyAtPlayhead = MOTION_PROPERTIES.flatMap((p) => motion?.tracks[p.id] ?? []).find((k) => Math.abs(k.tMs - local) < KEY_EPSILON_MS);
  const easingHere = keyAtPlayhead?.easing ?? "ease-in-out";
  const bezier = keyAtPlayhead?.bezier ?? EASING_POINTS["ease-in-out"];
  const spring = keyAtPlayhead?.spring ?? DEFAULT_SPRING;

  const camTrack = cameraTrack(scene);
  const camClips = (camTrack?.clips ?? []).filter((c) => c.kind === "camera") as CameraClip[];
  const camHere = camClips.find((c) => timeMs >= c.startMs && timeMs < clipEnd(c));

  const camFocus = camHere?.payload.focus;
  const setFocus = (focus: CameraFocus) => camHere && editScene((s) => setCameraPayload(s, camHere.id, { focus }));

  const editMotion = (fn: (m: ClipMotion | undefined) => ClipMotion | undefined) => {
    if (!clip) return;
    editScene((s) => setClipMotion(s, clip.id, fn(clip.motion)));
  };

  const jump = (dir: 1 | -1) => {
    const list = dir > 0 ? times.filter((t) => t > timeMs + 1) : times.filter((t) => t < timeMs - 1).reverse();
    if (list.length) setTimeMs(list[0]);
  };

  const zoomHere = () => {
    const res = addCameraClip(scene, timeMs, 3000, { x: 50, y: 50 });
    if (!res.clipId) {
      onStatus?.("There is no free room on the camera track at the playhead.");
      return;
    }
    editScene(() => res.scene);
  };

  // An acted scene has people to go to; a split screen has no camera to move.
  const cast = scene.skit && scene.skit.layout !== "split" && scene.skit.cast.length > 1 ? scene.skit.cast : null;
  const focusHere = () => {
    const made = focusFor(scene, timeMs);
    if (!made) return;
    const res = addCameraClip(scene, timeMs, made.durationMs, { inMs: 1100, outMs: 700, easing: "ease-in-out", focus: made.focus });
    if (!res.clipId) {
      onStatus?.("There is no free room on the camera track at the playhead.");
      return;
    }
    editScene(() => res.scene);
  };

  const runSmartFocus = () => {
    const res = applySmartFocus(scene, SAMPLE_CURSOR_TRACK);
    editScene(() => res.scene);
    onStatus?.(`SmartFocus made ${res.added} zoom${res.added === 1 ? "" : "s"} from the sample cursor track.`);
  };

  const behavior = motion?.behavior;
  const path = motion?.path;

  return (
    <div className="space-y-3 text-xs">
      {reducedMotion && <p className="rounded border border-edge bg-raised p-2 text-ink-muted">Motion is off (Static). Switch to Animated to see it on the stage.</p>}

      {/* Transport */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5">
          <button type="button" className={btn} onClick={() => jump(-1)} aria-label="Previous keyframe" title="Previous keyframe">
            <SkipBack className="h-3 w-3" />
          </button>
          <button type="button" className={btn} onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause" : "Play"}>
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          </button>
          <button type="button" className={btn} onClick={() => jump(1)} aria-label="Next keyframe" title="Next keyframe">
            <SkipForward className="h-3 w-3" />
          </button>
          <span className="ms-auto font-mono text-ink">
            {fmt(timeMs)} / {fmt(scene.durationMs)}
          </span>
        </div>
        <div className="relative">
          <input
            type="range"
            min={0}
            max={scene.durationMs}
            step={10}
            value={timeMs}
            onChange={(e) => setTimeMs(Number(e.target.value))}
            aria-label="Playhead"
            className="w-full accent-[var(--accent)]"
          />
          <div className="pointer-events-none relative h-2" aria-hidden>
            {times.map((t) => (
              <span key={`k${t}`} className="absolute top-0 h-2 w-2 -translate-x-1/2 rotate-45 bg-accent" style={{ left: `${(t / scene.durationMs) * 100}%` }} />
            ))}
            {camClips.map((c) => (
              <span
                key={c.id}
                className="absolute top-0.5 h-1 rounded bg-ink-muted/60"
                style={{ left: `${(c.startMs / scene.durationMs) * 100}%`, width: `${(c.durationMs / scene.durationMs) * 100}%` }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Keyframes */}
      <section className="rounded-lg border border-line bg-ground p-2.5">
        <h3 className="mb-1.5 font-semibold text-ink">{selectedLayer ? `${layerLabel(resolveStageLayout(preset), selectedLayer)}: keyframes` : "Keyframes"}</h3>
        {!selectedLayer ? (
          <p className="text-ink-muted">Select a layer on the stage to animate it.</p>
        ) : !clip ? (
          <p className="text-ink-muted">This layer has no clip at the playhead.</p>
        ) : (
          <>
            <div className="space-y-1">
              {MOTION_PROPERTIES.map((p) => (
                <label key={p.id} className="grid grid-cols-[16px_64px_1fr_52px] items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!canEdit}
                    aria-pressed={keyHere(p.id)}
                    title={keyHere(p.id) ? "Key at the playhead" : "Add a key at the playhead"}
                    onClick={() => editMotion((m) => setKeyframe(m, p.id, { tMs: local, value: values[p.id] }))}
                    className="disabled:opacity-40"
                  >
                    <Diamond className={`h-3 w-3 ${keyHere(p.id) ? "fill-accent text-accent" : "text-ink-muted"}`} />
                  </button>
                  <span className="text-ink-body">{p.label}</span>
                  <input
                    type="range"
                    min={p.min}
                    max={p.max}
                    step={p.step}
                    disabled={!canEdit}
                    value={values[p.id]}
                    onChange={(e) => editMotion((m) => setKeyframe(m, p.id, { tMs: local, value: Number(e.target.value) }))}
                    className="w-full accent-[var(--accent)]"
                  />
                  <span className="text-end font-mono text-ink">
                    {Number(values[p.id].toFixed(2))}
                    {p.unit}
                  </span>
                </label>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button type="button" className={btn} disabled={!canEdit} onClick={() => editMotion((m) => captureKeyframes(m, local))}>
                <Diamond className="h-3 w-3" /> Key all
              </button>
              <button type="button" className={btn} disabled={!canEdit || !anyKeyHere} onClick={() => editMotion((m) => removeKeyframesAt(m, local))}>
                <Trash2 className="h-3 w-3" /> Delete keys here
              </button>
              <select
                aria-label="Easing to the next key"
                disabled={!canEdit || !anyKeyHere}
                value={easingHere}
                onChange={(e) => editMotion((m) => setKeyEasing(m, local, e.target.value as MotionEasing))}
                className={`${field} w-auto`}
              >
                {EASINGS.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.label}
                  </option>
                ))}
              </select>
            </div>
            {anyKeyHere && easingHere === "bezier" ? (
              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                {(["Start X", "Start Y", "End X", "End Y"] as const).map((label, i) => (
                  <Range
                    key={label}
                    label={label}
                    value={bezier[i]}
                    min={i % 2 ? -1 : 0}
                    max={i % 2 ? 2 : 1}
                    step={0.01}
                    disabled={!canEdit}
                    onCommit={(v) => editMotion((m) => setKeyEasing(m, local, "bezier", { bezier: bezier.map((n, k) => (k === i ? v : n)) as typeof bezier }))}
                  />
                ))}
              </div>
            ) : null}
            {anyKeyHere && easingHere === "spring" ? (
              <div className="mt-2 grid grid-cols-3 gap-x-3">
                {(
                  [
                    ["stiffness", "Stiffness", 500, 5],
                    ["damping", "Damping", 60, 0.5],
                    ["mass", "Mass", 5, 0.1],
                  ] as const
                ).map(([key, label, max, step]) => (
                  <Range
                    key={key}
                    label={label}
                    value={spring[key]}
                    min={SPRING_LIMITS[key].min}
                    max={max}
                    step={step}
                    disabled={!canEdit}
                    onCommit={(v) => editMotion((m) => setKeyEasing(m, local, "spring", { spring: { ...spring, [key]: v } }))}
                  />
                ))}
              </div>
            ) : null}
          </>
        )}
      </section>

      {/* Behaviors */}
      {clip && selectedLayer && (
        <section className="rounded-lg border border-line bg-ground p-2.5">
          <h3 className="mb-1.5 font-semibold text-ink">Behavior</h3>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ["in", "In", BEHAVIOR_IN],
                ["during", "During", BEHAVIOR_DURING],
                ["out", "Out", BEHAVIOR_OUT],
              ] as const
            ).map(([key, label, list]) => (
              <label key={key} className="space-y-0.5">
                <span className="text-ink-muted">{label}</span>
                <select
                  disabled={!canEdit}
                  value={behavior?.[key] ?? "none"}
                  onChange={(e) =>
                    editMotion((m) =>
                      setBehavior(m, {
                        ...(behavior ?? { ...DEFAULT_BEHAVIOR, in: "none" }),
                        [key]: e.target.value as BehaviorIn & BehaviorDuring & BehaviorOut,
                      })
                    )
                  }
                  className={field}
                >
                  {list.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {behavior && (
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              {(["inMs", "outMs"] as const).map((k) => (
                <label key={k} className="flex items-center gap-1">
                  <span className="text-ink-muted">{k === "inMs" ? "In" : "Out"} (s)</span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.1}
                    disabled={!canEdit}
                    value={behavior[k] / 1000}
                    onChange={(e) => editMotion((m) => setBehavior(m, { ...behavior, [k]: Math.round(Number(e.target.value) * 1000) }))}
                    className={field}
                  />
                </label>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Motion path */}
      {clip && selectedLayer && (
        <section className="rounded-lg border border-line bg-ground p-2.5">
          <h3 className="mb-1.5 font-semibold text-ink">Motion path</h3>
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="Path"
              disabled={!canEdit}
              value={path?.templateId ?? ""}
              onChange={(e) => {
                const id = e.target.value;
                const target = selectedLayer === "drone" ? deliverTarget(preset) : undefined;
                const start = Math.max(0, local);
                const next = id ? templatePath(id, start, Math.min(clip.durationMs, start + 3600), target) : null;
                editMotion((m) => setPath(m, next ?? undefined));
              }}
              className={`${field} w-auto`}
            >
              <option value="">None</option>
              {PATH_TEMPLATES.map((p) => (
                <option key={p.id} value={p.id} title={p.note}>
                  {p.label}
                </option>
              ))}
            </select>
            {path && (
              <label className="inline-flex items-center gap-1 text-ink-body">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={path.orient}
                  onChange={(e) => editMotion((m) => setPath(m, { ...path, orient: e.target.checked }))}
                />
                Face along the path
              </label>
            )}
          </div>
          {path && (
            <p className="mt-1.5 text-ink-muted">
              {fmt(clip.startMs + path.startMs)} to {fmt(clip.startMs + path.endMs)} · {path.points.length} points. The path starts at the playhead; the dashed line on the stage shows it.
            </p>
          )}
        </section>
      )}

      {/* Zoom and pan */}
      <section className="rounded-lg border border-line bg-ground p-2.5">
        <h3 className="mb-1.5 font-semibold text-ink">Zoom and pan</h3>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={btn} disabled={!canEdit || Boolean(camHere)} onClick={zoomHere}>
            <ZoomIn className="h-3 w-3" /> Zoom here
          </button>
          {cast && (
            <button
              type="button"
              className={btn}
              disabled={!canEdit || Boolean(camHere)}
              onClick={focusHere}
              title="The camera goes to one person until the others are out of the frame."
            >
              <UserRound className="h-3 w-3" /> Focus on a character
            </button>
          )}
          <button
            type="button"
            className={btn}
            disabled={!canEdit}
            onClick={runSmartFocus}
            title="Zooms on the clicks and typing of a cursor track. Until a recording exists it uses a sample track."
          >
            <Wand2 className="h-3 w-3" /> SmartFocus (sample track)
          </button>
        </div>
        {camHere ? (
          <div className="mt-2 space-y-1">
            <p className="text-ink-muted">
              {camHere.payload.source === "smartfocus" ? "SmartFocus" : camFocus ? "Focus on a character" : "Zoom-n-pan"} clip, {fmt(camHere.startMs)} to {fmt(clipEnd(camHere))}
            </p>
            {cast && camFocus && (
              <div className="space-y-1.5">
                <label className="grid grid-cols-[64px_1fr] items-center gap-1.5">
                  <span className="text-ink-body">Go to</span>
                  <select
                    className={field}
                    disabled={!canEdit}
                    value={camFocus.on}
                    onChange={(e) => setFocus({ on: e.target.value, lookers: camFocus.lookers.length ? cast.filter((m) => m.id !== e.target.value).map((m) => m.id) : [] })}
                  >
                    {cast.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                <Lookers people={cast.filter((m) => m.id !== camFocus.on)} picked={camFocus.lookers} disabled={!canEdit} onChange={(lookers) => setFocus({ ...camFocus, lookers })} />
              </div>
            )}
            {!(cast && camFocus) && (
              [
                ["x", "Look at X", 0, 100, 0.5],
                ["y", "Look at Y", 0, 100, 0.5],
                ["zoom", "Zoom", 1, 4, 0.05],
              ] as const
            ).map(([k, label, min, max, step]) => (
              <label key={k} className="grid grid-cols-[64px_1fr_40px] items-center gap-1.5">
                <span className="text-ink-body">{label}</span>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  disabled={!canEdit}
                  value={camHere.payload[k]}
                  onChange={(e) => editScene((s) => setCameraPayload(s, camHere.id, { [k]: Number(e.target.value) } as Partial<CameraClipPayload>))}
                  className="w-full accent-[var(--accent)]"
                />
                <span className="text-end font-mono text-ink">{camHere.payload[k]}</span>
              </label>
            ))}
            <div className="grid grid-cols-2 gap-1.5">
              {(["inMs", "outMs"] as const).map((k) => (
                <label key={k} className="flex items-center gap-1">
                  <span className="text-ink-muted">{k === "inMs" ? "In" : "Out"} (s)</span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.1}
                    disabled={!canEdit}
                    value={camHere.payload[k] / 1000}
                    onChange={(e) => editScene((s) => setCameraPayload(s, camHere.id, { [k]: Math.round(Number(e.target.value) * 1000) }))}
                    className={field}
                  />
                </label>
              ))}
            </div>
            <button type="button" className={btn} disabled={!canEdit} onClick={() => editScene((s) => removeClip(s, camHere.id))}>
              <Trash2 className="h-3 w-3" /> Remove this zoom
            </button>
          </div>
        ) : (
          <p className="mt-1.5 text-ink-muted">
            {camClips.length ? `${camClips.length} zoom${camClips.length === 1 ? "" : "s"} in this scene. Move the playhead onto one to edit it.` : "No zooms yet."} Out set to 0 holds the zoom until the next one, which pans straight on.
          </p>
        )}
      </section>
    </div>
  );
}
