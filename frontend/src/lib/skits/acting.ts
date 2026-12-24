/**
 * What the people of an acted scene do at a time: who speaks, where they look, their mood, hands
 * and mouth, how the listener takes it, the camera's shots and the information card. All of it is
 * a function of the lines and the time, with no clock and nothing kept between frames, so the
 * stage and the exported file show the same scene.
 */
import type { CameraState } from "@/types/cinema";
import type { FacePose, FigurePose, HandPlace, ManifestSkit, SkitEmotion, SkitGesture, SkitHand, SkitMember, SkitState, TimedSkitLine } from "@/types/skit";
import { blinkAt, gazeAt, mouthAt } from "@/lib/cinema/avatar";
import { clamp, lerp, smoothstep } from "@/lib/cinema/interpolate";
import { drift, hashSeed, randomAt } from "@/lib/cinema/random";
import { clampCamera, mixCamera } from "@/lib/motion/camera";
import { ease } from "@/lib/motion/easing";
import { laughersAfter } from "./laughs";
import { isPitched, isTold } from "./skit";
import { stagePlaces } from "./stagePlan";

// ------------------------------------------------------------------ faces

const PLAIN: FacePose = { eyes: 1, lookX: 0, lookY: 0, brow: 0, browIn: 0, browSkew: 0, smile: 0.25, open: 0, round: 0, squint: 0, blush: 0, sweat: 0 };
/** The whole face of each mood, not only its mouth. */
export const FACES: Record<SkitEmotion, Partial<FacePose> & { tilt?: number; chin?: number; shoulders?: number }> = {
  calm: {},
  happy: { smile: 0.85, brow: 0.35, blush: 0.5, eyes: 1.02 },
  laughing: { smile: 1, squint: 1, brow: 0.5, blush: 0.8, open: 0.75, chin: 0.35 },
  surprised: { eyes: 1.3, brow: 1, smile: 0, open: 0.55, round: 0.75 },
  confused: { browSkew: 1, brow: 0.2, smile: -0.2, tilt: 0.12, eyes: 1.05 },
  thinking: { browSkew: 0.5, brow: 0.15, lookY: 0.75, lookX: 0.35, smile: -0.05, tilt: 0.06 },
  annoyed: { browIn: -1, brow: -0.35, eyes: 0.72, smile: -0.5 },
  worried: { browIn: 1, brow: 0.4, smile: -0.4, sweat: 1, eyes: 1.1, shoulders: 0.8 },
  sad: { browIn: 1, smile: -0.85, eyes: 0.75, lookY: -0.6, chin: -0.5 },
  proud: { smile: 0.6, eyes: 0.82, brow: 0.45, chin: 0.55, tilt: -0.03 },
};

// ------------------------------------------------------------------ hands

type Place = [out: number, up: number, shape: SkitHand];
interface Gesture {
  /** The hand on the side of the other person, then the far one. `out` is away from the body. */
  near: Place;
  far?: Place;
  /** How far the hands beat with the words. */
  beat: number;
  /** The hand is meant to touch the body or the face. */
  touches?: true;
  wave?: true;
  shoulders?: number;
  tilt?: number;
}
const DOWN: Place = [16, 41, "rest"];
export const HANDS: Record<Exclude<SkitGesture, "auto">, Gesture> = {
  still: { near: DOWN, far: DOWN, beat: 0.2 },
  open: { near: [24, 57, "open"], far: [23, 55, "open"], beat: 2.2 },
  point: { near: [31, 66, "point"], beat: 1.2 },
  finger: { near: [21, 80, "finger"], beat: 1.8 },
  shrug: { near: [25, 63, "open"], far: [25, 63, "open"], beat: 0.6, shoulders: 1, tilt: 0.1 },
  think: { near: [4.5, 73.5, "fist"], far: DOWN, beat: 0.3, touches: true },
  hips: { near: [12.5, 47, "palm"], far: [12.5, 47, "palm"], beat: 0.3, touches: true },
  facepalm: { near: [3, 88, "palm"], beat: 0.3, touches: true },
  wave: { near: [24, 88, "palm"], beat: 0, wave: true },
  count: { near: [22, 73, "count"], beat: 1.6 },
  stop: { near: [27, 71, "palm"], beat: 1 },
  crossed: { near: [-6, 59, "fist"], far: [-6, 61, "fist"], beat: 0.2, touches: true },
  wide: { near: [28, 67, "open"], far: [28, 65, "open"], beat: 2.8 },
  heart: { near: [-1, 59, "palm"], beat: 0.4, touches: true },
};

