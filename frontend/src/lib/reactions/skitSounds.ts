/**
 * The sounds the people of an acted scene make without words. They are worked out from the script,
 * as the faces are (lib/skits/acting.ts): whoever hears the joke laughs, and whoever is about to
 * answer in surprise gasps first. A sound is always in the quiet after a line, never over words. The
 * lines that teach are told in peace: only the laugh of a joke may come before one, and none after.
 */
import type { Skit, SkitEmotion, SkitLine, SkitMember } from "@/types/skit";
import type { Clip, Scene, Track } from "@/types/timeline";
import { clipEnd, newId } from "@/lib/timeline";
import { defaultClipSettings, PITCH_LIMIT } from "@/lib/audio/mix";
import { withClipAudio } from "@/lib/audio/timelineAudio";
import { hashSeed } from "@/lib/cinema/random";
import { isTold } from "@/lib/skits/skit";
import { REACTIONS, reactionById, reactionRef, reactionsTrack, type ReactionKind, type ReactionSound, type ReactionVoice } from "./library";

declare module "@/types/timeline" {
  interface TrackExtensions {
    /** Holds the sounds made from the acted scene's lines. */
    skitSounds?: true;
  }
  interface ClipExtensions {
    /** The acted scene's line this sound comes after. */
    skitSound?: string;
  }
}

/** After the last word, and before the next one. */
const GAP_MS = 60;
/** A quiet shorter than this has no room for a sound. */
const LEAST_MS = 380;
/** How much of a recording must be heard. */
const MOSTLY = 0.85;
/** The end of a sound that is longer than its quiet. */
const FADE_MS = 180;

const KIND: Partial<Record<SkitEmotion, ReactionKind>> = { laughing: "laugh", surprised: "gasp", worried: "sigh", sad: "sigh" };
/** The usual pitch of these people in the cast, against the narrator (lib/skits/looks.ts). */
const USUAL: Record<ReactionVoice, number> = { man: 0, woman: 4, child: 7, group: 0 };

/** Whose recording suits a person. The presenter is a man. */
export function voiceOf(m: SkitMember): ReactionVoice {
  if (!m.look) return "man";
  if (m.look.age === "child") return "child";
  return m.look.lashes || m.look.head === "hijab" || m.look.outfit === "abaya" || m.look.outfit === "dress" ? "woman" : "man";
}

/** Two people with recordings of the same kind still sound like two people. */
const pitchFor = (m: SkitMember, who: ReactionVoice) => Math.max(-3, Math.min(3, Math.round((m.voice.pitch - USUAL[who]) / 2)));

export interface SkitSound {
  lineId: string;
  sound: ReactionSound;
  startMs: number;
  durationMs: number;
  pitch: number;
}

/** Who reacts after a line, and how, when the author left it open. */
export function reactionAfter(skit: Pick<Skit, "cast" | "lines">, i: number): { member: SkitMember; kind: ReactionKind } | null {
  const line = skit.lines[i];
  const next: SkitLine | undefined = skit.lines[i + 1];
  if (isTold(line.beat) || (next && isTold(next.beat) && line.beat !== "joke")) return null;
  const member = (id: string) => skit.cast.find((m) => m.id === id);
  if (line.beat === "joke") {
    const hears = next && next.who !== line.who ? member(next.who) : skit.cast.find((m) => m.id !== line.who);
    if (!hears) return null;
    // The next line's mood is how they take the joke; a plain one still laughs.
    const taken = next?.who === hears.id ? KIND[next.emotion] : undefined;
    return { member: hears, kind: taken ?? "laugh" };
  }
  const who = next && next.who !== line.who ? member(next.who) : undefined;
  const kind = who && KIND[next!.emotion];
  return who && kind ? { member: who, kind } : null;
}

/** The recording for it: the right voice, one that fills the quiet, and not one that was just heard. */
function choose(kind: ReactionKind, who: ReactionVoice, roomMs: number, seed: number, used: Set<string>): ReactionSound | null {
  const all = REACTIONS.filter((r) => r.kind === kind && r.who === who);
  // No child sighs in the library: nothing is better than a grown-up's sigh from a child.
  if (!all.length) return null;
  // One a little too long fades out early. What does not come near fitting is only used when all are long.
  const fits = all.filter((r) => r.durationMs * MOSTLY <= roomMs);
  const longest = Math.max(0, ...fits.map((r) => r.durationMs));
  // A laugh that is over at once leaves the room empty after a joke.
  const pool = fits.length ? fits.filter((r) => r.durationMs >= longest * 0.65) : [all.reduce((x, y) => (x.durationMs <= y.durationMs ? x : y))];
  const fresh = pool.filter((r) => !used.has(r.id));
  const from = fresh.length ? fresh : pool;
  return from[seed % from.length];
}

