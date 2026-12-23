"use client";

import { useEffect, useRef, useState } from "react";
import { reactionUrl, type ReactionSound } from "@/lib/reactions/library";

/** Plays one sound at a time; playing the same one again stops it. */
export function useReactionPreview() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const stop = () => {
    audio.current?.pause();
    audio.current = null;
    setPlaying(null);
  };
  useEffect(() => () => audio.current?.pause(), []);
  const toggle = (r: ReactionSound) => {
    const again = playing === r.id;
    stop();
    setProblem(null);
    if (again) return;
    const el = new Audio(reactionUrl(r));
    audio.current = el;
    setPlaying(r.id);
    const ended = () => audio.current === el && stop();
    el.onended = ended;
    el.play().catch((e: Error) => {
      if (audio.current !== el) return;
      ended();
      if (e.name !== "AbortError") setProblem(`"${r.label}" could not be played.`);
    });
  };
  return { playing, problem, toggle };
}
