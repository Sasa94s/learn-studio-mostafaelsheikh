"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { encodeWav, toMono } from "@/lib/audio/voicePreview";
import { getMediaStore } from "@/lib/media/localStore";
import { inFile } from "@/lib/recording/captionTakes";
import { hear, lineUp, lineUpPart, type HeardTake, type LinedUp } from "@/lib/recording/lineUp";
import { lengthOf } from "@/lib/recording/redo";
import type { TakeRange } from "@/lib/recording/sound";
import { takeKept, type RecordedTake } from "@/lib/recording/take";
import { speakableText, speakableWords } from "@/lib/voice/egyptianText";
import { alignWords, engineStatus } from "@/lib/voice/engine";
import { timeWrittenWords } from "@/lib/voice/narration";
import { released, watchPresses } from "@/lib/workspace/press";

/** A take ready to compare: its sound without what was said again, its picture, and what was heard in it. */
export interface ReadyTake {
  take: RecordedTake;
  durationMs: number;
  sound: AudioBuffer | null;
  mono: Float32Array | null;
  heard: HeardTake;
  /** The camera's file; its time is `fileMs`. */
  video: string | null;
  fileMs: (ms: number) => number;
  /** The microphone was overloaded somewhere. */
  crackles: boolean;
  /** A file of it is not on this device. */
  missing: boolean;
}

const RATE = 48_000;

async function prepare(take: RecordedTake): Promise<ReadyTake> {
  const store = getMediaStore();
  const kept = takeKept(take);
  const durationMs = lengthOf(kept);
  const at = (kind: string) => take.media.find((m) => m.kind === kind);
  const [mic, camera] = [at("mic"), at("camera")];
  const micFile = mic ? await store.getMedia(mic.ref.mediaId) : null;
  const cameraFile = camera ? await store.getMedia(camera.ref.mediaId) : null;
  let sound: AudioBuffer | null = null;
  let mono: Float32Array | null = null;
  if (micFile) {
    try {
      const all = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await micFile.blob.arrayBuffer());
      const whole = toMono(Array.from({ length: all.numberOfChannels }, (_, i) => all.getChannelData(i)));
      mono = new Float32Array(Math.max(1, Math.round((durationMs * RATE) / 1000)));
      let to = 0;
      for (const k of kept) {
        const part = whole.subarray(Math.round((k.startMs * RATE) / 1000), Math.round((k.endMs * RATE) / 1000));
        mono.set(part.subarray(0, Math.max(0, mono.length - to)), to);
        to += Math.round(((k.endMs - k.startMs) * RATE) / 1000);
      }
      sound = new AudioBuffer({ numberOfChannels: 1, length: mono.length, sampleRate: RATE });
      sound.copyToChannel(mono as Float32Array<ArrayBuffer>, 0);
    } catch {
      [sound, mono] = [null, null];
    }
  }
  return {
    take,
    durationMs,
    sound,
    mono,
    heard: mono ? hear({ samples: mono, sampleRate: RATE }) : { durationMs, db: [], phrases: [], frames: [] },
    video: cameraFile ? URL.createObjectURL(cameraFile.blob) : null,
    fileMs: (ms) => inFile({ startMs: ms, endMs: ms + 1 }, kept)[0]?.startMs ?? kept[kept.length - 1]?.endMs ?? 0,
    crackles: !!mono && mono.filter((s) => Math.abs(s) >= 0.985).length > 3,
    missing: (!!mic && !sound) || (!!camera && !cameraFile),
  };
}

const keyOf = (t: RecordedTake) => `${t.id} ${JSON.stringify(t.edit ?? null)}`;

/**
 * The takes with their sound read and their words lined up. A take is missing until it is ready. The recordings that say
 * only a part again are lined up with the take they belong to.
 */
export function useHeardTakes(takes: RecordedTake[], words: string[]): { ready: ReadyTake[]; lined: Map<string, LinedUp>; loading: boolean } {
  const [made, setMade] = useState<Map<string, ReadyTake>>(new Map());
  const [timed, setTimed] = useState<{ key: string; words: TakeRange[] } | null>(null);
  const keys = takes.map(keyOf).join("\n");

  useEffect(() => watchPresses(), []);
  useEffect(() => {
    let live = true;
    void (async () => {
      for (const t of takes) {
        const key = keyOf(t);
        if (made.has(key)) continue;
        const r = await prepare(t);
        // A take that is ready moves what is around it, and a button that moves while it is pressed misses the press.
        await released();
        if (!live) return r.video ? URL.revokeObjectURL(r.video) : undefined;
        if (r.video) urls.current.push(r.video);
        setMade((m) => new Map(m).set(key, r));
        return;
      }
    })();
    return () => {
      live = false;
    };
    // One take at a time: each one that is ready starts the next.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, made]);

  const urls = useRef<string[]>([]);
  useEffect(
    () => () => {
      for (const u of urls.current) URL.revokeObjectURL(u);
      urls.current = [];
    },
    []
  );

  const ready = useMemo(() => takes.flatMap((t) => made.get(keyOf(t)) ?? []), [takes, made]);
  // The first take with a voice is what the others are matched to.
  const whole = useMemo(() => ready.filter((r) => !r.take.caption?.replaces), [ready]);
  const lead = whole.findIndex((r) => r.heard.phrases.length > 0);
  const leadTake = whole[lead];
  const leadKey = leadTake ? `${keyOf(leadTake.take)} ${words.join(" ")}` : "";

  // When the voice engine runs on this computer it says exactly when each word is said.
  useEffect(() => {
    if (!leadTake?.mono) return;
    const stop = new AbortController();
    void (async () => {
      const status = await engineStatus(undefined, stop.signal);
      if (status.state !== "ready" || !status.canAlign) return;
      const spoken = speakableWords(words.join(" "));
      const wav = encodeWav(leadTake.mono!, RATE).buffer as ArrayBuffer;
      const times = timeWrittenWords(spoken, await alignWords(wav, speakableText(spoken), undefined, stop.signal));
      if (times && !stop.signal.aborted) setTimed({ key: leadKey, words: times });
    })().catch(() => undefined);
    return () => stop.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- leadKey says which take and words
  }, [leadKey]);

  const lined = useMemo(() => {
    const out = new Map<string, LinedUp>();
    if (!words.length || !whole.length) return out;
    const lines = lineUp(words, whole.map((r) => r.heard), Math.max(0, lead), timed?.key === leadKey ? timed.words : undefined);
    whole.forEach((r, i) => out.set(r.take.id, lines[i]));
    for (const r of ready) {
      const part = r.take.caption?.replaces;
      const of = part && whole.find((w) => w.take.id === part.takeId);
      // The caption was shortened since: these words are not in it.
      if (!of || part.words[1] > words.length) continue;
      out.set(r.take.id, lineUpPart(words, part.words, r.heard, of.heard, out.get(of.take.id)!));
    }
    return out;
  }, [ready, whole, words, lead, timed, leadKey]);

  return { ready, lined, loading: ready.length < takes.length };
}
