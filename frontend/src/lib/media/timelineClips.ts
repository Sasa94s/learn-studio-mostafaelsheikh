/**
 * Media bin items on the lesson timeline (docs/Timeline.md). Adds the "title" clip and track
 * kinds for title templates, a `transitionIn` setting on clips for step capture, and turns bin
 * items into clips that point at the file on the user's device.
 */
import type { Clip, LocalMediaRef, Scene, Track } from "@/types/timeline";
import type { MediaItem, TitleContent } from "@/types/media";
import { addClip, appendClip, createTrack, newId, registerClipKind } from "@/lib/timeline";
import { titleTemplate } from "./titleTemplates";
import { fileIdFor } from "./bin";
import type { StepPlan, StepTransition } from "./stepCapture";

/** A title on the timeline: the text and template are copied in, so the clip plays without the bin. */
export interface TitleClipPayload extends TitleContent {
  /** The bin item it came from, to update every use of a title at once. */
  itemId: string;
}

/** A transition that plays over the first `durationMs` of a clip, from the clip before it. */
export interface ClipTransition {
  type: Exclude<StepTransition, "none">;
  durationMs: number;
}

declare module "@/types/timeline" {
  interface ClipPayloads {
    title: TitleClipPayload;
  }
  interface TrackKinds {
    title: true;
  }
  interface ClipExtensions {
    transitionIn?: ClipTransition;
  }
}

const MAX_TITLE_TEXT = 200;

registerClipKind("title", {
  trackKinds: ["title"],
  sanitizePayload(raw) {
    if (!raw || typeof raw !== "object") return null;
    const o = raw as Record<string, unknown>;
    if (typeof o.templateId !== "string" || !titleTemplate(o.templateId)) return null;
    if (typeof o.heading !== "string" || !o.heading.trim() || typeof o.itemId !== "string") return null;
    const out: TitleClipPayload = {
      itemId: o.itemId,
      templateId: o.templateId,
      heading: o.heading.slice(0, MAX_TITLE_TEXT),
      direction: o.direction === "ltr" ? "ltr" : "rtl",
    };
    if (typeof o.subheading === "string" && o.subheading) out.subheading = o.subheading.slice(0, MAX_TITLE_TEXT);
    return out;
  },
});

/** dataTransfer type for dragging a media bin item onto the timeline; the value is the item id. */
export const MEDIA_DRAG_TYPE = "application/x-learn-studio-media";

/** How long an image or title holds when it is first dropped on the timeline. */
export const DEFAULT_STILL_MS = 5000;

/** The timeline's pointer to an item's file on the user's device. */
export function mediaRefFor(item: MediaItem): LocalMediaRef {
  const mediaId = fileIdFor(item);
  if (!mediaId || !item.sha256 || !item.mime) throw new Error("Only file items have a media file.");
  const ref: LocalMediaRef = { mediaId, sha256: item.sha256, durationMs: item.durationMs ?? 0, mimeType: item.mime };
  if (item.width) ref.width = item.width;
  if (item.height) ref.height = item.height;
  return ref;
}

/** The track kind an item goes on. */
export function trackKindFor(item: MediaItem): Track["kind"] {
  if (item.kind === "audio") return "audio";
  if (item.kind === "title") return "title";
  return "video";
}

/** A clip for a bin item, starting at `startMs`. */
export function clipForItem(item: MediaItem, startMs = 0, durationMs?: number): Clip {
  const common = { id: newId("clip"), startMs: Math.max(0, Math.round(startMs)), sourceInMs: 0, speed: 1, label: item.name };
  const still = Math.round(durationMs ?? DEFAULT_STILL_MS);
  switch (item.kind) {
    case "title": {
      if (!item.title) throw new Error("This title has no text.");
      const tpl = titleTemplate(item.title.templateId);
      return { ...common, kind: "title", durationMs: Math.round(durationMs ?? tpl?.defaultDurationMs ?? DEFAULT_STILL_MS), payload: { ...item.title, itemId: item.id } };
    }
    case "image":
      return { ...common, kind: "media", durationMs: still, payload: { media: mediaRefFor(item), mediaType: "image" } };
    case "video":
      return { ...common, kind: "media", durationMs: Math.round(durationMs ?? (item.durationMs || DEFAULT_STILL_MS)), payload: { media: mediaRefFor(item), mediaType: "video" } };
    case "audio":
      return {
        ...common,
        kind: "audio",
        durationMs: Math.round(durationMs ?? (item.durationMs || DEFAULT_STILL_MS)),
        payload: { media: mediaRefFor(item), volume: 1, fadeInMs: 0, fadeOutMs: 0 },
      };
  }
}

