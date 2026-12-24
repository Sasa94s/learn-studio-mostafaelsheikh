"use client";

/**
 * The Reaction sounds panel: hear the laughs, gasps, sighs and cheers that come with the studio and
 * put one at the playhead. Acted scenes pick theirs by themselves. See docs/Reaction-Sounds.md.
 */
import React, { useState } from "react";
import { Play, Plus, Square } from "lucide-react";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { Pick, btn, pressed } from "@/components/cinema/fields";
import { REACTIONS, REACTION_KINDS, REACTION_VOICES, addReaction, type ReactionKind, type ReactionVoice } from "@/lib/reactions/library";
import { useReactionPreview } from "./preview";

export function ReactionsPanel() {
  const { scene, timeMs, editScene, canEdit } = useStudioScene();
  const [kind, setKind] = useState<ReactionKind>("laugh");
  const [who, setWho] = useState<ReactionVoice | "all">("all");
  const { playing, problem, toggle } = useReactionPreview();
  const [added, setAdded] = useState<string | null>(null);
  const shown = REACTIONS.filter((r) => r.kind === kind && (who === "all" || r.who === who));
  return (
    <div className="space-y-2 text-xs" data-reactions-panel>
      <p className="text-ink-muted">Real people, recorded and free to publish. Hear one, then add it at the playhead. Acted scenes choose theirs by themselves.</p>
      <div role="group" aria-label="Kind of sound" className="flex flex-wrap gap-1">
        {REACTION_KINDS.map((k) => (
          <button key={k.id} type="button" className={pressed(kind === k.id)} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>
            {k.label}
          </button>
        ))}
      </div>
      <Pick label="Who" value={who} options={[{ id: "all" as const, label: "Everyone" }, ...REACTION_VOICES]} onChange={setWho} />
      <ul aria-label="Sounds" className="space-y-1">
        {shown.map((r) => (
          <li key={r.id} className="flex items-center gap-2 rounded border border-edge p-1.5">
            <button type="button" className={btn} aria-label={`${playing === r.id ? "Stop" : "Hear"} ${r.label}, ${r.who}`} onClick={() => toggle(r)}>
              {playing === r.id ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            </button>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-ink">
                {r.label} · <bdi>{r.arabic}</bdi>
              </span>
              <span className="block truncate text-ink-muted" title={r.source}>
                {REACTION_VOICES.find((v) => v.id === r.who)!.label} · {(r.durationMs / 1000).toFixed(1)} s · by {r.by}, CC0
              </span>
            </span>
            <button
              type="button"
              className={btn}
              aria-label={`Add ${r.label}, ${r.who}, at the playhead`}
              disabled={!scene || !canEdit}
              onClick={() => {
                editScene((s) => addReaction(s, r, timeMs));
                setAdded(`${r.label} is on the timeline at ${(timeMs / 1000).toFixed(1)} s.`);
              }}
            >
              <Plus className="h-3 w-3" /> Add
            </button>
          </li>
        ))}
        {shown.length ? null : <li className="text-ink-muted">None of these yet.</li>}
      </ul>
      {problem ? (
        <p role="alert" className="text-danger">
          {problem}
        </p>
      ) : added ? (
        <p role="status" className="text-ink">
          {added}
        </p>
      ) : null}
    </div>
  );
}