/** What the hands do when the author left it open: a few choices for each mood, picked by the line. */
const AUTO: Record<SkitEmotion, Exclude<SkitGesture, "auto">[]> = {
  calm: ["open", "still", "open"],
  happy: ["open", "heart", "open"],
  laughing: ["open", "still"],
  surprised: ["open", "shrug"],
  confused: ["shrug", "think"],
  thinking: ["think"],
  annoyed: ["hips", "crossed", "open"],
  worried: ["open", "heart"],
  sad: ["still"],
  proud: ["finger", "hips", "open"],
};

export function gestureOf(line: Pick<TimedSkitLine, "id" | "gesture" | "emotion" | "beat">): Exclude<SkitGesture, "auto"> {
  if (line.gesture !== "auto") return line.gesture;
  if (line.beat === "point") return "finger";
  // Explaining: calm hands that lay the steps out.
  if (line.beat === "explain") return randomAt(hashSeed(line.id), 1) < 0.6 ? "open" : "count";
  const list = AUTO[line.emotion];
  return list[Math.floor(randomAt(hashSeed(line.id), 1) * list.length)];
}

/** Bodies that are wider or smaller keep the same gap between hand and body. */
function hand(p: Place, side: 1 | -1, k: { wide: number; size: number; head: number }, dx: number, dy: number): HandPlace {
  const [out, up, shape] = p;
  // Above the shoulders the head decides how far out is clear; a child's head is larger for its body.
  const room = shape !== "fist" && out > 10 ? (up > 70 ? Math.max(k.wide, (k.head - 1) * 12) : k.wide) : 0;
  return { x: side * (out + room) + dx, y: up + dy, shape };
}

/** How each build and age changes the figure. `size` is the height against an adult's. */
export function bodyOf(m: SkitMember): { wide: number; size: number; head: number } {
  const look = m.look;
  const wide = look?.build === "broad" ? 3 : look?.build === "slim" ? -1.2 : 0;
  const age = { child: { size: 0.68, head: 1.3 }, teen: { size: 0.9, head: 1.08 }, adult: { size: 1, head: 1 }, elder: { size: 0.95, head: 1.02 } }[look?.age ?? "adult"];
  return { wide, ...age };
}

// ------------------------------------------------------------------ one person

interface Mind {
  emotion: SkitEmotion;
  gesture: Exclude<SkitGesture, "auto">;
  speaking: boolean;
  viewer: boolean;
  /** The other person looked at: an index in the cast, or none. */
  at: number | null;
  /** When this began, and the line it belongs to. */
  sinceMs: number;
  line: TimedSkitLine | null;
}

