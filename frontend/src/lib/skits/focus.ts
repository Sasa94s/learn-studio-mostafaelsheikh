/**
 * A zoom to a person, and "Look at the zoomed character": the people the author picks turn their
 * heads to whoever the camera goes to, while the frame still has them. They turn first, because a
 * viewer follows the eyes of the people on the screen before they follow the camera.
 */
import type { AvatarState } from "@/types/cinema";
import type { ManifestSkit, TimedSkitLine } from "@/types/skit";
import type { CameraSpan } from "@/lib/motion/camera";
import { clamp, lerp, smoothstep } from "@/lib/cinema/interpolate";
import type { CameraFocus } from "@/types/motion";
import type { Scene } from "@/types/timeline";
import { closeUpOn, type Attention } from "./acting";
import { lineSpans } from "./scene";
import { isPitched } from "./skit";

/** The heads turn in this long; the camera sets off when they are nearly there. */
const TURN_MS = 420;
const LOOK_MS = 340;

/** A split screen has no camera of its own to move. */
const focusOf = (skit: ManifestSkit, span: CameraSpan) => (skit.layout === "split" || !skit.cast.some((m) => m.id === span.payload.focus?.on) ? undefined : span.payload.focus);

/** What a new focus clip starts with: whoever speaks at that time, or next, for as long as they do. Nobody turns to look until the author says so. */
export function focusFor(scene: Scene, timeMs: number): { focus: CameraFocus; durationMs: number } | null {
  const skit = scene.skit;
  if (!skit?.cast.length) return null;
  const span = lineSpans(scene).find((s) => s.endMs > timeMs);
  const on = skit.lines.find((l) => l.id === span?.id)?.who ?? skit.cast[0].id;
  return { focus: { on, lookers: [] }, durationMs: clamp((span?.endMs ?? 0) - timeMs + 500, 2600, 9000) };
}

/** The focus clip playing at a time, with how far the heads have turned. */
export function focusAt(skit: ManifestSkit, spans: CameraSpan[], t: number): Attention | null {
  const span = spans.find((s) => t >= s.startMs && t < s.startMs + s.durationMs && focusOf(skit, s));
  if (!span) return null;
  const end = span.startMs + span.durationMs;
  const turn = Math.min(TURN_MS, span.durationMs / 3);
  return { ...focusOf(skit, span)!, share: smoothstep(span.startMs, span.startMs + turn, t) * (1 - smoothstep(end - turn, end, t)) };
}

/** Who the scene's own camera moves to on a line, if it does. A cut is not a zoom: the others are not in it. */
function zoomedOn(skit: ManifestSkit, line: TimedSkitLine | undefined): string | null {
  if (!line || skit.camera === "wide") return null;
  return skit.camera === "follow" || (line.beat === "recap" && isPitched(skit, line.beat)) ? line.who : null;
}

/** The look at a zoom of the scene's own camera. */
export function lookAtZoom(skit: ManifestSkit, t: number): Attention | null {
  const lookers = skit.lookAtZoom ?? [];
  if (!lookers.length || skit.layout === "split") return null;
  let i = -1;
  while (i + 1 < skit.lines.length && skit.lines[i + 1].startMs <= t) i++;
  const now = zoomedOn(skit, skit.lines[i]);
  const before = zoomedOn(skit, skit.lines[i - 1]);
  if (now === before) return now ? { on: now, lookers, share: 1 } : null;
  const since = t - skit.lines[i].startMs;
  // From one person to the next, by way of where they were looking themselves.
  const back = before ? TURN_MS / 2 : 0;
  if (before && since < back) return { on: before, lookers, share: 1 - smoothstep(0, back, since) };
  return now ? { on: now, lookers, share: smoothstep(back, back + TURN_MS, since) } : null;
}

/** A focus clip as a plain zoom: to where its person stands, a moment after the heads turn. */
export function focusSpan(skit: ManifestSkit, span: CameraSpan, aspect: number): CameraSpan {
  const focus = focusOf(skit, span);
  const view = focus && closeUpOn(skit, focus.on, aspect);
  if (!view) return span;
  const wait = focus.lookers.length ? Math.min(LOOK_MS, span.durationMs / 4) : 0;
  return { startMs: span.startMs + wait, durationMs: span.durationMs - wait, payload: { ...span.payload, ...view } };
}

/** How far the head turns, and how far the eyes look on once it is there. The far eye stays inside the face. */
const YAW = 0.5;
const EYES = { first: 0.62, there: 0.38 };

/**
 * The presenter turning their head and eyes to a side of the frame: 1 is right, which is their left.
 * As in the cartoons studied (docs/Cartoon-Studies.md#how-a-face-turns) the eyes go first, the lids
 * close as the head swings past the middle, and the head dips on the way instead of sliding.
 */
export function turnHead(state: AvatarState, side: number, share: number, eyeSide = side, eyeShare = 1 - (1 - share) ** 2.4): AvatarState {
  const middle = 4 * share * (1 - share);
  const shut = smoothstep(0.55, 0.95, middle);
  const eyes = lerp(EYES.first, EYES.there, share);
  const turned = (from: Record<string, number>) => {
    const out = { ...from };
    out["head.yaw"] = lerp(out["head.yaw"] ?? 0, side * YAW, share);
    out["head.pitch"] = lerp(out["head.pitch"] ?? 0, 0, share * 0.6) + middle * 0.09;
    out["head.roll"] = lerp(out["head.roll"] ?? 0, side * 0.05, share);
    out["body.twist"] = lerp(out["body.twist"] ?? 0, side * 0.12, share);
    for (const name of ["eyeLookOutLeft", "eyeLookInRight", "eyeLookInLeft", "eyeLookOutRight"]) {
      const theirLeft = name === "eyeLookOutLeft" || name === "eyeLookInRight";
      out[`face.${name}`] = clamp(lerp(out[`face.${name}`] ?? 0, theirLeft === eyeSide > 0 ? eyes : 0, eyeShare), 0, 1);
    }
    for (const eye of ["Left", "Right"]) {
      out[`face.eyeBlink${eye}`] = Math.max(out[`face.eyeBlink${eye}`] ?? 0, shut);
      if (out[`face.eyeWide${eye}`]) out[`face.eyeWide${eye}`] *= 1 - shut;
    }
    return out;
  };
  return { ...state, channels: turned(state.channels), ...(state.flat ? { flat: turned(state.flat) } : {}), ...(state.soft ? { soft: turned(state.soft) } : {}) };
}
