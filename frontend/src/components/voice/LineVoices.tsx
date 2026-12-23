"use client";

/**
 * Advanced voice settings for single lines of the script (each is a caption on the timeline): a way of
 * speaking or singing, then a trained voice of that kind, and for singing the line sung by the owner.
 */
import { useRef, useState, type ReactNode } from "react";
import { Mic, Settings2, Speech, Square, Trash2, Upload } from "lucide-react";
import type { VoiceModelKind } from "@/types/persona";
import type { Scene } from "@/types/timeline";
import { ACCEPTED_AUDIO, importAudioFile } from "@/lib/audio/localAudio";
import { lineLacks, type LineVoice } from "@/lib/voice/lineVoice";
import type { NarrationLine } from "@/lib/voice/narration";
import { styleKind, type OwnVoice } from "@/lib/voice/ownVoices";
import { modelsFor, trainedKey, type TrainedChoice, type TrainerStatus } from "@/lib/voice/trainer";
import { errorText } from "./useNarrationChoice";
import { useMicTake } from "./useMicTake";

const btn = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-[11px] font-semibold text-ink hover:border-accent disabled:opacity-40";
const row = "flex items-center justify-between gap-2 text-[11px] text-ink-muted";
const select = "max-w-[65%] rounded border border-edge bg-raised px-1 text-[11px] text-ink";

/** Every version of the trained voices of one kind, the newest first. */
export const versionsFor = (trainer: TrainerStatus | null, kind: VoiceModelKind): TrainedChoice[] =>
  modelsFor(trainer, kind).flatMap((m) => m.epochs.map((epoch): TrainedChoice => ({ id: m.id, epoch, label: m.label, medianHz: m.medianHz, kind })).reverse());

/** The choices of the style list that are no recorded style. */
const LESSON = "";
const SING = "sing";

interface Props {
  scene: Scene;
  lines: NarrationLine[];
  mine: OwnVoice[];
  trainer: TrainerStatus | null;
  /** What the lesson's own style is. */
  lessonKind: VoiceModelKind;
  disabled: boolean;
  onChange: (segmentId: string, set: LineVoice | null) => void;
  onProblem: (message: string | null) => void;
  tryButton: (line: NarrationLine, label?: string) => ReactNode;
  canMake: boolean;
  onMake: (line: NarrationLine) => void;
}

export function LineVoices({ scene, lines, ...rest }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const line = lines.find((l) => l.segmentId === open);
  return (
    <details className="text-[11px]">
      <summary className="cursor-pointer text-ink-muted">Advanced settings for one caption</summary>
      <div className="mt-1 space-y-1.5">
        <select className="w-full rounded border border-edge bg-raised px-1 text-[11px] text-ink" dir="auto" aria-label="Caption" value={line ? open! : ""} onChange={(e) => setOpen(e.target.value || null)}>
          <option value="">Pick a caption…</option>
          {lines.map((l) => (
            <option key={l.segmentId} value={l.segmentId}>
              {`${scene.lineVoices?.[l.segmentId] ? "● " : ""}${l.written}`}
            </option>
          ))}
        </select>
        {line && <OneLine key={line.segmentId} {...rest} line={line} set={scene.lineVoices?.[line.segmentId] ?? null} />}
      </div>
    </details>
  );
}

