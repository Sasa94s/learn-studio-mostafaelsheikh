"use client";

/** Audio panel: turns the scene's script into speech with the voice engine on this computer. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Speech, Square } from "lucide-react";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { engineStatus, type EngineStatus } from "@/lib/voice/engine";
import { narrationClips, narrationLines, staleLines } from "@/lib/voice/narration";
import { startNarration, stopNarration, useNarrationJob } from "./NarrationHost";

const btn = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-[11px] font-semibold text-ink hover:border-accent disabled:opacity-40";
const VOICE_KEY = "learn-studio.narration-voice.v1";

function savedVoice(): string | null {
  try {
    return localStorage.getItem(VOICE_KEY);
  } catch {
    return null;
  }
}

export function NarrationSection() {
  const { lesson, scene, canEdit } = useStudioScene();
  const job = useNarrationJob();
  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(savedVoice);

  const check = useCallback(async () => {
    setProblem(null);
    try {
      setStatus(await engineStatus());
    } catch (err) {
      setStatus(null);
      setProblem(err instanceof Error ? err.message : String(err));
    }
  }, []);
  useEffect(() => void check(), [check]);

  const voices = status?.state === "ready" ? status.voices : [];
  const voice = picked && voices.includes(picked) ? picked : (voices[0] ?? null);
  const lines = useMemo(() => narrationLines(scene, lesson?.concepts ?? []), [scene, lesson]);
  const stale = useMemo(() => (scene ? staleLines(scene, lines, voice) : []), [scene, lines, voice]);
  const made = narrationClips(scene).length > 0;

  const make = (again: boolean) => {
    if (status?.state === "ready") startNarration({ lines: again ? lines : stale, voice, canAlign: status.canAlign });
  };

  return (
    <section className="space-y-1.5 rounded border border-edge p-2" aria-label="Narration">
      <h3 className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
        <Speech className="h-3 w-3 text-accent" /> Narration
        <span dir="rtl" className="ms-auto normal-case tracking-normal">
          مولّد بالذكاء الاصطناعي
        </span>
      </h3>
      {!lines.length ? (
        <p className="text-ink-muted">This scene has no script to read.</p>
      ) : (
        <>
          {status?.state === "ready" && voices.length > 0 && (
            <label className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
              <span>Voice</span>
              <select
                className="rounded border border-edge bg-raised px-1 text-[11px] text-ink"
                value={voice ?? ""}
                disabled={job.running}
                onChange={(e) => {
                  setPicked(e.target.value);
                  try {
                    localStorage.setItem(VOICE_KEY, e.target.value);
                  } catch {
                    /* the choice stays for this session */
                  }
                }}
              >
                {voices.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            {job.running ? (
              <button type="button" className={btn} onClick={stopNarration}>
                <Square className="h-3 w-3" /> Stop
              </button>
            ) : (
              <>
                <button type="button" className={btn} disabled={!canEdit || status?.state !== "ready" || !stale.length} onClick={() => make(false)}>
                  <Speech className="h-3 w-3" /> {made ? `Update the voice (${stale.length})` : "Make the voice"}
                </button>
                {made && (
                  <button type="button" className={btn} disabled={!canEdit || status?.state !== "ready"} onClick={() => make(true)}>
                    <RefreshCw className="h-3 w-3" /> Make all again
                  </button>
                )}
              </>
            )}
            {status?.state !== "ready" && !job.running && (
              <button type="button" className={btn} onClick={() => void check()}>
                Check again
              </button>
            )}
          </div>
          {status?.state === "off" && <p className="text-ink-muted">The voice engine is not running on this computer. Start it, then check again.</p>}
          {status?.state === "no-voice" && <p className="text-ink-muted">The voice engine is running without its narrator voice. Run its setup again.</p>}
          {problem && <p role="alert" className="text-ink">{problem}</p>}
          {status?.state === "ready" && made && !stale.length && !job.running && <p className="text-ink-muted">The voice matches the script.</p>}
        </>
      )}
      {job.message && (
        <p role={job.failed ? "alert" : "status"} className={job.running ? "text-accent" : job.failed ? "text-ink" : "text-ink-muted"}>
          {job.message}
        </p>
      )}
    </section>
  );
}
