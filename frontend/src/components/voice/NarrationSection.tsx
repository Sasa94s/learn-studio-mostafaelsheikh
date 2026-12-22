"use client";

/** Audio panel: turns the scene's script into speech with the voice engine on this computer. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Speech, Square, Trash2 } from "lucide-react";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { engineStatus, type EngineStatus } from "@/lib/voice/engine";
import { narrationClips, narrationLines, staleLines } from "@/lib/voice/narration";
import { loadOwnVoices, removeOwnVoice, type OwnVoice } from "@/lib/voice/ownVoices";
import { NATURAL, PACE, PAUSES, SPEAKING_STYLES, parseSpeaking, styleOf, type Speaking } from "@/lib/voice/speaking";
import { OwnVoiceForm } from "./OwnVoiceForm";
import { startNarration, stopNarration, useNarrationJob } from "./NarrationHost";

const btn = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-[11px] font-semibold text-ink hover:border-accent disabled:opacity-40";
const VOICE_KEY = "learn-studio.narration-voice.v1";

const SPEAKING_KEY = "learn-studio.narration-speaking.v1";
const row = "flex items-center justify-between gap-2 text-[11px] text-ink-muted";
const select = "max-w-[65%] rounded border border-edge bg-raised px-1 text-[11px] text-ink";

function saved(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function keep(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* the choice stays for this session */
  }
}

function savedSpeaking(): Speaking {
  try {
    return parseSpeaking(JSON.parse(saved(SPEAKING_KEY) ?? "null"));
  } catch {
    return NATURAL;
  }
}

export function NarrationSection({ canManageVoices = false }: { canManageVoices?: boolean }) {
  const { lesson, scene, canEdit } = useStudioScene();
  const job = useNarrationJob();
  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(() => saved(VOICE_KEY));
  const [speaking, setSpeaking] = useState<Speaking>(savedSpeaking);
  const [tuning, setTuning] = useState(false);
  const [mine, setMine] = useState<OwnVoice[]>([]);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(false);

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
  // Only the owner may speak with their own voice, so nobody else sees it here.
  useEffect(() => setMine(canManageVoices ? loadOwnVoices() : []), [canManageVoices]);

  const voices = status?.state === "ready" ? status.voices : [];
  const own = mine.find((v) => v.id === picked) ?? null;
  const voice = own ? own.id : picked && voices.includes(picked) ? picked : (voices[0] ?? null);
  const style = tuning ? null : styleOf(speaking);
  const lines = useMemo(() => narrationLines(scene, lesson?.concepts ?? []), [scene, lesson]);
  const stale = useMemo(() => (scene ? staleLines(scene, lines, voice, speaking) : []), [scene, lines, voice, speaking]);
  const made = narrationClips(scene).length > 0;

  const pickVoice = (id: string) => {
    setPicked(id);
    setRemoving(false);
    keep(VOICE_KEY, id);
  };
  const speak = (next: Speaking) => {
    setSpeaking(next);
    keep(SPEAKING_KEY, JSON.stringify(next));
  };

  const make = (again: boolean) => {
    if (status?.state === "ready") startNarration({ lines: again ? lines : stale, voice: own ?? voice, speaking, canAlign: status.canAlign });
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
          {(voices.length > 0 || mine.length > 0) && (
            <div className={row}>
              <label htmlFor="narration-voice">Voice</label>
              <select id="narration-voice" className={select} value={voice ?? ""} disabled={job.running} onChange={(e) => pickVoice(e.target.value)}>
                {mine.length > 0 && (
                  <optgroup label="My voice">
                    {mine.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {voices.length > 0 && (
                  <optgroup label="In the engine">
                    {voices.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          )}
          {canManageVoices && !adding && (
            <div className="flex justify-end gap-1.5">
              {own && (
                <button
                  type="button"
                  className={btn}
                  disabled={job.running}
                  onClick={() => {
                    if (!removing) return setRemoving(true);
                    setRemoving(false);
                    void removeOwnVoice(own.id)
                      .catch((err) => setProblem(err instanceof Error ? err.message : String(err)))
                      .then(() => setMine(loadOwnVoices()));
                  }}
                >
                  <Trash2 className="h-3 w-3" /> {removing ? "Confirm: delete its recording" : "Remove"}
                </button>
              )}
              <button type="button" className={btn} disabled={job.running} onClick={() => setAdding(true)}>
                <Plus className="h-3 w-3" /> Add my voice
              </button>
            </div>
          )}
          {adding && (
            <OwnVoiceForm
              onClose={() => setAdding(false)}
              onAdded={(v) => {
                setMine(loadOwnVoices());
                pickVoice(v.id);
                setAdding(false);
              }}
            />
          )}
          <div className={row}>
            <label htmlFor="narration-speaking">Speaking</label>
            <select
              id="narration-speaking"
              className={select}
              value={style?.id ?? "custom"}
              disabled={job.running}
              onChange={(e) => {
                const next = SPEAKING_STYLES.find((x) => x.id === e.target.value);
                setTuning(!next);
                if (next) speak(next.speaking);
              }}
            >
              {SPEAKING_STYLES.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
              <option value="custom">Custom</option>
            </select>
          </div>
          {!style &&
            ([
              ["pace", "Pace", PACE],
              ["pauses", "Pauses", PAUSES],
            ] as const).map(([key, label, range]) => (
              <label key={key} className={row}>
                <span>{label}</span>
                <input
                  type="range"
                  className="ms-auto w-1/2"
                  min={range.min}
                  max={range.max}
                  step={range.step}
                  value={speaking[key]}
                  disabled={job.running}
                  onChange={(e) => speak(parseSpeaking({ ...speaking, [key]: Number(e.target.value) }))}
                />
                <span className="w-9 text-end tabular-nums">{Math.round(speaking[key] * 100)}%</span>
              </label>
            ))}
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