/** What one person has in mind from each moment on, from the script alone. */
export function mindsOf(skit: ManifestSkit, who: number): Mind[] {
  const me = skit.cast[who].id;
  const out: Mind[] = [];
  const index = (id: string) => skit.cast.findIndex((m) => m.id === id);
  const others = skit.cast.length > 1;
  if (laughersAfter(skit, -1).includes(me)) out.push({ emotion: "laughing", gesture: "still", speaking: false, viewer: false, at: others ? (who + 1) % skit.cast.length : null, sinceMs: 0, line: null });
  skit.lines.forEach((l, i) => {
    const next = skit.lines[i + 1];
    const laughs = laughersAfter(skit, i).includes(me);
    if (l.who === me) {
      const near = [...skit.lines.slice(0, i)].reverse().find((x) => x.who !== me) ?? skit.lines.slice(i + 1).find((x) => x.who !== me);
      const at = l.to === "viewer" || !others ? null : near ? index(near.who) : (who + 1) % skit.cast.length;
      const pitched = isPitched(skit, l.beat);
      const said: Mind = { emotion: pitched && l.emotion === "calm" ? "happy" : l.emotion, gesture: gestureOf(l), speaking: true, viewer: l.to === "viewer", at, sinceMs: l.startMs, line: l };
      out.push(said);
      // Winning someone over: the raised finger holds them, and the arms open on the words that matter.
      if (pitched && l.gesture === "auto") out.push({ ...said, gesture: "wide", sinceMs: lerp(l.startMs, l.endMs, l.beat === "point" ? 0.4 : 0.15) });
      // The laugh is over by the last word and leaves a smile: going on would be silent.
      const ended = l.emotion === "laughing" && !laughs;
      if (ended) out.push({ ...out[out.length - 1], emotion: "happy", sinceMs: Math.max(out[out.length - 1].sinceMs, l.endMs - MOVE_MS) });
      // After a joke the one who said it waits for the laugh.
      out.push({ emotion: laughs ? "laughing" : l.beat === "joke" || ended ? "happy" : l.emotion, gesture: "still", speaking: false, viewer: false, at, sinceMs: l.endMs + 120, line: null });
      return;
    }
    const at = index(l.who);
    const last = out[out.length - 1];
    const listening: SkitEmotion = l.beat === "problem" || l.emotion === "sad" ? "worried" : isPitched(skit, l.beat) ? "happy" : isTold(l.beat) ? "thinking" : l.emotion === "happy" ? "happy" : "calm";
    if (!last || last.at !== at || last.emotion !== listening) out.push({ emotion: listening === "thinking" ? "calm" : listening, gesture: "still", speaking: false, viewer: false, at, sinceMs: l.startMs + 180, line: null });
    // The face already says what the mouth is about to: it starts before the other has finished. A laugh waits for its sound.
    const mine = next?.who === me ? next.emotion : null;
    const reaction = laughs ? "laughing" : (mine ?? (l.beat === "point" ? "happy" : null));
    if (reaction) out.push({ emotion: reaction, gesture: "still", speaking: false, viewer: false, at, sinceMs: Math.max(l.startMs + 300, laughs || l.beat === "joke" ? l.endMs - 150 : lerp(l.startMs, l.endMs, 0.72)), line: null });
  });
  return out.sort((a, b) => a.sinceMs - b.sinceMs);
}

const NOBODY: Mind = { emotion: "calm", gesture: "still", speaking: false, viewer: false, at: null, sinceMs: -1e9, line: null };
const minds = new WeakMap<ManifestSkit, Mind[][]>();

interface Bones {
  face: FacePose;
  turn: number;
  tilt: number;
  nod: number;
  lean: number;
  shoulders: number;
  near: Place;
  far: Place;
  beat: number;
  wave: number;
}

/** The pose of one state of mind, before anything moves. */
function poseOf(mind: Mind, skit: ManifestSkit, who: number): Bones {
  const { tilt = 0, chin = 0, shoulders = 0, ...face } = FACES[mind.emotion];
  const g = HANDS[mind.gesture];
  const split = skit.layout === "split";
  const side = mind.at === null ? 0 : split ? (who === 0 ? 1 : -1) : Math.sign(mind.at - who);
  const turn = split ? side * 0.35 : mind.viewer || mind.at === null ? 0 : side * 0.85;
  return {
    face: { ...PLAIN, ...face, lookX: (face.lookX ?? 0) * (side || 1) + turn * 0.55 },
    turn,
    tilt: tilt + (g.tilt ?? 0),
    nod: -chin * 0.5,
    lean: mind.speaking && !mind.viewer ? side * 0.035 : 0,
    shoulders: Math.max(shoulders * 0.6, g.shoulders ?? 0),
    near: g.near,
    // On the phone, that hand holds it to the ear.
    far: split ? [11.5 * bodyOf(skit.cast[who]).head + 2, 78, "fist"] : (g.far ?? DOWN),
    beat: g.beat,
    wave: g.wave ? 1 : 0,
  };
}

