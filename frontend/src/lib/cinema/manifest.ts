/** Reading and writing a project manifest as JSON: every value is checked, and older versions are brought up to date. */
import { isPhraseParams } from "./labels/looks";
import { MANIFEST_VERSION, type ProjectManifest } from "@/types/cinema";
import { sanitizeAnnotationPayload } from "@/lib/annotations/annotations";
import { sanitizeMediaRef } from "@/lib/timeline";
import { vfxDef } from "./effects";
import { TALK_STYLES } from "./talkStyles";

/** Checks a value and adds what is wrong to `out`, each with where it is. */
type Check = (v: unknown, path: string, out: string[]) => void;

const say = (ok: boolean, what: string): Check => (_, path, out) => void (ok || out.push(`${path}: ${what}`));
const is =
  (test: (v: unknown) => boolean, what: string): Check =>
  (v, path, out) =>
    say(test(v), what)(v, path, out);
const num = (min = -Infinity, max = Infinity) => is((v) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max, min > -Infinity || max < Infinity ? `must be a number from ${min} to ${max}` : "must be a number");
const whole = is((v) => Number.isInteger(v) && (v as number) >= 0, "must be whole milliseconds, 0 or more");
const text = is((v) => typeof v === "string", "must be text");
const id = is((v) => typeof v === "string" && v.length > 0, "must be a name that is not empty");
const flag = is((v) => typeof v === "boolean", "must be true or false");
const oneOf = (...list: unknown[]) => is((v) => list.includes(v), `must be one of ${list.join(", ")}`);
const media = is((v) => sanitizeMediaRef(v) !== null, "is not a file reference");
const opt = (c: Check): Check => (v, path, out) => void (v === undefined || c(v, path, out));
const list = (c: Check): Check => (v, path, out) => (Array.isArray(v) ? v.forEach((x, i) => c(x, `${path}[${i}]`, out)) : void out.push(`${path}: must be a list`));
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const shape = (fields: Record<string, Check>, also?: Check): Check => (v, path, out) => {
  if (!isObject(v)) return void out.push(`${path}: must be an object`);
  for (const [k, c] of Object.entries(fields)) c(v[k], path ? `${path}.${k}` : k, out);
  also?.(v, path, out);
};
const object: Check = shape({});

const spring = shape({ stiffness: num(1), damping: num(0), mass: num(0.01) });
const bezier = is((v) => Array.isArray(v) && v.length === 4 && v.every((x) => Number.isFinite(x)) && v[0] >= 0 && v[0] <= 1 && v[2] >= 0 && v[2] <= 1, "must be four numbers, with x1 and x2 from 0 to 1");
const interpolation = oneOf("linear", "step", "bezier", "spring");
const keyframes = shape(
  { propertyPath: id, interpolation, points: list(shape({ timeMs: num(), value: num(), interpolation: opt(interpolation), bezier: opt(bezier), spring: opt(spring) })) },
  (v, path, out) => {
    const pts = (v as { points: unknown }).points;
    if (Array.isArray(pts) && pts.some((p, i) => i > 0 && !(p?.timeMs > pts[i - 1]?.timeMs))) out.push(`${path}.points: must go forward in time`);
  }
);
const effect = shape({
  id,
  type: is((v) => typeof v === "string" && !!vfxDef(v), "is not an effect this studio knows"),
  enabled: flag,
  startMs: whole,
  endMs: whole,
  seed: whole,
  params: is((v) => isObject(v) && Object.values(v).every((x) => typeof x === "string" || typeof x === "boolean" || Number.isFinite(x)), "must hold only numbers, text and true or false"),
  react: opt(shape({ band: oneOf("rms", "low", "mid", "high"), amount: num(0, 1) })),
  lut: opt(media),
});
const timed = (fields: Record<string, Check>) =>
  shape({ startMs: whole, endMs: whole, ...fields }, (v, path, out) => {
    const s = v as { startMs: number; endMs: number };
    if (s.endMs < s.startMs) out.push(`${path}: ends before it starts`);
  });
