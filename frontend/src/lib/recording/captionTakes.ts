/**
 * Several takes of one caption, and what is used of them. A take remembers the caption it says.
 * On the timeline the caption's place holds one take, or parts of several joined word to word; the clips
 * say which caption, take and words they are, so the choice can be opened again and changed. The files
 * are never changed.
 */
import type { Clip, Scene, Track } from "@/types/timeline";
import { MIN_CLIP_MS, addClip, clipEnd, createTrack, newId, removeClip, rippleInsertTime, splitClip } from "@/lib/timeline";
import { defaultTrackSettings } from "@/lib/audio/mix";
import { withTrackAudio } from "@/lib/audio/timelineAudio";
import { mergeRanges } from "./redo";
import type { TakeRange } from "./sound";
import { JOIN_FADE_MS, layoutFor, takeKept, withoutPresenter, type RecordedTake } from "./take";
import type { LayoutPresetId } from "./layouts";
import type { SourceKind } from "./session";

/** What the caption's place was like before a recording took it, on the first of its clips. */
interface CaptionPlace {
  captionMs: number;
  /** Time added to the scene to make room, and where, from the caption's start. */
  addedAt: number;
  addedMs: number;
  /** Where the avatar was taken off the stage for the camera, from the caption's start. */
  hidden?: TakeRange[];
}

export interface CaptionTakeInfo {
  captionId: string;
  takeId: string;
  /** The words of the caption this part says, as [from, to). */
  words: [number, number];
  /** The same stretch in the take's own time, so the choice opens again exactly as it was. */
  range: TakeRange;
  /** The script line the caption belongs to, when the AI voice was saying it. */
  segmentId?: string;
  place?: CaptionPlace;
}

declare module "@/types/timeline" {
  interface ClipExtensions {
    /** The clip is (part of) a take of one caption. */
    captionTake?: CaptionTakeInfo;
  }
}

/** The words of a caption, the way it is written. */
export const captionWords = (text: string): string[] => text.split(/\s+/).filter(Boolean);

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

type CaptionClip = Clip<"caption">;
const isCaption = (c: Clip): c is CaptionClip => c.kind === "caption";

export function captionsOf(scene: Scene | null): CaptionClip[] {
  const track = scene?.tracks.find((t) => t.kind === "caption" && !t.hidden && t.clips.length) ?? scene?.tracks.find((t) => t.kind === "caption" && t.clips.length);
  return track ? track.clips.filter(isCaption) : [];
}

export function findCaption(scene: Scene | null, id: string): { track: Track; clip: CaptionClip } | null {
  for (const track of scene?.tracks ?? []) {
    const clip = track.clips.find((c) => c.id === id);
    if (clip && isCaption(clip)) return { track, clip };
  }
  return null;
}

/**
 * The takes of a caption, the first one first, without the parts that were said again (`replacementsOf`). Captions made again from the script are new clips, so a take whose
 * caption is gone from the scene belongs to the one with its words.
 */
