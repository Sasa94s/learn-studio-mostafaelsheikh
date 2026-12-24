/**
 * The motion of one stage-layer clip: cleaning stored values, sampling a frame at any time and
 * the edits the Motion panel offers. Every edit returns a new ClipMotion (or undefined when
 * nothing is left); nothing here touches the DOM.
 */
import type { ClipMotion, Keyframe, LayerBehavior, LayerFrame, MotionPath, MotionProperty } from "@/types/motion";
import { applyBehavior, BEHAVIOR_DURING, BEHAVIOR_IN, BEHAVIOR_OUT } from "./behaviors";
import { cleanBezier, isEasing } from "./easing";
import { cleanSpring } from "./spring";
import { removeKeyAt, sampleTrack, sortKeys, splitTrack, upsertKey } from "./keyframes";
import { samplePath } from "./motionPath";

export const MOTION_PROPERTIES: {
  id: MotionProperty;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  rest: number;
}[] = [
  { id: "x", label: "Move X", unit: "%", min: -100, max: 100, step: 0.5, rest: 0 },
  { id: "y", label: "Move Y", unit: "%", min: -100, max: 100, step: 0.5, rest: 0 },
  { id: "scale", label: "Scale", unit: "×", min: 0.1, max: 4, step: 0.05, rest: 1 },
  { id: "rotate", label: "Rotate", unit: "°", min: -720, max: 720, step: 1, rest: 0 },
  { id: "opacity", label: "Opacity", unit: "", min: 0, max: 1, step: 0.05, rest: 1 },
];

export const MOTION_LIMITS = { keysPerTrack: 200, pathPoints: 32, clipMs: 4 * 3600_000 } as const;

export const REST_FRAME: LayerFrame = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 };

const PROP = Object.fromEntries(MOTION_PROPERTIES.map((p) => [p.id, p])) as Record<MotionProperty, (typeof MOTION_PROPERTIES)[number]>;

function num(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.min(max, Math.max(min, n));
}

const round = (n: number, digits = 4) => Number(n.toFixed(digits));
const ms = (v: unknown, max: number = MOTION_LIMITS.clipMs, fallback = 0) => Math.round(num(v, 0, max, fallback));

function cleanKeys(keys: unknown, prop: MotionProperty): Keyframe[] {
  if (!Array.isArray(keys)) return [];
  const p = PROP[prop];
  const out: Keyframe[] = [];
  for (const k of keys.slice(0, MOTION_LIMITS.keysPerTrack)) {
    if (!k || typeof k !== "object") continue;
    const v = k as Keyframe;
    const key: Keyframe = { tMs: ms(v.tMs), value: round(num(v.value, p.min, p.max, p.rest)) };
    if (isEasing(v.easing)) key.easing = v.easing;
    const bezier = key.easing === "bezier" ? cleanBezier(v.bezier) : undefined;
    if (bezier) key.bezier = bezier;
    const spring = key.easing === "spring" ? cleanSpring(v.spring) : undefined;
    if (spring) key.spring = spring;
    out.push(key);
  }
  return sortKeys(out).filter((k, i, all) => i === 0 || k.tMs !== all[i - 1].tMs);
}

export function cleanBehavior(b: unknown): LayerBehavior | undefined {
  if (!b || typeof b !== "object") return undefined;
  const v = b as LayerBehavior;
  const pick = <T extends string>(list: { id: T }[], x: unknown): T => (list.some((o) => o.id === x) ? (x as T) : list[0].id);
  const out: LayerBehavior = {
    in: pick(BEHAVIOR_IN, v.in),
    during: pick(BEHAVIOR_DURING, v.during),
    out: pick(BEHAVIOR_OUT, v.out),
    inMs: ms(v.inMs, 10_000, 600),
    outMs: ms(v.outMs, 10_000, 600),
  };
  return out.in === "none" && out.during === "none" && out.out === "none" ? undefined : out;
}

export function cleanPath(p: unknown): MotionPath | undefined {
  if (!p || typeof p !== "object") return undefined;
  const v = p as MotionPath;
  if (!Array.isArray(v.points)) return undefined;
  const points = v.points
    .slice(0, MOTION_LIMITS.pathPoints)
    .filter((pt) => pt && typeof pt === "object")
    .map((pt) => ({ x: round(num(pt.x, -150, 150, 0), 2), y: round(num(pt.y, -150, 150, 0), 2) }));
  if (points.length < 2) return undefined;
  const startMs = ms(v.startMs);
  const endMs = Math.max(startMs, ms(v.endMs, MOTION_LIMITS.clipMs, startMs + 2000));
  const out: MotionPath = { points, startMs, endMs, easing: isEasing(v.easing) ? v.easing : "ease-in-out", orient: v.orient === true };
  if (typeof v.templateId === "string" && /^[a-z0-9-]{1,40}$/.test(v.templateId)) out.templateId = v.templateId;
  return out;
}

