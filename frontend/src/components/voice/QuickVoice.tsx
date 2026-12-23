"use client";

/**
 * The quick way to a voice: one recording that the studio turns into ways of speaking by itself, or
 * one line read for each. Then hear the narrator say another sentence with each, and keep the ones
 * that sound right. Each kept clip becomes one style of the voice.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Mic, RefreshCw, Speech, Square, Trash2, Upload, Wand2 } from "lucide-react";
import type { VoiceModelKind } from "@/types/persona";
import { ACCEPTED_AUDIO } from "@/lib/audio/localAudio";
import { bytesToBase64, encodeWav } from "@/lib/audio/voicePreview";
import { stylesFromRecording } from "@/lib/voice/autoStyles";
import { engineStatus, releaseEngine, speak } from "@/lib/voice/engine";
import { speakableText, speakableWords } from "@/lib/voice/egyptianText";
import { MAX_REFERENCE_SEC, MIN_REFERENCE_SEC, REFERENCE_SAMPLE_RATE, STYLE_IDEAS, addOwnVoice, addVoiceStyle, type OwnVoice } from "@/lib/voice/ownVoices";
import { DELIVERIES, TEST_LINE } from "@/lib/voice/readingLines";
import { PROBLEM_TEXT, checkTake, decodeRecording, levelled, trimEnds, type TakeCheck } from "@/lib/voice/takes";
import { formatDuration } from "@/components/recording/useRecording";
import { useNarrationJob } from "./NarrationHost";
import { useMicTake } from "./useMicTake";
import { LevelBar, PlayButton, messageOf, useSound, wizardButton as btn, wizardField as field, wizardPicked, wizardPrimary } from "./wizardParts";

const RANGE = { minSec: MIN_REFERENCE_SEC, maxSec: MAX_REFERENCE_SEC };
const OTHER = "other";
/** Ids of the takes the studio made from one recording. */
const AUTO = "auto-";

interface Take {
  style: string;
  text: string;
  /** Trimmed and levelled, as the narrator gets it. */
  wav: Uint8Array;
  check: TakeCheck;
  /** The words the studio heard may not be what is said. */
  doubtful?: boolean;
  kind?: VoiceModelKind;
  /** The test line said with this take. */
  said?: ArrayBuffer;
}

/** A take can be used when it has a name and words, unless it cannot be sent to the engine; the rest are warnings. */
const usable = (t: Take) => !!t.style.trim() && !!t.text.trim() && !t.check.problems.some((p) => p === "silent" || p === "short" || p === "long");