export function takesOfCaption(takes: RecordedTake[], scene: Scene | null, caption: Pick<CaptionClip, "id" | "payload">): RecordedTake[] {
  const text = plain(caption.payload.text);
  return takes.filter((t) => t.caption && !t.caption.replaces && (t.caption.id === caption.id || (!!text && plain(t.caption.text) === text && !findCaption(scene, t.caption.id)))).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

/** The parts of these takes that were said again, the first one first. The newest one that says a word is used. */
export function replacementsOf(all: RecordedTake[], takes: RecordedTake[]): RecordedTake[] {
  const ids = new Set(takes.map((t) => t.id));
  return all.filter((t) => t.caption?.replaces && ids.has(t.caption.replaces.takeId)).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

/** The number of each take, 1 for the first that was made. Takes from before they kept their number are counted. */
export function takeNumbers(takes: RecordedTake[]): Map<string, number> {
  const out = new Map<string, number>();
  let last = 0;
  for (const t of takes) out.set(t.id, (last = Math.max(last + 1, t.caption?.number ?? 0)));
  return out;
}

const layerOf = (t: RecordedTake) => t.caption?.layer ?? Date.parse(t.startedAt);

/** The takes as layers, the top one first. */
export const inLayers = (takes: RecordedTake[]): RecordedTake[] => [...takes].sort((a, b) => layerOf(b) - layerOf(a));

/** The layer right above a take, for a new one; undefined when that is the top. */
export function layerAbove(takes: RecordedTake[], id: string | null): number | undefined {
  const rows = inLayers(takes);
  const i = rows.findIndex((t) => t.id === id);
  return i > 0 ? (layerOf(rows[i]) + layerOf(rows[i - 1])) / 2 : undefined;
}

const partsOf = (scene: Scene, captionId: string) =>
  scene.tracks.flatMap((t) => t.clips.filter((c) => c.captionTake?.captionId === captionId)).sort((a, b) => a.startMs - b.startMs);

export type ChosenPart = Pick<CaptionTakeInfo, "takeId" | "words" | "range">;

/** What the caption's place holds now, in order; empty when nothing recorded is used. */
export function chosenParts(scene: Scene | null, captionId: string): ChosenPart[] {
  const seen = new Set<string>();
  return (scene ? partsOf(scene, captionId) : []).flatMap((c) => {
    const { takeId, words, range } = c.captionTake!;
    const key = words.join();
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ takeId, words, range }];
  });
}

/** The script lines that are said by a recording of their caption, which the AI voice leaves alone. */
export function recordedLines(scene: Scene | null | undefined): { segmentId: string; startMs: number; endMs: number }[] {
  const lines = new Map<string, { segmentId: string; startMs: number; endMs: number }>();
  for (const t of scene?.tracks ?? [])
    for (const c of t.clips) {
      const id = c.captionTake?.segmentId;
      if (!id) continue;
      const was = lines.get(id);
      lines.set(id, { segmentId: id, startMs: Math.min(was?.startMs ?? Infinity, c.startMs), endMs: Math.max(was?.endMs ?? 0, clipEnd(c)) });
    }
  return [...lines.values()];
}

/** One part of the result. Its `range` is in the take's time once the mistakes are left out. */
export interface TakePart extends ChosenPart {
  /** Brings the takes to one level. */
  volume?: number;
}

/** A stretch of the take without its mistakes, as stretches of the file. */
export function inFile(range: TakeRange, kept: TakeRange[]): TakeRange[] {
  const out: TakeRange[] = [];
  let at = 0;
  for (const k of kept) {
    const startMs = Math.max(range.startMs, at);
    const endMs = Math.min(range.endMs, at + k.endMs - k.startMs);
    if (endMs > startMs) out.push({ startMs: Math.round(k.startMs + startMs - at), endMs: Math.round(k.startMs + endMs - at) });
    at += k.endMs - k.startMs;
  }
  return out;
}

/** Words of the caption with their times in one take, for the word highlight. */
export interface PlacedWord extends TakeRange {
  text: string;
}

export interface PlaceCaptionOptions {
  layout?: LayoutPresetId;
  mirror?: boolean;
  hidePresenter?: boolean;
  /** The words of the caption, from the start of the result. */
  words?: PlacedWord[];
  /** The script line this caption is, when no AI voice on the timeline tells. */
  segmentId?: string;
}

/** Quiet kept before whatever comes next. */
const GAP_MS = 150;

const mapClips = (scene: Scene, fn: (c: Clip, t: Track) => Clip | null): Scene => ({
  ...scene,
  tracks: scene.tracks.map((t) => (t.locked ? t : { ...t, clips: t.clips.flatMap((c) => fn(c, t) ?? []) })),
});

const PLAYS_A_FILE = new Set<string>(["media", "audio", "performance", "data"]);