function mixPlace(a: Place, b: Place, p: number): Place {
  // The hand swings out on its way, so it goes around the body instead of through it.
  const swing = Math.sin(Math.PI * p) * Math.min(7, Math.abs(a[1] - b[1]) * 0.25);
  return [lerp(a[0], b[0], p) + swing, lerp(a[1], b[1], p), p < 0.5 ? a[2] : b[2]];
}

function mixBones(a: Bones, b: Bones, p: number): Bones {
  const face = Object.fromEntries((Object.keys(b.face) as (keyof FacePose)[]).map((k) => [k, lerp(a.face[k], b.face[k], p)])) as unknown as FacePose;
  const n = (k: "turn" | "tilt" | "nod" | "lean" | "shoulders" | "beat" | "wave") => lerp(a[k], b[k], p);
  return { face, turn: n("turn"), tilt: n("tilt"), nod: n("nod"), lean: n("lean"), shoulders: n("shoulders"), beat: n("beat"), wave: n("wave"), near: mixPlace(a.near, b.near, p), far: mixPlace(a.far, b.far, p) };
}

const MOVE_MS = 380;
/** Mouth shapes as an opening, a width and a roundness. */
const MOUTH: Record<string, [open: number, round: number]> = {
  rest: [0, 0], A: [0.95, 0.1], E: [0.55, 0], I: [0.3, 0], O: [0.7, 0.85], U: [0.35, 1], MBP: [0, 0.1], FV: [0.12, 0], L: [0.4, 0], TH: [0.35, 0], WQ: [0.3, 0.9], CH: [0.25, 0.5],
};

