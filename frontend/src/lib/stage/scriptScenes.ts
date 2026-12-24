/**
 * The timeline a lesson opens with before anyone has edited its video: one scene per video
 * concept, made from the same script the stage preview plays. Each scene has
 *
 * - a stage-layer track per stage layer, cut where the script changes a layer's animation
 *   (the drone's cue per segment, the box the drone presents on a "concept_cue"), with the
 *   animation on the clip so it can be changed or moved on the timeline;
 * - a subtitle track (a caption track) with one cue per segment's spoken text;
 * - a marker at the start of every segment, named after its shot code.
 *
 * Nothing is saved until the first edit: the studio shows this video while `lesson.video`
 * has no scenes, and the first edit saves it as the lesson's video.
 */
import type { BlueprintPreset, StageAnimationStyle, StageLayerId, StageLayout } from "@/types/blueprint";
import type { Concept, Lesson, ScriptSegment } from "@/types/course";
import type { Clip, LessonVideo, Marker, Scene, Track } from "@/types/timeline";
import { STAGE_LAYERS, resolveStageLayout } from "@/lib/stage/layout";
import { playbackStyles } from "@/lib/stage/playback";
import { newCaptionTrack } from "@/lib/captions/track";
import { writeCaptionTrack } from "@/lib/captions/timeline";
import { newId, normalizeLessonVideo } from "@/lib/timeline";
import { DEFAULT_ACTING, setActing } from "@/lib/cinema/timeline";

const ms = (sec: number) => Math.max(0, Math.round(sec * 1000));

/** The label a drone cue gets on its clip. */
const CUE_LABELS: Record<ScriptSegment["droneCue"], string> = {
  calm_idle: "Calm idle",
  intro_lens_pulse: "Intro lens pulse",
  concept_cue: "Concept cue",
  subtle_nod: "Subtle nod",
  lens_switch_preview: "Lens switch",
};

/** Segments sorted by start, kept inside the scene. */
function cleanSegments(segments: ScriptSegment[], durationMs: number): ScriptSegment[] {
  return [...segments]
    .filter((s) => Number.isFinite(s.startSec) && Number.isFinite(s.endSec) && s.endSec > s.startSec && ms(s.startSec) < durationMs)
    .sort((a, b) => a.startSec - b.startSec);
}

/**
 * One layer's clips: a clip per run of segments with the same animation, covering the whole
 * scene. A clip carries an animation only where the script differs from the preset's style.
 */
function layerClips(
  layer: StageLayerId,
  segments: ScriptSegment[],
  styles: Partial<Record<StageLayerId, StageAnimationStyle>>[],
  layout: StageLayout | undefined,
  durationMs: number
): Clip[] {
  const base = layout?.animations[layer] ?? "idle";
  const runs: { startMs: number; animation?: StageAnimationStyle; label?: string }[] = [];
  segments.forEach((seg, i) => {
    const style = styles[i]?.[layer];
    const animation = style && style !== base ? style : undefined;
    const label = layer === "drone" ? CUE_LABELS[seg.droneCue] : undefined;
    const prev = runs[runs.length - 1];
    if (prev && prev.animation === animation && prev.label === label) return;
    runs.push({ startMs: i === 0 ? 0 : ms(seg.startSec), animation, label });
  });
  if (!runs.length) runs.push({ startMs: 0 });
  return runs.map((run, i) => {
    const end = i + 1 < runs.length ? runs[i + 1].startMs : durationMs;
    return {
      id: newId("clip"),
      kind: "stage-layer",
      payload: { layerId: layer, ...(run.animation ? { animation: run.animation } : {}) },
      startMs: run.startMs,
      durationMs: Math.max(1, end - run.startMs),
      sourceInMs: 0,
      speed: 1,
      ...(run.label ? { label: run.label } : {}),
    } as Clip;
  });
}

/** A scene for one video concept, from its script. Null when the concept has no script. */
export function sceneFromScript(concept: Concept, opts: { presetId?: string; layout?: StageLayout } = {}): Scene | null {
  const meta = concept.videoMeta;
  if (!meta || !meta.scriptSegments.length) return null;
  const lastEnd = meta.scriptSegments.reduce((m, s) => Math.max(m, ms(s.endSec)), 0);
  const durationMs = Math.max(ms(meta.durationSec || 0), lastEnd, 1000);
  const segments = cleanSegments(meta.scriptSegments, durationMs);
  if (!segments.length) return null;

  const layout = opts.layout;
  const styles = segments.map((_, i) => (layout ? playbackStyles(layout, segments, i) : droneOnlyStyles(segments[i])));
  const tracks: Track[] = STAGE_LAYERS.map((layerId) => ({
    id: newId("track"),
    kind: "stage-layer" as const,
    name: layerId,
    hidden: false,
    locked: false,
    muted: false,
    clips: layerClips(layerId, segments, styles, layout, durationMs),
  }));
  const markers: Marker[] = segments.map(
    (s, i) => ({ id: newId("marker"), kind: "marker", timeMs: ms(s.startSec), label: s.shotCode || `Segment ${i + 1}`, payload: {} }) as Marker
  );
  let scene: Scene = { id: newId("scene"), title: concept.title.slice(0, 80) || "Scene", conceptId: concept.id, durationMs, tracks, markers };
  if (opts.presetId) scene.presetId = opts.presetId;
  scene = writeCaptionTrack(
    scene,
    newCaptionTrack({
      id: newId("captions"),
      language: "ar-EG",
      label: "العربية (script)",
      origin: "manual",
      cues: segments.filter((s) => s.spokenText.trim()).map((s) => ({ id: newId("cue"), startSec: s.startSec, endSec: s.endSec, text: s.spokenText })),
    })
  );
  // The presenter speaks, blinks and moves with the voice from the start, whichever avatar is on the
  // stage; the Cinema panel can turn it off per scene.
  return setActing(scene, DEFAULT_ACTING);
}

/** Without a stage layout only the drone's cue is known. */
function droneOnlyStyles(seg: ScriptSegment): Partial<Record<StageLayerId, StageAnimationStyle>> {
  const cue = seg.droneCue;
  return { drone: cue === "intro_lens_pulse" || cue === "lens_switch_preview" ? "pulse" : cue === "subtle_nod" ? "float" : "idle" };
}

/** The lesson's video made from its script: a scene per video concept, in lesson order. */
export function videoFromScript(lesson: Lesson | null | undefined, layout?: StageLayout): LessonVideo {
  const scenes = (lesson?.concepts ?? [])
    .map((c) => sceneFromScript(c, { presetId: lesson?.presetId, layout }))
    .filter((s): s is Scene => s !== null);
  return { version: 1, scenes };
}

/**
 * The video a project or lesson opens with: its own video when it has scenes, otherwise the
 * one made from its script (empty for a lesson with no video concepts, such as a blank project).
 * Pure: showing it is not an edit, and nothing is saved until the first change.
 */
export function seedProjectVideo(preset: BlueprintPreset | null | undefined, lesson: Lesson | null | undefined): LessonVideo {
  const own = normalizeLessonVideo(lesson?.video);
  return own.scenes.length ? own : videoFromScript(lesson, preset ? resolveStageLayout(preset) : undefined);
}