function OneLine({ line, set, mine, trainer, lessonKind, disabled, onChange, onProblem, tryButton, canMake, onMake }: Omit<Props, "scene" | "lines"> & { line: NarrationLine; set: LineVoice | null }) {
  const mic = useMicTake();
  const input = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const kind = set?.kind ?? lessonKind;
  const singing = kind === "singing";
  const save = (next: LineVoice | null) => onChange(line.segmentId, next);

  const styles = mine.flatMap((v) => v.styles.map((s) => ({ value: `${v.id} ${s.id}`, voice: v.id, id: s.id, kind: styleKind(s), label: mine.length > 1 ? `${v.name}: ${s.name}` : s.name })));
  const style = set?.style ? `${set.style.voice} ${set.style.id}` : set?.kind === "singing" ? SING : LESSON;
  const pickStyle = (value: string) => {
    const picked = styles.find((s) => s.value === value);
    const next: LineVoice = picked ? { kind: picked.kind, style: { voice: picked.voice, id: picked.id } } : { kind: value === SING ? "singing" : lessonKind };
    // A trained voice of the other kind does not fit the new style; the recording waits for singing.
    if (set?.kind === next.kind) {
      if (set.trained !== undefined) next.trained = set.trained;
      if (set.sung) next.sung = set.sung;
    }
    save(value === LESSON && next.trained === undefined ? null : next);
  };

  const listed = versionsFor(trainer, kind);
  const chosen = set?.trained ?? null;
  const versions = chosen && !listed.some((v) => trainedKey(v) === trainedKey(chosen)) ? [chosen, ...listed] : listed;
  const pickTrained = (value: string) => {
    const { trained: _old, ...base } = set ?? { kind };
    void _old;
    if (value === "lesson") save(base.style || base.sung ? base : null);
    else save({ ...base, trained: value === "none" ? null : (versions.find((v) => trainedKey(v) === value) ?? null) });
  };

  const keep = async (data: Blob, name: string) => {
    setSaving(true);
    onProblem(null);
    try {
      const { ref } = await importAudioFile(new File([data], name, { type: data.type }), "recording");
      save({ ...(set ?? { kind }), kind: "singing", sung: ref });
    } catch (err) {
      onProblem(errorText(err));
    }
    setSaving(false);
  };
  const record = async () => {
    onProblem(null);
    try {
      if (!mic.recording) return await mic.start();
      const take = await mic.stop();
      if (take) await keep(take, "Sung caption.webm");
    } catch (err) {
      onProblem(errorText(err));
    }
  };

  const off = disabled || saving || mic.recording;
  const lacks = set && lineLacks(set);
  return (
    <div role="group" aria-label="Settings for this caption" className="space-y-1.5 rounded border border-edge p-2">
      <div className={row}>
        <label htmlFor="line-style">Style</label>
        <select id="line-style" className={select} value={style} disabled={off} onChange={(e) => pickStyle(e.target.value)}>
          <option value={LESSON}>Same as the lesson</option>
          {styles.some((s) => s.kind === "speaking") && (
            <optgroup label="Speaking">
              {styles.filter((s) => s.kind === "speaking").map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Singing">
            <option value={SING}>I sing it myself</option>
            {styles.filter((s) => s.kind === "singing").map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </optgroup>
          {set?.style && !styles.some((s) => s.value === style) && <option value={style}>A style that is not on this device</option>}
        </select>
      </div>
      <div className={row}>
        <label htmlFor="line-trained">{singing ? "Trained singing voice" : "Trained voice"}</label>
        <select
          id="line-trained"
          className={select}
          value={chosen ? trainedKey(chosen) : set?.trained === null || (singing && kind !== lessonKind) ? "none" : "lesson"}
          disabled={off}
          onChange={(e) => pickTrained(e.target.value)}
        >
          {kind === lessonKind && <option value="lesson">Same as the lesson</option>}
          <option value="none">{singing ? "None yet" : "Off"}</option>
          {versions.map((v) => (
            <option key={trainedKey(v)} value={trainedKey(v)}>
              {`${v.label}, ${v.epoch} rounds`}
            </option>
          ))}
        </select>
      </div>
      {!trainer && <p className="text-ink-muted">Trained voices show here while the voice trainer runs (voice-engine/start.sh).</p>}
      {trainer && singing && !versions.length && <p className="text-ink-muted">No trained singing voice yet. Mark one as singing in the Voices panel.</p>}
      {singing && (
        <div className="space-y-1">
          <p className="text-ink-muted">The narrator speaks and does not sing. Sing the line yourself: the trained voice keeps your melody and timing.</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" className={btn} disabled={disabled || saving} onClick={() => void record()}>
              {mic.recording ? <Square className="h-3 w-3" /> : <Mic className="h-3 w-3" />} {mic.recording ? `Stop (${Math.round(mic.elapsedMs / 1000)} s)` : set?.sung ? "Sing it again" : "Sing the line"}
            </button>
            <button type="button" className={btn} disabled={off} onClick={() => input.current?.click()}>
              <Upload className="h-3 w-3" /> Use a file
            </button>
            <input
              ref={input}
              type="file"
              accept={ACCEPTED_AUDIO}
              className="hidden"
              aria-label="Sung recording"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void keep(file, file.name);
              }}
            />
            {set?.sung && !mic.recording && <span className="text-ink">{`Sung, ${(set.sung.durationMs / 1000).toFixed(1)} s`}</span>}
          </div>
        </div>
      )}
      {lacks && <p role="status" className="text-accent">{lacks}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        {!lacks && !off && tryButton(line, "Try this caption")}
        <button type="button" className={btn} disabled={!canMake || off || !!lacks} onClick={() => onMake(line)}>
          <Speech className="h-3 w-3" /> Use it for this caption
        </button>
        {set && (
          <button type="button" className={btn} disabled={off} onClick={() => save(null)}>
            <Trash2 className="h-3 w-3" /> Back to the lesson&apos;s settings
          </button>
        )}
      </div>
      {!set && (
        <p className="flex items-center gap-1 text-ink-muted">
          <Settings2 className="h-3 w-3" /> This caption follows the lesson.
        </p>
      )}
    </div>
  );
}
