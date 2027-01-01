"use client";

/**
 * Key phrases in the Cinema panel: a few words of the sentence, shown in the picture when they
 * are said. Each phrase is a clip on a "Key phrases" track, and every change is one undoable
 * step. See docs/Cinematic-Animation.md#key-phrases.
 */
import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { CinemaColor } from "@/types/cinema";
import type { Clip } from "@/types/timeline";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { PHRASE_ARROWS, PHRASE_COLORS, PHRASE_LIMITS, PHRASE_LOOKS, addPhrase, cueChoices, cueIndex, phraseClips, phraseLook, phraseWords, sceneWords, setPhrase, type PhraseArrow, type PhraseLookId, type PhrasePayload } from "@/lib/cinema/labels";
import { clipEnd, formatTimecode, removeClip } from "@/lib/timeline";
import { Check, Pick, Range, Section, Words, btn } from "../fields";

export function KeyPhrases() {
  const { scene, timeMs, setTimeMs, editScene, canEdit } = useStudioScene();
  const [openId, setOpenId] = useState<string | null>(null);
  const clips = phraseClips(scene);
  return (
    <Section title="Key phrases">
      <p className="text-ink-muted">A few words of the sentence, shown in the picture when the voice says them. Pick a look; it is added at the playhead and waits for the word said there.</p>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Key phrase look">
        {PHRASE_LOOKS.map((l) => (
          <button
            key={l.id}
            type="button"
            className={btn}
            disabled={!canEdit}
            title={`${l.note}. Added at the playhead.`}
            onClick={() => {
              if (!scene) return;
              const made = addPhrase(scene, l.id, timeMs);
              editScene(() => made.scene);
              setOpenId(made.clipId);
            }}
          >
            <Plus className="h-3 w-3" /> {l.label}
          </button>
        ))}
      </div>
      {clips.length ? (
        <ul className="space-y-1" aria-label="Key phrases of the scene">
          {clips.map((c) => (
            <li key={c.id} className="rounded border border-edge bg-raised">
              <div className="flex items-center gap-1 px-2 py-1">
                <button
                  type="button"
                  className="min-w-0 flex-1 truncate text-left text-ink"
                  aria-expanded={openId === c.id}
                  onClick={() => {
                    setOpenId(openId === c.id ? null : c.id);
                    // Settings make sense only while the phrase shows.
                    if (timeMs < c.startMs || timeMs >= clipEnd(c)) setTimeMs(c.startMs + Math.min(1500, c.durationMs * 0.7));
                  }}
                >
                  <span dir="auto">{c.payload.text || "(no words)"}</span> <span className="text-ink-muted">{phraseLook(c.payload.look).label}</span> <span className="font-mono text-ink-muted">{formatTimecode(c.startMs)}</span>
                </button>
                <button type="button" className="p-1 text-ink-muted hover:text-ink" disabled={!canEdit} aria-label={`Delete the phrase ${c.payload.text}`} onClick={() => editScene((s) => removeClip(s, c.id))}>
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
              {openId === c.id ? <PhraseSettings clip={c} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );
}

const START = "start";

function PhraseSettings({ clip }: { clip: Clip<"phrase"> }) {
  const { scene, editScene, canEdit } = useStudioScene();
  if (!scene) return null;
  const p = clip.payload;
  const look = phraseLook(p.look);
  const set = (patch: Partial<PhrasePayload>) => editScene((s) => setPhrase(s, clip.id, (old) => ({ ...old, ...patch })));
  const unset = (...keys: (keyof PhrasePayload)[]) =>
    editScene((s) =>
      setPhrase(s, clip.id, (old) => {
        const next = { ...old };
        for (const k of keys) delete next[k];
        return next;
      })
    );
  const choices = cueChoices(scene, clip);
  const at = p.cue ? cueIndex(p.cue, sceneWords(scene)) : -1;
  const found = choices.some((c) => c.wordIndex === at);
  const own = phraseWords(p.text);
  const placed = p.x !== undefined && p.y !== undefined;
  return (
    <div className="space-y-2 border-t border-edge p-2">
      <p className="text-ink-muted">{look.note}.</p>
      <Words label="Words" value={p.text} max={PHRASE_LIMITS.text} disabled={!canEdit} onCommit={(text) => set({ text })} />
      <Pick label="Look" value={p.look} options={PHRASE_LOOKS} disabled={!canEdit} onChange={(next) => set({ look: next as PhraseLookId })} />
      <Pick
        label="Comes in with the word"
        value={found ? String(at) : START}
        options={[{ id: START, label: "The start of its clip" }, ...choices.map((c) => ({ id: String(c.wordIndex), label: `${c.word}  ${formatTimecode(c.startMs)}` }))]}
        disabled={!canEdit}
        onChange={(v) => {
          const pick = choices.find((c) => String(c.wordIndex) === v);
          if (pick) set({ cue: { wordIndex: pick.wordIndex, word: pick.word } });
          else unset("cue");
        }}
      />
      {!choices.length ? (
        <p className="text-ink-muted">No word is said while this phrase is on. Make the voice in the Audio panel, or move the clip under the sentence.</p>
      ) : p.cue && !found ? (
        <p className="text-ink-muted">The word it waited for, “<span dir="auto">{p.cue.word}</span>”, is not said while its clip is on, so it comes in when the clip starts.</p>
      ) : null}
      {found ? <Range label="Ahead of the word" value={p.leadMs} min={PHRASE_LIMITS.leadMs[0]} max={PHRASE_LIMITS.leadMs[1]} step={20} unit=" ms" disabled={!canEdit} onCommit={(leadMs) => set({ leadMs })} /> : null}
      {look.oneByOne ? <Check label="Its words come one by one, with the voice when it says them" checked={p.oneByOne ?? true} disabled={!canEdit} onChange={(oneByOne) => set({ oneByOne })} /> : null}
      <Range label="Size" value={p.size} min={PHRASE_LIMITS.size[0]} max={PHRASE_LIMITS.size[1]} step={0.05} unit="×" disabled={!canEdit} onCommit={(size) => set({ size })} />
      <Range label="Tilt" value={p.tilt ?? look.tilt} min={PHRASE_LIMITS.tilt[0]} max={PHRASE_LIMITS.tilt[1]} step={1} unit="°" disabled={!canEdit} onCommit={(tilt) => set({ tilt })} />
      <Check label="Choose its place (otherwise the look's own)" checked={placed} disabled={!canEdit} onChange={(v) => (v ? set({ x: look.x, y: look.y }) : unset("x", "y"))} />
      {placed ? (
        <>
          <Range label="Across" value={p.x!} min={0} max={100} step={1} unit="%" disabled={!canEdit} onCommit={(x) => set({ x })} />
          <Range label="Down" value={p.y!} min={0} max={100} step={1} unit="%" disabled={!canEdit} onCommit={(y) => set({ y })} />
        </>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <Pick label={look.id === "two-tone" ? "Second colour" : "Colour"} value={p.color ?? look.color} options={PHRASE_COLORS} disabled={!canEdit} onChange={(color) => set({ color: color as CinemaColor })} />
        {look.id === "number" || look.id === "note" ? null : <Pick label="Letters" value={p.textColor ?? look.textColor} options={PHRASE_COLORS} disabled={!canEdit} onChange={(textColor) => set({ textColor: textColor as CinemaColor })} />}
      </div>
      {look.id === "two-tone" && own.length > 1 ? (
        <Pick label="Word in the second colour" value={String(p.accent ?? own.length - 1)} options={own.map((w, i) => ({ id: String(i), label: w }))} disabled={!canEdit} onChange={(v) => set({ accent: Number(v) })} />
      ) : null}
      {look.id === "tag" ? <Pick label="Arrow" value={p.arrow ?? "down-left"} options={PHRASE_ARROWS} disabled={!canEdit} onChange={(arrow) => set({ arrow: arrow as PhraseArrow })} /> : null}
      <p className="text-ink-muted">How long it stays is the length of its clip on the timeline.</p>
    </div>
  );
}
