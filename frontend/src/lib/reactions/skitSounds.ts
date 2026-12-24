/**
 * The sounds the people of an acted scene make without words. They are worked out from the script,
 * as the faces are (lib/skits/acting.ts): every laugh that is seen is heard, and whoever is about to
 * answer in surprise gasps first. A sound is always in the quiet after a line, never over words. The
 * lines that teach are told in peace: no gasp or sigh next to one, except in answer to a joke.
 */
import type { Skit, SkitEmotion, SkitLine, SkitMember } from "@/types/skit";
import type { Clip, Scene, Track } from "@/types/timeline";
import { clipEnd, newId } from "@/lib/timeline";
import { defaultClipSettings, PITCH_LIMIT } from "@/lib/audio/mix";
import { withClipAudio } from "@/lib/audio/timelineAudio";
import { hashSeed } from "@/lib/cinema/random";
import { laughersAfter } from "@/lib/skits/laughs";
import { isTold } from "@/lib/skits/skit";
import { REACTIONS, reactionById, reactionRef, reactionsTrack, type ReactionKind, type ReactionSound, type ReactionVoice } from "./library";

declare module "@/types/timeline" {
  interface TrackExtensions {
    /** Holds the sounds made from the acted scene's lines. */
    skitSounds?: true;
  }
  interface ClipExtensions {
    /** The acted scene's line this sound comes after, or OPENING. */
    skitSound?: string;
  }
}

/** After the last word, and before the next one. */
const GAP_MS = 60;
/** A quiet shorter than this has no room for a sound. */
const LEAST_MS = 380;
/** A laugh gets at least this, also where the script leaves less: a face that laughs in silence looks broken. */
const LAUGH_MS = 1150;
/** Stands for the line before the first one. */
const OPENING = "opening";
/** How much of a recording must be heard. */
const MOSTLY = 0.85;
/** The end of a sound that is longer than its quiet. */
const FADE_MS = 180;

const KIND: Partial<Record<SkitEmotion, ReactionKind>> = { surprised: "gasp", worried: "sigh", sad: "sigh" };
/** The usual pitch of these people in the cast, against the narrator (lib/skits/looks.ts). */
const USUAL: Record<ReactionVoice, number> = { man: 0, woman: 4, child: 7, group: 0 };

/** Whose recording suits a person. The presenter is a man. */
export function voiceOf(m: SkitMember): ReactionVoice {
  if (!m.look) return "man";
  if (m.look.age === "child") return "child";
  return m.look.lashes || m.look.head === "hijab" || m.look.outfit === "abaya" || m.look.outfit === "dress" ? "woman" : "man";
}

/** Two people of the same voice are at least this far apart, in semitones. */
const APART = 2;
/** A little higher or lower than the recording, as the person's voice is against others like them. */
const pitchFor = (m: SkitMember, who: ReactionVoice) => Math.max(-3, Math.min(3, Math.round((m.voice.pitch - USUAL[who]) / 2)));

/** How somebody laughs: like this person of the library, this much higher or lower. */
export interface OwnLaugh {
  by: string;
  pitch: number;
}

/**
 * Everybody in the cast has a laugh of their own for the whole scene: recorded from somebody else
 * than the others', and at a pitch of its own, so two people never sound like one.
 */
export function ownLaughs(cast: readonly SkitMember[]): Map<string, OwnLaugh> {
  const out = new Map<string, OwnLaugh>();
  for (const who of ["woman", "man", "child"] as const) {
    const all = REACTIONS.filter((r) => r.kind === "laugh" && r.who === who);
    // Those with a laugh that is neither cut nor over at once in the quiet it gets.
    const people = [...new Set(all.filter((r) => r.durationMs * MOSTLY <= LAUGH_MS && r.durationMs >= LAUGH_MS * 0.72).map((r) => r.by))];
    const pitches: number[] = [];
    for (const m of cast.filter((x) => voiceOf(x) === who)) {
      const others = [...out.values()].map((l) => l.by);
      const free = people.filter((by) => !others.includes(by));
      const from = free.length ? free : people;
      const usual = pitchFor(m, who);
      const near = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6].map((d) => usual + d).filter((p) => Math.abs(p) <= 3);
      const pitch = near.find((p) => pitches.every((q) => Math.abs(p - q) >= APART)) ?? near.find((p) => !pitches.includes(p)) ?? usual;
      pitches.push(pitch);
      out.set(m.id, { by: from[hashSeed(m.id) % from.length], pitch });
    }
  }
  return out;
}