/** Takes back time that `rippleInsertTime` added. Left as it is when something was put there since. */
function closeTime(scene: Scene, atMs: number, gapMs: number): Scene {
  if (gapMs <= 0) return scene;
  const to = atMs + gapMs;
  const next = mapClips(scene, (c) => {
    if (c.startMs >= to) return { ...c, startMs: c.startMs - gapMs } as Clip;
    return clipEnd(c) >= to && c.startMs < atMs && !PLAYS_A_FILE.has(c.kind) ? ({ ...c, durationMs: c.durationMs - gapMs } as Clip) : c;
  });
  const clash = next.tracks.some((t) => t.clips.some((c, i) => c.durationMs < MIN_CLIP_MS || (i > 0 && c.startMs < clipEnd(t.clips[i - 1]))));
  if (clash) return scene;
  const markers = next.markers.map((m) => (m.timeMs >= to ? { ...m, timeMs: m.timeMs - gapMs } : m));
  const end = Math.max(MIN_CLIP_MS, ...next.tracks.flatMap((t) => t.clips.map(clipEnd)), ...markers.map((m) => m.timeMs));
  return { ...next, markers, durationMs: Math.max(end, scene.durationMs - gapMs) };
}

/** Puts the avatar back into the hole that was cut for the camera. */
function withPresenter(scene: Scene, fromMs: number, toMs: number): Scene {
  const isPresenter = (c: Clip) => c.kind === "stage-layer" && (c as Clip<"stage-layer">).payload.layerId === "presenter";
  return {
    ...scene,
    tracks: scene.tracks.map((t) => {
      if (t.locked || !t.clips.some(isPresenter)) return t;
      const left = t.clips.find((c) => isPresenter(c) && clipEnd(c) === fromMs);
      const right = t.clips.find((c) => isPresenter(c) && c.startMs === toMs);
      if (left && right) return { ...t, clips: t.clips.flatMap((c) => (c === right ? [] : c === left ? [{ ...c, durationMs: clipEnd(right) - c.startMs } as Clip] : [c])) };
      if (left) return { ...t, clips: t.clips.map((c) => (c === left ? ({ ...c, durationMs: toMs - c.startMs } as Clip) : c)) };
      if (right) return { ...t, clips: t.clips.map((c) => (c === right ? ({ ...c, startMs: fromMs, durationMs: clipEnd(c) - fromMs } as Clip) : c)) };
      return t;
    }),
  };
}

function withCaption(scene: Scene, captionId: string, fn: (c: CaptionClip) => CaptionClip): Scene {
  return mapClips(scene, (c) => (c.id === captionId && isCaption(c) ? (fn(c) as Clip) : c));
}

const withoutWords = (c: CaptionClip): CaptionClip => {
  const { words: _old, ...payload } = c.payload;
  void _old;
  return { ...c, payload };
};

/** Takes the recording of a caption off the timeline and gives its place back; the AI voice may say the line again. */
export function removeCaptionTake(scene: Scene, captionId: string): Scene {
  const old = partsOf(scene, captionId);
  if (!old.length) return scene;
  const startMs = old[0].startMs;
  const { segmentId, place } = old.find((c) => c.captionTake?.place)?.captionTake ?? old[0].captionTake!;
  let next = mapClips(scene, (c) => (c.captionTake?.captionId === captionId ? null : c));
  for (const h of [...(place?.hidden ?? [])].reverse()) next = withPresenter(next, startMs + h.startMs, startMs + h.endMs);
  next = withCaption(next, captionId, (c) => withoutWords(place ? { ...c, durationMs: place.captionMs } : c));
  if (place) next = closeTime(next, startMs + place.addedAt, place.addedMs);
  if (segmentId && !recordedLines(next).some((l) => l.segmentId === segmentId)) {
    // What was left of the AI voice around the caption goes too, so the whole line is said again in one piece.
    next = mapClips(next, (c) => (c.narration?.segmentId === segmentId ? null : c));
    const voicedLines = next.voicedLines?.filter((id) => id !== segmentId);
    const { voicedLines: _all, ...bare } = next;
    void _all;
    next = voicedLines?.length ? { ...bare, voicedLines } : bare;
  }
  return next;
}

