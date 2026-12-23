"use client";

/** Opens a saved voice file, after the owner confirms that the voice is theirs. */
import { useState } from "react";
import { VOICE_FILE_EXTENSION, openVoiceFile } from "@/lib/voice/voiceFile";
import type { OwnVoice } from "@/lib/voice/ownVoices";
import { errorText } from "./useNarrationChoice";

const btn = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-[11px] font-semibold text-ink hover:border-accent disabled:opacity-40";

export function VoiceFileForm({ onOpened, onClose }: { onOpened: (voice: OwnVoice) => void; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [mine, setMine] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const open = async () => {
    if (!file) return;
    setBusy(true);
    setProblem(null);
    try {
      onOpened((await openVoiceFile(file, mine)).voice);
    } catch (err) {
      setProblem(errorText(err));
      setBusy(false);
    }
  };

  return (
    <div className="space-y-1.5 rounded border border-accent p-2 text-[11px]" role="group" aria-label="Open a voice file">
      <label className="block text-ink-muted">
        Voice file
        <input type="file" accept={VOICE_FILE_EXTENSION} className="mt-0.5 block w-full text-[11px] text-ink" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <label className="flex items-start gap-1.5 text-ink">
        <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
        Every recording in this file is my own voice, and I agree to it being imitated for my lessons.
      </label>
      <div className="flex gap-1.5">
        <button type="button" className={btn} disabled={!file || !mine || busy} onClick={() => void open()}>
          {busy ? "Opening…" : "Open"}
        </button>
        <button type="button" className={btn} disabled={busy} onClick={onClose}>
          Cancel
        </button>
      </div>
      {problem && <p role="alert" className="text-ink">{problem}</p>}
    </div>
  );
}