export interface SkitSound {
  lineId: string;
  sound: ReactionSound;
  startMs: number;
  durationMs: number;
  pitch: number;
}

/** Who is heard after a line, and how, when the author left it open. -1 is the moment before the first line. */
export function reactionAfter(skit: Pick<Skit, "cast" | "lines">, i: number): { members: SkitMember[]; kind: ReactionKind } | null {
  const laughing = laughersAfter(skit, i);
  if (laughing.length) return { members: skit.cast.filter((m) => laughing.includes(m.id)), kind: "laugh" };
  const line: SkitLine | undefined = skit.lines[i];
  const next: SkitLine | undefined = skit.lines[i + 1];
  if (!line || !next || next.who === line.who) return null;
  if (line.beat !== "joke" && (isTold(line.beat) || isTold(next.beat))) return null;
  const member = skit.cast.find((m) => m.id === next.who);
  const kind = KIND[next.emotion];
  return member && kind ? { members: [member], kind } : null;
}

/** The recording for it: the right voice, one that fills the quiet, and not one that was just heard. */
function choose(kind: ReactionKind, who: ReactionVoice, roomMs: number, seed: number, used: ReadonlySet<string>, by?: string): ReactionSound | null {
  const all = REACTIONS.filter((r) => r.kind === kind && r.who === who && (!by || r.by === by));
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

const laughRoom = (skit: Skit, i: number) => (laughersAfter(skit, i).length ? LAUGH_MS + 2 * GAP_MS : 0);

/** The room the sound after a line needs: one the author picked, or a laugh. A gasp or a sigh never makes anyone wait. */
export function soundRoomMs(skit: Skit, i: number): number {
  const line = skit.lines[i];
  if (skit.sounds === false || line.sound === "none") return 0;
  const picked = reactionById(line.sound);
  return picked ? picked.durationMs + 2 * GAP_MS : laughRoom(skit, i);
}

/** The room before the first line, for somebody who starts laughing. */
export const openingMs = (skit: Skit): number => (skit.sounds === false ? 0 : laughRoom(skit, -1));

export function skitSounds(skit: Skit, spans: ReadonlyMap<string, { startMs: number; endMs: number }>, endMs: number): SkitSound[] {
  if (skit.sounds === false) return [];
  const out: SkitSound[] = [];
  const used = new Set<string>();
  const played = new Set<string>();
  const laughs = ownLaughs(skit.cast);
  const lines = skit.lines.filter((l) => spans.has(l.id));
  for (let i = -1; i < lines.length; i++) {
    const line: SkitLine | undefined = lines[i];
    if (line?.sound === "none") continue;
    const startMs = (line ? spans.get(line.id)!.endMs : 0) + GAP_MS;
    const room = (i + 1 < lines.length ? spans.get(lines[i + 1].id)!.startMs - GAP_MS : endMs) - startMs;
    if (room < LEAST_MS) continue;
    const lineId = line?.id ?? OPENING;
    const picked = reactionById(line?.sound);
    const auto = reactionAfter({ cast: skit.cast, lines }, i);
    const one = auto?.members.length === 1 ? auto.members[0] : null;
    // Two or more who laugh together are one recording of a few people.
    const who = one ? voiceOf(one) : "group";
    const own = one && auto!.kind === "laugh" ? laughs.get(one.id) : undefined;
    const sound = picked ?? (auto && choose(auto.kind, who, room, hashSeed(lineId), used, own?.by));
    if (!sound) continue;
    // The same recording twice in a scene is never the same sound twice, also when the author picked it.
    const usual = one ? (own?.pitch ?? pitchFor(one, who)) : 0;
    const pitch = [0, 1, -1, 2, -2, 3, -3].map((d) => usual + d).find((p) => !played.has(`${sound.id} ${p}`)) ?? usual;
    used.add(sound.id);
    played.add(`${sound.id} ${pitch}`);
    out.push({ lineId, sound, startMs, durationMs: Math.round(Math.min(room, sound.durationMs)), pitch });
  }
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
