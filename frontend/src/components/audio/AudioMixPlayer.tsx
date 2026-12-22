"use client";

/**
 * Plays the current scene's audio mix whenever the scene plays, from the playhead: the clips'
 * levels, fades, volume points, noise removal, effects and ducking, as the Audio panel set them.
 * Mounted once on the canvas, so the processed mix is heard with the panel closed too. The scene
 * provider owns the clock; this only starts and stops sound with it.
 */
import { useEffect, useRef, useState } from "react";
import type { Scene } from "@/types/timeline";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { DEFAULT_TARGET_LUFS, defaultDucking, type AudioProject } from "@/lib/audio/mix";
import { sceneAudioProject } from "@/lib/audio/timelineAudio";
import { cachedAudio, prepareProjectAudio } from "@/lib/audio/localAudio";
import { renderProject } from "@/lib/audio/render";
import { holdPlayback, playheadJumps } from "@/lib/audio/playbackGate";

export type MixSettings = Pick<AudioProject, "ducking" | "masterTargetLufs" | "ceilingDbtp">;
const MIX_KEY = "learn-studio.audio-mix.v1";

export function loadMix(sceneId: string | null): MixSettings {
  const base: MixSettings = { ducking: defaultDucking(), masterTargetLufs: DEFAULT_TARGET_LUFS, ceilingDbtp: -1 };
  if (!sceneId || typeof localStorage === "undefined") return base;
  try {
    const all = JSON.parse(localStorage.getItem(MIX_KEY) ?? "{}") as Record<string, Partial<MixSettings>>;
    const s = all[sceneId];
    return s ? { ...base, ...s, ducking: { ...base.ducking, ...(s.ducking ?? {}) } } : base;
  } catch {
    return base;
  }
}

export function saveMix(sceneId: string, mix: MixSettings) {
  try {
    const all = JSON.parse(localStorage.getItem(MIX_KEY) ?? "{}") as Record<string, MixSettings>;
    all[sceneId] = mix;
    localStorage.setItem(MIX_KEY, JSON.stringify(all));
  } catch {
    /* storage full or blocked: the mix settings stay for this session */
  }
}

interface Playing {
  ctx: AudioContext;
  src: AudioBufferSourceNode;
  /** The context's time at which the scene's start would have played. */
  startedAt: number;
  mono: Float32Array;
  sampleRate: number;
}

let current: Playing | null = null;

/** The mix that is playing and where it is, for the panel's visualizer. */
export function playingMix(): { mono: Float32Array; t: number; sampleRate: number } | null {
  return current ? { mono: current.mono, t: current.ctx.currentTime - current.startedAt, sampleRate: current.sampleRate } : null;
}

function stopMix() {
  const p = current;
  current = null;
  if (!p) return;
  try {
    p.src.stop();
  } catch {
    /* already stopped */
  }
  void p.ctx.close();
}

interface SceneMix {
  tracks: Scene["tracks"];
  settings: string;
  buffer: AudioBuffer;
  mono: Float32Array;
}

/** The last scene mixed, so playing again or jumping on the timeline starts at once. */
let lastMix: SceneMix | null = null;

async function sceneMix(scene: Scene, mix: MixSettings): Promise<SceneMix> {
  const settings = JSON.stringify(mix);
  if (lastMix && lastMix.tracks === scene.tracks && lastMix.settings === settings) return lastMix;
  const project = sceneAudioProject(scene, mix);
  await prepareProjectAudio(project.tracks.flatMap((t) => t.clips));
  const r = renderProject(project, cachedAudio, { from: 0 });
  const [left, right] = r.channels;
  const buffer = new AudioBuffer({ numberOfChannels: 2, length: Math.max(1, left.length), sampleRate: r.sampleRate });
  buffer.copyToChannel(left as Float32Array<ArrayBuffer>, 0);
  buffer.copyToChannel(right as Float32Array<ArrayBuffer>, 1);
  const mono = new Float32Array(left.length);
  for (let i = 0; i < mono.length; i++) mono[i] = (left[i] + right[i]) / 2;
  const made = { tracks: scene.tracks, settings, buffer, mono };
  // A file that is not here yet may still arrive, so that mix is not kept.
  const complete = project.tracks.every((t) => t.clips.every((c) => cachedAudio(c.media.mediaId)));
  lastMix = complete ? made : null;
  return made;
}

/** How far the picture and the sound may drift apart before the sound jumps to the playhead. */
const SEEK_S = 0.3;
/** How long they may stay apart when nobody moved the playhead. */
const DRIFT_S = 3;

/** The longest the playhead waits for the speakers to start. */
const START_MS = 1500;

/** Plays a scene's mix from the playhead while `playing`, and follows jumps of the playhead. */
export function useMixPlayback(scene: Scene | null, playing: boolean, timeMs: number) {
  const sceneId = scene?.id ?? null;
  const timeRef = useRef(timeMs);
  timeRef.current = timeMs;
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const own = useRef<Playing | null>(null);
  const [jump, setJump] = useState(0);

  useEffect(() => {
    if (!playing) return;
    const s = sceneRef.current;
    if (!s || !s.tracks.some((t) => t.kind === "audio" && t.clips.length)) return;
    let cancelled = false;
    const release = holdPlayback();
    (async () => {
      const mix = await sceneMix(s, loadMix(sceneId));
      if (cancelled || timeRef.current / 1000 >= mix.buffer.duration) return;
      stopMix();
      const ctx = new AudioContext({ sampleRate: mix.buffer.sampleRate });
      // The speakers take a moment to start. The playhead waits for them, or it would run ahead and
      // the sound would jump after it.
      await Promise.race([ctx.resume(), new Promise((done) => setTimeout(done, START_MS))]);
      if (cancelled) return void ctx.close();
      const at = timeRef.current / 1000;
      const src = ctx.createBufferSource();
      src.buffer = mix.buffer;
      src.connect(ctx.destination);
      src.start(0, at);
      current = own.current = { ctx, src, startedAt: ctx.currentTime - at, mono: mix.mono, sampleRate: mix.buffer.sampleRate };
    })()
      .catch((err) => console.error("The scene's sound could not be played:", err))
      .finally(release);
    return () => {
      cancelled = true;
      release();
      // The other playback may have taken over the speakers; only stop our own sound.
      if (own.current && current === own.current) stopMix();
      own.current = null;
    };
  }, [playing, sceneId, jump]);

  // Clicking the timeline while it plays moves the sound too. A page that draws late also shows the
  // two apart, but only for a moment, so on its own that has to last before the sound is moved.
  const seen = useRef(playheadJumps());
  const apartSince = useRef<number | null>(null);
  useEffect(() => {
    const jumped = seen.current !== playheadJumps();
    seen.current = playheadJumps();
    const p = own.current;
    if (!playing || !p || current !== p) return;
    const heard = p.ctx.currentTime - p.startedAt;
    if (Math.abs(timeMs / 1000 - heard) <= SEEK_S) {
      apartSince.current = null;
      return;
    }
    apartSince.current ??= heard;
    if (!jumped && heard - apartSince.current < DRIFT_S) return;
    apartSince.current = null;
    own.current = null;
    stopMix();
    setJump((n) => n + 1);
  }, [playing, timeMs]);
}

export function AudioMixPlayer() {
  const { scene, timeMs, playing } = useStudioScene();
  useMixPlayback(scene, playing, timeMs);
  return null;
}
