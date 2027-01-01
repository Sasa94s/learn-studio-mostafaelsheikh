/**
 * What a project looks like at one moment. `evaluateProjectAtTime` is the only way the preview
 * and the export learn what to draw, and it is a pure function of the manifest and the time:
 * no clock, no Math.random, nothing kept from the frame before. Seeking 0, 5000, 1200, 5000
 * gives the same answer for 5000 both times.
 */
import type { StageLayerId } from "@/types/blueprint";
import type {
  AudioBand,
  CameraState,
  EffectNode,
  EffectState,
  ManifestClip,
  ManifestClipOf,
  ManifestScene,
  ProjectManifest,
  RenderGraph,
  SceneState,
} from "@/types/cinema";
import { focusAt, focusSpan, lookAtZoom, turnHead } from "@/lib/skits/focus";
import { lookSide, skitStateAt } from "@/lib/skits/acting";
import { listenAt, presenterListens } from "@/lib/skits/listen";
import { storyStateAt } from "@/lib/story/play";
import { walkStateAt } from "@/lib/walk/play";
import type { CameraView } from "@/types/motion";
import { clampCamera, mixCamera, sampleCamera, type CameraSpan } from "@/lib/motion/camera";
import { ease } from "@/lib/motion/easing";
import { sampleLayer } from "@/lib/motion/layer";
import { smoothLevelAt } from "./audioAnalysis";
import { avatarStateAt } from "./avatar";
import { vfxDef } from "./effects";
import { clamp, curveAt, lerp, sampleKeyframes, smoothstep } from "./interpolate";
import { drift } from "./random";
import { segmentOpacity, wordStates } from "./subtitles";

const active = (c: { startMs: number; durationMs: number }, t: number) => c.durationMs > 0 && t >= c.startMs && t < c.startMs + c.durationMs;
const sourceMs = (c: { startMs: number; inPointMs: number; speed: number }, t: number) => Math.round(c.inPointMs + (t - c.startMs) * c.speed);

/** How loud these sound clips are around a time: the loudest one, at its own level. */
function levelOf(manifest: ProjectManifest, clips: ManifestClipOf<"audio">[], band: AudioBand, t: number, windowMs: number): number {
  let top = 0;
  for (const c of clips) {
    if (t < c.startMs - windowMs || t > c.startMs + c.durationMs + windowMs) continue;
    const analysis = manifest.assets.find((a) => a.id === c.assetId)?.analysis;
    top = Math.max(top, smoothLevelAt(analysis, band, c.inPointMs + (t - c.startMs) * c.speed, windowMs) * Math.min(1, c.volume));
  }
  return top;
}

function effectState(e: EffectNode, t: number, level: (band: AudioBand) => number): EffectState {
  const localMs = t - e.startMs;
  const durationMs = e.endMs - e.startMs;
  const fade = Math.min(vfxDef(e.type)?.fadeMs ?? 0, durationMs / 2);
  let strength = fade > 0 ? smoothstep(0, fade, localMs) * (1 - smoothstep(durationMs - fade, durationMs, localMs)) : 1;
  if (e.react) strength *= lerp(1, level(e.react.band) * 1.25, e.react.amount);
  return { id: e.id, type: e.type, localMs, durationMs, progress: clamp(localMs / durationMs, 0, 1), params: e.params, seed: e.seed, strength, ...(e.lut ? { lutAssetId: e.lut.mediaId } : {}) };
}

const n = (e: EffectState, key: string) => Number(e.params[key]);

