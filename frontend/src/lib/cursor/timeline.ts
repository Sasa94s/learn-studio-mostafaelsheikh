/**
 * Cursor effects on the lesson timeline ([Timeline](docs/Timeline.md)).
 *
 * - A screen-recording clip (kind "media" on a "video" track) carries its `cursorEffects`.
 * - Keystroke callouts are clips of their own kind, "keystroke", on a "keystroke" track. They
 *   are made from the cursor track's keys once, then trimmed, moved, re-worded or deleted like
 *   any clip. Making them again replaces only the callouts made from the same video clip.
 */
import type { Clip, Scene, Track } from "@/types/timeline";
import { addClip, createTrack, locateClip, newId, registerClipKind, updateClip } from "@/lib/timeline";
import { buildKeystrokeCallouts } from "./keystrokes";
import { sanitizeCursorEffects } from "./settings";
import type { CursorEffects, CursorTrack } from "./types";

export interface KeystrokeClipPayload {
  label: string;
  kind: "combo" | "text";
  rtl: boolean;
  /** The screen-recording clip the keys came from. */
  sourceClipId: string;
}

declare module "@/types/timeline" {
  interface ClipPayloads {
    keystroke: KeystrokeClipPayload;
  }
  interface TrackKinds {
    keystroke: true;
  }
  interface ClipExtensions {
    /** Cursor highlight, click effects, smoothing and keystroke settings of a screen recording. */
    cursorEffects?: CursorEffects;
  }
}

registerClipKind("keystroke", {
  trackKinds: ["keystroke"],
  sanitizePayload(raw) {
    if (!raw || typeof raw !== "object") return null;
    const o = raw as Record<string, unknown>;
    if (typeof o.label !== "string" || typeof o.sourceClipId !== "string") return null;
    return {
      label: o.label.slice(0, 200),
      kind: o.kind === "text" ? "text" : "combo",
      rtl: o.rtl === true,
      sourceClipId: o.sourceClipId,
    };
  },
});

/** The clip's cursor effects, cleaned, or null when the clip has none. */
export function clipCursorEffects(clip: Clip): CursorEffects | null {
  return clip.cursorEffects ? sanitizeCursorEffects(clip.cursorEffects) : null;
}

/** Turn cursor effects on (with defaults) or change them on a screen-recording clip. */
export function setClipCursorEffects(scene: Scene, clipId: string, effects: CursorEffects | null): Scene {
  return updateClip(scene, clipId, (c) => {
    if (c.kind !== "media") return c;
    if (effects === null) {
      const rest = { ...c };
      delete rest.cursorEffects;
      return rest;
    }
    return { ...c, cursorEffects: sanitizeCursorEffects(effects) };
  });
}

/** Map a time in the recording to the timeline, or null when the clip does not show it. */
export function recordingToTimeline(clip: Clip, sourceMs: number): number | null {
  if (clip.freeze) return null;
  const t = clip.startMs + (sourceMs - clip.sourceInMs) / clip.speed;
  return t >= clip.startMs && t < clip.startMs + clip.durationMs ? Math.round(t) : null;
}

/** Callout clips for one screen-recording clip, placed where its keys play on the timeline. */
export function keystrokeClips(videoClip: Clip, track: CursorTrack, effects: CursorEffects): Clip<"keystroke">[] {
  const out: Clip<"keystroke">[] = [];
  for (const c of buildKeystrokeCallouts(track.keys, effects.keystrokes)) {
    const start = recordingToTimeline(videoClip, c.start);
    if (start === null) continue;
    const end = Math.min(videoClip.startMs + videoClip.durationMs, Math.round(videoClip.startMs + (c.end - videoClip.sourceInMs) / videoClip.speed));
    if (end - start < 40) continue;
    out.push({
      id: newId("clip"),
      kind: "keystroke",
      startMs: start,
      durationMs: end - start,
      sourceInMs: 0,
      speed: 1,
      label: c.label,
      payload: { label: c.label, kind: c.kind, rtl: c.rtl, sourceClipId: videoClip.id },
    });
  }
  return out;
}

/**
 * Make (or make again) the keystroke callouts of a screen-recording clip on the scene's
 * keystroke track, creating the track if the scene has none. Callouts from other clips and
 * callouts that would overlap one the author placed by hand are left alone.
 */
export function generateKeystrokeTrack(scene: Scene, videoClipId: string, track: CursorTrack, effects: CursorEffects): Scene {
  const at = locateClip(scene, videoClipId);
  if (!at || at.clip.kind !== "media") return scene;
  let next = scene;
  let kTrack: Track | undefined = next.tracks.find((t) => t.kind === "keystroke");
  if (!kTrack) {
    kTrack = createTrack("keystroke", "Keystrokes");
    next = { ...next, tracks: [...next.tracks, kTrack] };
  }
  if (kTrack.locked) return scene;
  const trackId = kTrack.id;
  next = {
    ...next,
    tracks: next.tracks.map((t) =>
      t.id === trackId
        ? { ...t, clips: t.clips.filter((c) => !(c.kind === "keystroke" && c.payload.sourceClipId === videoClipId)) }
        : t
    ),
  };
  for (const clip of keystrokeClips(at.clip, track, effects)) next = addClip(next, trackId, clip);
  return next;
}
