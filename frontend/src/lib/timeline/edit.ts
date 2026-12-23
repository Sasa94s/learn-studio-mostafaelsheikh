/**
 * Timeline edits: add, move, split, trim, ripple delete, speed and freeze frame. Each edit
 * returns a new scene, or the same scene object when the edit is not allowed (a locked
 * track, an overlap, a clip too short), so callers can tell nothing changed.
 */
import type { Clip, Scene, Track } from "@/types/timeline";
import { MIN_CLIP_MS, SPEED_LIMITS, clipEnd, contentEnd, newId } from "./model";
import { runSplitHooks, runTrimStartHooks, trackAccepts } from "./registry";

function findTrack(scene: Scene, trackId: string): Track | undefined {
  return scene.tracks.find((t) => t.id === trackId);
}

function withTrack(scene: Scene, track: Track): Scene {
  const next = { ...scene, tracks: scene.tracks.map((t) => (t.id === track.id ? track : t)) };
  return { ...next, durationMs: Math.max(scene.durationMs, contentEnd(next)) };
}

function fits(track: Track, clip: Pick<Clip, "id" | "startMs" | "durationMs">): boolean {
  return clip.startMs >= 0 && track.clips.every((c) => c.id === clip.id || clipEnd(c) <= clip.startMs || c.startMs >= clipEnd(clip));
}

function sorted(clips: Clip[]): Clip[] {
  return [...clips].sort((a, b) => a.startMs - b.startMs);
}

/** Where a clip lives. */
export function locateClip(scene: Scene, clipId: string): { track: Track; clip: Clip } | null {
  for (const track of scene.tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) return { track, clip };
  }
  return null;
}

export function addClip(scene: Scene, trackId: string, clip: Clip): Scene {
  const track = findTrack(scene, trackId);
  if (!track || track.locked || !trackAccepts(track.kind, clip.kind) || clip.durationMs < MIN_CLIP_MS || !fits(track, clip)) return scene;
  return withTrack(scene, { ...track, clips: sorted([...track.clips, clip]) });
}

/** Adds the clip right after the track's last clip (step capture, quick appends). */
export function appendClip(scene: Scene, trackId: string, clip: Clip, gapMs = 0): Scene {
  const track = findTrack(scene, trackId);
  if (!track) return scene;
  const last = track.clips[track.clips.length - 1];
  return addClip(scene, trackId, { ...clip, startMs: last ? clipEnd(last) + Math.max(0, gapMs) : 0 } as Clip);
}

export function removeClip(scene: Scene, clipId: string): Scene {
  const at = locateClip(scene, clipId);
  if (!at || at.track.locked) return scene;
  return withTrack(scene, { ...at.track, clips: at.track.clips.filter((c) => c.id !== clipId) });
}

/** Moves a clip to `startMs`, on the same track or onto `toTrackId`. */
export function moveClip(scene: Scene, clipId: string, startMs: number, toTrackId?: string): Scene {
  const at = locateClip(scene, clipId);
  if (!at || at.track.locked) return scene;
  const moved = { ...at.clip, startMs: Math.max(0, Math.round(startMs)) } as Clip;
  const target = toTrackId ? findTrack(scene, toTrackId) : at.track;
  if (!target || target.locked || !trackAccepts(target.kind, moved.kind) || !fits(target, moved)) return scene;
  if (target.id === at.track.id) return withTrack(scene, { ...target, clips: sorted(target.clips.map((c) => (c.id === clipId ? moved : c))) });
  const removed = withTrack(scene, { ...at.track, clips: at.track.clips.filter((c) => c.id !== clipId) });
  const t2 = findTrack(removed, target.id)!;
  return withTrack(removed, { ...t2, clips: sorted([...t2.clips, moved]) });
}

/** Clip kinds that play a file or a recorded take: they keep their length when time is added inside them. */
const PLAYS_A_SOURCE = new Set<string>(["media", "audio", "performance", "data"]);

/** Whether a clip plays a file, so its content can slip under it. */
export const canSlip = (clip: Clip): boolean => PLAYS_A_SOURCE.has(clip.kind) && !clip.freeze;

/** How long a clip's file is, when the clip says. */
function sourceLength(clip: Clip): number | undefined {
  const p = clip.payload as { media?: { durationMs?: number; mimeType?: string }; script?: { durationMs?: number } };
  if (p.media?.mimeType?.startsWith("image/")) return undefined;
  return p.media?.durationMs || p.script?.durationMs || undefined;
}

