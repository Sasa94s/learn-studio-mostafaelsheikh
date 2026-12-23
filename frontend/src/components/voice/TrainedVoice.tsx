"use client";

/**
 * The long way to a voice: collecting 30 minutes of the owner's clean speech over as many sittings
 * as it takes, by reading lines, talking freely or adding recordings. Every clip is saved as soon
 * as it is made, so closing the wizard loses nothing.
 */
import { useMemo, useRef, useState } from "react";
import { Download, Mic, SkipForward, Square, Trash2, Undo2, Upload } from "lucide-react";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { formatDuration } from "@/components/recording/useRecording";
import { ACCEPTED_AUDIO } from "@/lib/audio/localAudio";
import { getMediaStore } from "@/lib/media/localStore";
import { CONSENT_LINE, trainingLines } from "@/lib/voice/readingLines";
import { PROBLEM_TEXT, decodeRecording, type TakeProblem } from "@/lib/voice/takes";
import { removeTrained, trainerStatus } from "@/lib/voice/trainer";
import {
  GOOD_TRAINING_MS,
  MIN_TRAINING_MS,
  TRAINING_SAMPLE_RATE,
  addTrainingAudio,
  createTrainingSet,
  exportTrainingSet,
  linesRead,
  loadTrainingSets,
  removeTrainingClip,
  removeTrainingSet,
  trainingMs,
  type AddedClips,
  type ClipSource,
  type TrainingSet,
} from "@/lib/voice/trainingSet";
import { TrainingStep } from "./TrainingStep";
import { useMicTake } from "./useMicTake";
import { LevelBar, PlayButton, messageOf, useSound, wizardButton as btn, wizardField as field, wizardPicked, wizardPrimary } from "./wizardParts";

const MAX_FILE_BYTES = 500 * 1024 * 1024;
const minutes = (ms: number) => Math.floor(ms / 60_000);

/** What came of a recording, in one sentence. */
function outcome({ added, refused }: AddedClips): string {
  const kept = added === 1 ? "1 clip added." : `${added} clips added.`;
  if (!refused.length) return added ? kept : "Nothing new: these clips are already here.";
  const why = [...new Set(refused)].map((p: TakeProblem) => PROBLEM_TEXT[p]).join(" ");
  return added ? `${kept} ${refused.length} left out. ${why}` : `Not added. ${why}`;
}