const segment = timed({
  id,
  text,
  speakerId: opt(text),
  words: list(timed({ text, confidence: opt(num(0, 1)) })),
  stylePresetId: id,
  positionOverride: opt(shape({ x: num(0, 100), y: num(0, 100) })),
});
const frame = oneOf("none", "circle", "rounded");
const avatar = shape({
  avatarId: id,
  audioClipId: is((v) => v === null || typeof v === "string", "must be a clip or null"),
  audioClipIds: list(id),
  lipSyncMode: oneOf("viseme", "amplitude"),
  visemes: list(shape({ timeMs: num(), shape: oneOf("rest", "A", "E", "I", "O", "U", "MBP", "FV", "L", "TH", "WQ", "CH", "S", "K", "H"), weight: num(0, 1) })),
  talkStyle: opt(oneOf(...TALK_STYLES)),
  sharedMoves: opt(flag),
  poses: opt(list(shape({ timeMs: num(), rest: flag }))),
  expressions: list(timed({ mood: oneOf("neutral", "happy", "focused", "surprised", "emphatic"), intensity: num(0, 1) })),
  blinkSeed: whole,
  idleMotionIntensity: num(0, 1),
  frame,
  groundShadow: flag,
  motion: opt(object),
});
const overlay: Check = (v, path, out) => {
  const kind = isObject(v) ? v.kind : undefined;
  if (kind === "stage-layer") shape({ layerId: id, effects: list(object) })(v, path, out);
  else if (kind === "annotation") shape({ annotation: is((a) => sanitizeAnnotationPayload(a) !== null, "is not an annotation") })(v, path, out);
  else if (kind === "title") shape({ title: shape({ templateId: id, heading: text, direction: oneOf("rtl", "ltr") }), enterMs: whole })(v, path, out);
  else if (kind === "phrase") shape({ inMs: whole, phrase: is(isPhraseParams, "is not a key phrase") })(v, path, out);
  else out.push(`${path}.kind: must be one of stage-layer, annotation, title, phrase`);
};
const BY_TYPE: Record<string, Record<string, Check>> = {
  video: { assetId: id, speed: num(0), video: shape({ mediaType: oneOf("video", "image"), rect: shape({ x: num(), y: num(), w: num(0), h: num(0) }), fit: oneOf("contain", "cover"), radiusPercent: num(0) }) },
  audio: { assetId: id, speed: num(0), volume: num(0), role: text },
  avatar: { speed: num(0), avatar: opt(avatar), performance: opt(shape({ script: media })) },
  subtitle: { segments: list(segment) },
  overlay: { overlay },
  vfx: { camera: opt(shape({ x: num(), y: num(), zoom: num(1), inMs: whole, outMs: whole, easing: id, focus: opt(shape({ on: id, lookers: list(id) })) })) },
};
const clip = shape(
  {
    id,
    trackId: id,
    sceneId: id,
    assetId: opt(id),
    startMs: whole,
    durationMs: whole,
    inPointMs: whole,
    outPointMs: whole,
    opacity: num(0, 1),
    transform: shape({ x: num(), y: num(), scaleX: num(), scaleY: num(), rotation: num(), anchorX: num(0, 1), anchorY: num(0, 1) }),
    blendMode: oneOf("normal", "multiply", "screen", "overlay"),
    keyframes: list(keyframes),
    effects: list(effect),
  },
  (v, path, out) => {
    const extra = BY_TYPE[String((v as { type: unknown }).type)];
    if (extra) shape(extra)(v, path, out);
    else out.push(`${path}.type: is not a clip type`);
  }
);
const skit = shape({
  endMs: whole,
  layout: oneOf("together", "split"),
  camera: oneOf("wide", "follow", "cuts"),
  lookAtZoom: opt(list(id)),
  listen: opt(shape({ who: list(id), camera: num(0, 1), nods: num(0, 1) })),
  cast: list(shape({ id, name: text, look: opt(object), energy: num(0, 1) })),
  lines: list(timed({ id, who: id, text, emotion: id, gesture: id, visemes: list(object) })),
});
const story = shape({
  endMs: whole,
  maxStillMs: whole,
  change: oneOf("cut", "fade"),
  shots: list(timed({ id, text, beat: id, place: id, untilMs: whole, figures: list(shape({ look: id, pose: id, feeling: id, side: id })), props: list(shape({ prop: id, motion: id, word: whole, side: id })), wordMs: list(whole) })),
});
const walk = shape({
  startMs: whole,
  endMs: whole,
  pages: list(shape({ id, blurs: list(object) })),
  steps: list(timed({ id, action: id, words: list(object), before: object, after: object })),
  parts: list(text),
});
const levels = list(num(0, 1));
const manifest = shape(
  {
    schemaVersion: oneOf(MANIFEST_VERSION),
    id,
    fps: num(1, 240),
    width: num(16, 16384),
    height: num(16, 16384),
    durationMs: whole,
    backgroundColor: is((v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v), "must be a #rrggbb color"),
    scenes: list(
      shape({ id, title: text, startMs: whole, durationMs: whole, transition: opt(shape({ type: id, durationMs: whole, scope: oneOf("scene", "layers"), layerIds: list(id), seed: whole })), skit: opt(skit), story: opt(story), walk: opt(walk) })
    ),
    tracks: list(
      shape({
        id,
        type: oneOf("video", "audio", "avatar", "subtitle", "vfx", "overlay"),
        sceneId: id,
        label: text,
        muted: flag,
        locked: flag,
        hidden: flag,
        order: num(0),
        clips: list(clip),
        subtitleStyle: opt(shape({ presetId: id, motion: oneOf("none", "fill", "pop", "type", "box") })),
        direction: opt(oneOf("rtl", "ltr")),
      })
    ),
    assets: list(shape({ id, kind: oneOf("video", "image", "audio", "script", "lut"), media, analysis: opt(shape({ hopMs: num(1), rms: levels, low: levels, mid: levels, high: levels })) })),
  },
  (v, _path, out) => {
    // What points at something must find it.
    const m = v as unknown as ProjectManifest;
    if (![m.scenes, m.tracks, m.assets].every(Array.isArray)) return;
    const scenes = new Set(m.scenes.map((s) => s?.id));
    const assets = new Set(m.assets.map((a) => a?.id));
    m.tracks.forEach((t, i) => {
      if (!scenes.has(t?.sceneId)) out.push(`tracks[${i}].sceneId: there is no such scene`);
      if (!Array.isArray(t?.clips)) return;
      t.clips.forEach((c, k) => {
        if (c?.trackId !== t.id) out.push(`tracks[${i}].clips[${k}].trackId: is not this track`);
        if (c?.assetId !== undefined && !assets.has(c.assetId)) out.push(`tracks[${i}].clips[${k}].assetId: there is no such asset`);
      });
    });
  }
);

