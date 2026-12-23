"use client";

/**
 * Training a voice from the recordings collected in the wizard, with the trainer on this computer:
 * starting it, how far it is, and picking the best version by ear. The training goes on when the
 * wizard or the studio is closed.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, GraduationCap, HardDrive, Square, Trash2 } from "lucide-react";
import type { VoiceModelKind } from "@/types/persona";
import { releaseEngine } from "@/lib/voice/engine";
import { speakableText, speakableWords } from "@/lib/voice/egyptianText";
import { narratorOf } from "@/lib/voice/narrator";
import { loadOwnVoices } from "@/lib/voice/ownVoices";
import { TEST_LINE } from "@/lib/voice/readingLines";
import { NATURAL } from "@/lib/voice/speaking";
import {
  TRAINING_LENGTHS,
  continueTraining,
  fingerprintOf,
  guessHours,
  keepVersion,
  loadTrainedChoice,
  removeTrained,
  startTraining,
  stopTraining,
  trainedFinish,
  trainedKey,
  trainerStatus,
  type TrainedChoice,
  type TrainedModel,
  type TrainerStatus,
  type TrainingRun,
} from "@/lib/voice/trainer";
import { MIN_TRAINING_MS, trainingMs, type TrainingSet } from "@/lib/voice/trainingSet";
import { tryLine } from "./NarrationHost";
import { pickTrained } from "./useNarrationChoice";
import { PlayButton, messageOf, wizardButton as btn, wizardField as field, wizardPicked, wizardPrimary, type useSound } from "./wizardParts";

const POLL_MS = 5000;
const STAGES = { preparing: "Preparing the recordings", listening: "Listening to the voice", learning: "Learning" } as const;

export function duration(hours: number): string {
  const min = Math.max(1, Math.round(hours * 60));
  if (min < 90) return `${min} min`;
  return `${Math.round(hours * 2) / 2} hours`;
}

function Progress({ run, minutes }: { run: TrainingRun; minutes: number }) {
  const left = run.epochs - run.epoch;
  const hours = run.secondsPerEpoch ? (run.secondsPerEpoch * left) / 3600 : guessHours(minutes * 60_000, left);
  return (
    <>
      <div className="flex items-baseline justify-between">
        <span role="status" className="text-accent">
          {run.stopping ? "Saving, then stopping…" : `${STAGES[run.stage ?? "learning"]}…`}
        </span>
        <span className="tabular-nums">
          {run.epoch} of {run.epochs} rounds, about {duration(hours)} left
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded bg-ground" role="progressbar" aria-label="Training" aria-valuemin={0} aria-valuemax={run.epochs} aria-valuenow={run.epoch}>
        <span className="block h-full bg-accent" style={{ width: `${(run.epoch / run.epochs) * 100}%` }} />
      </div>
      <p className="text-ink-muted">You can close this window and the studio. Leave the Mac on and plugged in.</p>
    </>
  );
}

export function TrainingStep({ set, busy, sound }: { set: TrainingSet; busy: boolean; sound: ReturnType<typeof useSound> }) {
  /** undefined: not asked yet; null: not running. */
  const [status, setStatus] = useState<TrainerStatus | null | undefined>(undefined);
  const [rounds, setRounds] = useState<number>(200);
  const [kind, setKind] = useState<VoiceModelKind>("speaking");
  const [doing, setDoing] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [chosen, setChosen] = useState<TrainedChoice | null>(loadTrainedChoice);
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [sure, setSure] = useState<string | null>(null);
  const [fingerprint, setFingerprint] = useState<string | null>(null);
  /** The test line as the narrator says it, once: every version is heard on the same speech. */
  const said = useRef<Promise<ArrayBuffer> | null>(null);

  const read = useCallback(async () => {
    try {
      setStatus(await trainerStatus());
    } catch (err) {
      setProblem(messageOf(err));
      setStatus(null);
    }
  }, []);
  useEffect(() => void read(), [read]);
  const running = status?.run?.state === "running";
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => void read(), POLL_MS);
    return () => clearInterval(timer);
  }, [running, read]);
  useEffect(() => {
    let live = true;
    void fingerprintOf(set).then((f) => live && setFingerprint(f));
    return () => {
      live = false;
    };
  }, [set]);
  useEffect(() => () => void (said.current && releaseEngine()), []);

  const run = async (what: string, fn: () => Promise<unknown>) => {
    setSure(null);
    setDoing(what);
    setProblem(null);
    try {
      await fn();
    } catch (err) {
      setProblem(messageOf(err));
    } finally {
      setDoing(null);
      await read();
    }
  };

  const speech = trainingMs(set);
  const voices = (status?.voices ?? []).filter((v) => v.setId === set.id);
  const current = voices.find((v) => v.fingerprint === fingerprint);
  const last = status?.run && voices.some((v) => v.id === status.run!.voice) ? status.run : null;
  const off = busy || doing !== null;
  const lowSpace = !!status && status.freeMb !== null && status.freeMb < status.needMb;

  const choice = (v: TrainedModel, epoch: number): TrainedChoice => ({ id: v.id, epoch, label: v.label, medianHz: v.medianHz, kind: v.kind });
  const hear = async (c: TrainedChoice) => {
    setProblem(null);
    setDoing("Speaking…");
    try {
      const own = loadOwnVoices()[0] ?? null;
      said.current ??= tryLine(
        { segmentId: "test", shotCode: "", written: TEST_LINE, words: speakableWords(TEST_LINE), spoken: speakableText(speakableWords(TEST_LINE)) },
        narratorOf({ picked: own?.id ?? null, pickedStyle: own?.styles[0].name ?? null, speaking: NATURAL, voices: [], mine: own ? [own] : [], trained: null }),
        null
      );
      const wav = await said.current.catch((err) => {
        said.current = null;
        throw err;
      });
      return new Blob([await trainedFinish(c, !!own)(wav)], { type: "audio/wav" });
    } catch (err) {
      setProblem(messageOf(err));
      throw err;
    } finally {
      setDoing(null);
    }
  };

  if (status === undefined) return null;
  return (
    <section aria-label="Training" className="space-y-2 rounded-lg border border-edge p-3">
      <h3 className="flex items-center gap-1.5 font-semibold">
        <GraduationCap className="h-3.5 w-3.5 text-accent" /> Train the voice
      </h3>

      {!status ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 text-ink-muted">The voice trainer is not running on this computer. Start it with voice-engine/start.sh. It needs Applio on this Mac.</p>
          <button type="button" className={btn} onClick={() => void read()}>
            Check again
          </button>
        </div>
      ) : (
        <>
          {running && last ? (
            <>
              <Progress run={last} minutes={voices.find((v) => v.id === last.voice)?.minutes ?? 0} />
              <button type="button" className={btn} disabled={off || last.stopping} onClick={() => void run("Stopping…", () => stopTraining())}>
                <Square className="h-3 w-3" /> Stop
              </button>
            </>
          ) : running ? (
            <p className="text-ink-muted">Another voice is being trained. This one can start after it.</p>
          ) : status.problem ? (
            <p className="text-ink">{status.problem}</p>
          ) : speech < MIN_TRAINING_MS ? (
            <p className="text-ink-muted">Opens when {MIN_TRAINING_MS / 60_000} minutes are recorded.</p>
          ) : current && !current.canContinue && current.epochs.length ? (
            <p className="text-ink-muted">These recordings are trained. Add more to train a new voice from all of them.</p>
          ) : (
            <>
              {!current && (
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="What the recordings are">
                  {(["speaking", "singing"] as const).map((k) => (
                    <button key={k} type="button" aria-pressed={kind === k} disabled={off} className={kind === k ? wizardPicked : btn} onClick={() => setKind(k)}>
                      {k === "speaking" ? "A speaking voice" : "A singing voice"}
                    </button>
                  ))}
                  <span className="text-ink-muted">{kind === "speaking" ? "Learns from speech, for lessons." : "Learns from songs. It is offered for singing styles only."}</span>
                </div>
              )}
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="How long to train">
                {TRAINING_LENGTHS.map((l) => (
                  <button key={l.rounds} type="button" aria-pressed={rounds === l.rounds} disabled={off || (current?.epochs.at(-1) ?? 0) >= l.rounds} className={rounds === l.rounds ? wizardPicked : btn} onClick={() => setRounds(l.rounds)}>
                    {l.label}: about {duration(guessHours(speech, l.rounds - (current?.epochs.at(-1) ?? 0)))}
                  </button>
                ))}
              </div>
              <p className="text-ink-muted">
                A version is kept every 10 rounds, so you can listen while it learns and stop when it sounds right. More is not always better.
                {lowSpace && !current?.canContinue && ` It needs ${(status.needMb / 1000).toFixed(1)} GB of free space, and ${(status.freeMb! / 1000).toFixed(1)} GB is free.`}
              </p>
              <button
                type="button"
                className={wizardPrimary}
                disabled={off || (lowSpace && !current?.canContinue) || (current?.epochs.at(-1) ?? 0) >= rounds}
                onClick={() => void run("Sending the recordings…", () => startTraining(set, rounds, voices, (done, total) => setDoing(`Sending recording ${done + 1} of ${total}…`), undefined, kind))}
              >
                <GraduationCap className="h-3 w-3" /> {current?.epochs.length ? "Continue the training" : "Train my voice"}
              </button>
            </>
          )}
          {last && !running && last.message && (
            <p role={last.state === "failed" ? "alert" : "status"} className="text-ink">
              {last.message}
            </p>
          )}

          {voices
            .filter((v) => v.epochs.length)
            .map((v) => {
              const epoch = picked[v.id] && v.epochs.includes(picked[v.id]) ? picked[v.id] : v.epochs[v.epochs.length - 1];
              const c = choice(v, epoch);
              const used = !!chosen && trainedKey(chosen) === trainedKey(c);
              const learning = running && status.run?.voice === v.id;
              return (
                <div key={v.id} className="flex flex-wrap items-end gap-1.5 border-t border-edge pt-2">
                  <label className="text-ink-muted">
                    {v.kind === "singing" && "Singing. "}
                    {v.fingerprint === fingerprint ? "Version" : `Version from ${v.minutes} minutes`}
                    <select className={field} value={epoch} disabled={off} onChange={(e) => setPicked({ ...picked, [v.id]: Number(e.target.value) })}>
                      {v.epochs.map((e) => (
                        <option key={e} value={e}>
                          {e} rounds
                        </option>
                      ))}
                    </select>
                  </label>
                  <PlayButton id={trainedKey(c)} label="Hear it" sound={sound} disabled={off} data={() => hear(c)} />
                  <button
                    type="button"
                    className={used ? wizardPicked : btn}
                    aria-pressed={used}
                    disabled={off}
                    onClick={() => {
                      const next = used ? null : c;
                      pickTrained(next);
                      setChosen(next);
                    }}
                  >
                    <Check className="h-3 w-3" /> {used ? "The narrator uses it" : "Use in the narrator"}
                  </button>
                  {!learning && (v.epochs.length > 1 || v.canContinue) && (
                    <button type="button" className={btn} disabled={off} onClick={() => (sure === `keep-${v.id}` ? void run("Freeing space…", () => keepVersion(v.id, epoch)) : setSure(`keep-${v.id}`))}>
                      <HardDrive className="h-3 w-3" /> {sure === `keep-${v.id}` ? `Confirm: keep only ${epoch}, no more training` : "Keep only this"}
                    </button>
                  )}
                  {!learning && !running && v.canContinue && v.fingerprint !== fingerprint && v.epochs[v.epochs.length - 1] < rounds && (
                    <button type="button" className={btn} disabled={off} onClick={() => void run("Starting…", () => continueTraining(v.id, rounds))}>
                      Continue to {rounds}
                    </button>
                  )}
                  {!learning && (
                    <button
                      type="button"
                      className={btn}
                      disabled={off}
                      onClick={() => {
                        if (sure !== v.id) return setSure(v.id);
                        void run("Deleting…", async () => {
                          await removeTrained(v.id);
                          if (chosen?.id === v.id) {
                            pickTrained(null);
                            setChosen(null);
                          }
                        });
                      }}
                    >
                      <Trash2 className="h-3 w-3" /> {sure === v.id ? "Confirm: delete this trained voice" : "Delete"}
                    </button>
                  )}
                </div>
              );
            })}
        </>
      )}
      {doing && (
        <p role="status" className="text-accent">
          {doing}
        </p>
      )}
      {problem && (
        <p role="alert" className="text-ink">
          {problem}
        </p>
      )}
    </section>
  );
}