/** The camera clips' view, then the slow move, the punch-ins and the sway on top. */
function cameraAt(spans: CameraSpan[], effects: EffectState[], t: number, shot?: CameraState): CameraState {
  let view: CameraView = shot ?? sampleCamera(spans, t);
  let rotate = 0;
  for (const e of effects) {
    if (e.type === "ken-burns") {
      const p = ease("ease-in-out", e.progress);
      view = mixCamera(clampCamera({ x: n(e, "fromX"), y: n(e, "fromY"), zoom: n(e, "fromZoom") }), clampCamera({ x: n(e, "toX"), y: n(e, "toY"), zoom: n(e, "toZoom") }), p);
    } else if (e.type === "punch-in") {
      const out = Math.min(450, e.durationMs / 3);
      const p = curveAt("spring", e.localMs, 220) * (1 - smoothstep(e.durationMs - out, e.durationMs, e.localMs));
      view = mixCamera(view, clampCamera({ x: n(e, "x"), y: n(e, "y"), zoom: view.zoom * n(e, "zoom") }), p);
    }
  }
  for (const e of effects) {
    if (e.type !== "handheld") continue;
    const amount = n(e, "amount") * e.strength;
    const x = (e.localMs / 1000) * n(e, "speed");
    // A little closer first, so the sway never shows past the edge of the set.
    view = clampCamera({ x: view.x, y: view.y, zoom: view.zoom * (1 + 0.05 * amount) });
    view = clampCamera({ x: view.x + drift(e.seed, x) * 1.6 * amount, y: view.y + drift(e.seed ^ 0x51ed, x + 40) * 1.6 * amount, zoom: view.zoom });
    rotate += drift(e.seed ^ 0x9e11, x * 0.7) * 0.55 * amount;
  }
  return { ...view, rotate };
}

function layerFrame(c: ManifestClip, localMs: number, aspect: number) {
  const at = (path: string, rest: number) => {
    const k = c.keyframes.find((x) => x.propertyPath === path);
    return k ? sampleKeyframes(k, localMs, rest) : rest;
  };
  const o = c.type === "overlay" && c.overlay.kind === "stage-layer" ? c.overlay : null;
  // The path and the behavior come from the motion feature; both only add to what the keys say.
  const extra = sampleLayer({ tracks: {}, ...(o?.behavior ? { behavior: o.behavior } : {}), ...(o?.path ? { path: o.path } : {}) }, localMs, c.durationMs, aspect);
  return {
    x: c.transform.x + at("transform.x", 0) + extra.x,
    y: c.transform.y + at("transform.y", 0) + extra.y,
    scale: Math.max(0, c.transform.scaleX * at("transform.scale", 1) * extra.scale),
    rotate: c.transform.rotation + at("transform.rotation", 0) + extra.rotate,
    opacity: clamp(c.opacity * at("opacity", 1) * extra.opacity, 0, 1),
  };
}

