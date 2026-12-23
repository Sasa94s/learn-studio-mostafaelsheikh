"use client";

/** Chooses the sound after a line of an acted scene, and plays it. */
import React from "react";
import { Play, Square } from "lucide-react";
import { btn, field } from "@/components/cinema/fields";
import { REACTIONS, REACTION_KINDS, REACTION_VOICES, reactionById, reactionName } from "@/lib/reactions/library";
import { useReactionPreview } from "./preview";

export function ReactionPick({ label, value, disabled, onChange }: { label: string; value: string | undefined; disabled?: boolean; onChange: (id: string | undefined) => void }) {
  const { playing, problem, toggle } = useReactionPreview();
  const sound = reactionById(value);
  return (
    <div className="col-span-2">
      <span className="text-ink-muted">{label}</span>
      <div className="flex gap-1">
        <select aria-label={label} className={field} value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">Automatic, from the joke and the next mood</option>
          <option value="none">No sound</option>
          {REACTION_KINDS.map((k) => (
            <optgroup key={k.id} label={k.label}>
              {REACTIONS.filter((r) => r.kind === k.id).map((r) => (
                <option key={r.id} value={r.id}>
                  {REACTION_VOICES.find((v) => v.id === r.who)!.label}: {reactionName(r)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <button type="button" className={btn} aria-label={playing ? "Stop the sound" : "Hear the sound"} disabled={!sound} onClick={() => sound && toggle(sound)}>
          {playing ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
        </button>
      </div>
      {problem ? (
        <p role="alert" className="text-danger">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