/** The room a sound the author picked needs after its line. An automatic one never makes anyone wait. */
export function soundRoomMs(skit: Pick<Skit, "sounds">, line: Pick<SkitLine, "sound">): number {
  const picked = skit.sounds === false ? undefined : reactionById(line.sound);
  return picked ? picked.durationMs + 2 * GAP_MS : 0;
}

export function skitSounds(skit: Skit, spans: ReadonlyMap<string, { startMs: number; endMs: number }>, endMs: number): SkitSound[] {
  if (skit.sounds === false) return [];
  const out: SkitSound[] = [];
  const used = new Set<string>();
  const lines = skit.lines.filter((l) => spans.has(l.id));
  lines.forEach((line, i) => {
    if (line.sound === "none") return;
    const startMs = spans.get(line.id)!.endMs + GAP_MS;
    const room = (i + 1 < lines.length ? spans.get(lines[i + 1].id)!.startMs - GAP_MS : endMs) - startMs;
    if (room < LEAST_MS) return;
    const picked = reactionById(line.sound);
    const auto = picked ? null : reactionAfter({ cast: skit.cast, lines }, i);
    const who = auto && voiceOf(auto.member);
    const sound = picked ?? (auto && choose(auto.kind, who!, room, hashSeed(line.id), used));
    if (!sound) return;
    used.add(sound.id);
    out.push({ lineId: line.id, sound, startMs, durationMs: Math.round(Math.min(room, sound.durationMs)), pitch: auto ? pitchFor(auto.member, who!) : 0 });
  });
  return out;
}

/**
 * Puts the sounds on the scene's Reactions track, or takes them away. A level or a fade set on one
 * stays while the line keeps that sound. What the author put on the track stays too, and so does
 * everything on a locked track.
 */
export function withSkitSounds(scene: Scene, skit: Skit, spans: ReadonlyMap<string, { startMs: number; endMs: number }>, endMs: number): Scene {
  const old = scene.tracks.find((t) => t.skitSounds);
  if (old?.locked) return scene;
  const own = old?.clips.filter((c) => !c.skitSound) ?? [];
  const before = new Map(old?.clips.flatMap((c) => (c.kind === "audio" && c.skitSound ? [[c.skitSound, c as Clip<"audio">] as const] : [])) ?? []);
  const made = skitSounds(skit, spans, endMs).flatMap((s): Clip[] => {
    const last = before.get(s.lineId);
    const media = reactionRef(s.sound);
    const same = last?.payload.media.mediaId === media.mediaId ? last : null;
    const fadeOutMs = s.durationMs < s.sound.durationMs ? FADE_MS : 0;
    const base: Clip<"audio"> = same
      ? { ...same, payload: { ...same.payload, fadeOutMs: Math.max(fadeOutMs, same.payload.fadeOutMs === FADE_MS ? 0 : same.payload.fadeOutMs) } }
      : withClipAudio({ id: newId("clip"), kind: "audio", sourceInMs: 0, speed: 1, startMs: 0, durationMs: 0, payload: { media, volume: 1, fadeInMs: 0, fadeOutMs } } as Clip<"audio">, { ...defaultClipSettings(), fadeOutS: fadeOutMs / 1000, pitchSemitones: Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, s.pitch)) });
    const clip = { ...base, startMs: s.startMs, durationMs: s.durationMs, sourceInMs: 0, speed: 1, label: s.sound.label, skitSound: s.lineId } as Clip;
    return own.some((c) => c.startMs < clipEnd(clip) && clipEnd(c) > clip.startMs) ? [] : [clip];
  });
  const clips = [...own, ...made].sort((a, b) => a.startMs - b.startMs);
  if (!old) return clips.length ? { ...scene, tracks: [...scene.tracks, { ...reactionsTrack(), skitSounds: true as const, clips } as Track] } : scene;
  return { ...scene, tracks: clips.length ? scene.tracks.map((t) => (t.id === old.id ? ({ ...old, clips } as Track) : t)) : scene.tracks.filter((t) => t.id !== old.id) };
}
