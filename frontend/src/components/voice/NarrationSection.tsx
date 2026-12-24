"use client";

/** Audio panel: turns the scene's script into speech with the voice engine on this computer. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, FolderOpen, Play, Plus, RefreshCw, SlidersHorizontal, Speech, Square, Trash2 } from "lucide-react";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { AUTO_STYLE } from "@/lib/voice/autoStyle";
import { narrationClips, withLineStyle, type NarrationLine } from "@/lib/voice/narration";
import { DEFAULT_VOICE } from "@/lib/voice/engine";
import { withLineVoice } from "@/lib/voice/lineVoice";
import { narratorOf } from "@/lib/voice/narrator";
import { withReading } from "@/lib/voice/senses";
import { downloadBlob } from "@/lib/export/encode";
import { saveVoiceFile, voiceFileName } from "@/lib/voice/voiceFile";
import { removeOwnVoice, removeVoiceStyle, styleKind, type OwnVoice } from "@/lib/voice/ownVoices";
import { PACE, PAUSES, SPEAKING_STYLES, parseSpeaking, styleOf } from "@/lib/voice/speaking";
import { VOICES_SORTED, modelsFor, trainedKey, trainerStatus, type TrainerStatus } from "@/lib/voice/trainer";
import { stopNarration, tryLine, useNarrationJob } from "./NarrationHost";
import { useAutoVoiceWork } from "./AutoVoice";
import { LineVoices, versionsFor } from "./LineVoices";
import { StyleTuner } from "./StyleTuner";
import { VoiceFileForm } from "./VoiceFileForm";
import { errorText, useNarrationChoice } from "./useNarrationChoice";
import { VoiceWizard } from "./VoiceWizard";
import { WordReadings } from "./WordReadings";

const btn = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-[11px] font-semibold text-ink hover:border-accent disabled:opacity-40";
const row = "flex items-center justify-between gap-2 text-[11px] text-ink-muted";
const select = "max-w-[65%] rounded border border-edge bg-raised px-1 text-[11px] text-ink";

export function NarrationSection({ canManageVoices = false }: { canManageVoices?: boolean }) {
  const { scene, canEdit, video, setVideo } = useStudioScene();
  const job = useNarrationJob();
  const choice = useNarrationChoice(canManageVoices);
  const { status, check, problem, setProblem, canSpeak, voices, mine, readMine, own, voice, auto, manner, usualStyle, speaking, trained, kind, pickTrained, speak, lines, stale, narrator, byItself, setByItself } = choice;
  const self = useAutoVoiceWork();
  const [tuning, setTuning] = useState(false);
  const [adding, setAdding] = useState<"voice" | "style" | "settings" | "file" | null>(null);
  const [removing, setRemoving] = useState<"voice" | "style" | null>(null);
  /** The line being tried: getting its speech from the engine, or playing it. */
  const [trying, setTrying] = useState<{ segmentId: string; playing: boolean } | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const attempt = useRef(0);

  const [trainer, setTrainer] = useState<TrainerStatus | null>(null);
  useEffect(() => {
    // The trainer is optional: without it there is nothing to choose here.
    if (!canManageVoices || adding) return;
    const read = () => void trainerStatus().then(setTrainer, () => setTrainer(null));
    read();
    // Sorting a voice in the Voices panel moves it into or out of this list.
    window.addEventListener(VOICES_SORTED, read);
    return () => window.removeEventListener(VOICES_SORTED, read);
  }, [canManageVoices, adding]);
  // A singing style is only finished by a singing voice, and a speaking one by a speaking voice.
  const models = useMemo(() => modelsFor(trainer, kind), [trainer, kind]);
  const versions = useMemo(() => {
    const all = versionsFor(trainer, kind);
    return trained && !all.some((v) => trainedKey(v) === trainedKey(trained)) ? [trained, ...all] : all;
  }, [trainer, trained, kind]);

  const preset = tuning ? null : styleOf(speaking);
  const made = narrationClips(scene).length > 0;

  /** The default voice comes first, and shows even when it still has to be installed. */
  const inEngine = [DEFAULT_VOICE, ...voices.filter((v) => v !== DEFAULT_VOICE)];

  const pickVoice = (id: string) => {
    setRemoving(null);
    choice.pickVoice(id);
  };
  const pickStyle = (name: string) => {
    setRemoving(null);
    choice.pickStyle(name);
  };
  const setLineStyle = (segmentId: string, name: string | null) => {
    if (scene) setVideo({ ...video, scenes: video.scenes.map((s) => (s.id === scene.id ? withLineStyle(s, segmentId, name) : s)) });
  };
  const remove = (what: "voice" | "style") => {
    if (!own || !manner) return;
    if (removing !== what) return setRemoving(what);
    setRemoving(null);
    void (what === "voice" ? removeOwnVoice(own.id) : removeVoiceStyle(own.id, manner.id))
      .catch((err) => setProblem(errorText(err)))
      .then(readMine);
  };

  const stopTrying = useCallback(() => {
    attempt.current++;
    player.current?.pause();
    if (player.current) URL.revokeObjectURL(player.current.src);
    player.current = null;
    setTrying(null);
  }, []);
  useEffect(() => stopTrying, [stopTrying]);
  /** `as`: a voice that is not saved yet, instead of the chosen one. */
  const tryIt = async (line: NarrationLine, as?: OwnVoice) => {
    stopTrying();
    setProblem(null);
    const mineNow = attempt.current;
    setTrying({ segmentId: line.segmentId, playing: false });
    try {
      const wav = as
        ? await tryLine(line, narratorOf({ picked: as.id, pickedStyle: as.styles[0].name, speaking, voices, mine: [as], trained, owner: true }), null)
        : await tryLine(line, narrator, scene);
      if (attempt.current !== mineNow) return;
      const audio = new Audio(URL.createObjectURL(new Blob([wav], { type: "audio/wav" })));
      player.current = audio;
      audio.onended = stopTrying;
      setTrying({ segmentId: line.segmentId, playing: true });
      await audio.play();
    } catch (err) {
      if (attempt.current !== mineNow) return;
      stopTrying();
      setProblem(errorText(err));
    }
  };
  const busy = job.running || !!(trying && !trying.playing);

  const make = (again: boolean) => {
    stopTrying();
    choice.make(again ? lines : stale, again);
  };

  // Picking another version of the voice says the scene's lines in it at once.
  const switching = useRef(false);
  useEffect(() => {
    if (!switching.current || busy || !canSpeak) return;
    switching.current = false;
    if (made && canEdit && stale.length) choice.make(stale);
  });

  /** Says the line now, without adding it to the timeline. With a label it shows only the icon. */
  const tryButton = (line: NarrationLine, label?: string) => {
    const now = trying?.segmentId === line.segmentId ? trying : null;
    return (
      <button
        type="button"
        className={btn}
        aria-label={now?.playing ? "Stop trying" : label}
        disabled={busy || !canSpeak}
        onClick={() => (now ? stopTrying() : void tryIt(line))}
      >
        {now?.playing ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
        {!label && (now ? (now.playing ? "Stop" : "Speaking…") : "Try it")}
      </button>
    );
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
          <div className={row}>
            <label htmlFor="narration-voice">Voice</label>
            <select id="narration-voice" className={select} value={voice} disabled={busy} onChange={(e) => pickVoice(e.target.value)}>
              {mine.length > 0 && (
                <optgroup label="My voice">
                  {mine.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="In the engine">
                {inEngine.map((v) => (
                  <option key={v} value={v}>
                    {v === DEFAULT_VOICE ? `${v} (default)` : v}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
          {own && manner && (
            <div className={row}>
              <label htmlFor="narration-style">Speaking</label>
              <select id="narration-style" className={select} value={auto ? AUTO_STYLE : manner.name} disabled={busy} onChange={(e) => pickStyle(e.target.value)}>
                {own.styles.length > 1 && <option value={AUTO_STYLE}>Automatic, fits each line</option>}
                {(["speaking", "singing"] as const).map((k) => {
                  const styles = own.styles.filter((s) => styleKind(s) === k);
                  return (
                    styles.length > 0 && (
                      <optgroup key={k} label={k === "speaking" ? "Speaking" : "Singing"}>
                        {styles.map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name}
                          </option>
                        ))}
                      </optgroup>
                    )
                  );
                })}
              </select>
            </div>
          )}
          {canManageVoices && (trained || models.length > 0) && (
            <div className={row}>
              <label htmlFor="narration-trained">{kind === "singing" ? "Trained singing voice" : "Trained voice"}</label>
              <select id="narration-trained" className={select} value={trained ? trainedKey(trained) : ""} disabled={busy} onChange={(e) => {
                  switching.current = true;
                  pickTrained(versions.find((v) => trainedKey(v) === e.target.value) ?? null);
                }}>
                <option value="">Off</option>
                {versions.map((v) => (
                  <option key={trainedKey(v)} value={trainedKey(v)}>
                    {`${v.label}, ${v.epoch} rounds`}
                  </option>
                ))}
              </select>
            </div>
          )}
          {canManageVoices && kind === "singing" && trainer && !trained && !models.length && (
            <p className="text-[11px] text-ink-muted">No trained singing voice yet. Train one, or mark one as singing in the Voices panel.</p>
          )}
          {canManageVoices && (
            <div className="flex flex-wrap justify-end gap-1.5">
              {own && (
                <button type="button" className={btn} disabled={busy} onClick={() => setAdding("style")}>
                  <Plus className="h-3 w-3" /> Add a way of speaking
                </button>
              )}
              {own && (
                <button type="button" className={btn} disabled={busy} onClick={() => setAdding("settings")}>
                  <SlidersHorizontal className="h-3 w-3" /> Make one from settings
                </button>
              )}
              {own && manner && !auto && own.styles.length > 1 && (
                <button type="button" className={btn} disabled={busy} onClick={() => remove("style")}>
                  <Trash2 className="h-3 w-3" /> {removing === "style" ? "Confirm: delete this recording" : `Remove ${manner.name}`}
                </button>
              )}
              {own && (
                <button type="button" className={btn} disabled={busy} onClick={() => remove("voice")}>
                  <Trash2 className="h-3 w-3" /> {removing === "voice" ? "Confirm: delete all its recordings" : "Remove voice"}
                </button>
              )}
              {own && (
                <button
                  type="button"
                  className={btn}
                  title="Your recordings are in this file: keep it private"
                  onClick={() => void saveVoiceFile(own).then((f) => downloadBlob(f, voiceFileName(own))).catch((err) => setProblem(errorText(err)))}
                >
                  <Download className="h-3 w-3" /> Save voice file
                </button>
              )}
              <button type="button" className={btn} disabled={busy} onClick={() => setAdding("file")}>
                <FolderOpen className="h-3 w-3" /> Open voice file
              </button>
              <button type="button" className={btn} disabled={busy} onClick={() => setAdding("voice")}>
                <Plus className="h-3 w-3" /> Create a voice
              </button>
            </div>
          )}
          {adding === "settings" && own && (
            <StyleTuner
              voice={own}
              canTry={canSpeak && !busy}
              trying={trying ? (trying.playing ? "playing" : "speaking") : null}
              onTry={(v) => void tryIt(lines[0], v)}
              onStop={stopTrying}
              onClose={() => {
                stopTrying();
                setAdding(null);
              }}
              onAdded={(v) => {
                stopTrying();
                readMine();
                pickStyle(v.styles[v.styles.length - 1].name);
                setAdding(null);
              }}
            />
          )}
          {adding === "file" && (
            <VoiceFileForm
              onClose={() => setAdding(null)}
              onOpened={(v) => {
                readMine();
                pickVoice(v.id);
                pickStyle(AUTO_STYLE);
                setAdding(null);
              }}
            />
          )}
          {(adding === "voice" || adding === "style") && (
            <VoiceWizard
              voice={adding === "style" && own ? own : undefined}
              onClose={() => setAdding(null)}
              onAdded={(v) => {
                readMine();
                pickVoice(v.id);
                pickStyle(AUTO_STYLE);
                setAdding(null);
              }}
            />
          )}
          <div className={row}>
            <label htmlFor="narration-speaking">Pace and pauses</label>
            <select
              id="narration-speaking"
              className={select}
              value={preset?.id ?? "custom"}
              disabled={busy}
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
          {!preset &&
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
                  disabled={busy}
                  onChange={(e) => speak(parseSpeaking({ ...speaking, [key]: Number(e.target.value) }))}
                />
                <span className="w-9 text-end tabular-nums">{Math.round(speaking[key] * 100)}%</span>
              </label>
            ))}
          {own && own.styles.length > 1 && (
            <details className="text-[11px]">
              <summary className="cursor-pointer text-ink-muted">Speaking for each line</summary>
              <ul className="mt-1 max-h-48 space-y-1 overflow-y-auto">
                {lines.map((l) => (
                  <li key={l.segmentId} className="flex items-center gap-1.5">
                    <span dir="auto" className="min-w-0 flex-1 truncate text-ink" title={l.written}>
                      {l.written}
                    </span>
                    <select
                      className={select}
                      aria-label={`Speaking for: ${l.written}`}
                      value={(!scene?.lineVoices?.[l.segmentId] && own.styles.find((s) => s.name.toLowerCase() === scene?.lineStyles?.[l.segmentId]?.toLowerCase())?.name) || ""}
                      disabled={busy || !canEdit || !!scene?.lineVoices?.[l.segmentId]}
                      onChange={(e) => setLineStyle(l.segmentId, e.target.value || null)}
                    >
                      <option value="">{scene?.lineVoices?.[l.segmentId] ? "Advanced settings" : auto ? `Automatic: ${usualStyle(l)?.name}` : "Same as above"}</option>
                      {own.styles.filter((s) => styleKind(s) === kind).map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    {tryButton(l, `Try: ${l.written}`)}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {canManageVoices && scene && (
            <LineVoices
              scene={scene}
              lines={lines}
              mine={mine}
              trainer={trainer}
              lessonKind={kind}
              disabled={busy || !canEdit}
              onChange={(segmentId, set) => setVideo({ ...video, scenes: video.scenes.map((s) => (s.id === scene.id ? withLineVoice(s, segmentId, set) : s)) })}
              onProblem={setProblem}
              tryButton={tryButton}
              canMake={canSpeak && canEdit && !busy}
              onMake={(l) => {
                stopTrying();
                choice.make([l]);
              }}
            />
          )}
          {scene && (
            <WordReadings
              scene={scene}
              lines={lines}
              disabled={busy || !canEdit}
              onPick={(segmentId, word, held) => setVideo({ ...video, scenes: video.scenes.map((s) => (s.id === scene.id ? withReading(s, segmentId, word, held) : s)) })}
              tryButton={tryButton}
            />
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            {!job.running && tryButton(lines[0])}
            {job.running ? (
              <button type="button" className={btn} onClick={stopNarration}>
                <Square className="h-3 w-3" /> Stop
              </button>
            ) : (
              <>
                <button type="button" className={btn} disabled={busy || !canEdit || !canSpeak || !stale.length} onClick={() => make(false)}>
                  <Speech className="h-3 w-3" /> {made ? `Update the voice (${stale.length})` : "Make the voice"}
                </button>
                {made && (
                  <button type="button" className={btn} disabled={busy || !canEdit || !canSpeak} onClick={() => make(true)}>
                    <RefreshCw className="h-3 w-3" /> Make all again
                  </button>
                )}
              </>
            )}
            {!canSpeak && !job.running && (
              <button type="button" className={btn} onClick={() => void check(true)}>
                Check again
              </button>
            )}
          </div>
          <label className="flex items-center gap-1.5 text-[11px] text-ink">
            <input type="checkbox" checked={byItself} onChange={(e) => setByItself(e.target.checked)} />
            Make the voice of every open project by itself
          </label>
          {byItself && !job.running && self.message && <p role="status" className={self.state === "failed" ? "text-ink" : "text-accent"}>{self.message}</p>}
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
