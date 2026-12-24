/**
 * The sound of a timeline export: each scene's mix, made by the Audio panel's own mixer with the
 * levels, fades, effects and ducking set there, laid at the scene's start. Two scenes that overlap
 * in a transition are heard together, as they are seen together.
 */
import { cachedAudio, prepareProjectAudio } from "@/lib/audio/localAudio";
import { loadMix } from "@/lib/audio/mixSettings";
import { MIX_RATE, renderProject } from "@/lib/audio/render";
import { sceneAudioProject } from "@/lib/audio/timelineAudio";
import type { CinemaSource } from "@/lib/export/source";
import { sceneStarts } from "@/lib/timeline";

export interface MixPart {
  sceneIndex: number;
  /** Where this scene's part starts in the export, and the part of the scene heard, in seconds. */
  atSec: number;
  fromSec: number;
  toSec: number;
}

/** Which part of which scene is heard when in an export of `durationSec` from the source's start. */
export function mixParts(source: CinemaSource, durationSec: number): MixPart[] {
  const starts = sceneStarts(source.video);
  const from = source.offsetMs / 1000;
  const out: MixPart[] = [];
  source.video.scenes.forEach((scene, i) => {
    if (source.sceneId && scene.id !== source.sceneId) return;
    if (!scene.tracks.some((t) => t.kind === "audio" && !t.hidden && t.clips.length)) return;
    const start = source.sceneId ? 0 : starts[i] / 1000;
    const a = Math.max(0, from - start);
    const b = Math.min(scene.durationMs / 1000, from + durationSec - start);
    if (b > a) out.push({ sceneIndex: i, atSec: start + a - from, fromSec: a, toSec: b });
  });
  return out;
}

export async function sceneMix(source: CinemaSource, durationSec: number): Promise<AudioBuffer | null> {
  const parts = mixParts(source, durationSec);
  if (!parts.length || typeof AudioBuffer === "undefined") return null;
  const length = Math.max(1, Math.round(durationSec * MIX_RATE));
  const out = [new Float32Array(length), new Float32Array(length)];
  let heard = false;
  for (const p of parts) {
    const whole = source.video.scenes[p.sceneIndex];
    const scene = { ...whole, tracks: whole.tracks.filter((t) => !t.hidden) };
    const project = sceneAudioProject(scene, loadMix(scene.id));
    const clips = project.tracks.flatMap((t) => t.clips);
    await prepareProjectAudio(clips);
    if (!clips.some((c) => cachedAudio(c.media.mediaId))) continue;
    heard = true;
    const { channels } = renderProject(project, cachedAudio, { from: p.fromSec, to: p.toSec });
    const at = Math.round(p.atSec * MIX_RATE);
    out.forEach((to, ch) => {
      const part = channels[ch];
      const n = Math.min(part.length, length - at);
      for (let k = 0; k < n; k++) to[at + k] = Math.max(-1, Math.min(1, to[at + k] + part[k]));
    });
  }
  if (!heard) return null;
  const buffer = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: MIX_RATE });
  out.forEach((ch, i) => buffer.copyToChannel(ch, i));
  return buffer;
}