/** A stored clip motion with every value in range, or undefined when it moves nothing. */
export function cleanClipMotion(raw: unknown): ClipMotion | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as ClipMotion;
  const tracks: ClipMotion["tracks"] = {};
  for (const p of MOTION_PROPERTIES) {
    const keys = cleanKeys(r.tracks?.[p.id], p.id);
    if (keys.length) tracks[p.id] = keys;
  }
  return pack({ tracks, behavior: cleanBehavior(r.behavior), path: cleanPath(r.path) });
}

/** Drops empty parts; undefined when nothing is left. */
function pack(m: ClipMotion): ClipMotion | undefined {
  const out: ClipMotion = { tracks: m.tracks };
  if (m.behavior) out.behavior = m.behavior;
  if (m.path) out.path = m.path;
  return Object.keys(out.tracks).length || out.behavior || out.path ? out : undefined;
}

/** The layer at tMs of a clip durationMs long: keyframes, then its path, then its behavior. */
export function sampleLayer(m: ClipMotion | undefined, tMs: number, durationMs: number, aspect = 16 / 9): LayerFrame {
  if (!m) return { ...REST_FRAME };
  const f: LayerFrame = {
    x: sampleTrack(m.tracks.x, tMs, 0),
    y: sampleTrack(m.tracks.y, tMs, 0),
    scale: sampleTrack(m.tracks.scale, tMs, 1),
    rotate: sampleTrack(m.tracks.rotate, tMs, 0),
    opacity: sampleTrack(m.tracks.opacity, tMs, 1),
  };
  if (m.path) {
    const p = samplePath(m.path, tMs, aspect);
    f.x += p.x;
    f.y += p.y;
    f.rotate += p.rotate;
  }
  const out = applyBehavior(f, m.behavior, tMs, durationMs);
  out.opacity = Math.min(1, Math.max(0, out.opacity));
  out.scale = Math.max(0, out.scale);
  return out;
}

/**
 * CSS for a layer's frame. Moves are in stage percent, written in container units (the stage
 * is an inline-size container), and use the separate translate, scale and rotate properties so
 * they compose with the layer's own placement transform and animation style.
 */
export function layerFrameStyle(f: LayerFrame | undefined, aspect = 16 / 9): Record<string, string | number> | undefined {
  if (!f) return undefined;
  const style: Record<string, string | number> = {};
  if (f.x || f.y) style.translate = `${f.x.toFixed(3)}cqw ${(f.y / aspect).toFixed(3)}cqw`;
  if (f.scale !== 1) style.scale = Number(f.scale.toFixed(4));
  if (f.rotate) style.rotate = `${f.rotate.toFixed(2)}deg`;
  if (f.opacity !== 1) style.opacity = Number(f.opacity.toFixed(3));
  return Object.keys(style).length ? style : undefined;
}

// ---------- Edits ----------

const base = (m: ClipMotion | undefined): ClipMotion => m ?? { tracks: {} };

export function setKeyframe(m: ClipMotion | undefined, prop: MotionProperty, key: Keyframe): ClipMotion | undefined {
  const p = PROP[prop];
  const clean: Keyframe = { ...key, tMs: ms(key.tMs), value: round(num(key.value, p.min, p.max, p.rest)) };
  const b = base(m);
  return pack({ ...b, tracks: { ...b.tracks, [prop]: upsertKey(b.tracks[prop], clean) } });
}

/** The keyframe values of the layer at tMs (paths and behaviors left out). */
export function keyedValues(m: ClipMotion | undefined, tMs: number): Record<MotionProperty, number> {
  const out = {} as Record<MotionProperty, number>;
  for (const p of MOTION_PROPERTIES) out[p.id] = sampleTrack(m?.tracks[p.id], tMs, p.rest);
  return out;
}

/** Keys every property at tMs with its current value, like "Add keyframe" in an editor. */
export function captureKeyframes(m: ClipMotion | undefined, tMs: number): ClipMotion | undefined {
  const values = keyedValues(m, tMs);
  let out = m;
  for (const p of MOTION_PROPERTIES) out = setKeyframe(out, p.id, { tMs, value: values[p.id] });
  return out;
}

