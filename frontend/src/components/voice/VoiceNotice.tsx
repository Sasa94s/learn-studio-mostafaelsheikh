"use client";

/**
 * Says why the characters are silent when a scene without a voice is played, and makes the voice
 * from there. Playback only plays what is on the timeline, so without this it looks broken. While
 * the studio makes the voice by itself, it says how far that is.
 */
import { useEffect, useState } from "react";
import { Speech, Square, VolumeX, X } from "lucide-react";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { unvoicedLines } from "@/lib/voice/narration";
import { useAutoVoiceWork } from "./AutoVoice";
import { stopNarration, useNarrationJob } from "./NarrationHost";
import { useNarrationChoice } from "./useNarrationChoice";

const btn = "inline-flex shrink-0 items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-[11px] font-semibold text-ink hover:border-accent disabled:opacity-40";

/** `playing`: this scene is being played, here or in the lesson preview. */
export function VoiceNotice({ playing, canManageVoices }: { playing: boolean; canManageVoices: boolean }) {
  const { sceneId, lesson } = useStudioScene();
  const self = useAutoVoiceWork();
  /** The scene that was played, and the one whose notice was closed. */
  const [played, setPlayed] = useState<string | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  useEffect(() => {
    if (playing) setPlayed(sceneId);
  }, [playing, sceneId]);
  const making = self.state === "working" && self.lessonId === lesson?.id;
  if (!sceneId || (played !== sceneId && !making) || closed === sceneId) return null;
  return <Notice canManageVoices={canManageVoices} onClose={() => setClosed(sceneId)} />;
}

function Notice({ canManageVoices, onClose }: { canManageVoices: boolean; onClose: () => void }) {
  const { scene, lesson, canEdit } = useStudioScene();
  const self = useAutoVoiceWork();
  const job = useNarrationJob();
  const { status, check, problem, lines, make } = useNarrationChoice(canManageVoices);
  const missing = scene ? unvoicedLines(scene, lines) : [];
  // It stays to the end of the work it started, and to show what went wrong.
  if (!missing.length && !job.running) return null;

  const making = self.state === "working" && self.lessonId === lesson?.id;
  const ready = status?.state === "ready";
  const why =
    job.message && (job.running || job.failed)
      ? job.message
      : making
        ? self.message
        : `${missing.length === lines.length ? "The characters have no voice in this scene yet." : `${missing.length} of ${lines.length} lines have no voice yet.`}${
          status?.state === "off"
            ? " The voice engine is not running on this computer: run voice-engine/start.sh, then check again."
            : status?.state === "no-voice"
              ? " The voice engine is running without its narrator voice. Run its setup again."
              : problem
                ? ` ${problem}`
                : ""
        }`;
  return (
    <div role="status" aria-label="Voice" className="flex shrink-0 items-center gap-2 border-b border-accent bg-raised px-2 py-1 text-[11px] text-ink">
      <VolumeX className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
      <span className="min-w-0 flex-1">{why}</span>
      {job.running ? (
        <button type="button" className={btn} onClick={stopNarration}>
          <Square className="h-3 w-3" /> Stop
        </button>
      ) : making ? null : ready ? (
        <button type="button" className={btn} disabled={!canEdit} onClick={() => make(missing)}>
          <Speech className="h-3 w-3" /> Make the voice
        </button>
      ) : (
        <button type="button" className={btn} onClick={() => void check(true)}>
          Check again
        </button>
      )}
      <button type="button" className="shrink-0 rounded p-1 hover:text-accent" aria-label="Close" onClick={onClose}>
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}
