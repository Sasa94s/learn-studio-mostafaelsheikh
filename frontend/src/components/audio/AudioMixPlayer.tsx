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
import { DEFAULT_TARGET_LUFS, defaultDucking, projectDuration, type AudioProject } from "@/lib/audio/mix";
import { sceneAudioProject } from "@/lib/audio/timelineAudio";
import { cachedAudio, prepareProjectAudio } from "@/lib/audio/localAudio";
import { renderProject } from "@/lib/audio/render";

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
  startedAt: number;
  /** Scene time of the mix's first sample, in seconds. */
  from: number;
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

/** How far the picture and the sound may drift apart before the sound jumps to the playhead. */
const SEEK_S = 0.3;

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
    (async () => {
      const project = sceneAudioProject(s, loadMix(sceneId));
      await prepareProjectAudio(project.tracks.flatMap((t) => t.clips));
      const from = timeRef.current / 1000;
      if (cancelled || from >= projectDuration(project)) return;
      const r = renderProject(project, cachedAudio, { from });
      if (cancelled) return;
      stopMix();
      const ctx = new AudioContext({ sampleRate: r.sampleRate });
      const buf = ctx.createBuffer(2, r.channels[0].length, r.sampleRate);
      buf.copyToChannel(r.channels[0] as Float32Array<ArrayBuffer>, 0);
      buf.copyToChannel(r.channels[1] as Float32Array<ArrayBuffer>, 1);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      const mono = new Float32Array(r.channels[0].length);
      for (let i = 0; i < mono.length; i++) mono[i] = (r.channels[0][i] + r.channels[1][i]) / 2;
      // Mixing blocked the page: let the clock's next frame land, then start where the playhead is.
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      if (cancelled) {
        void ctx.close();
        return;
      }
      const lateS = Math.max(0, timeRef.current / 1000 - from);
      src.start(0, Math.min(lateS, buf.duration));
      current = own.current = { ctx, src, startedAt: ctx.currentTime - lateS, from, mono, sampleRate: r.sampleRate };
    })();
    return () => {
      cancelled = true;
      // The other playback may have taken over the speakers; only stop our own sound.
      if (own.current && current === own.current) stopMix();
      own.current = null;
    };
  }, [playing, sceneId, jump]);

  // Clicking the timeline while it plays moves the sound too.
  useEffect(() => {
    const p = own.current;
    if (!playing || !p || current !== p) return;
    const heard = p.from + p.ctx.currentTime - p.startedAt;
    if (Math.abs(timeMs / 1000 - heard) > SEEK_S) {
      own.current = null;
      stopMix();
      setJump((n) => n + 1);
    }
  }, [playing, timeMs]);
}

export function AudioMixPlayer() {
  const { scene, timeMs, playing } = useStudioScene();
  useMixPlayback(scene, playing, timeMs);
  return null;
}