function freeStyleName(voice: OwnVoice, name: string): string {
  const taken = new Set(voice.styles.map((s) => s.name.toLowerCase()));
  let free = name;
  for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${name} ${n}`;
  return free;
}

const blob = (wav: Uint8Array | ArrayBuffer) => new Blob([new Uint8Array(wav)], { type: "audio/wav" });

export function QuickVoice({ voice, onAdded, onUnsaved }: { voice?: OwnVoice; onAdded: (voice: OwnVoice) => void; onUnsaved: (unsaved: boolean) => void }) {
  const mic = useMicTake();
  const sound = useSound();
  const job = useNarrationJob();
  const input = useRef<HTMLInputElement>(null);
  const long = useRef<HTMLInputElement>(null);
  const [how, setHow] = useState<"auto" | "lines">("auto");
  /** What the one recording is: talking or singing. */
  const [recorded, setRecorded] = useState<VoiceModelKind>("speaking");
  const [open, setOpen] = useState(DELIVERIES[0].id);
  const [lineAt, setLineAt] = useState<Record<string, number>>({});
  const [ownStyle, setOwnStyle] = useState("");
  const [ownText, setOwnText] = useState("");
  const [takes, setTakes] = useState<Record<string, Take>>({});
  const [name, setName] = useState("My voice");
  const [own, setOwn] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [engineOn, setEngineOn] = useState<boolean | null>(null);
  const abort = useRef<AbortController | null>(null);
  /** The new voice, once its first way of speaking is saved. */
  const started = useRef<OwnVoice | null>(null);

  const made = useMemo(() => Object.entries(takes), [takes]);
  useEffect(() => onUnsaved(made.length > 0), [made.length, onUnsaved]);
  useEffect(() => {
    engineStatus().then((s) => setEngineOn(s.state === "ready"), () => setEngineOn(false));
  }, []);
  // Leaving stops the voice that is being made and gives its memory back, unless a narration needs it.
  const narrating = useRef(job.running);
  narrating.current = job.running;
  const spoke = useRef(false);
  useEffect(
    () => () => {
      abort.current?.abort();
      if (spoke.current && !narrating.current) void releaseEngine();
    },
    []
  );

  const delivery = DELIVERIES.find((d) => d.id === open) ?? null;
  const line = delivery ? delivery.lines[(lineAt[open] ?? 0) % delivery.lines.length] : ownText.replace(/\s+/g, " ").trim();
  const style = delivery ? delivery.label : ownStyle.replace(/\s+/g, " ").trim();
  const take = takes[open];
  const working = busy !== null || mic.recording;
  /** The name it will be saved under when the voice already has this way of speaking, else null. */
  const renamed = style && voice && freeStyleName(voice, style) !== style ? freeStyleName(voice, style) : null;

  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    setProblem(null);
    try {
      await fn();
    } catch (err) {
      if (!abort.current?.signal.aborted) setProblem(messageOf(err));
    } finally {
      setBusy(null);
    }
  };

  const keep = async (data: Blob) => {
    const raw = await decodeRecording(data, REFERENCE_SAMPLE_RATE);
    const check = checkTake(raw, RANGE);
    const clip = check.seconds ? levelled(trimEnds(raw)) : raw;
    setTakes((t) => ({ ...t, [open]: { style, text: line, wav: encodeWav(clip.samples, clip.sampleRate), check } }));
  };

  const makeStyles = (recording: Blob) => {
    const mine = new AbortController();
    abort.current = mine;
    // The engine may write the words, which loads a model too.
    spoke.current = true;
    return stylesFromRecording(recording, { taken: voice?.styles.map((s) => s.name), recorded, signal: mine.signal, onProgress: (message) => !mine.signal.aborted && setBusy(message) }).then(async (drafts) => {
      const found = await Promise.all(
        drafts.map(async (d, i): Promise<[string, Take]> => {
          const check = checkTake(await decodeRecording(d.file, REFERENCE_SAMPLE_RATE), RANGE);
          return [`${AUTO}${i}`, { style: d.name, text: d.text, wav: new Uint8Array(await d.file.arrayBuffer()), check, doubtful: d.doubtful, kind: recorded }];
        })
      );
      // A new recording replaces what the last one gave; lines read one by one stay.
      setTakes((t) => ({ ...Object.fromEntries(Object.entries(t).filter(([id]) => !id.startsWith(AUTO))), ...Object.fromEntries(found) }));
    });
  };

  const edit = (id: string, change: Partial<Pick<Take, "style" | "text">>) =>
    // Other words make another sound, so the test line has to be said again.
    setTakes((t) => ({ ...t, [id]: { ...t[id], ...change, ...(change.text === undefined ? {} : { said: undefined, doubtful: false }) } }));

  const drop = (id: string) => setTakes((t) => Object.fromEntries(Object.entries(t).filter(([k]) => k !== id)));

  const hear = (id: string, t: Take) =>
    run("Making the test line…", async () => {
      sound.stop();
      const own = new AbortController();
      abort.current = own;
      spoke.current = true;
      const said = await speak(speakableText(speakableWords(TEST_LINE)), { voice: null, reference: { wavBase64: bytesToBase64(t.wav), text: t.text } }, undefined, own.signal);
      setTakes((all) => (all[id] === t ? { ...all, [id]: { ...t, said } } : all));
      if (!own.signal.aborted) sound.play(`said-${id}`, blob(said));
    });

  const save = () =>
    run("Saving…", async () => {
      let saved = voice ?? started.current;
      for (const [id, t] of made.filter(([, x]) => usable(x))) {
        const clip = { style: saved ? freeStyleName(saved, t.style) : t.style, text: t.text, ownVoice: own, kind: t.kind, file: new File([blob(t.wav)], `${t.style}.wav`, { type: "audio/wav" }) };
        saved = saved ? await addVoiceStyle(saved.id, clip) : await addOwnVoice({ name, ...clip });
        // Kept one by one, so trying again after an error does not add it twice or start a second voice.
        started.current = saved;
        drop(id);
      }
      if (saved) onAdded(saved);
    });

  const record = (label: string) => (
    <button
      type="button"
      className={wizardPrimary}
      disabled={working || (how === "lines" && (!line || !style))}
      onClick={() => {
        sound.stop();
        void run("Opening the microphone…", mic.start);
      }}
    >
      <Mic className="h-3 w-3" /> {label}
    </button>
  );
  const recordingNow = (use: (data: Blob) => Promise<void>, doing: string) => (
    <>
      <button
        type="button"
        className={wizardPrimary}
        onClick={() =>
          void run(doing, async () => {
            const data = await mic.stop();
            if (data) await use(data);
          })
        }
      >
        <Square className="h-3 w-3" /> Done
      </button>
      <LevelBar level={mic.level} />
      <span className="tabular-nums" role="timer">
        {formatDuration(mic.elapsedMs)}
      </span>
    </>
  );
  const tools = (id: string, t: Take) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <PlayButton id={`take-${id}`} label="Your recording" sound={sound} data={() => blob(t.wav)} disabled={working} />
      {t.said ? (
        <PlayButton id={`said-${id}`} label="The narrator" sound={sound} data={() => blob(t.said!)} disabled={working} />
      ) : (
        usable(t) && (
          <button type="button" className={btn} disabled={working || !engineOn || job.running} onClick={() => void hear(id, t)}>
            <Speech className="h-3 w-3" /> Hear the narrator with it
          </button>
        )
      )}
      <button type="button" className={btn} disabled={working} onClick={() => drop(id)}>
        <Trash2 className="h-3 w-3" /> Discard
      </button>
    </div>
  );
  const engineNote = (
    <>
      {engineOn === false && <p className="text-ink-muted">The voice engine is not running, so the narrator cannot be heard now. The voice can still be saved.</p>}
      {engineOn && job.running && <p className="text-ink-muted">The narrator is busy with the lesson. You can hear it when that is done.</p>}
    </>
  );
  const auto = made.filter(([id]) => id.startsWith(AUTO));
  const good = made.filter(([, t]) => usable(t)).length;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="How to make the ways of speaking">
        {(
          [
            ["auto", "From one recording"],
            ["lines", "Line by line"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={how === id}
            disabled={working}
            onClick={() => {
              sound.stop();
              setProblem(null);
              setHow(id);
            }}
            className={how === id ? wizardPicked : btn}
          >
            {id === "auto" && <Wand2 className="h-3 w-3" />}
            {label}
          </button>
        ))}
      </div>

      {how === "auto" ? (
        <>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="What the recording is">
            {(["speaking", "singing"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={recorded === k} disabled={working} onClick={() => setRecorded(k)} className={recorded === k ? wizardPicked : btn}>
                {k === "speaking" ? "I am speaking" : "I am singing"}
              </button>
            ))}
          </div>
          <p className="text-ink-muted">
            {recorded === "speaking"
              ? "Talk for a minute or two the way you do in a lesson, or use a recording of you alone. The studio finds the different ways you speak in it, names each one and writes its words. The narrator copies the manner too."
              : "Sing without music, or use a recording of your singing alone. The studio keeps its clearest parts as singing styles, which work with singing voices only and are never picked automatically."}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {mic.recording ? (
              recordingNow(makeStyles, "Looking for the clearest parts…")
            ) : (
              <>
                {record(auto.length ? "Record another" : "Record")}
                <button type="button" className={btn} disabled={working} onClick={() => long.current?.click()}>
                  <Upload className="h-3 w-3" /> Use a recording
                </button>
              </>
            )}
            <input
              ref={long}
              type="file"
              accept={ACCEPTED_AUDIO}
              className="hidden"
              aria-label="Recording to find ways of speaking in"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void run("Looking for the clearest parts…", () => makeStyles(file));
              }}
            />
          </div>
          {auto.length > 0 && !mic.recording && (
            <>
              <p role="status" className="text-ink">
                {auto.length === 1 ? "One clip found." : `${auto.length} clips found, each with its way of speaking.`} The names are suggestions, and the words are what the computer heard: correct any that differ from the recording.
              </p>
              <ul className="space-y-2">
                {auto.map(([id, t]) => (
                  <li key={id} className="space-y-1.5 rounded-lg border border-edge p-3">
                    <label className="block text-ink-muted">
                      Way of speaking
                      <input className={field} value={t.style} maxLength={40} disabled={working} onChange={(e) => edit(id, { style: e.target.value })} />
                    </label>
                    <label className="block text-ink-muted">
                      What is said in it, word for word
                      <textarea dir="auto" rows={2} className={field} value={t.text} maxLength={600} disabled={working} onChange={(e) => edit(id, { text: e.target.value })} />
                    </label>
                    {t.doubtful && <p className="font-semibold text-accent">Check the words: they may not match the recording.</p>}
                    {tools(id, t)}
                  </li>
                ))}
              </ul>
              {engineNote}
            </>
          )}
        </>
      ) : (
        <>
          <p className="text-ink-muted">
            Read one line in each way you want the narrator to speak. One is enough to start, and you can add more to the voice later. The narrator copies your manner too, so read it the way the lesson should sound.
          </p>
          <div role="tablist" aria-label="Ways of speaking" className="flex flex-wrap gap-1.5">
            {[...DELIVERIES.map((d) => ({ id: d.id, label: d.label })), { id: OTHER, label: "Your own words" }].map((d) => (
              <button
                key={d.id}
                type="button"
                role="tab"
                aria-selected={open === d.id}
                disabled={working}
                onClick={() => {
                  sound.stop();
                  setProblem(null);
                  setOpen(d.id);
                }}
                className={open === d.id ? wizardPicked : btn}
              >
                {takes[d.id] && usable(takes[d.id]) && <CheckCircle2 className="h-3 w-3" aria-label="Recorded" />}
                {d.label}
              </button>
            ))}
          </div>

          <div className="space-y-2 rounded-lg border border-edge p-3">
            {delivery ? (
              <>
                <p className="text-ink-muted">
                  {delivery.hint}
                  {renamed && ` This voice already has it, so a new recording is saved as "${renamed}".`}
                </p>
                <p dir="rtl" lang="ar" className="text-lg leading-relaxed text-ink">
                  {line}
                </p>
              </>
            ) : (
              <>
                <label className="block text-ink-muted">
                  Way of speaking
                  <input className={field} value={ownStyle} maxLength={40} placeholder="Podcast" list="voice-style-ideas" disabled={working || !!take} onChange={(e) => setOwnStyle(e.target.value)} />
                </label>
                <datalist id="voice-style-ideas">
                  {STYLE_IDEAS.filter((idea) => !DELIVERIES.some((d) => d.label === idea)).map((idea) => (
                    <option key={idea} value={idea} />
                  ))}
                </datalist>
                <label className="block text-ink-muted">
                  What you will say, or what is said in your file, word for word
                  <textarea dir="auto" rows={3} className={field} value={ownText} maxLength={600} disabled={working || !!take} onChange={(e) => setOwnText(e.target.value)} />
                </label>
              </>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {mic.recording ? (
                recordingNow(keep, "Checking the recording…")
              ) : (
                <>
                  {record(take ? "Record again" : "Record")}
                  {delivery && !take && (
                    <button type="button" className={btn} disabled={working} onClick={() => setLineAt((l) => ({ ...l, [open]: (l[open] ?? 0) + 1 }))}>
                      <RefreshCw className="h-3 w-3" /> Another line
                    </button>
                  )}
                  {!delivery && (
                    <button type="button" className={btn} disabled={working || !line || !style} onClick={() => input.current?.click()}>
                      <Upload className="h-3 w-3" /> Use a file
                    </button>
                  )}
                  <input
                    ref={input}
                    type="file"
                    accept={ACCEPTED_AUDIO}
                    className="hidden"
                    aria-label="Recording of my voice"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) void run("Checking the recording…", () => keep(file));
                    }}
                  />
                </>
              )}
            </div>

            {take && !mic.recording && (
              <div className="space-y-1.5 border-t border-line pt-2">
                {take.check.problems.length ? (
                  <ul role="status" className="text-ink">
                    {take.check.problems.map((p) => (
                      <li key={p}>{PROBLEM_TEXT[p]}</li>
                    ))}
                  </ul>
                ) : (
                  <p role="status" className="flex items-center gap-1 text-ink">
                    <CheckCircle2 className="h-3.5 w-3.5 text-accent" /> Clear recording, {take.check.seconds.toFixed(1)} seconds.
                  </p>
                )}
                {tools(open, take)}
                {engineNote}
              </div>
            )}
          </div>
        </>
      )}

      {busy && (
        <p role="status" className="text-accent">
          {busy}
        </p>
      )}
      {problem && (
        <p role="alert" className="text-ink">
          {problem}
        </p>
      )}

      {!voice && (
        <label className="block text-ink-muted">
          Name of the voice
          <input className={field} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </label>
      )}
      <label className="flex items-start gap-1.5 text-ink">
        <input type="checkbox" className="mt-0.5" checked={own} onChange={(e) => setOwn(e.target.checked)} />
        This is my own voice, and I agree to AI speech being made with it.
      </label>
      <button type="button" className={wizardPrimary} disabled={working || !good || !own || (!voice && !name.trim())} onClick={() => void save()}>
        {voice ? "Add to the voice" : "Save the voice"}
        {good > 0 && ` (${good} ${good === 1 ? "way" : "ways"} of speaking)`}
      </button>
    </div>
  );
}
