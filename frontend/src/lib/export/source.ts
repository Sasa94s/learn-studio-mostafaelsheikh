/**
 * What a video export renders: a duration, the caption and drone cue at each moment, any audio
 * clips, and the content-source badge. Today it is built from a lesson's script segments. When
 * the shared timeline model (lib/timeline) lands, an adapter from a timeline to ExportSource goes
 * next to this one and the encoder does not change.
 */
import type { ContentSourceType, StageAnimationStyle, StageLayerId } from "@/types/blueprint";
import type { Lesson, ScriptSegment } from "@/types/course";
import type { LessonVideo, LocalMediaRef } from "@/types/timeline";
import type { EmotionSettings, VisibleParts } from "@/types/animationScript";
import { AI_BADGE_AR, AI_BADGE_EN, lessonGovernance } from "@/lib/bundle/compile";
import { clipEnd, lessonDuration, sceneStarts } from "@/lib/timeline";

export interface ExportCaption {
  startSec: number;
  endSec: number;
  text: string;
  droneCue?: ScriptSegment["droneCue"];
}

export interface ExportAudioClip {
  /** A URL the browser can fetch (blob:, data: or same-origin). */
  url?: string;
  /** A file on the user's device, looked up through the local media store at render time. */
  media?: LocalMediaRef;
  /** Where the clip starts in the video; negative when a trim cut its start off. */
  startSec: number;
  /** Where in the file it starts, and how long it plays. */
  sourceInSec?: number;
  durationSec?: number;
  /** 0..2, default 1. */
  gain?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
}

/** An animation script the presenter plays for a stretch of time, from a timeline performance clip. */
export interface ExportPerformance {
  /** The script's JSON file on the user's device. */
  media: LocalMediaRef;
  startSec: number;
  endSec: number;
  /** Script time at startSec, and script seconds per video second. */
  sourceInSec: number;
  speed: number;
  /** Overrides the avatar's own setting. */
  visibleParts?: VisibleParts;
  emotions?: EmotionSettings;
}

/** A stage layer shown for a stretch of time, from a timeline stage-layer clip. */
export interface ExportLayerClip {
  layerId: StageLayerId;
  startSec: number;
  endSec: number;
  animation?: StageAnimationStyle;
}

/** The lesson's timeline, for the cinematic compositor (lib/cinema). */
export interface CinemaSource {
  video: LessonVideo;
  /** One scene, or null for the whole lesson. */
  sceneId: string | null;
  /** Where this source starts in it, after a trim. */
  offsetMs: number;
}

export interface ExportSource {
  id: string;
  title: string;
  durationSec: number;
  captions: ExportCaption[];
  audio: ExportAudioClip[];
  /**
   * When set (a timeline export), a stage layer is drawn only while one of its clips plays.
   * When missing (script segments), every visible layer of the preset is on the whole time.
   */
  layerClips?: ExportLayerClip[];
  /** Animation scripts the presenter plays (timeline exports only). */
  performances?: ExportPerformance[];
  /** The timeline this source plays (timeline exports only); the picture and the mix come from it. */
  cinema?: CinemaSource;
  /** The badge every frame carries. Comes from governance, never from the author's preview choice. */
  contentSource: ContentSourceType;
  badgeAr: string;
  badgeEn: string;
  lessonSlug: string | null;
  conceptId: string | null;
}

/** The caption the stage shows when no lesson is selected (same as the preview). */
export const SAMPLE_CAPTION =
  "خلّينا نفترض إن عندنا خدمة بتعالج الـ payments. لو نفس الـ request اتبعت مرتين، إزاي نضمن إن المبلغ ما يتخصمش مرتين؟";

export const SAMPLE_DURATION_SEC = 6;

/**
 * A stage-only export (no lesson): the sample caption for six seconds. It has no reviewer
 * sign-off, so it always carries the AI-generated badge.
 */
export function sampleExportSource(): ExportSource {
  return {
    id: "stage-sample",
    title: "Stage sample",
    durationSec: SAMPLE_DURATION_SEC,
    captions: [{ startSec: 0, endSec: SAMPLE_DURATION_SEC, text: SAMPLE_CAPTION }],
    audio: [],
    contentSource: "ai-generated",
    badgeAr: AI_BADGE_AR,
    badgeEn: AI_BADGE_EN,
    lessonSlug: null,
    conceptId: null,
  };
}

