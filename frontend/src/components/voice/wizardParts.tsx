"use client";

/** Small pieces shared by the steps of the voice wizard. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

export const wizardButton =
  "inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-[11px] font-semibold text-ink hover:border-accent disabled:opacity-40";
/** A choice that is on, in a row of `wizardButton`s. */
export const wizardPicked = "inline-flex items-center gap-1 rounded border border-accent bg-accent px-2 py-1 text-[11px] font-semibold text-accent-ink disabled:opacity-40";
export const wizardPrimary = "inline-flex items-center gap-1 rounded bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink disabled:opacity-40";
export const wizardField = "mt-0.5 w-full rounded border border-edge bg-raised px-2 py-1.5 text-xs text-ink";

export const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** One player for the whole step: starting a sound stops the one before it. */
export function useSound() {
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<{ el: HTMLAudioElement; url: string } | null>(null);
  const stop = useCallback(() => {
    if (audio.current) {
      audio.current.el.pause();
      URL.revokeObjectURL(audio.current.url);
      audio.current = null;
    }
    setPlaying(null);
  }, []);
  const play = useCallback(
    (id: string, data: Blob) => {
      stop();
      const url = URL.createObjectURL(data);
      const el = new Audio(url);
      audio.current = { el, url };
      el.onended = stop;
      setPlaying(id);
      // Refused or interrupted: the button goes back to Play.
      el.play().catch(() => audio.current?.el === el && stop());
    },
    [stop]
  );
  useEffect(() => stop, [stop]);
  return { playing, play, stop };
}

export function PlayButton({ id, label, sound, data, disabled }: { id: string; label: string; sound: ReturnType<typeof useSound>; data: () => Blob | Promise<Blob>; disabled?: boolean }) {
  const on = sound.playing === id;
  return (
    <button type="button" className={wizardButton} disabled={disabled} aria-pressed={on} onClick={() => (on ? sound.stop() : void Promise.resolve(data()).then((d) => sound.play(id, d), () => undefined))}>
      {on ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />} {on ? "Stop" : label}
    </button>
  );
}

export function LevelBar({ level }: { level: number }) {
  return (
    <span className="inline-block h-1.5 w-24 overflow-hidden rounded bg-ground" aria-hidden>
      <span className="block h-full bg-accent" style={{ width: `${Math.round(Math.sqrt(level) * 100)}%` }} />
    </span>
  );
}
