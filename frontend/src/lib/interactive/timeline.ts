/**
 * In-video interactivity on the shared timeline (docs/Timeline.md):
 *
 * - a quiz checkpoint is a `quiz` marker, with its questions in the payload;
 * - a chapter is the built-in `chapter` marker;
 * - a hotspot is a `hotspot` clip on an `interaction` track, because it shows for a time span.
 *   Hotspots that show at the same time go on separate interaction tracks.
 *
 * Until the timeline panel lands, authors edit `concept.videoMeta.interactions` (seconds). Once
 * a lesson has a scene for the concept that holds any of these, the scene wins.
 */
import type { Concept, HotspotAction, Lesson, QuizQuestion, VideoInteractions } from "@/types/course";
import type { Clip, Marker, Scene, Track } from "@/types/timeline";
import { clipEnd, createTrack, registerClipKind } from "@/lib/timeline";
import { interactionsOf } from "./player";

export interface QuizMarkerPayload {
  title: string;
  required: boolean;
  questions: QuizQuestion[];
}

export type HotspotClipAction =
  | { kind: "seek"; toMs: number }
  | { kind: "chapter"; markerId: string }
  | { kind: "link"; url: string };

export interface HotspotClipPayload {
  label: string;
  /** Fractions of the stage, 0 to 1. */
  box: { x: number; y: number; w: number; h: number };
  pauseUntilClicked: boolean;
  action: HotspotClipAction;
}

declare module "@/types/timeline" {
  interface MarkerPayloads {
    quiz: QuizMarkerPayload;
  }
  interface ClipPayloads {
    hotspot: HotspotClipPayload;
  }
  interface TrackKinds {
    interaction: true;
  }
}

const frac = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);

registerClipKind("hotspot", {
  trackKinds: ["interaction"],
  sanitizePayload(raw) {
    if (!raw || typeof raw !== "object") return null;
    const o = raw as Record<string, unknown>;
    const box = (o.box && typeof o.box === "object" ? o.box : {}) as Record<string, unknown>;
    const a = (o.action && typeof o.action === "object" ? o.action : {}) as Record<string, unknown>;
    let action: HotspotClipAction;
    if (a.kind === "link" && typeof a.url === "string") action = { kind: "link", url: a.url.slice(0, 2000) };
    else if (a.kind === "chapter" && typeof a.markerId === "string") action = { kind: "chapter", markerId: a.markerId };
    else action = { kind: "seek", toMs: typeof a.toMs === "number" && Number.isFinite(a.toMs) ? Math.max(0, Math.round(a.toMs)) : 0 };
    return {
      label: typeof o.label === "string" ? o.label.slice(0, 200) : "",
      box: { x: frac(box.x, 0), y: frac(box.y, 0), w: frac(box.w, 0.2), h: frac(box.h, 0.15) },
      pauseUntilClicked: o.pauseUntilClicked === true,
      action,
    };
  },
});

const toMs = (sec: number) => Math.round(sec * 1000);
const toSec = (ms: number) => ms / 1000;

function actionToClip(a: HotspotAction): HotspotClipAction {
  if (a.kind === "seek") return { kind: "seek", toMs: toMs(a.toSec) };
  if (a.kind === "chapter") return { kind: "chapter", markerId: a.chapterId };
  return { kind: "link", url: a.url };
}

function actionFromClip(a: HotspotClipAction): HotspotAction {
  if (a.kind === "seek") return { kind: "seek", toSec: toSec(a.toMs) };
  if (a.kind === "chapter") return { kind: "chapter", chapterId: a.markerId };
  return { kind: "link", url: a.url };
}