/**
 * Slips a clip's content by `deltaMs` of timeline time (positive shows a later part): the clip
 * stays where it is with its length, and never runs past either end of its file.
 */
export function slipClip(scene: Scene, clipId: string, deltaMs: number): Scene {
  const at = locateClip(scene, clipId);
  if (!at || at.track.locked || !canSlip(at.clip)) return scene;
  const c = at.clip;
  const length = sourceLength(c);
  const last = length === undefined ? Infinity : Math.max(0, Math.floor(length - c.durationMs * c.speed));
  const sourceInMs = Math.max(0, Math.min(Math.max(last, c.sourceInMs), c.sourceInMs + Math.round(deltaMs * c.speed)));
  if (sourceInMs === c.sourceInMs) return scene;
  return withTrack(scene, { ...at.track, clips: at.track.clips.map((x) => (x.id === clipId ? ({ ...c, sourceInMs } as Clip) : x)) });
}

/** Copies a clip into the first free place after it on its track. Returns the copy's id. */
export function duplicateClip(scene: Scene, clipId: string): { scene: Scene; copyId: string | null } {
  const at = locateClip(scene, clipId);
  if (!at || at.track.locked) return { scene, copyId: null };
  let startMs = clipEnd(at.clip);
  for (const c of at.track.clips) if (c.startMs >= at.clip.startMs && c.id !== clipId && c.startMs < startMs + at.clip.durationMs) startMs = Math.max(startMs, clipEnd(c));
  const copy = { ...structuredClone(at.clip), id: newId("clip"), startMs } as Clip;
  const next = addClip(scene, at.track.id, copy);
  return { scene: next, copyId: next === scene ? null : copy.id };
}

/** Splits a clip in two at timeline time `atMs`. Returns the scene and the new right-hand clip id. */
export function splitClip(scene: Scene, clipId: string, atMs: number): { scene: Scene; rightId: string | null } {
  const at = locateClip(scene, clipId);
  if (!at || at.track.locked) return { scene, rightId: null };
  const c = at.clip;
  const cut = Math.round(atMs);
  if (cut - c.startMs < MIN_CLIP_MS || clipEnd(c) - cut < MIN_CLIP_MS) return { scene, rightId: null };
  const leftMs = cut - c.startMs;
  const left = { ...c, durationMs: leftMs } as Clip;
  const right = {
    ...c,
    id: newId("clip"),
    startMs: cut,
    durationMs: clipEnd(c) - cut,
    sourceInMs: c.freeze ? c.sourceInMs : c.sourceInMs + Math.round(leftMs * c.speed),
  } as Clip;
  const [l2, r2] = runSplitHooks(left, right, leftMs);
  const clips = sorted(at.track.clips.flatMap((x) => (x.id === clipId ? [l2, r2] : [x])));
  return { scene: withTrack(scene, { ...at.track, clips }), rightId: r2.id };
}

/**
 * Trims a clip's start or end edge to timeline time `toMs`. Trimming the start also moves
 * where the source starts. `maxSourceMs` (the media's length) stops a trim past its end.
 */
export function trimClip(scene: Scene, clipId: string, edge: "start" | "end", toMs: number, maxSourceMs?: number): Scene {
  const at = locateClip(scene, clipId);
  if (!at || at.track.locked) return scene;
  const c = at.clip;
  const to = Math.max(0, Math.round(toMs));
  let next: Clip;
  if (edge === "start") {
    const end = clipEnd(c);
    const delta = to - c.startMs;
    const sourceInMs = c.freeze ? c.sourceInMs : c.sourceInMs + Math.round(delta * c.speed);
    if (sourceInMs < 0 || end - to < MIN_CLIP_MS) return scene;
    next = runTrimStartHooks({ ...c, startMs: to, durationMs: end - to, sourceInMs } as Clip, delta);
  } else {
    if (to - c.startMs < MIN_CLIP_MS) return scene;
    next = { ...c, durationMs: to - c.startMs } as Clip;
  }
  if (maxSourceMs !== undefined && !next.freeze && next.sourceInMs + Math.round(next.durationMs * next.speed) > maxSourceMs) return scene;
  if (!fits(at.track, next)) return scene;
  return withTrack(scene, { ...at.track, clips: at.track.clips.map((x) => (x.id === clipId ? next : x)) });
}

/**
 * Removes timeline time [fromMs, toMs) on every unlocked track and closes the gap: clips
 * inside go, clips across the range are cut, later clips and markers move left. Text-based
 * editing uses this to cut words. Locked tracks keep their clips where they are.
 */