export function memberPose(skit: ManifestSkit, who: number, t: number): FigurePose {
  let all = minds.get(skit);
  if (!all) minds.set(skit, (all = skit.cast.map((_, i) => mindsOf(skit, i))));
  const mine = all[who];
  const member = skit.cast[who];
  const seed = hashSeed(member.id);
  const live = 0.35 + member.energy * 0.85;
  let i = mine.length - 1;
  while (i >= 0 && mine[i].sinceMs > t) i--;
  const now = mine[i] ?? NOBODY;
  // Blended over the last few states, so one that is cut short never jumps.
  let bones = poseOf(mine[i - 3] ?? NOBODY, skit, who);
  for (let k = Math.max(0, i - 2); k <= i; k++) bones = mixBones(bones, poseOf(mine[k], skit, who), ease("ease-in-out", clamp((t - mine[k].sinceMs) / MOVE_MS, 0, 1)));

  const { face } = bones;
  const line = now.line && t < now.line.endMs ? now.line : null;
  if (line) {
    const said = mouthAt(line.visemes, t);
    let open = 0;
    let round = 0;
    for (const m of said) {
      open += MOUTH[m.shape][0] * m.weight;
      round += MOUTH[m.shape][1] * m.weight;
    }
    face.open = open * (0.75 + 0.35 * member.energy);
    face.round = round;
    face.smile *= 0.8;
  } else if (now.line) face.open *= 0.3;
  const blink = blinkAt(seed, t);
  face.eyes *= 1 - blink;
  const gaze = gazeAt(seed, t);
  face.lookX = clamp(face.lookX + gaze.x * 0.3, -1, 1);
  face.lookY = clamp(face.lookY + gaze.y * 0.3, -1, 1);

  // The body lives: breath, small sways, a nod on the stress of the words, and the shake of a laugh.
  const breath = Math.sin((2 * Math.PI * t) / 3700 + (seed % 7));
  const laugh = clamp(face.squint, 0, 1) * (line ? 0.35 : 1);
  const shake = Math.sin((2 * Math.PI * t) / 165) * laugh;
  const beatAt = line ? Math.sin((2 * Math.PI * (t - line.startMs)) / 620) * smoothstep(0, 300, t - line.startMs) : 0;
  const listening = !line && now.at !== null ? Math.max(0, Math.sin((2 * Math.PI * t) / 900 + seed)) * smoothstep(0.62, 0.9, randomAt(seed, Math.floor(t / 1800))) : 0;
  const sway = drift(seed ^ 0xd4, t / 2300);
  const beat = beatAt * bones.beat * live;
  const waving = bones.wave * Math.sin((2 * Math.PI * t) / 420) * 3.4;

  const side: 1 | -1 = bones.turn < -0.05 || (Math.abs(bones.turn) <= 0.05 && who > 0 && who >= skit.cast.length / 2) ? -1 : 1;
  const body = bodyOf(member);
  const near = hand(bones.near, side, body, side * (waving + sway * 0.5), beat + breath * 0.3);
  const far = hand(bones.far, -side as 1 | -1, body, -side * sway * 0.4, beat * 0.8 + breath * 0.3);
  return {
    face,
    turn: clamp(bones.turn + sway * 0.06 * live, -1, 1),
    tilt: bones.tilt * side + drift(seed ^ 0xc3, t / 1700) * 0.035 * live + shake * 0.012,
    nod: bones.nod + beatAt * 0.07 * live + listening * 0.16,
    lean: bones.lean + sway * 0.012 * live - laugh * 0.03 * side,
    bob: breath * 0.35 + shake * 0.55 + Math.max(0, beatAt) * 0.3 * live,
    shoulders: bones.shoulders + breath * 0.08 + Math.abs(shake) * 0.3,
    near: side,
    left: side === 1 ? far : near,
    right: side === 1 ? near : far,
  };
}

// ------------------------------------------------------------------ the scene

/** The information line at a time, with how far its card is in. It stays through the pause after it. */
function cardAt(skit: ManifestSkit, t: number): SkitState["card"] {
  if (!skit.card || !skit.point.trim()) return null;
  for (let i = 0; i < skit.lines.length; i++) {
    const l = skit.lines[i];
    if (l.beat !== "point") continue;
    const end = skit.lines[i + 1]?.startMs ?? skit.endMs;
    if (t < l.startMs || t >= end) continue;
    return { text: skit.point.trim(), who: l.who, show: smoothstep(l.startMs, l.startMs + CARD_MS, t) * (i + 1 < skit.lines.length ? 1 - smoothstep(end - 260, end, t) : 1) };
  }
  return null;
}
export const CARD_MS = 420;

type View = { x: number; y: number; zoom: number };
const WIDE: View = { x: 50, y: 50, zoom: 1 };