/** Reads chapters, quiz checkpoints and hotspots from a scene, in seconds. */
export function interactionsFromScene(scene: Scene): VideoInteractions {
  const out: VideoInteractions = { chapters: [], quizzes: [], hotspots: [] };
  for (const m of scene.markers) {
    if (m.kind === "chapter") out.chapters.push({ id: m.id, atSec: toSec(m.timeMs), title: m.payload.title || m.label });
    if (m.kind === "quiz") {
      out.quizzes.push({ id: m.id, atSec: toSec(m.timeMs), title: m.payload.title || m.label, required: m.payload.required, questions: m.payload.questions ?? [] });
    }
  }
  for (const t of scene.tracks) {
    if (t.kind !== "interaction" || t.hidden) continue;
    for (const c of t.clips) {
      if (c.kind !== "hotspot") continue;
      const p = c.payload;
      out.hotspots.push({
        id: c.id,
        startSec: toSec(c.startMs),
        endSec: toSec(clipEnd(c)),
        label: p.label,
        ...p.box,
        pauseUntilClicked: p.pauseUntilClicked,
        action: actionFromClip(p.action),
      });
    }
  }
  out.chapters.sort((a, b) => a.atSec - b.atSec);
  out.quizzes.sort((a, b) => a.atSec - b.atSec);
  out.hotspots.sort((a, b) => a.startSec - b.startSec);
  return out;
}

/**
 * Writes interactions into a scene: replaces its chapter and quiz markers and its interaction
 * tracks, and keeps every other marker and track as it is. Ids carry over, so comments and
 * links that point at them still work.
 */
export function sceneWithInteractions(scene: Scene, interactions: VideoInteractions): Scene {
  const markers: Marker[] = scene.markers.filter((m) => m.kind !== "chapter" && m.kind !== "quiz");
  for (const c of interactions.chapters) {
    markers.push({ id: c.id, timeMs: toMs(c.atSec), label: c.title, kind: "chapter", payload: { title: c.title } });
  }
  for (const q of interactions.quizzes) {
    markers.push({ id: q.id, timeMs: toMs(q.atSec), label: q.title, kind: "quiz", payload: { title: q.title, required: q.required, questions: q.questions } });
  }
  markers.sort((a, b) => a.timeMs - b.timeMs);

  const others = scene.tracks.filter((t) => t.kind !== "interaction");
  const lanes: Track[] = [];
  const sorted = [...interactions.hotspots].sort((a, b) => a.startSec - b.startSec);
  for (const h of sorted) {
    const clip = {
      id: h.id,
      kind: "hotspot",
      startMs: toMs(h.startSec),
      durationMs: Math.max(40, toMs(h.endSec) - toMs(h.startSec)),
      sourceInMs: 0,
      speed: 1,
      label: h.label,
      payload: { label: h.label, box: { x: h.x, y: h.y, w: h.w, h: h.h }, pauseUntilClicked: h.pauseUntilClicked, action: actionToClip(h.action) },
    } as Clip;
    let lane = lanes.find((t) => {
      const last = t.clips[t.clips.length - 1];
      return !last || clipEnd(last) <= clip.startMs;
    });
    if (!lane) {
      lane = createTrack("interaction", lanes.length ? `Interactions ${lanes.length + 1}` : "Interactions");
      lanes.push(lane);
    }
    lane.clips.push(clip);
  }
  const end = Math.max(scene.durationMs, ...markers.map((m) => m.timeMs), ...lanes.flatMap((t) => t.clips.map(clipEnd)));
  return { ...scene, durationMs: end, markers, tracks: [...others, ...lanes] };
}

function hasInteractions(i: VideoInteractions): boolean {
  return i.chapters.length + i.quizzes.length + i.hotspots.length > 0;
}

/** The interactions the player uses for a concept: the concept's scene if it has any, else the concept's own. */
export function interactionsForConcept(lesson: Pick<Lesson, "video"> | null | undefined, concept: Concept): VideoInteractions {
  const scene = lesson?.video?.scenes.find((s) => s.conceptId === concept.id);
  if (scene) {
    const fromScene = interactionsFromScene(scene);
    if (hasInteractions(fromScene)) return fromScene;
  }
  return interactionsOf(concept);
}

