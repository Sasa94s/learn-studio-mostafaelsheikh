/**
 * Compiles a lesson's timeline into the project manifest (types/cinema.ts). The timeline stays
 * the one stored source; this turns it into flat tracks in lesson time that the evaluator can
 * read without knowing any of the studio's features. Pure: the same lesson gives the same manifest.
 */
import type { StageLayerId } from "@/types/blueprint";
import type { PresetEffects } from "@/types/effects";
import type { Keyframe, MotionEasing } from "@/types/motion";
import type { Clip, LessonVideo, LocalMediaRef, Scene, Track } from "@/types/timeline";
import {
  MANIFEST_VERSION,
  type AudioAnalysis,
  type AvatarTrackData,
  type Interpolation,
  type KeyframePoint,
  type KeyframeTrack,
  type ManifestAsset,
  type ManifestClip,
  type ManifestScene,
  type ManifestTrack,
  type ManifestTrackType,
  type Mood,
  type MoodSpan,
  type ProjectManifest,
  type SubtitleSegment,
  type SubtitleWord,
} from "@/types/cinema";
import type { Motions } from "@/types/voiceMotion";
import { sanitizeAnnotationPayload } from "@/lib/annotations/annotations";
import { trackAudioSettings } from "@/lib/audio/timelineAudio";
import { captionTrackFromTimeline } from "@/lib/captions/timeline";
import { effectiveClipEffects } from "@/lib/effects/timeline";
import { EASING_POINTS } from "@/lib/motion/easing";
import { clipEnd, lessonDuration, sceneStarts } from "@/lib/timeline";
import { lineSpans } from "@/lib/skits/scene";
import { storyData } from "@/lib/story/play";
import type { ManifestSkit, Skit, SkitEmotion } from "@/types/skit";
import { narrationClips } from "@/lib/voice/narration";
import { walkData } from "@/lib/walk/play";
import { sceneWalkTimes } from "@/lib/walk/scene";
import { wordsInStep } from "./inStep";
import { visemesFromWords } from "./lips";
import { posesBySeed, posesFromWords } from "./talkStyles";
import { vfxDef } from "./effects";
import { hashSeed } from "./random";
import { distributeWords, lineRules, paginate, resolveOverlaps, resolveSubtitleStyle, wordsFromSpeech } from "./subtitles";
import { captionLookOf, moodMarkers, voiceClipsOver } from "./timeline";
import { sceneWords, timePhrase } from "./labels/timing";

export interface CompileOptions {
  id: string;
  width: number;
  height: number;
  fps?: number;
  /** One scene only; it then starts at 0. */
  sceneId?: string | null;
  /** The preset's effects, for layers whose clip has none of its own. */
  effects?: PresetEffects;
  backgroundColor?: string;
  /** Loudness of the sound files that were read so far, by media id. */
  analysis?: ReadonlyMap<string, AudioAnalysis>;
  /** What the motion model made of the voice, by acting clip (lib/voiceMotion/motions.ts). */
  motions?: Motions;
}

const HOW: Record<MotionEasing, Interpolation> = {
  linear: "linear", hold: "step", spring: "spring", bezier: "bezier", "ease-in": "bezier", "ease-out": "bezier", "ease-in-out": "bezier", brand: "bezier",
};
const PATHS = { x: "transform.x", y: "transform.y", scale: "transform.scale", rotate: "transform.rotation", opacity: "opacity" } as const;

function point(k: Keyframe): KeyframePoint {
  const easing = k.easing ?? "ease-in-out";
  const out: KeyframePoint = { timeMs: k.tMs, value: k.value, interpolation: HOW[easing] };
  if (easing === "spring") {
    if (k.spring) out.spring = k.spring;
  } else if (HOW[easing] === "bezier") out.bezier = easing === "bezier" ? (k.bezier ?? EASING_POINTS["ease-in-out"]) : EASING_POINTS[easing as keyof typeof EASING_POINTS];
  return out;
}