export function rippleDeleteRange(scene: Scene, fromMs: number, toMs: number): Scene {
  const from = Math.max(0, Math.round(Math.min(fromMs, toMs)));
  const to = Math.round(Math.max(fromMs, toMs));
  const gap = to - from;
  if (gap <= 0) return scene;
  const tracks = scene.tracks.map((track) => {
    if (track.locked) return track;
    const clips: Clip[] = [];
    for (const c of track.clips) {
      const end = clipEnd(c);
      if (end <= from) clips.push(c);
      else if (c.startMs >= to) clips.push({ ...c, startMs: c.startMs - gap } as Clip);
      else {
        // Overlaps the range: keep the parts before and after it.
        const keepBefore = Math.max(0, from - c.startMs);
        const keepAfter = Math.max(0, end - to);
        const total = keepBefore + keepAfter;
        if (total < MIN_CLIP_MS) continue;
        if (keepBefore >= MIN_CLIP_MS && keepAfter >= MIN_CLIP_MS && c.kind !== "stage-layer") {
          const [l, r] = runSplitHooks({ ...c, durationMs: keepBefore } as Clip, { ...c, id: newId("clip"), startMs: c.startMs + keepBefore, durationMs: end - c.startMs - keepBefore } as Clip, keepBefore);
          clips.push(l);
          const rTrimmed = runTrimStartHooks({ ...r, startMs: from, durationMs: keepAfter, sourceInMs: c.freeze ? c.sourceInMs : c.sourceInMs + Math.round((to - c.startMs) * c.speed) } as Clip, gap);
          clips.push(rTrimmed);
        } else if (keepBefore >= MIN_CLIP_MS || c.kind === "stage-layer") {
          // Stage layers stay one clip that just gets shorter.
          clips.push({ ...c, startMs: Math.min(c.startMs, from), durationMs: total } as Clip);
        } else {
          clips.push(
            runTrimStartHooks(
              { ...c, startMs: from, durationMs: keepAfter, sourceInMs: c.freeze ? c.sourceInMs : c.sourceInMs + Math.round((to - c.startMs) * c.speed) } as Clip,
              to - c.startMs
            )
          );
        }
      }
    }
    return { ...track, clips: sorted(clips) };
  });
  const markers = scene.markers
    .filter((m) => m.timeMs < from || m.timeMs >= to)
    .map((m) => (m.timeMs >= to ? { ...m, timeMs: m.timeMs - gap } : m));
  const next = { ...scene, tracks, markers };
  return { ...next, durationMs: Math.max(MIN_CLIP_MS, scene.durationMs - gap, contentEnd(next)) };
}

/** Removes a clip and pulls the later clips on that track left by its length. */
export function rippleDeleteClip(scene: Scene, clipId: string): Scene {
  const at = locateClip(scene, clipId);
  if (!at || at.track.locked) return scene;
  const gap = at.clip.durationMs;
  const end = clipEnd(at.clip);
  const clips = at.track.clips
    .filter((c) => c.id !== clipId)
    .map((c) => (c.startMs >= end ? ({ ...c, startMs: c.startMs - gap } as Clip) : c));
  return withTrack(scene, { ...at.track, clips });
}

/**
 * Sets a clip's speed. The clip keeps the same source span, so its timeline length changes;
 * it is refused when the longer clip would overlap the next one.
 */
export function setClipSpeed(scene: Scene, clipId: string, speed: number): Scene {
  const at = locateClip(scene, clipId);
  if (!at || at.track.locked || at.clip.freeze) return scene;
  const s = Math.min(SPEED_LIMITS.max, Math.max(SPEED_LIMITS.min, speed));
  const sourceMs = at.clip.durationMs * at.clip.speed;
  const next = { ...at.clip, speed: s, durationMs: Math.max(MIN_CLIP_MS, Math.round(sourceMs / s)) } as Clip;
  if (!fits(at.track, next)) return scene;
  return withTrack(scene, { ...at.track, clips: at.track.clips.map((c) => (c.id === clipId ? next : c)) });
}

/**
 * Inserts a freeze frame of `holdMs` at timeline time `atMs` inside a clip: the clip is split,
 * a held frame is put in, and everything after it on that track moves right.
 */