export function removeKeyframesAt(m: ClipMotion | undefined, tMs: number): ClipMotion | undefined {
  const b = base(m);
  const tracks: ClipMotion["tracks"] = {};
  for (const p of MOTION_PROPERTIES) {
    const keys = removeKeyAt(b.tracks[p.id], tMs);
    if (keys.length) tracks[p.id] = keys;
  }
  return pack({ ...b, tracks });
}

/** Sets the easing of every key at tMs, with the numbers of a custom curve or a spring. */
export function setKeyEasing(m: ClipMotion | undefined, tMs: number, easing: Keyframe["easing"], shape: Pick<Keyframe, "bezier" | "spring"> = {}): ClipMotion | undefined {
  const bezier = easing === "bezier" ? cleanBezier(shape.bezier) : undefined;
  const spring = easing === "spring" ? cleanSpring(shape.spring) : undefined;
  const b = base(m);
  const tracks: ClipMotion["tracks"] = {};
  for (const p of MOTION_PROPERTIES) {
    const keys = b.tracks[p.id];
    if (keys) tracks[p.id] = keys.map((k) => (Math.abs(k.tMs - tMs) < 16 ? { tMs: k.tMs, value: k.value, easing, ...(bezier && { bezier }), ...(spring && { spring }) } : k));
  }
  return pack({ ...b, tracks });
}

/** Every time the clip has a key, for the markers on the time bar. */
export function keyTimes(m: ClipMotion | undefined): number[] {
  if (!m) return [];
  const all = MOTION_PROPERTIES.flatMap((p) => (m.tracks[p.id] ?? []).map((k) => k.tMs));
  return [...new Set(all)].sort((a, b) => a - b);
}

export function setBehavior(m: ClipMotion | undefined, behavior: LayerBehavior | undefined): ClipMotion | undefined {
  return pack({ ...base(m), behavior: cleanBehavior(behavior) });
}

export function setPath(m: ClipMotion | undefined, path: MotionPath | undefined): ClipMotion | undefined {
  return pack({ ...base(m), path: cleanPath(path) });
}

/**
 * Splits a clip's motion at tMs (from the clip's start) for a timeline split, so both halves
 * look the same as the clip did. A path or behavior goes with the half it starts in; behaviors
 * keep their in phase on the left half and their out phase on the right.
 */
export function splitClipMotion(m: ClipMotion | undefined, tMs: number): [ClipMotion | undefined, ClipMotion | undefined] {
  if (!m) return [undefined, undefined];
  const left: ClipMotion = { tracks: {} };
  const right: ClipMotion = { tracks: {} };
  for (const p of MOTION_PROPERTIES) {
    const [l, r] = splitTrack(m.tracks[p.id], tMs, p.rest);
    if (l.length) left.tracks[p.id] = l;
    if (r.length) right.tracks[p.id] = r;
  }
  if (m.path) {
    if (m.path.startMs < tMs) left.path = m.path;
    else right.path = { ...m.path, startMs: m.path.startMs - tMs, endMs: m.path.endMs - tMs };
  }
  if (m.behavior) {
    const b = m.behavior;
    const l = cleanBehavior({ ...b, out: "none" });
    const r = cleanBehavior({ ...b, in: "none" });
    if (l) left.behavior = l;
    if (r) right.behavior = r;
  }
  return [pack(left), pack(right)];
}

/** Clip motion after its start edge is trimmed by deltaMs (positive trims away the front). */
export function shiftClipMotion(m: ClipMotion | undefined, deltaMs: number): ClipMotion | undefined {
  if (!m || deltaMs === 0) return m;
  const out: ClipMotion = { tracks: {} };
  for (const p of MOTION_PROPERTIES) {
    const keys = m.tracks[p.id];
    if (!keys) continue;
    const moved = keys.map((k) => ({ ...k, tMs: k.tMs - deltaMs })).filter((k) => k.tMs >= 0);
    if (deltaMs > 0 && keys.some((k) => k.tMs - deltaMs < 0)) {
      const start = sampleTrack(keys, deltaMs, p.rest);
      const easing = [...keys].reverse().find((k) => k.tMs <= deltaMs)?.easing;
      if (!moved.length || moved[0].tMs > 0) moved.unshift(easing ? { tMs: 0, value: start, easing } : { tMs: 0, value: start });
    }
    if (moved.length) out.tracks[p.id] = sortKeys(moved);
  }
  if (m.path) {
    const startMs = m.path.startMs - deltaMs;
    const endMs = m.path.endMs - deltaMs;
    if (endMs > 0) out.path = { ...m.path, startMs: Math.max(0, startMs), endMs };
  }
  if (m.behavior) out.behavior = m.behavior;
  return pack(out);
}