/** Makes the AI voice silent while the caption is said. A line that is mostly this caption goes as a whole. */
function withoutNarration(scene: Scene, fromMs: number, toMs: number): { scene: Scene; segmentId?: string } {
  let next = scene;
  let segmentId: string | undefined;
  let most = 0;
  for (const t of scene.tracks) {
    if (t.locked) continue;
    for (const c of t.clips) {
      if (!c.narration) continue;
      const covered = Math.min(clipEnd(c), toMs) - Math.max(c.startMs, fromMs);
      // The next line, starting a little early: it moves back with the rest.
      if (covered <= 0 || (c.startMs > fromMs && covered < c.durationMs / 2)) continue;
      if (covered > most) [most, segmentId] = [covered, c.narration.segmentId];
      if (covered >= c.durationMs / 2) next = removeClip(next, c.id);
      else {
        const left = splitClip(next, c.id, fromMs);
        const middle = left.rightId ?? c.id;
        const right = splitClip(left.scene, middle, toMs);
        next = removeClip(right.scene, middle);
      }
    }
  }
  return { scene: next, ...(segmentId ? { segmentId } : {}) };
}

/** Why the caption cannot take a recording now, or null. */
export function captionBlocked(scene: Scene | null, captionId: string): string | null {
  const at = findCaption(scene, captionId);
  if (!scene || !at) return "This caption is not on the timeline any more.";
  const { startMs } = at.clip;
  if (scene.tracks.some((t) => t.locked && t.clips.some((c) => (c.narration || c.captionTake?.captionId === captionId) && c.startMs < clipEnd(at.clip) && clipEnd(c) > startMs))) return "The voice here is on a locked track. Unlock it on the timeline first.";
  return null;
}

/** The track the captions' recordings of one kind share, or a new one when it is taken there. */
function shareTrack(scene: Scene, kind: SourceKind, fromMs: number, toMs: number): { scene: Scene; id: string } {
  const video = kind === "camera" || kind === "screen";
  const free = scene.tracks.find((t) => !t.locked && t.kind === (video ? "video" : "audio") && t.clips.some((c) => c.captionTake && c.recordingSource === kind) && !t.clips.some((c) => c.startMs < toMs && clipEnd(c) > fromMs));
  if (free) return { scene, id: free.id };
  const track = video ? createTrack("video", "Me on camera (captions)") : withTrackAudio(createTrack("audio", "My voice (captions)"), defaultTrackSettings("voice"));
  return { scene: { ...scene, tracks: [...scene.tracks, track] }, id: track.id };
}

/**
 * Puts a take of the caption, or parts of several, in the caption's place as one edit. What was there
 * before (another choice, the AI voice) goes; when the result is longer than its place the rest of the scene
 * moves back, and moves forward again if a shorter one is chosen later.
 */
