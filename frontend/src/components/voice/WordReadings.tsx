"use client";

/** Audio panel: words the sentence does not settle ("أوصل": arrive or deliver), so the author picks instead of the narrator guessing. */
import { useMemo, useState, type ReactNode } from "react";
import type { Scene } from "@/types/timeline";
import type { NarrationLine } from "@/lib/voice/narration";
import { doubtsIn } from "@/lib/voice/senses";

interface Props {
  scene: Scene;
  lines: NarrationLine[];
  disabled: boolean;
  onPick: (segmentId: string, word: string, held: boolean) => void;
  tryButton: (line: NarrationLine, label?: string) => ReactNode;
}

export function WordReadings({ scene, lines, disabled, onPick, tryButton }: Props) {
  const found = useMemo(() => lines.flatMap((line) => doubtsIn(line.written, scene.readings?.[line.segmentId]).map((doubt) => ({ line, doubt }))), [lines, scene.readings]);
  // Picking the last word must not fold the list away: the pick and its Try button stay in sight.
  const [picking, setPicking] = useState(false);
  if (!found.length) return null;
  const open = found.filter((f) => f.doubt.picked === undefined).length;
  return (
    <details className="text-[11px]" open={open > 0 || picking}>
      <summary className="cursor-pointer text-ink">{open ? `Words with two readings (${open} to check)` : "Words with two readings"}</summary>
      <ul className="mt-1 space-y-2">
        {found.map(({ line, doubt }) => (
          <li key={`${line.segmentId} ${doubt.word}`} className="space-y-1">
            <p dir="rtl" className="text-ink-muted">
              {line.written}
            </p>
            <div role="group" aria-label={`Reading of ${doubt.word}`} className="flex flex-wrap items-center gap-1.5">
              <strong dir="rtl" className="text-ink">
                {doubt.word}
              </strong>
              {([false, true] as const).map((held) => {
                const meaning = held ? doubt.held : doubt.plain;
                return (
                  <button
                    key={String(held)}
                    type="button"
                    disabled={disabled}
                    aria-pressed={doubt.picked === held}
                    title={meaning.en}
                    onClick={() => {
                      setPicking(true);
                      onPick(line.segmentId, doubt.word, held);
                    }}
                    className={`rounded border px-2 py-1 disabled:opacity-40 ${doubt.picked === held ? "border-accent text-accent" : "border-edge bg-raised text-ink hover:border-accent"}`}
                  >
                    <span dir="rtl">{`${meaning.ar}${held ? " (بشدة)" : ""}`}</span>
                  </button>
                );
              })}
              {tryButton(line, `Try: ${line.written}`)}
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}