/** Everything wrong with a value as a manifest, each with where it is; empty when it is fine. */
export function manifestProblems(raw: unknown): string[] {
  const out: string[] = [];
  manifest(raw, "", out);
  return out;
}

export type Migration = (old: Record<string, unknown>) => Record<string, unknown>;

/** How to bring version n up to n + 1. Version 1 is the first, so there is nothing here yet. */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {};

/** Brings an older manifest up to `target`, one version at a time. */
export function migrateManifest(raw: unknown, migrations = MIGRATIONS, target = MANIFEST_VERSION): Record<string, unknown> {
  if (!isObject(raw) || !Number.isInteger(raw.schemaVersion)) throw new Error("This is not a project manifest: it has no version.");
  let at = raw;
  for (let v = raw.schemaVersion as number; v !== target; v++) {
    if (v > target) throw new Error("This manifest was made by a newer version of the studio.");
    const step = migrations[v];
    if (!step) throw new Error(`Manifest version ${v} is too old to open.`);
    at = { ...step(at), schemaVersion: v + 1 };
  }
  return at;
}

export function parseManifest(json: string): ProjectManifest {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error("This manifest is not readable JSON.");
  }
  const m = migrateManifest(raw);
  const problems = manifestProblems(m);
  if (problems.length) throw new Error(`This manifest is not valid. ${problems.slice(0, 5).join("; ")}`);
  return m as unknown as ProjectManifest;
}

export const serializeManifest = (m: ProjectManifest): string => JSON.stringify(m);