function conceptCaptions(segments: ScriptSegment[], offset: number): ExportCaption[] {
  return [...segments]
    .filter((s) => Number.isFinite(s.startSec) && Number.isFinite(s.endSec) && s.endSec > s.startSec)
    .sort((a, b) => a.startSec - b.startSec)
    .map((s) => ({ startSec: s.startSec + offset, endSec: s.endSec + offset, text: s.spokenText, droneCue: s.droneCue }));
}

/** Concepts of a lesson that have a video (videoMeta). */
export function videoConcepts(lesson: Lesson) {
  return lesson.concepts.filter((c) => c.videoMeta);
}

/**
 * One concept's video, or the whole lesson (every video concept back to back) when conceptId is
 * null. A concept lasts its videoMeta.durationSec, or until its last segment ends if that is later.
 */
export function lessonExportSource(lesson: Lesson, conceptId: string | null = null): ExportSource {
  const gov = lessonGovernance(lesson);
  const concepts = videoConcepts(lesson).filter((c) => conceptId === null || c.id === conceptId);
  if (conceptId !== null && concepts.length === 0) throw new Error(`Concept "${conceptId}" has no video in this lesson.`);
  let offset = 0;
  const captions: ExportCaption[] = [];
  for (const c of concepts) {
    const meta = c.videoMeta!;
    const own = conceptCaptions(meta.scriptSegments, offset);
    captions.push(...own);
    const lastEnd = own.length ? own[own.length - 1].endSec - offset : 0;
    offset += Math.max(meta.durationSec || 0, lastEnd);
  }
  const concept = conceptId ? concepts[0] : null;
  return {
    id: concept ? `${lesson.id}:${concept.id}` : lesson.id,
    title: concept ? `${lesson.titleEn} · ${concept.title}` : lesson.titleEn,
    durationSec: offset > 0 ? offset : SAMPLE_DURATION_SEC,
    captions,
    audio: [],
    contentSource: gov.effectiveContentSource,
    badgeAr: gov.badgeAr,
    badgeEn: gov.badgeEn,
    lessonSlug: lesson.slug,
    conceptId: concept ? concept.id : null,
  };
}

/**
 * A lesson's timeline (lesson.video, the shared model in lib/timeline) as an export source:
 * caption clips become captions, audio clips keep their local media refs, and stage-layer clips
 * say when each layer is on. Scene starts come from sceneStarts, so transitions overlap scenes.
 * Hidden tracks are left out; muted tracks give no audio.
 */
export function timelineExportSource(lesson: Lesson, sceneId: string | null = null): ExportSource {
  const video = lesson.video;
  if (!video || video.scenes.length === 0) throw new Error("This lesson has no timeline yet.");
  const gov = lessonGovernance(lesson);
  const allStarts = sceneStarts(video);
  const picked = video.scenes
    .map((scene, i) => ({ scene, start: allStarts[i] / 1000 }))
    .filter(({ scene }) => sceneId === null || scene.id === sceneId);
  if (picked.length === 0) throw new Error(`Scene "${sceneId}" is not in this lesson.`);
  const base = sceneId === null ? 0 : picked[0].start;
  const captions: ExportCaption[] = [];
  const audio: ExportAudioClip[] = [];
  const layerClips: ExportLayerClip[] = [];
  const performances: ExportPerformance[] = [];
  for (const { scene, start } of picked) {
    const off = start - base;
    for (const track of scene.tracks) {
      if (track.hidden) continue;
      for (const clip of track.clips) {
        const s0 = off + clip.startMs / 1000;
        const s1 = off + clipEnd(clip) / 1000;
        if (clip.kind === "caption") captions.push({ startSec: s0, endSec: s1, text: clip.payload.text });
        else if (clip.kind === "stage-layer")
          layerClips.push({ layerId: clip.payload.layerId, startSec: s0, endSec: s1, animation: clip.payload.animation });
        else if (clip.kind === "performance") {
          const pl = clip.payload as { script: LocalMediaRef; visibleParts?: VisibleParts; emotions?: EmotionSettings };
          performances.push({
            media: pl.script,
            startSec: s0,
            endSec: s1,
            sourceInSec: clip.sourceInMs / 1000,
            speed: clip.freeze ? 0 : clip.speed,
            ...(pl.visibleParts ? { visibleParts: pl.visibleParts } : {}),
            ...(pl.emotions ? { emotions: pl.emotions } : {}),
          });
        } else if (clip.kind === "audio" && !track.muted)
          audio.push({
            media: clip.payload.media,
            startSec: s0,
            sourceInSec: clip.sourceInMs / 1000,
            durationSec: clip.durationMs / 1000,
            gain: clip.payload.volume,
            fadeInSec: clip.payload.fadeInMs / 1000,
            fadeOutSec: clip.payload.fadeOutMs / 1000,
          });
      }
    }
  }
  captions.sort((a, b) => a.startSec - b.startSec);
  const scene = sceneId === null ? null : picked[0].scene;
  return {
    id: scene ? `${lesson.id}:${scene.id}` : lesson.id,
    title: scene ? `${lesson.titleEn} · ${scene.title}` : lesson.titleEn,
    durationSec: scene ? scene.durationMs / 1000 : lessonDuration(video) / 1000,
    captions,
    audio,
    layerClips,
    performances,
    cinema: { video, sceneId, offsetMs: 0 },
    contentSource: gov.effectiveContentSource,
    badgeAr: gov.badgeAr,
    badgeEn: gov.badgeEn,
    lessonSlug: lesson.slug,
    conceptId: scene?.conceptId ?? null,
  };
}