const keyframesOf = (clip: Clip): KeyframeTrack[] =>
  Object.entries(clip.motion?.tracks ?? {}).flatMap(([prop, keys]) =>
    keys?.length ? [{ propertyPath: PATHS[prop as keyof typeof PATHS], interpolation: "bezier" as const, points: keys.map(point) }] : []
  );

const TYPE: Partial<Record<Track["kind"], ManifestTrackType>> = {
  "stage-layer": "overlay", annotation: "overlay", title: "overlay", video: "video", audio: "audio", caption: "subtitle", performance: "avatar", acting: "avatar", vfx: "vfx", camera: "vfx", phrase: "overlay",
};

/** The words said in a scene, in lesson time, from the narration's own word times. */
function spokenWords(scene: Scene, off: number, analysis?: CompileOptions["analysis"]): SubtitleWord[] {
  const heard = new Set(scene.tracks.filter((t) => !t.hidden && !t.muted).flatMap((t) => t.clips.map((c) => c.id)));
  return narrationClips(scene).flatMap((c) => {
    if (!heard.has(c.id) || c.freeze) return [];
    const at = (ms: number) => Math.round(off + c.startMs + (ms - c.sourceInMs) / c.speed);
    const end = off + clipEnd(c);
    const sound = c.narration.inStep ? undefined : analysis?.get(c.payload.media.mediaId);
    const words = c.narration.words ?? [];
    return (sound ? wordsInStep(words, sound) : words)
      .map((w): SubtitleWord => ({ text: w.text, startMs: Math.max(off + c.startMs, at(w.startMs)), endMs: Math.min(end, at(w.endMs)), ...(w.gaps ? { gaps: w.gaps.map(([a, b]) => [at(a), at(b)]) } : {}) }))
      .map(({ gaps, ...w }) => {
        const inside = gaps?.filter(([a, b]) => a > w.startMs && b < w.endMs);
        return inside?.length ? { ...w, gaps: inside } : w;
      })
      .filter((w) => w.endMs > w.startMs);
  });
}

function segmentsOf(track: Track, off: number, spoken: SubtitleWord[], aspect: number): SubtitleSegment[] {
  const presetId = captionLookOf(track)?.presetId ?? "studio";
  const out: SubtitleSegment[] = [];
  for (const cue of captionTrackFromTimeline(track).cues) {
    const startMs = Math.round(off + cue.startSec * 1000);
    const endMs = Math.round(off + cue.endSec * 1000);
    if (endMs <= startMs || !cue.text.trim()) continue;
    const words =
      cue.words?.map((w) => ({ text: w.text, startMs: Math.round(off + w.startSec * 1000), endMs: Math.round(off + w.endSec * 1000) })) ??
      wordsFromSpeech(cue.text, startMs, endMs, spoken) ??
      distributeWords(cue.text, startMs, endMs);
    const place = track.clips.find((c) => c.id === cue.id)?.captionPlace;
    out.push({ id: cue.id, startMs, endMs, text: cue.text, words, stylePresetId: presetId, ...(place ? { positionOverride: place } : {}) });
  }
  const clean = resolveOverlaps(out);
  return presetId === "studio" ? clean : clean.flatMap((s) => paginate(s, lineRules(aspect)));
}

function moodSpans(scene: Scene, off: number): MoodSpan[] {
  const marks = moodMarkers(scene).sort((a, b) => a.timeMs - b.timeMs);
  return marks.map((m, i) => ({
    startMs: off + m.timeMs,
    endMs: off + (marks[i + 1]?.timeMs ?? scene.durationMs),
    mood: m.payload.mood,
    intensity: m.payload.intensity,
  }));
}

