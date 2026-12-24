"use client";

/** The trained voices in this computer's Applio, and what each one is for: speaking or singing. */
import { useCallback, useEffect, useState } from "react";
import type { VoiceModelKind } from "@/types/persona";
import { VOICES_SORTED, loadTrainedChoice, setVoiceKind, trainerStatus } from "@/lib/voice/trainer";
import { pickTrained } from "@/components/voice/useNarrationChoice";

const NAMES = { speaking: "Speaking", singing: "Singing" } as const;

export function KindBadge({ kind }: { kind: VoiceModelKind | null }) {
  return <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${kind === "speaking" ? "border-accent text-accent" : "border-edge text-ink-muted"}`}>{kind ? NAMES[kind] : "Kind not set"}</span>;
}

interface Row {
  id: string;
  label: string;
  kind: VoiceModelKind | null;
  rounds: number | undefined;
  /** Recorded in the wizard, with the owner's spoken agreement. */
  recordedHere: boolean;
}

export function VoicesOnThisMac() {
  const [rows, setRows] = useState<Row[]>([]);
  const [asking, setAsking] = useState<{ id: string; kind: VoiceModelKind } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const read = useCallback(async () => {
    // The trainer is optional: without it there is nothing to list.
    const s = await trainerStatus().catch(() => null);
    setRows([
      ...(s?.voices ?? []).filter((v) => v.epochs.length).map((v): Row => ({ id: v.id, label: v.label, kind: v.kind ?? "speaking", rounds: v.epochs.at(-1), recordedHere: true })),
      ...(s?.others ?? []).map((v): Row => ({ id: v.id, label: v.id, kind: v.kind, rounds: v.epochs.at(-1), recordedHere: false })),
    ]);
  }, []);
  useEffect(() => void read(), [read]);

  const set = async (row: Row, kind: VoiceModelKind, ownVoice: boolean) => {
    setAsking(null);
    setBusy(true);
    setProblem(null);
    try {
      await setVoiceKind(row.id, kind, ownVoice);
      if (loadTrainedChoice()?.id === row.id) pickTrained(null);
      window.dispatchEvent(new Event(VOICES_SORTED));
      await read();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (!rows.length) return null;
  return (
    <div className="mb-3 rounded border border-line bg-ground p-3">
      <h3 className="font-semibold text-ink">Trained on this Mac</h3>
      <p className="mb-2 text-ink-muted">Lessons use speaking voices. A singing voice is offered only where a singing style is picked.</p>
      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center gap-2">
            <strong className="text-ink">{row.label}</strong>
            <KindBadge kind={row.kind} />
            <span className="text-ink-muted">
              {row.rounds} rounds{row.recordedHere ? "" : ", made in Applio"}
            </span>
            <span className="ms-auto flex gap-1.5" role="group" aria-label={`What ${row.label} is for`}>
              {(["speaking", "singing"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={row.kind === kind}
                  disabled={busy || row.kind === kind}
                  onClick={() => (row.recordedHere ? void set(row, kind, true) : setAsking({ id: row.id, kind }))}
                  className="rounded border border-edge px-2 py-1 text-ink hover:border-accent disabled:opacity-40"
                >
                  {NAMES[kind]}
                </button>
              ))}
            </span>
            {asking?.id === row.id && (
              <span className="flex w-full flex-wrap items-center gap-2 text-ink-body">
                Was this trained only on recordings of your own voice?
                <button type="button" disabled={busy} onClick={() => void set(row, asking.kind, true)} className="rounded border border-edge px-2 py-1 text-ink hover:border-accent">
                  Yes, set it as {NAMES[asking.kind].toLowerCase()}
                </button>
                <button type="button" onClick={() => setAsking(null)} className="rounded border border-edge px-2 py-1 text-ink hover:border-accent">
                  Cancel
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {problem && (
        <p role="alert" className="mt-2 text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
