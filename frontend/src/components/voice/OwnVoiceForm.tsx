"use client";

/** Adds the owner's own voice to the narrator from a short recording and what is said in it. */
import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { ACCEPTED_AUDIO } from "@/lib/audio/localAudio";
import { MAX_REFERENCE_SEC, MIN_REFERENCE_SEC, addOwnVoice, type OwnVoice } from "@/lib/voice/ownVoices";

const field = "mt-0.5 w-full rounded border border-edge bg-raised px-1.5 py-1 text-[11px] text-ink";
const btn = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-[11px] font-semibold text-ink hover:border-accent disabled:opacity-40";

export function OwnVoiceForm({ onAdded, onClose }: { onAdded: (voice: OwnVoice) => void; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [own, setOwn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const add = async () => {
    if (!file) return;
    setBusy(true);
    setProblem(null);
    try {
      onAdded(await addOwnVoice({ name, text, ownVoice: own, file }));
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div className="space-y-1.5 rounded border border-accent p-2 text-[11px]" role="group" aria-label="Add my voice">
      <p className="text-ink-muted">
        A clear recording of you alone, {MIN_REFERENCE_SEC} to {MAX_REFERENCE_SEC} seconds. The narrator copies your voice and the way you speak in it. The recording stays on this computer.
      </p>
      <button type="button" className={btn} disabled={busy} onClick={() => input.current?.click()}>
        <Upload className="h-3 w-3" /> {file ? file.name : "Pick a recording"}
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED_AUDIO}
        className="hidden"
        aria-label="Recording of my voice"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = "";
          if (picked) setFile(picked);
        }}
      />
      <label className="block text-ink-muted">
        Name
        <input className={field} value={name} maxLength={40} placeholder="My voice, calm" onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="block text-ink-muted">
        What you say in it, word for word
        <textarea dir="auto" rows={2} className={field} value={text} maxLength={600} onChange={(e) => setText(e.target.value)} />
      </label>
      <label className="flex items-start gap-1.5 text-ink">
        <input type="checkbox" className="mt-0.5" checked={own} onChange={(e) => setOwn(e.target.checked)} />
        This is my own voice, and I agree to AI speech being made with it.
      </label>
      <div className="flex gap-1.5">
        <button type="button" className={btn} disabled={busy || !file || !own || !name.trim() || !text.trim()} onClick={() => void add()}>
          {busy ? "Adding…" : "Add voice"}
        </button>
        <button type="button" className={btn} disabled={busy} onClick={onClose}>
          Cancel
        </button>
      </div>
      {problem && <p role="alert" className="text-ink">{problem}</p>}
    </div>
  );
}