export function TrainedVoice({ onQuick }: { onQuick: () => void }) {
  const { lesson } = useStudioScene();
  const mic = useMicTake();
  const sound = useSound();
  const input = useRef<HTMLInputElement>(null);
  const [sets, setSets] = useState<TrainingSet[]>(loadTrainingSets);
  const [id, setId] = useState<string | null>(() => loadTrainingSets().at(-1)?.id ?? null);
  const [name, setName] = useState("My trained voice");
  const [way, setWay] = useState<"read" | "talk">("read");
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const [removing, setRemoving] = useState(false);

  const set = sets.find((s) => s.id === id) ?? null;
  const lines = useMemo(
    () => trainingLines((lesson?.concepts ?? []).flatMap((c) => (c.videoMeta?.scriptSegments ?? []).map((s) => s.spokenText))),
    [lesson]
  );
  const left = useMemo(() => {
    const done = set ? linesRead(set) : new Set<string>();
    return lines.filter((l) => !done.has(l));
  }, [lines, set]);
  // Skipped lines come back once the others are read.
  const line = left.find((l) => !skipped.includes(l)) ?? left[0] ?? null;
  const total = set ? trainingMs(set) : 0;
  const working = busy !== null || mic.recording;

  const run = async (what: string, fn: () => Promise<string | void>) => {
    setBusy(what);
    setMessage(null);
    try {
      const text = await fn();
      if (text) setMessage({ text, failed: false });
    } catch (err) {
      setMessage({ text: messageOf(err), failed: true });
    } finally {
      setBusy(null);
    }
  };
  const show = (next: TrainingSet) => {
    setSets(loadTrainingSets());
    setId(next.id);
  };
  const record = () => {
    sound.stop();
    setRemoving(false);
    void run("Opening the microphone…", mic.start);
  };
  const add = async (data: Blob, source: ClipSource, text: string | null = null) => {
    const result = await addTrainingAudio(set!.id, await decodeRecording(data, TRAINING_SAMPLE_RATE), source, text);
    show(result.set);
    return result;
  };
  const finish = (then: (data: Blob) => Promise<string | void>) =>
    void run("Checking the recording…", async () => {
      const data = await mic.stop();
      return data ? then(data) : undefined;
    });

  const recorder = (label: string, onDone: () => void, disabled = false) =>
    mic.recording ? (
      <>
        <button type="button" className={wizardPrimary} onClick={onDone}>
          <Square className="h-3 w-3" /> Done
        </button>
        <LevelBar level={mic.level} />
        <span className="tabular-nums" role="timer">
          {formatDuration(mic.elapsedMs)}
        </span>
      </>
    ) : (
      <button type="button" className={wizardPrimary} disabled={working || disabled} onClick={record}>
        <Mic className="h-3 w-3" /> {label}
      </button>
    );

  const status = (
    <>
      {busy && (
        <p role="status" className="text-accent">
          {busy}
        </p>
      )}
      {message && (
        <p role={message.failed ? "alert" : "status"} className="text-ink">
          {message.text}
        </p>
      )}
    </>
  );

  if (!set)
    return (
      <div className="space-y-3">
        <p className="text-ink-muted">
          Start with your agreement, in your own voice. It is kept with the recordings. Use the microphone you will use for the rest, in a quiet room.
        </p>
        <label className="block text-ink-muted">
          Name of the voice
          <input className={field} value={name} maxLength={40} disabled={working} onChange={(e) => setName(e.target.value)} />
        </label>
        <p dir="rtl" lang="ar" className="rounded-lg border border-edge p-3 text-lg leading-relaxed text-ink">
          {CONSENT_LINE}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {recorder("Read it aloud", () => finish(async (data) => show(await createTrainingSet(name, await decodeRecording(data, TRAINING_SAMPLE_RATE), CONSENT_LINE))), !name.trim())}
        </div>
        {status}
      </div>
    );

  const last = set.clips.at(-1);
  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-baseline justify-between">
          <span className="font-semibold">{set.name}</span>
          <span className="tabular-nums">
            {formatDuration(total)} of {formatDuration(GOOD_TRAINING_MS)}
          </span>
        </div>
        <div
          className="relative mt-1 h-2 overflow-hidden rounded bg-ground"
          role="progressbar"
          aria-label="Clean speech recorded"
          aria-valuemin={0}
          aria-valuemax={minutes(GOOD_TRAINING_MS)}
          aria-valuenow={Math.min(minutes(total), minutes(GOOD_TRAINING_MS))}
        >
          <span className="block h-full bg-accent" style={{ width: `${Math.min(100, (total / GOOD_TRAINING_MS) * 100)}%` }} />
        </div>
        <p className="mt-1 text-ink-muted">
          {total >= GOOD_TRAINING_MS
            ? "Enough for a good voice. More speech still helps, up to about three hours."
            : total >= MIN_TRAINING_MS
              ? `Enough for a first try. ${minutes(GOOD_TRAINING_MS - total) + 1} more minutes make it clearly better.`
              : `The first try needs ${minutes(MIN_TRAINING_MS)} minutes, and ${minutes(GOOD_TRAINING_MS)} is better. Every clip is saved, so stop and come back whenever you like.`}
        </p>
      </div>

      <div className="space-y-2 rounded-lg border border-edge p-3">
        <div role="tablist" aria-label="Ways to record" className="flex flex-wrap gap-1.5">
          {(
            [
              ["read", "Read lines"],
              ["talk", "Talk freely"],
            ] as const
          ).map(([value, label]) => (
            <button key={value} type="button" role="tab" aria-selected={way === value} disabled={working} onClick={() => setWay(value)} className={way === value ? wizardPicked : btn}>
              {label}
            </button>
          ))}
          <button type="button" className={`${btn} ms-auto`} disabled={working} onClick={() => input.current?.click()}>
            <Upload className="h-3 w-3" /> Add recordings
          </button>
          <input
            ref={input}
            type="file"
            accept={ACCEPTED_AUDIO}
            multiple
            className="hidden"
            aria-label="Recordings of my voice"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              if (!files.length) return;
              void run("Cutting the recordings into clips…", async () => {
                const all: { added: number; refused: TakeProblem[] } = { added: 0, refused: [] };
                for (const f of files) {
                  if (f.size > MAX_FILE_BYTES) throw new Error(`${f.name} is over 500 MB. Split it into parts of about 30 minutes.`);
                  const r = await add(f, "file");
                  all.added += r.added;
                  all.refused.push(...r.refused);
                }
                return outcome({ set, ...all });
              });
            }}
          />
        </div>

        {way === "talk" ? (
          <p className="text-ink">Explain anything you like for a few minutes, the way you do in a lesson. Pauses are fine: they are cut out.</p>
        ) : line ? (
          <p dir="auto" className="text-lg leading-relaxed text-ink">
            {line}
          </p>
        ) : (
          <p className="text-ink">You have read every line. Open another lesson for its script, or talk freely.</p>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          {way === "talk"
            ? recorder("Record", () => finish(async (data) => outcome(await add(data, "talk"))))
            : recorder(
                "Record this line",
                () => finish(async (data) => outcome(await add(data, "read", line))),
                !line
              )}
          {way === "read" && line && !mic.recording && (
            <button type="button" className={btn} disabled={working} onClick={() => setSkipped((s) => [...s.filter((l) => l !== line), line])}>
              <SkipForward className="h-3 w-3" /> Another line
            </button>
          )}
          {last && !mic.recording && (
            <>
              <PlayButton
                id={last.mediaId}
                label="Last clip"
                sound={sound}
                disabled={working}
                data={async () => {
                  const got = await getMediaStore().getMedia(last.mediaId);
                  if (got) return got.blob;
                  setMessage({ text: "This clip is not on this device.", failed: true });
                  throw new Error("missing");
                }}
              />
              <button
                type="button"
                className={btn}
                disabled={working}
                onClick={() => {
                  sound.stop();
                  void run("Removing…", async () => show(await removeTrainingClip(set.id, last.mediaId)));
                }}
              >
                <Undo2 className="h-3 w-3" /> Remove last clip
              </button>
            </>
          )}
        </div>
        {status}
      </div>

      <p className="text-ink-muted">
        Only your voice, please: a clip with someone else or music in it teaches the model that too, and the studio cannot tell them apart yet.
      </p>
      <TrainingStep set={set} busy={working} sound={sound} />
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          className={btn}
          disabled={working || total < MIN_TRAINING_MS}
          onClick={() =>
            void run("Packing the recordings…", async () => {
              const url = URL.createObjectURL(await exportTrainingSet(set));
              const a = document.createElement("a");
              a.href = url;
              a.download = `${set.name.replace(/[^\p{L}\p{N}]+/gu, "-")}-training.zip`;
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 60_000);
              return `${set.clips.length} clips saved.`;
            })
          }
        >
          <Download className="h-3 w-3" /> Save training files
        </button>
        <button type="button" className={btn} disabled={working} onClick={onQuick}>
          Make a quick copy meanwhile
        </button>
        <button
          type="button"
          className={`${btn} ms-auto`}
          disabled={working}
          onClick={() => {
            if (!removing) return setRemoving(true);
            setRemoving(false);
            sound.stop();
            void run("Removing…", async () => {
              // Applio keeps its own pieces of the recordings with a trained voice.
              const trained = (await trainerStatus())?.voices.filter((v) => v.setId === set.id) ?? [];
              if (trained.some((v) => v.epochs.length)) throw new Error("A voice was trained on these recordings. Delete it above first.");
              for (const v of trained) await removeTrained(v.id);
              await removeTrainingSet(set.id);
              const rest = loadTrainingSets();
              setSets(rest);
              setId(rest.at(-1)?.id ?? null);
            });
          }}
        >
          <Trash2 className="h-3 w-3" /> {removing ? `Confirm: delete all ${set.clips.length} clips` : "Delete these recordings"}
        </button>
      </div>
    </div>
  );
}