/** The lesson's timeline when it has one, otherwise its script segments. */
export function exportSourceFor(lesson: Lesson | null | undefined): ExportSource {
  if (!lesson) return sampleExportSource();
  if (lesson.video && lesson.video.scenes.length > 0) return timelineExportSource(lesson);
  return lessonExportSource(lesson);
}

/** The stage-layer clip playing for a layer at a time, if the source has a layer timeline. */
export function layerClipAt(source: ExportSource, layer: StageLayerId, t: number): ExportLayerClip | null {
  for (const c of source.layerClips ?? []) if (c.layerId === layer && t >= c.startSec && t < c.endSec) return c;
  return null;
}

/** The caption on screen at a time, or null between segments. */
export function captionAt(source: ExportSource, t: number): ExportCaption | null {
  for (const c of source.captions) if (t >= c.startSec && t < c.endSec) return c;
  return null;
}

/** Cuts a source down to [startSec, endSec), for GIF loops and range exports. */
export function trimSource(source: ExportSource, startSec: number, endSec: number): ExportSource {
  const start = Math.max(0, Math.min(startSec, source.durationSec));
  const end = Math.max(start, Math.min(endSec, source.durationSec));
  return {
    ...source,
    durationSec: end - start,
    ...(source.cinema ? { cinema: { ...source.cinema, offsetMs: source.cinema.offsetMs + start * 1000 } } : {}),
    captions: source.captions
      .filter((c) => c.endSec > start && c.startSec < end)
      .map((c) => ({ ...c, startSec: Math.max(0, c.startSec - start), endSec: Math.min(end, c.endSec) - start })),
    audio: source.audio
      .filter((a) => a.startSec < end && (a.durationSec === undefined || a.startSec + a.durationSec > start))
      .map((a) => ({ ...a, startSec: a.startSec - start })),
    layerClips: source.layerClips
      ?.filter((c) => c.endSec > start && c.startSec < end)
      .map((c) => ({ ...c, startSec: c.startSec - start, endSec: Math.min(end, c.endSec) - start })),
    performances: source.performances
      ?.filter((c) => c.endSec > start && c.startSec < end)
      .map((c) => {
        const cut = Math.max(0, start - c.startSec);
        return { ...c, startSec: Math.max(0, c.startSec - start), endSec: Math.min(end, c.endSec) - start, sourceInSec: c.sourceInSec + cut * c.speed };
      }),
  };
}

/** The performance playing at a time and its script time in ms, if any. */
export function performanceAtSec(source: ExportSource, t: number): { performance: ExportPerformance; scriptMs: number } | null {
  const list = source.performances ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    if (t >= p.startSec && t < p.endSec) return { performance: p, scriptMs: Math.round((p.sourceInSec + (t - p.startSec) * p.speed) * 1000) };
  }
  return null;
}