/** The camera's shot at a time. Together scenes only; a split screen moves its divider instead. */
function cameraAt(skit: ManifestSkit, t: number, aspect: number, card: SkitState["card"]): View {
  if (skit.layout === "split") return WIDE;
  const plan = stagePlaces(skit.cast.map(bodyOf), aspect);
  const at = (who: string) => plan[skit.cast.findIndex((m) => m.id === who)];
  const shot = (who: string, zoom: number, pull = 1): View => {
    const p = at(who);
    return clampCamera({ x: lerp(50, p.x, pull), y: p.headY + 17 / zoom, zoom });
  };
  let i = -1;
  while (i + 1 < skit.lines.length && skit.lines[i + 1].startMs <= t) i++;
  const line = skit.lines[i];
  // The camera comes closer while someone wins the viewer over.
  const closer = line && isPitched(skit, line.beat) ? ease("ease-in-out", clamp((t - line.startMs) / Math.max(1, line.endMs - line.startMs), 0, 1)) : 0;
  const cardView = (): View => {
    const p = at(card!.who);
    const zoom = (aspect < 1.2 ? 1.25 : 1.24) + closer * 0.08;
    // The speaker on their own side, the card on the other.
    const want = aspect < 1.2 ? 50 : p.x <= 50 ? 27 : 73;
    return clampCamera({ x: p.x - (want - 50) / zoom, y: aspect < 1.2 ? 50 : p.headY + 14, zoom });
  };
  if (skit.camera === "cuts") {
    if (!line) return WIDE;
    if (card) return cardView();
    const slow = clamp((t - line.startMs) / 6000, 0, 1) * 0.05;
    // The laugh: after the joke, the face of whoever hears it.
    const next = skit.lines[i + 1];
    if (line.beat === "joke") {
      if (t >= line.endMs + 80 && next && next.who !== line.who) return shot(next.who, 1.75 + slow);
      // It goes in on the last words, where the joke is.
      const p = ease("ease-out", clamp((t - lerp(line.startMs, line.endMs, 0.55)) / 260, 0, 1));
      return mixCamera(shot(line.who, 1.35 + slow), shot(line.who, 1.85 + slow), p);
    }
    // Somebody laughs before they answer: the cut to them comes with the laugh.
    if (next && next.who !== line.who && t >= line.endMs + 80 && laughersAfter(skit, i).includes(next.who)) return shot(next.who, next.beat === "joke" ? 1.35 : 1.6);
    if (line.beat === "recap" && isPitched(skit, line.beat)) return mixCamera(WIDE, shot(line.who, 1.42, 0.9), closer);
    if (i === 0 || i === skit.lines.length - 1 || (i % 3 === 0 && line.beat !== "reaction")) return { ...WIDE, ...clampCamera({ x: 50, y: 50, zoom: 1 + slow }) };
    return shot(line.who, (line.beat === "reaction" || line.beat === "problem" ? 1.6 : 1.4) + slow, 0.92);
  }
  const target = (n: number): View => {
    const l = skit.lines[n];
    if (skit.camera === "wide" || !l) return WIDE;
    return shot(l.who, l.beat === "joke" ? 1.4 : 1.22, 0.75);
  };
  let view = mixCamera(target(i - 1), target(i), line ? ease("ease-in-out", clamp((t - line.startMs) / 700, 0, 1)) : 1);
  if (card) view = mixCamera(view, cardView(), card.show);
  return view;
}

/** From this zoom on, a cut shows one person. */
const SINGLE = 1.3;

/** Who the camera is on. */
function nearest(skit: ManifestSkit, x: number, aspect: number): string {
  const places = stagePlaces(skit.cast.map(bodyOf), aspect);
  return skit.cast.reduce((best, m, i) => (Math.abs(places[i].x - x) < Math.abs(places[skit.cast.indexOf(best)].x - x) ? m : best)).id;
}

export function skitStateAt(skit: ManifestSkit, t: number, aspect: number): SkitState {
  const card = cardAt(skit, t);
  const line = skit.lines.find((l) => t >= l.startMs && t < l.endMs);
  const camera = cameraAt(skit, t, aspect, card);
  // A shot of one person has nobody's elbow at its edge. Moving shots fade the others out for the card.
  const cuts = skit.camera === "cuts" && skit.layout !== "split";
  const alone = cuts && camera.zoom >= SINGLE ? 1 : card ? (cuts ? 1 : card.show) : 0;
  const shown = card?.who ?? nearest(skit, camera.x, aspect);
  return {
    members: skit.cast.map((m, i) => ({ id: m.id, pose: memberPose(skit, i, t), opacity: m.id === shown ? 1 : 1 - alone })),
    speaker: line?.who ?? null,
    card,
    camera: { ...camera, rotate: 0 } as CameraState,
  };
}