function sceneAt(m: ProjectManifest, scene: ManifestScene, t: number): SceneState {
  const tracks = m.tracks.filter((x) => x.sceneId === scene.id).sort((a, b) => a.order - b.order);
  const shown = tracks.filter((x) => !x.hidden);
  const sounds = shown.filter((x) => x.type === "audio" && !x.muted).flatMap((x) => x.clips as ManifestClipOf<"audio">[]);
  const state: SceneState = {
    sceneId: scene.id,
    localMs: t - scene.startMs,
    layers: {},
    media: [],
    annotations: [],
    titles: [],
    phrases: [],
    camera: { x: 50, y: 50, zoom: 1, rotate: 0 },
    subtitles: [],
    avatar: null,
    performance: null,
    effects: [],
    skit: null,
    story: scene.story ? { of: scene.story, state: storyStateAt(scene.story, t) } : null,
    walk: null,
  };
  const spans: CameraSpan[] = [];
  for (const track of shown) {
    for (const c of track.clips) {
      if (c.type === "vfx" && c.camera) {
        spans.push({ startMs: c.startMs, durationMs: c.durationMs, payload: c.camera });
        continue;
      }
      if (!active(c, t)) continue;
      const localMs = t - c.startMs;
      switch (c.type) {
        case "overlay": {
          const o = c.overlay;
          if (o.kind === "stage-layer") {
            // The track on top wins, as on the stage.
            state.layers[o.layerId as StageLayerId] = { clipId: c.id, localMs, ...(o.animation ? { animation: o.animation } : {}), effects: o.effects, ...layerFrame(c, localMs, m.width / m.height) };
          } else if (o.kind === "phrase") state.phrases.push({ clipId: c.id, localMs, inMs: o.inMs, phrase: o.phrase });
          else if (o.kind === "annotation") state.annotations.push({ clipId: c.id, startMs: c.startMs, durationMs: c.durationMs, annotation: o.annotation });
          else state.titles.push({ clipId: c.id, localMs, title: o.title, enterMs: o.enterMs, ...(o.enterType ? { enterType: o.enterType } : {}) });
          break;
        }
        case "video":
          state.media.push({ clipId: c.id, assetId: c.assetId ?? "", sourceMs: sourceMs(c, t), opacity: c.opacity, blendMode: c.blendMode, video: c.video });
          break;
        case "subtitle": {
          const seg = c.segments.find((s) => t >= s.startMs && t < s.endMs);
          if (seg && track.subtitleStyle)
            state.subtitles.push({
              clipId: c.id,
              segmentId: seg.id,
              text: seg.text,
              words: wordStates(seg, track.subtitleStyle, t),
              style: track.subtitleStyle,
              direction: track.direction ?? "rtl",
              ...(seg.positionOverride ? { positionOverride: seg.positionOverride } : {}),
              opacity: segmentOpacity(seg, track.subtitleStyle, t),
            });
          break;
        }
        case "avatar":
          // Tracks go from back to front, so the one on top is the last to be set.
          if (c.performance) state.performance = { clipId: c.id, assetId: c.assetId ?? "", scriptMs: sourceMs(c, t), ...(c.performance.visibleParts ? { visibleParts: c.performance.visibleParts } : {}), ...(c.performance.emotions ? { emotions: c.performance.emotions } : {}) };
          else if (c.avatar) {
            const voices = sounds.filter((s) => c.avatar!.audioClipIds.includes(s.id));
            state.avatar = avatarStateAt(c.id, c.avatar, t, (at, windowMs) => levelOf(m, voices, "rms", at, windowMs));
          }
          break;
        case "vfx":
          for (const e of c.effects) if (e.enabled && active({ startMs: e.startMs, durationMs: e.endMs - e.startMs }, t)) state.effects.push(effectState(e, t, (band) => levelOf(m, sounds, band, t, 80)));
          break;
      }
    }
  }
  // A camera clip the author put there wins over the acted scene's own shots.
  const own = !scene.skit || spans.some((s) => t >= s.startMs && (t < s.startMs + s.durationMs || s.payload.outMs === 0));
  if (scene.skit) {
    const { skit } = scene;
    const attention = own ? focusAt(skit, spans, t) : lookAtZoom(skit, t);
    state.skit = { of: skit, state: skitStateAt(skit, t, m.width / m.height, own, attention) };
    if (skit.presenter) {
      const { memberId, data } = skit.presenter;
      const part = skit.cast.findIndex((c) => c.id === memberId);
      state.avatar = presenterListens(avatarStateAt(memberId, data, t, () => 0), listenAt(skit, part, t));
      const side = lookSide(skit, part, attention);
      if (side) state.avatar = turnHead(state.avatar, side, attention!.share);
    }
  }
  if (scene.walk) {
    state.walk = { of: scene.walk, state: walkStateAt(scene.walk, t, m.width / m.height) };
    if (scene.walk.presenterData) state.avatar = avatarStateAt(`walk-${scene.id}`, scene.walk.presenterData, t, () => 0);
  }
  state.camera = cameraAt(scene.skit ? spans.map((s) => focusSpan(scene.skit!, s, m.width / m.height)) : spans, state.effects, t, own ? undefined : state.skit!.state.camera);
  return state;
}

/** The whole picture at `timeMs` from the start of the project. Times outside it show its first or last moment. */
export function evaluateProjectAtTime(manifest: ProjectManifest, timeMs: number): RenderGraph {
  const t = clamp(Number.isFinite(timeMs) ? timeMs : 0, 0, Math.max(0, manifest.durationMs - 1));
  const on = manifest.scenes.filter((s) => active(s, t));
  const incoming = on[on.length - 1];
  if (!incoming) return { timeMs: t, scenes: [], transition: null };
  const tr = incoming.transition;
  const outgoing = tr && on.length > 1 && t - incoming.startMs < tr.durationMs ? on[on.length - 2] : null;
  return {
    timeMs: t,
    scenes: outgoing ? [sceneAt(manifest, outgoing, t), sceneAt(manifest, incoming, t)] : [sceneAt(manifest, incoming, t)],
    transition: outgoing && tr ? { type: tr.type, progress: (t - incoming.startMs) / tr.durationMs, seed: tr.seed, scope: tr.scope, layerIds: tr.layerIds } : null,
  };
}
