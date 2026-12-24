"use client";

import React, { useState } from "react";
import { Archive, RotateCcw, Trash2 } from "lucide-react";
import type { AvatarProfile } from "@/types/avatar";
import { AvatarPortraitView } from "./AvatarPortraitView";

interface Props {
  /** Archived records, the latest first. */
  archived: AvatarProfile[];
  /** The private avatars in use, to name what a version belongs to. */
  current: AvatarProfile[];
  onRestore: (id: string) => Promise<void>;
  onDeleteForever: (id: string) => Promise<void>;
}

const day = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** The owner's avatar archive: private avatars that were removed, and earlier versions of the ones in use. */
export function PrivateAvatarArchive({ archived, current, onRestore, onDeleteForever }: Props) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setConfirming(null);
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="mt-3 rounded-lg border border-line bg-ground p-3 text-xs">
      <summary className="cursor-pointer font-semibold text-ink">
        <Archive className="me-1 inline h-3.5 w-3.5 text-accent" aria-hidden /> Avatar archive ({archived.length})
      </summary>
      <p className="mt-2 text-ink-muted">
        Removed avatars and earlier versions stay here. Bringing back an earlier version puts the one in use in the archive.
      </p>
      {error && (
        <p role="alert" className="mt-2 text-danger">
          {error}
        </p>
      )}
      {!archived.length && <p className="mt-2 text-ink-muted">Nothing in the archive yet.</p>}
      <ul className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2" aria-label="Archived avatars">
        {archived.map((a) => {
          const of = a.archive?.versionOf;
          return (
            <li key={a.id} className="flex flex-col rounded-lg border border-line bg-surface p-2">
              <AvatarPortraitView avatar={a} compact className="mb-1.5 aspect-square w-full rounded-md" />
              <strong className="truncate text-ink" title={a.name}>{a.name}</strong>
              <span className="text-[10px] text-ink-muted">
                {of ? `Earlier version of ${current.find((c) => c.id === of)?.name ?? "a removed avatar"}` : "Removed"} · {a.archive ? day(a.archive.at) : ""}
              </span>
              <span className="mt-auto flex flex-wrap gap-1 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(() => onRestore(a.id))}
                  className="inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3" /> Bring back
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => (confirming === a.id ? void run(() => onDeleteForever(a.id)) : setConfirming(a.id))}
                  className="inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-danger hover:border-danger disabled:opacity-50"
                >
                  <Trash2 className="h-3 w-3" /> {confirming === a.id ? "Confirm: delete for good" : "Delete for good"}
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
