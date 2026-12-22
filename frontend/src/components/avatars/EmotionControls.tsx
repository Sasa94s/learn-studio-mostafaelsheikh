"use client";

/** Which emotions the presenter may show and how strong: used by the avatar and by a performance clip. */
import React from "react";
import type { EmotionSettings } from "@/types/animationScript";
import { ADJUSTABLE_EMOTIONS, EMOTION_LABELS, MAX_EMOTION_LEVEL, emotionLevel } from "@/lib/avatars/emotions";

const percent = (v: number) => (v === 0 ? "Off" : `${Math.round(v * 100)}%`);

function Level({ label, value, disabled, onChange }: { label: string; value: number; disabled?: boolean; onChange: (v: number) => void }) {
  // Saved when the slider is let go, so a drag is a single undo step.
  const [draft, setDraft] = React.useState<number | null>(null);
  const shown = draft ?? value;
  const commit = () => {
    if (draft !== null && draft !== value) onChange(draft);
    setDraft(null);
  };
  return (
    <label className="block">
      <span className="flex justify-between text-ink-muted">
        <span>{label}</span>
        <span className="font-mono tabular-nums">{percent(shown)}</span>
      </span>
      <input
        type="range"
        min={0}
        max={MAX_EMOTION_LEVEL}
        step={0.05}
        value={shown}
        disabled={disabled}
        onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        aria-label={label}
        aria-valuetext={percent(shown)}
        className="w-full accent-accent"
      />
    </label>
  );
}

interface Props {
  value: EmotionSettings;
  disabled?: boolean;
  /** Only the sliders, in short rows, where the mode is picked elsewhere (the timeline's tools). */
  slidersOnly?: boolean;
  onChange: (s: EmotionSettings) => void;
}

export function EmotionControls({ value, disabled, slidersOnly, onChange }: Props) {
  const sliders = (
    <div className={slidersOnly ? "grid grid-cols-3 gap-x-4 gap-y-1 lg:grid-cols-6" : "grid grid-cols-1 gap-3 md:grid-cols-3"}>
      <Level label="Overall strength" value={value.strength} disabled={disabled} onChange={(strength) => onChange({ ...value, strength })} />
      {value.mode === "custom" &&
        ADJUSTABLE_EMOTIONS.map((e) => (
          <Level
            key={e}
            label={EMOTION_LABELS[e]}
            value={emotionLevel(e, value)}
            disabled={disabled}
            onChange={(v) => onChange({ ...value, levels: { ...value.levels, [e]: v } })}
          />
        ))}
    </div>
  );
  if (slidersOnly) return sliders;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-4" role="radiogroup" aria-label="Emotions">
        {(["auto", "custom"] as const).map((mode) => (
          <label key={mode} className="inline-flex items-center gap-1 text-ink">
            <input type="radio" checked={value.mode === mode} disabled={disabled} onChange={() => onChange({ ...value, mode })} />
            {mode === "auto" ? "Auto, for teaching" : "Custom"}
          </label>
        ))}
      </div>
      <p className="text-ink-muted">
        {value.mode === "auto"
          ? "Each phrase gets the emotion chosen from its meaning. Sadness is off: an error or a problem looks serious."
          : "Set how strong each emotion is. An emotion that is off is replaced by the nearest one that is on."}
      </p>
      {sliders}
    </div>
  );
}