export function insertFreezeFrame(scene: Scene, clipId: string, atMs: number, holdMs: number): Scene {
  const at = locateClip(scene, clipId);
  const hold = Math.round(holdMs);
  if (!at || at.track.locked || hold < MIN_CLIP_MS || at.clip.kind === "stage-layer") return scene;
  const c = at.clip;
  const cut = Math.round(atMs);
  if (cut < c.startMs || cut >= clipEnd(c)) return scene;
  const sourceAt = c.freeze ? c.sourceInMs : c.sourceInMs + Math.round((cut - c.startMs) * c.speed);
  const freeze = { ...c, id: newId("clip"), startMs: cut, durationMs: hold, sourceInMs: sourceAt, freeze: true } as Clip;
  const pieces: Clip[] = [];
  if (cut - c.startMs >= MIN_CLIP_MS) pieces.push({ ...c, durationMs: cut - c.startMs } as Clip);
  pieces.push(freeze);
  if (clipEnd(c) - cut >= MIN_CLIP_MS)
    pieces.push({ ...c, id: newId("clip"), startMs: cut + hold, durationMs: clipEnd(c) - cut, sourceInMs: sourceAt } as Clip);
  const clips = at.track.clips.flatMap((x) => {
    if (x.id === clipId) return pieces;
    return x.startMs >= clipEnd(c) ? [{ ...x, startMs: x.startMs + hold } as Clip] : [x];
  });
  return withTrack(scene, { ...at.track, clips: sorted(clips) });
}

export function updateTrack(scene: Scene, trackId: string, patch: Partial<Pick<Track, "name" | "hidden" | "locked" | "muted">>): Scene {
  const track = findTrack(scene, trackId);
  if (!track) return scene;
  return withTrack(scene, { ...track, ...patch } as Track);
}

/** Changes a clip's own fields (payload, label, extension settings); timing goes through the edits above. */
export function updateClip(scene: Scene, clipId: string, fn: (c: Clip) => Clip): Scene {
  const at = locateClip(scene, clipId);
  if (!at || at.track.locked) return scene;
  const next = fn(at.clip);
  const kept = { ...next, id: at.clip.id, kind: at.clip.kind, startMs: at.clip.startMs, durationMs: at.clip.durationMs } as Clip;
  return withTrack(scene, { ...at.track, clips: at.track.clips.map((c) => (c.id === clipId ? kept : c)) });
}

/**
 * The nearest snap point to `timeMs` within `thresholdMs`: clip edges, markers, the playhead
 * and the scene's start and end. `ignoreClipId` leaves out the clip being dragged; `gridMs` adds
 * the points of an even grid.
 */
export function snapTime(scene: Scene, timeMs: number, thresholdMs: number, opts: { playheadMs?: number; ignoreClipId?: string; gridMs?: number } = {}): number {
  const points: number[] = [0, scene.durationMs];
  for (const t of scene.tracks)
    for (const c of t.clips) if (c.id !== opts.ignoreClipId) points.push(c.startMs, clipEnd(c));
  for (const m of scene.markers) points.push(m.timeMs);
  if (opts.playheadMs !== undefined) points.push(opts.playheadMs);
  if (opts.gridMs) points.push(Math.min(scene.durationMs, Math.round(timeMs / opts.gridMs) * opts.gridMs));
  let best = timeMs;
  let bestDist = thresholdMs + 1;
  for (const p of points) {
    const d = Math.abs(p - timeMs);
    if (d <= thresholdMs && d < bestDist) {
      best = p;
      bestDist = d;
    }
  }
  return Math.round(best);
}

/**
 * Adds `gapMs` of time at `atMs` on every unlocked track: later clips and markers move right, and
 * a stage layer, caption or drawing that is showing there stays on through the new time. Speech
 * that runs longer than its place in the script uses this to push the rest of the scene back.
 */
export function rippleInsertTime(scene: Scene, atMs: number, gapMs: number): Scene {
  const at = Math.max(0, Math.round(atMs));
  const gap = Math.round(gapMs);
  if (gap <= 0) return scene;
  const tracks = scene.tracks.map((track) => {
    if (track.locked) return track;
    const clips = track.clips.map((c) => {
      const end = clipEnd(c);
      if (c.startMs >= at) return { ...c, startMs: c.startMs + gap } as Clip;
      // A stage layer that ends right here also stays on, so the stage is never left empty.
      const showing = c.kind === "stage-layer" ? end >= at : end > at;
      return showing && !PLAYS_A_SOURCE.has(c.kind) ? ({ ...c, durationMs: c.durationMs + gap } as Clip) : c;
    });
    return { ...track, clips };
  });
  const markers = scene.markers.map((m) => (m.timeMs >= at ? { ...m, timeMs: m.timeMs + gap } : m));
  const next = { ...scene, tracks, markers };
  return { ...next, durationMs: Math.max(scene.durationMs + gap, contentEnd(next)) };
}
