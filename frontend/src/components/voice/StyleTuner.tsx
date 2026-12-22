"use client";

/** Makes a way of speaking from settings: how lively it is, its pace and its pauses. */
import { useEffect, useMemo, useState } from "react";
import { Play, Square } from "lucide-react";
import { freeName } from "@/lib/voice/manner";
import { addTunedStyle, type OwnVoice } from "@/lib/voice/ownVoices";
import { PACE, PAUSES, parseSpeaking } from "@/lib/voice/speaking";
import { kindOfEnergy, nearestStyle, speakingForEnergy, stylesByEnergy, type RankedStyle } from "@/lib/voice/tunedStyle";
import { errorText } from "./useNarrationChoice";

const btn = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-[11px] font-semibold text-ink hover:border-accent disabled:opacity-40";
const row = "flex items-center justify-between gap-2 text-[11px] text-ink-muted";

interface Props {
  voice: OwnVoice;
  /** Whether a line can be tried now, and what trying does: say a line with this voice, or stop. */
  canTry: boolean;
  trying: "speaking" | "playing" | null;
  onTry: (voice: OwnVoice) => void;
  onStop: () => void;
  onAdded: (voice: OwnVoice) => void;
  onClose: () => void;
}

export function StyleTuner({ voice, canTry, trying, onTry, onStop, onAdded, onClose }: Props) {
  const [ranked, setRanked] = useState<RankedStyle[] | null>(null);
  const [energy, setEnergy] = useState(0.5);
  const [speaking, setSpeaking] = useState(() => speakingForEnergy(0.5));
  /** Null until the owner writes a name: it follows the energy. */
  const [typed, setTyped] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    stylesByEnergy(voice).then(
      (r) => !gone && setRanked(r),
      (err) => !gone && setProblem(errorText(err))
    );
    return () => {
      gone = true;
    };
  }, [voice]);

  const base = useMemo(() => (ranked?.length ? nearestStyle(ranked, energy) : null), [ranked, energy]);
  const name = typed ?? freeName(kindOfEnergy(energy), voice.styles.map((s) => s.name));

  const save = () => {
    if (!base) return;
    try {
      onAdded(addTunedStyle(voice.id, base.id, { style: name, speaking }));
    } catch (err) {
      setProblem(errorText(err));
    }
  };

  return (
    <div className="space-y-1.5 rounded border border-accent p-2 text-[11px]" role="group" aria-label="Make a way of speaking from settings">
      <label className={row}>
        <span>Calm</span>
        <input
          type="range"
          className="min-w-0 flex-1"
          aria-label="Energy"
          min={0}
          max={1}
          step={0.05}
          value={energy}
          onChange={(e) => {
            const next = Number(e.target.value);
            setEnergy(next);
            setSpeaking(speakingForEnergy(next));
          }}
        />
        <span>Lively</span>
      </label>
      {(
        [
          ["pace", "Pace", PACE],
          ["pauses", "Pauses", PAUSES],
        ] as const
      ).map(([key, label, range]) => (
        <label key={key} className={row}>
          <span>{label}</span>
          <input
            type="range"
            className="ms-auto w-1/2"
            min={range.min}
            max={range.max}
            step={range.step}
            value={speaking[key]}
            onChange={(e) => setSpeaking(parseSpeaking({ ...speaking, [key]: Number(e.target.value) }))}
          />
          <span className="w-9 text-end tabular-nums">{Math.round(speaking[key] * 100)}%</span>
        </label>
      ))}
      {base && (
        <p className="text-ink-muted">
          The tone is from your recording <b className="text-ink">{base.name}</b>, the closest one. More recordings give more tones.
        </p>
      )}
      <label className="block text-ink-muted">
        Name
        <input className="mt-0.5 w-full rounded border border-edge bg-raised px-1.5 py-1 text-[11px] text-ink" value={name} maxLength={40} onChange={(e) => setTyped(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          className={btn}
          disabled={!base || trying === "speaking" || (!trying && !canTry)}
          onClick={() => (trying ? onStop() : base && onTry({ ...voice, styles: [{ ...base, speaking }] }))}
        >
          {trying === "playing" ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />} {trying === "playing" ? "Stop" : trying ? "Speaking…" : "Try it"}
        </button>
        <button type="button" className={btn} disabled={!base || !name.trim() || trying === "speaking"} onClick={save}>
          Save
        </button>
        <button type="button" className={btn} disabled={trying === "speaking"} onClick={onClose}>
          Cancel
        </button>
      </div>
      {problem && <p role="alert" className="text-ink">{problem}</p>}
    </div>
  );
}
