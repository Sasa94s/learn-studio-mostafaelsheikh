/**
 * "Listen to the speaker": two or more people explain to the camera, and whoever is silent listens
 * to the one who speaks, as news anchors at one desk do. They turn a moment after the other starts,
 * look back at the camera now and then, nod slowly, and face the camera again just before their own
 * line. The times were read from a real newscast; see docs/Cartoon-Studies.md.
 */
import type { AvatarState } from "@/types/cinema";
import type { ManifestSkit, SkitListening, TimedSkitLine } from "@/types/skit";
import { lerp, smoothstep } from "@/lib/cinema/interpolate";
import { hashSeed, randomAt } from "@/lib/cinema/random";
import { turnHead } from "./focus";

/** They turn this long after the other has begun, and take this long to do it. */
const NOTICE_MS = 450;
const TURN_MS = 450;
/** Back to the camera, this long before the first word of their own. */
const READY_MS = 180;
/** The eyes go first. */
const EYES_MS = 110;
/** A look back at the camera: at most one in each stretch of this length. */
const STRETCH_MS = 4200;
const GLANCE_MS = 1500;
/** They look at the speaker for this long at least before that. */
const HOLD_MS = 900;
const NOD_EVERY_MS = 2600;
const NOD_MS = 1050;

export interface Listening {
  /** Where the head and the eyes are: -1 the left of the frame, 0 the camera, 1 the right. */
  turn: number;
  eyes: number;
  /** How far listening has taken over from what they did themselves, 0 to 1. */
  share: number;
  /** How far down a nod is, 0 to 1. */
  nod: number;
}

const NONE: Listening = { turn: 0, eyes: 0, share: 0, nod: 0 };

/** 1 while they look back at the camera in the middle of somebody else's words. */
function glanceAt(seed: number, how: SkitListening, line: TimedSkitLine, t: number): number {
  const since = t - (line.startMs + NOTICE_MS + TURN_MS);
  if (since < 0 || how.camera <= 0) return 0;
  const n = Math.floor(since / STRETCH_MS);
  const key = seed ^ hashSeed(line.id);
  if (randomAt(key, n) >= how.camera) return 0;
  const first = line.startMs + NOTICE_MS + TURN_MS + n * STRETCH_MS + HOLD_MS;
  // A look that has no time to come back to the speaker is left out.
  const last = Math.min(first + STRETCH_MS - HOLD_MS - GLANCE_MS, line.endMs - GLANCE_MS - TURN_MS);
  if (last < first) return 0;
  const from = lerp(first, last, randomAt(key ^ 0x51, n));
  return smoothstep(from, from + TURN_MS, t) * (1 - smoothstep(from + GLANCE_MS - TURN_MS, from + GLANCE_MS, t));
}

function nodAt(seed: number, how: SkitListening, line: TimedSkitLine, t: number): number {
  const since = t - (line.startMs + NOTICE_MS + TURN_MS);
  if (since < 0 || t >= line.endMs) return 0;
  const n = Math.floor(since / NOD_EVERY_MS);
  const key = seed ^ hashSeed(line.id) ^ 0x7d;
  if (randomAt(key, n) >= how.nods) return 0;
  const from = n * NOD_EVERY_MS + randomAt(key ^ 0x33, n) * (NOD_EVERY_MS - NOD_MS);
  const p = (since - from) / NOD_MS;
  if (p <= 0 || p >= 1 || line.startMs + NOTICE_MS + TURN_MS + from + NOD_MS > line.endMs) return 0;
  // Two dips, the second one smaller.
  return Math.sin(2 * Math.PI * p) ** 2 * (p < 0.5 ? 1 : 0.55);
}

/** The stretch between two of somebody's own lines: what the others say in it, and what comes before and after. */
function stretchAt(skit: ManifestSkit, me: string, t: number): { before?: TimedSkitLine; heard: TimedSkitLine[]; after?: TimedSkitLine } {
  let before: TimedSkitLine | undefined;
  let heard: TimedSkitLine[] = [];
  for (const l of skit.lines) {
    if (l.who !== me) heard.push(l);
    else if (l.endMs <= t) [before, heard] = [l, []];
    else return { before, heard, after: l };
  }
  return { before, heard };
}

/** How one person listens at a time. */
export function listenAt(skit: ManifestSkit, who: number, t: number): Listening {
  const how = skit.listen;
  const me = skit.cast[who].id;
  if (!how?.who.includes(me) || skit.layout === "split") return NONE;
  const { before, heard, after } = stretchAt(skit, me, t);
  if (!heard.length) return NONE;
  const seed = hashSeed(me);
  const from = before?.endMs ?? 0;
  const taken = (at: number) => (before ? smoothstep(from, from + TURN_MS, at) : 1);
  const target = (at: number) => {
    let turn = 0;
    for (const l of heard) {
      if (at < l.startMs) break;
      const side = Math.sign(skit.cast.findIndex((m) => m.id === l.who) - who);
      turn = lerp(turn, side, smoothstep(l.startMs + NOTICE_MS, l.startMs + NOTICE_MS + TURN_MS, at)) * (1 - glanceAt(seed, how, l, at));
    }
    // Ready for their own words, or done with the last ones: back to the viewer.
    if (after?.to === "viewer") turn *= 1 - smoothstep(after.startMs - READY_MS - TURN_MS, after.startMs - READY_MS, at);
    else if (!after) turn *= 1 - smoothstep(heard[heard.length - 1].endMs + 200, heard[heard.length - 1].endMs + 200 + TURN_MS, at);
    return turn;
  };
  if (after && t >= after.startMs) return { ...NONE, turn: target(after.startMs), eyes: target(after.startMs), share: taken(after.startMs) * (1 - smoothstep(after.startMs, after.startMs + TURN_MS, t)) };
  const now = heard.find((l) => t >= l.startMs && t < l.endMs);
  return { turn: target(t), eyes: target(t + EYES_MS), share: taken(t), nod: now ? nodAt(seed, how, now, t) : 0 };
}

/** The presenter on the stage, listening. */
export function presenterListens(state: AvatarState, to: Listening): AvatarState {
  if (!to.share) return state;
  const out = turnHead(state, Math.sign(to.turn), Math.abs(to.turn) * to.share, Math.sign(to.eyes), Math.abs(to.eyes) * to.share);
  const nod = (c: Record<string, number>) => ({ ...c, "head.pitch": (c["head.pitch"] ?? 0) + to.nod * 0.14 * to.share });
  return { ...out, channels: nod(out.channels), ...(out.flat ? { flat: nod(out.flat) } : {}), ...(out.soft ? { soft: nod(out.soft) } : {}) };
}