/** The first unlocked track of a kind, or a new one added on top. */
export function ensureTrack(scene: Scene, kind: Track["kind"], name: string): { scene: Scene; trackId: string } {
  const found = [...scene.tracks].reverse().find((t) => t.kind === kind && !t.locked);
  if (found) return { scene, trackId: found.id };
  const track = createTrack(kind, name);
  return { scene: { ...scene, tracks: [...scene.tracks, track] }, trackId: track.id };
}

/** Appends a bin item to the end of the matching track. */
export function appendItem(scene: Scene, item: MediaItem): Scene {
  const kind = trackKindFor(item);
  const at = ensureTrack(scene, kind, kind === "title" ? "Titles" : kind === "audio" ? "Audio" : "Media");
  return appendClip(at.scene, at.trackId, clipForItem(item));
}

/**
 * Puts a step capture plan on a new "Step capture" video track (and the titles track for the
 * opening title), starting at `offsetMs`. Items the plan names but `items` lacks are skipped.
 */
export function applyStepPlan(scene: Scene, plan: StepPlan, items: MediaItem[], offsetMs = 0): Scene {
  const track = createTrack("video", "Step capture");
  let next: Scene = { ...scene, tracks: [...scene.tracks, track] };
  let titleTrackId: string | null = null;
  for (const c of plan.clips) {
    const item = items.find((i) => i.id === c.itemId);
    if (!item) continue;
    const clip = clipForItem(item, offsetMs + c.startMs, c.durationMs);
    if (c.transitionIn !== "none" && c.transitionMs > 0) clip.transitionIn = { type: c.transitionIn, durationMs: c.transitionMs };
    if (item.kind === "title") {
      if (!titleTrackId) {
        const t = ensureTrack(next, "title", "Titles");
        next = t.scene;
        titleTrackId = t.trackId;
      }
      next = addClip(next, titleTrackId, clip);
    } else {
      next = addClip(next, track.id, clip);
    }
  }
  return next;
}

/**
 * A bin item dropped on a track at `startMs`. When the track takes another kind of clip, or the
 * spot is taken, the clip goes on a matching track instead (a new one if needed).
 */
export function dropItem(scene: Scene, trackId: string, item: MediaItem, startMs: number): Scene {
  const clip = clipForItem(item, startMs);
  const onTrack = addClip(scene, trackId, clip);
  if (onTrack !== scene) return onTrack;
  const kind = trackKindFor(item);
  const fitting = scene.tracks.filter((t) => t.kind === kind && !t.locked && t.id !== trackId);
  for (const t of fitting) {
    const next = addClip(scene, t.id, clip);
    if (next !== scene) return next;
  }
  const track = createTrack(kind, kind === "title" ? "Titles" : kind === "audio" ? "Audio" : "Media");
  return addClip({ ...scene, tracks: [...scene.tracks, track] }, track.id, clip);
}

export interface ActiveTitle {
  clipId: string;
  payload: TitleClipPayload;
  /** 0 to 1 through the clip's transition in; 1 once it is over (or without one). */
  enter: number;
  transition?: ClipTransition;
}

/** Title clips playing at `timeMs` on visible tracks, back to front. */
export function activeTitles(scene: Scene | null, timeMs: number): ActiveTitle[] {
  if (!scene) return [];
  const out: ActiveTitle[] = [];
  for (const track of scene.tracks) {
    if (track.hidden || track.kind !== "title") continue;
    for (const clip of track.clips) {
      if (clip.kind !== "title" || timeMs < clip.startMs || timeMs >= clip.startMs + clip.durationMs) continue;
      const t = clip.transitionIn;
      const enter = t && t.durationMs > 0 ? Math.min(1, Math.max(0, (timeMs - clip.startMs) / t.durationMs)) : 1;
      out.push({ clipId: clip.id, payload: clip.payload as TitleClipPayload, enter, transition: t });
    }
  }
  return out;
}

/** CSS for a clip part way through its transition in (`enter` from 0 to 1). */
export function transitionInStyle(t: ClipTransition | undefined, enter: number): { opacity: number; transform?: string } {
  if (!t || enter >= 1) return { opacity: 1 };
  const e = 1 - (1 - enter) ** 3; // ease-out
  if (t.type === "slide") return { opacity: e, transform: `translateX(${((1 - e) * 8).toFixed(2)}%)` };
  if (t.type === "zoom") return { opacity: e, transform: `scale(${(0.9 + 0.1 * e).toFixed(3)})` };
  return { opacity: e };
}
