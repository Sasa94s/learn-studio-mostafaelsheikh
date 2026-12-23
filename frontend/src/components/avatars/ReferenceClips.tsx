"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Ear, Plus, Trash2 } from "lucide-react";
import type { AvatarProfile } from "@/types/avatar";
import { MAX_NOTES, clipsOf, deviceClipStore, newClip, saveClip, type ReferenceClip } from "@/lib/avatars/referenceClips";

interface Props {
  /** The private avatars a clip can sit next to: the ones in use and the removed ones. */
  avatars: AvatarProfile[];
}

/** How long a file plays, or null when it does not say. Throws when the browser cannot play it. */
function readSeconds(file: File): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const el = new Audio();
    const done = (fn: () => void) => {
      URL.revokeObjectURL(url);
      fn();
    };
    el.preload = "metadata";
    el.onloadedmetadata = () => done(() => resolve(Number.isFinite(el.duration) ? el.duration : null));
    el.onerror = () => done(() => reject(new Error("This file cannot be played here. Try MP3, WAV, M4A or MP4.")));
    el.src = url;
  });
}

function ClipRow({ clip, onSave, onDelete }: { clip: ReferenceClip; onSave: (c: ReferenceClip) => void; onDelete: () => void }) {
  const [name, setName] = useState(clip.name);
  const [notes, setNotes] = useState(clip.notes);
  const [confirming, setConfirming] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(clip.blob);
    if (audio.current) audio.current.src = url;
    return () => URL.revokeObjectURL(url);
    // The recording of a clip never changes, only its name and notes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip.id]);
  const save = () => {
    if (name !== clip.name || notes !== clip.notes) onSave({ ...clip, name, notes });
  };
  return (
    <li className="flex flex-col gap-1.5 rounded-lg border border-line bg-surface p-2">
      <input
        aria-label="Clip name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={save}
        className="rounded border border-edge bg-ground px-2 py-1 font-semibold text-ink"
      />
      <audio ref={audio} controls controlsList="nodownload" preload="metadata" className="h-8 w-full" aria-label={`Listen to ${clip.name}`} />
      <textarea
        aria-label="Delivery notes"
        placeholder="Delivery notes: pace, pauses, energy, where the voice rises"
        value={notes}
        maxLength={MAX_NOTES}
        rows={2}
        dir="auto"
        onChange={(e) => setNotes(e.target.value)}
        onBlur={save}
        className="rounded border border-edge bg-ground px-2 py-1 text-ink"
      />
      <button
        type="button"
        onClick={() => (confirming ? onDelete() : setConfirming(true))}
        className="inline-flex items-center gap-1 self-start rounded border border-edge px-2 py-1 text-danger hover:border-danger"
      >
        <Trash2 className="h-3 w-3" /> {confirming ? "Confirm: delete the clip" : "Delete clip"}
      </button>
    </li>
  );
}

/** Short recordings next to a private avatar, to listen to while writing its delivery. Never a voice. */
export function ReferenceClips({ avatars }: Props) {
  const store = useMemo(() => deviceClipStore(), []);
  const [picked, setPicked] = useState("");
  const avatarId = avatars.some((a) => a.id === picked) ? picked : avatars[0]?.id ?? "";
  const [clips, setClips] = useState<ReferenceClip[]>([]);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const shown = useRef(avatarId);

  useEffect(() => {
    shown.current = avatarId;
    if (!avatarId) return;
    clipsOf(store, avatarId)
      .then((c) => shown.current === avatarId && setClips(c))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [store, avatarId]);

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    const next = await clipsOf(store, avatarId).catch(() => null);
    if (next && shown.current === avatarId) setClips(next);
  };

  if (!avatarId) return null;
  const list = clips.filter((c) => c.avatarId === avatarId);
  return (
    <details className="mt-3 rounded-lg border border-line bg-ground p-3 text-xs">
      <summary className="cursor-pointer font-semibold text-ink">
        <Ear className="me-1 inline h-3.5 w-3.5 text-accent" aria-hidden /> Reference voice clips
      </summary>
      <p className="mt-2 text-ink-muted">
        Short clips from your own files, to listen to and note the delivery. They stay on this device and are never used as a voice, a style or for training.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select
          aria-label="Clips of"
          value={avatarId}
          onChange={(e) => setPicked(e.target.value)}
          className="min-w-0 flex-1 rounded border border-edge bg-surface px-2 py-1 text-ink"
        >
          {avatars.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
              {a.archive ? " (removed)" : ""}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent"
        >
          <Plus className="h-3 w-3" /> Add clip…
        </button>
        <input
          ref={input}
          type="file"
          accept="audio/*,video/*"
          hidden
          aria-label="Clip file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void run(async () => saveClip(store, newClip(avatarId, file, await readSeconds(file))));
          }}
        />
      </div>
      {error && (
        <p role="alert" className="mt-2 text-danger">
          {error}
        </p>
      )}
      {!list.length && <p className="mt-2 text-ink-muted">No clips for this avatar yet.</p>}
      <ul className="mt-2 grid gap-2" aria-label="Reference clips">
        {list.map((c) => (
          <ClipRow key={c.id} clip={c} onSave={(n) => void run(() => saveClip(store, n))} onDelete={() => void run(() => store.remove([c.id]))} />
        ))}
      </ul>
    </details>
  );
}