function actingData(scene: Scene, clip: Clip<"acting">, off: number, spoken: SubtitleWord[], captions: SubtitleSegment[], motions?: Motions): AvatarTrackData {
  const from = off + clip.startMs;
  const to = off + clipEnd(clip);
  const voices = voiceClipsOver(scene, clip).map((c) => c.id);
  const motion = motions?.get(clip.id);
  const inside = (w: SubtitleWord) => w.startMs < to && w.endMs > from;
  let words = spoken.filter(inside);
  // Asked for words with none timed: the captions say what is spoken.
  if (!words.length && clip.payload.lipSync === "viseme") words = captions.flatMap((s) => s.words).filter(inside);
  const { style, sharedMoves } = clip.payload;
  const byWords = clip.payload.lipSync !== "amplitude" && words.length > 0;
  return {
    avatarId: "presenter",
    audioClipId: voices[0] ?? null,
    audioClipIds: voices,
    lipSyncMode: byWords ? "viseme" : "amplitude",
    visemes: byWords ? visemesFromWords(words) : [],
    ...(style !== "natural" ? { talkStyle: style, ...(sharedMoves ? { sharedMoves } : {}), poses: words.length ? posesFromWords(words, style, sharedMoves) : posesBySeed(hashSeed(clip.id), from, to, style, sharedMoves) } : {}),
    expressions: moodSpans(scene, off),
    blinkSeed: hashSeed(clip.id),
    idleMotionIntensity: clip.payload.idle,
    frame: clip.payload.frame,
    groundShadow: clip.payload.groundShadow,
    ...(motion ? { motion: { ...motion, startMs: from } } : {}),
  };
}

/** The acted scene's lines in time, with the mouth shapes of their words. */
/** An acted scene ready to draw, with its lines in project time. */
export function skitData(scene: Scene, skit: Skit, off: number, spoken: SubtitleWord[]): ManifestSkit {
  const spans = new Map(lineSpans(scene).map((s) => [s.id, s]));
  const said = new Map<string, SubtitleWord[]>();
  const lines = skit.lines
    .flatMap((l) => {
      const span = spans.get(l.id);
      if (!span) return [];
      const startMs = off + span.startMs;
      const endMs = off + span.endMs;
      const heard = spoken.filter((w) => w.startMs >= startMs && w.startMs < endMs);
      const words = heard.length ? heard : distributeWords(l.text, startMs, endMs);
      said.set(l.id, words);
      return [{ ...l, startMs, endMs, visemes: visemesFromWords(words) }];
    })
    .sort((a, b) => a.startMs - b.startMs);
  const lead = skit.cast.find((m) => !m.look);
  const { lines: _lines, ...rest } = skit;
  void _lines;
  const out: ManifestSkit = { ...rest, lines, endMs: off + scene.durationMs };
  if (lead) {
    const own = lines.filter((l) => l.who === lead.id);
    const words = own.flatMap((l) => said.get(l.id)!);
    out.presenter = {
      memberId: lead.id,
      data: {
        avatarId: "presenter",
        audioClipId: null,
        audioClipIds: [],
        lipSyncMode: "viseme",
        visemes: visemesFromWords(words),
        ...(lead.style !== "natural" ? { talkStyle: lead.style, poses: posesFromWords(words, lead.style) } : {}),
        expressions: own.map((l) => ({ startMs: l.startMs, endMs: l.endMs + Math.min(400, l.pauseMs), mood: SKIT_MOOD[l.emotion], intensity: 0.85 })),
        blinkSeed: hashSeed(lead.id),
        idleMotionIntensity: lead.energy,
        frame: "none",
        groundShadow: false,
      },
    };
  }
  return out;
}

const SKIT_MOOD: Record<SkitEmotion, Mood> = { calm: "neutral", happy: "happy", laughing: "happy", surprised: "surprised", confused: "focused", thinking: "focused", annoyed: "focused", worried: "focused", sad: "neutral", proud: "emphatic" };

