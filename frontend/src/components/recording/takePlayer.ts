"use client";

/**
 * Plays stretches of several takes one after the other with no gap, for comparing the takes of a caption and
 * hearing them joined. The sound is played from memory, exactly on time; pictures follow `now()`.
 */
import { MIN_CLIP_MS } from "@/lib/timeline";
import { JOIN_FADE_MS } from "@/lib/recording/take";
import type { TakeRange } from "@/lib/recording/sound";

export interface PlayPart extends TakeRange {
  takeId: string;
  sound: AudioBuffer | null;
  volume?: number;
}

/** Where playing is: which part, and the moment in its take. */
export interface PlayPlace {
  part: number;
  takeId: string;
  ms: number;
}

export class TakePlayer {
  private ctx: AudioContext | null = null;
  private nodes: AudioBufferSourceNode[] = [];
  private parts: (PlayPart & { at: number })[] = [];
  private startedAt = 0;
  private ends: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly onEnd: () => void) {}

  /** Plays the parts in order. */
  play(parts: PlayPart[]) {
    this.stop();
    const ctx = (this.ctx ??= new AudioContext({ latencyHint: "interactive" }));
    void ctx.resume();
    let at = 0;
    this.parts = parts.filter((p) => p.endMs > p.startMs).map((p) => ({ ...p, at: (at += p.endMs - p.startMs) - (p.endMs - p.startMs) }));
    const begin = ctx.currentTime + 0.03;
    this.startedAt = begin;
    this.parts.forEach((p, i) => {
      if (!p.sound) return;
      const seconds = (p.endMs - p.startMs) / 1000;
      const from = begin + p.at / 1000;
      const node = new AudioBufferSourceNode(ctx, { buffer: p.sound });
      const gain = new GainNode(ctx, { gain: 0 });
      const fade = Math.min(JOIN_FADE_MS, MIN_CLIP_MS / 2) / 1000;
      const volume = p.volume ?? 1;
      gain.gain.setValueAtTime(i ? 0 : volume, from);
      gain.gain.linearRampToValueAtTime(volume, from + fade);
      gain.gain.setValueAtTime(volume, Math.max(from + fade, from + seconds - fade));
      gain.gain.linearRampToValueAtTime(0, from + seconds);
      node.connect(gain).connect(ctx.destination);
      node.start(from, p.startMs / 1000, seconds);
      this.nodes.push(node);
    });
    this.ends = setTimeout(() => {
      this.stop();
      this.onEnd();
    }, at + 60);
  }

  now(): PlayPlace | null {
    if (!this.ctx || !this.parts.length) return null;
    const t = Math.max(0, (this.ctx.currentTime - this.startedAt) * 1000);
    let part = this.parts.length - 1;
    while (part > 0 && this.parts[part].at > t) part--;
    const p = this.parts[part];
    return { part, takeId: p.takeId, ms: Math.min(p.endMs, p.startMs + t - p.at) };
  }

  get playing(): boolean {
    return this.parts.length > 0;
  }

  stop() {
    if (this.ends) clearTimeout(this.ends);
    this.ends = null;
    for (const n of this.nodes) {
      try {
        n.stop();
      } catch {
        // Not started yet.
      }
      n.disconnect();
    }
    this.nodes = [];
    this.parts = [];
  }

  close() {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
  }
}