export function placeCaptionTake(input: Scene, captionId: string, parts: TakePart[], takes: RecordedTake[], opts: PlaceCaptionOptions = {}): Scene {
  const used = parts.flatMap((p) => {
    const take = takes.find((t) => t.id === p.takeId);
    return take && p.range.endMs - p.range.startMs >= MIN_CLIP_MS ? [{ ...p, take }] : [];
  });
  if (!used.length || captionBlocked(input, captionId)) return input;
  const own = partsOf(input, captionId)[0]?.captionTake?.segmentId;
  let scene = removeCaptionTake(input, captionId);
  const { clip: caption } = findCaption(scene, captionId)!;
  const startMs = caption.startMs;
  const quiet = withoutNarration(scene, startMs, clipEnd(caption));
  scene = quiet.scene;
  const segmentId = quiet.segmentId ?? own ?? opts.segmentId;

  // Every part as clips of its take's files, end to end.
  let at = startMs;
  const pieces = used.flatMap((p, i) =>
    inFile(p.range, takeKept(p.take)).flatMap((r) => {
      const durationMs = r.endMs - r.startMs;
      if (durationMs < MIN_CLIP_MS) return [];
      const piece = { ...p, part: i, atMs: at, durationMs, sourceInMs: r.startMs };
      at += durationMs;
      return [piece];
    })
  );
  if (!pieces.length) return input;
  const lengthMs = at - startMs;

  const starts = scene.tracks.flatMap((t) => (t.kind === "caption" && !t.clips.some((c) => c.id === captionId) ? [] : t.clips.filter((c) => (isCaption(c) || c.narration || c.captionTake) && c.startMs > startMs).map((c) => c.startMs)));
  const next = Math.min(...starts, Math.max(scene.durationMs, clipEnd(caption)));
  const last = next >= scene.durationMs;
  const addedMs = Math.max(0, startMs + lengthMs + (last ? 0 : GAP_MS) - next);
  scene = rippleInsertTime(scene, next, addedMs);
  // The avatar leaves while the camera is on, and stays where only the voice was recorded.
  const onCamera = mergeRanges(pieces.filter((p) => p.take.media.some((m) => m.kind === "camera")).map((p) => ({ startMs: p.atMs - startMs, endMs: p.atMs - startMs + p.durationMs })));
  const hidden = opts.hidePresenter ? onCamera : [];
  for (const h of hidden) scene = withoutPresenter(scene, startMs + h.startMs, startMs + h.endMs);
  const place: CaptionPlace = { captionMs: caption.durationMs, addedAt: next - startMs, addedMs, ...(hidden.length ? { hidden } : {}) };

  const group = newId("caption-take");
  for (const kind of ["screen", "camera", "mic", "system-audio"] as SourceKind[]) {
    const mine = pieces.filter((p) => p.take.media.some((m) => m.kind === kind));
    if (!mine.length) continue;
    const track = shareTrack(scene, kind, startMs, startMs + lengthMs);
    scene = track.scene;
    for (const p of mine) {
      const i = pieces.indexOf(p);
      const media = p.take.media.find((m) => m.kind === kind)!.ref;
      const common = {
        id: newId("clip"),
        startMs: p.atMs,
        durationMs: p.durationMs,
        sourceInMs: p.sourceInMs,
        speed: 1,
        label: kind === "camera" || kind === "screen" ? "Me, this caption" : "My voice, this caption",
        groupId: i === 0 ? group : `${group}:${i}`,
        recordingSource: kind,
        captionTake: { captionId, takeId: p.takeId, words: p.words, range: p.range, ...(segmentId ? { segmentId } : {}), ...(i === 0 ? { place } : {}) },
      };
      const video = kind === "camera" || kind === "screen";
      scene = addClip(
        scene,
        track.id,
        (video
          ? { ...common, kind: "media", payload: { media, mediaType: "video" }, recordingLayout: layoutFor(kind, opts.layout ?? "camera-only", !!opts.mirror) }
          : { ...common, kind: "audio", payload: { media, volume: Math.min(2, Math.max(0, p.volume ?? 1)), fadeInMs: i > 0 ? JOIN_FADE_MS : 0, fadeOutMs: i < pieces.length - 1 ? JOIN_FADE_MS : 0 } }) as Clip
      );
    }
  }
  scene = withCaption(scene, captionId, (c) => {
    const bare = withoutWords(c);
    const words = opts.words?.map((w) => ({ id: newId("word"), text: w.text, startMs: Math.round(w.startMs), endMs: Math.round(w.endMs) }));
    return { ...bare, sourceInMs: 0, durationMs: lengthMs, payload: { ...bare.payload, ...(words?.length ? { words } : {}) } };
  });
  scene = { ...scene, durationMs: Math.max(scene.durationMs, startMs + lengthMs) };
  if (!segmentId) return scene;
  return { ...scene, voicedLines: [...new Set([...(scene.voicedLines ?? []), segmentId])] };
}