export function compileManifest(video: LessonVideo, opts: CompileOptions): ProjectManifest {
  const starts = sceneStarts(video);
  const picked = video.scenes.map((scene, i) => ({ scene, start: starts[i], first: i === 0 })).filter(({ scene }) => !opts.sceneId || scene.id === opts.sceneId);
  const base = opts.sceneId ? (picked[0]?.start ?? 0) : 0;
  const aspect = opts.width / opts.height;
  const assets = new Map<string, ManifestAsset>();
  const asset = (kind: ManifestAsset["kind"], media: LocalMediaRef): string => {
    if (!assets.has(media.mediaId)) {
      const analysis = kind === "audio" ? opts.analysis?.get(media.mediaId) : undefined;
      assets.set(media.mediaId, { id: media.mediaId, kind, media, ...(analysis ? { analysis } : {}) });
    }
    return media.mediaId;
  };
  const scenes: ManifestScene[] = [];
  const tracks: ManifestTrack[] = [];

  for (const { scene, start, first } of picked) {
    const off = start - base;
    const t = scene.transitionIn;
    const prev = first || opts.sceneId ? null : video.scenes[video.scenes.indexOf(scene) - 1];
    const overlap = prev && t && t.type !== "cut" ? Math.min(t.durationMs, scene.durationMs, prev.durationMs) : 0;
    scenes.push({
      id: scene.id,
      title: scene.title,
      startMs: off,
      durationMs: scene.durationMs,
      ...(overlap > 0 && t ? { transition: { type: t.type, durationMs: overlap, scope: t.scope, layerIds: t.scope === "layers" ? (t.layerIds ?? []) : [], seed: hashSeed(scene.id) } } : {}),
    });
    const spoken = spokenWords(scene, off, opts.analysis);
    if (scene.skit) scenes[scenes.length - 1].skit = skitData(scene, scene.skit, off, spoken);
    if (scene.story) scenes[scenes.length - 1].story = storyData(scene, scene.story, off, spoken);
    if (scene.walk) scenes[scenes.length - 1].walk = walkData(scene.walk, sceneWalkTimes(scene).steps, off, off + scene.durationMs, spoken, aspect);
    const captions = new Map(scene.tracks.filter((x) => x.kind === "caption").map((x) => [x.id, segmentsOf(x, off, spoken, aspect)]));
    const words = sceneWords(scene);
    const shownCaptions = scene.tracks.find((x) => x.kind === "caption" && !x.hidden && !(x.walkLines && scene.walk));

    scene.tracks.forEach((track, order) => {
      const type = TYPE[track.kind];
      if (!type) return;
      const clips: ManifestClip[] = [];
      for (const c of track.clips) {
        const speed = c.freeze ? 0 : c.speed;
        const common = {
          id: c.id,
          trackId: track.id,
          sceneId: scene.id,
          startMs: off + c.startMs,
          durationMs: c.durationMs,
          inPointMs: c.sourceInMs,
          outPointMs: Math.round(c.sourceInMs + c.durationMs * speed),
          opacity: 1,
          transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, anchorX: 0.5, anchorY: 0.5 },
          blendMode: "normal" as const,
          keyframes: keyframesOf(c),
          effects: [],
        };
        switch (c.kind) {
          case "stage-layer":
            clips.push({
              ...common,
              type: "overlay",
              overlay: {
                kind: "stage-layer",
                layerId: c.payload.layerId as StageLayerId,
                effects: effectiveClipEffects(c, { effects: opts.effects }),
                ...(c.payload.animation ? { animation: c.payload.animation } : {}),
                ...(c.motion?.behavior ? { behavior: c.motion.behavior } : {}),
                ...(c.motion?.path ? { path: c.motion.path } : {}),
              },
            });
            break;
          case "annotation": {
            const annotation = sanitizeAnnotationPayload(c.payload, c.durationMs);
            if (annotation) clips.push({ ...common, type: "overlay", overlay: { kind: "annotation", annotation } });
            break;
          }
          case "title": {
            const { templateId, heading, subheading, direction } = c.payload;
            clips.push({
              ...common,
              type: "overlay",
              overlay: { kind: "title", title: { templateId, heading, direction, ...(subheading ? { subheading } : {}) }, enterMs: c.transitionIn?.durationMs ?? 0, ...(c.transitionIn ? { enterType: c.transitionIn.type } : {}) },
            });
            break;
          }
          case "media": {
            const rect = c.recordingLayout?.rect;
            // Hidden by its layout, such as the camera in "screen only".
            if (c.recordingLayout && !rect) break;
            clips.push({
              ...common,
              type: "video",
              assetId: asset(c.payload.mediaType, c.payload.media),
              speed,
              video: {
                mediaType: c.payload.mediaType,
                rect: rect ? { x: rect.x, y: rect.y, w: rect.w, h: rect.h } : { x: 0, y: 0, w: 100, h: 100 },
                fit: c.recordingSource === "camera" ? "cover" : "contain",
                radiusPercent: c.recordingLayout?.radius ?? 0,
                ...(c.mediaLook ? { look: c.mediaLook } : {}),
              },
            });
            break;
          }
          case "audio":
            clips.push({ ...common, type: "audio", assetId: asset("audio", c.payload.media), speed, volume: c.payload.volume, role: trackAudioSettings(track).role });
            break;
          case "performance":
            clips.push({
              ...common,
              type: "avatar",
              assetId: asset("script", c.payload.script),
              speed,
              performance: { script: c.payload.script, ...(c.payload.visibleParts ? { visibleParts: c.payload.visibleParts } : {}), ...(c.payload.emotions ? { emotions: c.payload.emotions } : {}) },
            });
            break;
          case "acting":
            clips.push({ ...common, type: "avatar", speed: 1, avatar: actingData(scene, c, off, spoken, shownCaptions ? captions.get(shownCaptions.id)! : [], opts.motions) });
            break;
          case "camera":
            clips.push({ ...common, type: "vfx", camera: c.payload });
            break;
          case "vfx": {
            if (!vfxDef(c.payload.type)) break;
            if (c.payload.lut) asset("lut", c.payload.lut);
            clips.push({
              ...common,
              type: "vfx",
              effects: [
                {
                  id: c.id,
                  type: c.payload.type,
                  enabled: true,
                  startMs: common.startMs,
                  endMs: common.startMs + c.durationMs,
                  params: c.payload.params,
                  seed: hashSeed(c.id),
                  ...(c.payload.react ? { react: c.payload.react } : {}),
                  ...(c.payload.lut ? { lut: c.payload.lut } : {}),
                },
              ],
            });
            break;
          }
          case "phrase":
            clips.push({ ...common, type: "overlay", overlay: { kind: "phrase", ...timePhrase(c, c.payload, words, spoken.map((w) => ({ ...w, startMs: w.startMs - off, endMs: w.endMs - off }))) } });
            break;
          case "caption": {
            const own = captions.get(track.id)!.filter((s) => s.id === c.id || s.id.startsWith(`${c.id}#`));
            if (own.length) clips.push({ ...common, type: "subtitle", segments: own });
            break;
          }
        }
      }
      tracks.push({
        id: track.id,
        type,
        sceneId: scene.id,
        label: track.name,
        muted: track.muted,
        locked: track.locked,
        // The stage has room for one plain caption track: the first. A track with a look of its own is always drawn.
        // A page walkthrough shows its words itself; its caption track is there to be read, searched and saved as a file.
        hidden: track.hidden || (track.kind === "caption" && track !== shownCaptions && !captionLookOf(track)) || (!!track.walkLines && !!scene.walk),
        order,
        clips,
        ...(type === "subtitle" ? { subtitleStyle: resolveSubtitleStyle(captionLookOf(track)), direction: captionTrackFromTimeline(track).direction } : {}),
      });
    });
  }
  return {
    schemaVersion: MANIFEST_VERSION,
    id: opts.id,
    fps: opts.fps ?? 30,
    width: opts.width,
    height: opts.height,
    durationMs: opts.sceneId ? (picked[0]?.scene.durationMs ?? 0) : lessonDuration(video),
    backgroundColor: opts.backgroundColor ?? "#000000",
    scenes,
    tracks,
    assets: [...assets.values()],
  };
}
