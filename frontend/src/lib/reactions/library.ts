/**
 * The reaction sounds that come with the studio: laughs, gasps, sighs, cheers and other sounds
 * people make without words. They are recordings of real people released under CC0, kept in
 * public/reactions/ and made by scripts/reactions/build.py, so they work offline and need no credit.
 * A clip points at one like at any file on the device; the media store finds it here.
 */
import type { Clip, LocalMediaRef, Scene, Track } from "@/types/timeline";
import { addClip, clipEnd, createTrack, newId } from "@/lib/timeline";
import "@/lib/audio/timelineAudio";
import list from "./sounds.json";

export type ReactionKind = "laugh" | "gasp" | "sigh" | "think" | "cheer" | "aww" | "scream" | "body";
export type ReactionVoice = "woman" | "man" | "child" | "group";

export interface ReactionSound {
  id: string;
  kind: ReactionKind;
  who: ReactionVoice;
  size: "small" | "medium" | "big";
  label: string;
  arabic: string;
  file: string;
  sha256: string;
  durationMs: number;
  /** Who recorded it, and where. */
  by: string;
  source: string;
}

export const REACTION_KINDS: readonly { id: ReactionKind; label: string }[] = [
  { id: "laugh", label: "Laughs" },
  { id: "gasp", label: "Surprise" },
  { id: "sigh", label: "Sighs" },
  { id: "think", label: "Hmm and ahem" },
  { id: "cheer", label: "Cheers and applause" },
  { id: "aww", label: "Aww" },
  { id: "scream", label: "Screams" },
  { id: "body", label: "Yawns, sneezes, snores" },
];
export const REACTION_VOICES: readonly { id: ReactionVoice; label: string }[] = [
  { id: "woman", label: "Woman" },
  { id: "man", label: "Man" },
  { id: "child", label: "Child" },
  { id: "group", label: "Group" },
];

export const REACTIONS = list as ReactionSound[];
const MIME = "audio/mpeg";
const byId = new Map(REACTIONS.map((r) => [r.id, r]));
const byMedia = new Map(REACTIONS.map((r) => [`med_${r.sha256.slice(0, 24)}`, r]));

export const reactionById = (id: string | undefined): ReactionSound | undefined => (id ? byId.get(id) : undefined);
export const reactionByMedia = (mediaId: string): ReactionSound | undefined => byMedia.get(mediaId);
export const reactionUrl = (r: ReactionSound): string => `/reactions/${r.file}`;
/** What a list shows for it: who and what, in both languages. */
export const reactionName = (r: ReactionSound): string => `${r.label} · ${r.arabic}`;

export const reactionRef = (r: ReactionSound): LocalMediaRef => ({ mediaId: `med_${r.sha256.slice(0, 24)}`, sha256: r.sha256, durationMs: r.durationMs, mimeType: MIME });

/** The sound's file, from the studio itself. Null when the id is not one of these. */
export async function loadReaction(mediaId: string): Promise<{ sound: ReactionSound; blob: Blob } | null> {
  const sound = byMedia.get(mediaId);
  if (!sound) return null;
  const res = await fetch(reactionUrl(sound));
  if (!res.ok) return null;
  return { sound, blob: new Blob([await res.arrayBuffer()], { type: MIME }) };
}

export const REACTIONS_TRACK = "Reactions";
export const reactionsTrack = (): Track => ({ ...createTrack("audio", REACTIONS_TRACK), audioTrack: { role: "sfx", gainDb: 0, solo: false } });

/** Puts a sound at a moment of the scene, on a sound-effects track with room for it. */
export function addReaction(scene: Scene, sound: ReactionSound, startMs: number): Scene {
  const at = Math.max(0, Math.round(startMs));
  const clip = { id: newId("clip"), kind: "audio", startMs: at, durationMs: sound.durationMs, sourceInMs: 0, speed: 1, label: sound.label, payload: { media: reactionRef(sound), volume: 1, fadeInMs: 0, fadeOutMs: 0 } } as Clip<"audio">;
  let next = scene;
  for (const t of scene.tracks) {
    if (t.kind !== "audio" || t.audioTrack?.role !== "sfx") continue;
    next = addClip(scene, t.id, clip);
    if (next !== scene) break;
  }
  if (next === scene) {
    const track = reactionsTrack();
    next = addClip({ ...scene, tracks: [...scene.tracks, track] }, track.id, clip);
  }
  return { ...next, durationMs: Math.max(next.durationMs, clipEnd(clip)) };
}
