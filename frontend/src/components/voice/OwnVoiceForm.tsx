"use client";

/**
 * Adds the owner's own voice to the narrator from a short recording and what is said in it, or with
 * `voice` another way of speaking to that voice.
 */
import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { ACCEPTED_AUDIO } from "@/lib/audio/localAudio";
import { MAX_REFERENCE_SEC, MIN_REFERENCE_SEC, STYLE_IDEAS, addOwnVoice, addVoiceStyle, type OwnVoice } from "@/lib/voice/ownVoices";

const field = "mt-0.5 w-full rounded border border-edge bg-raised px-1.5 py-1 text-[11px] text-ink";
const btn = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-[11px] font-semibold text-ink hover:border-accent disabled:opacity-40";

export interface OwnVoiceFormProps {
  /** The voice to add a way of speaking to. Without it, a new voice is made. */
  voice?: OwnVoice | null;
  onAdded: (voice: OwnVoice) => void;
  onClose: () => void;
}

export function OwnVoiceForm({ voice = null, onAdded, onClose }: OwnVoiceFormProps) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [style, setStyle] = useState(voice ? "" : STYLE_IDEAS[0]);
  const [text, setText] = useState("");
  const [own, setOwn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const add = async () => {
    if (!file) return;
    setBusy(true);
    setProblem(null);
    try {
      const clip = { style, text, ownVoice: own, file };
      onAdded(voice ? await addVoiceStyle(voice.id, clip) : await addOwnVoice({ name, ...clip }));
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div className="space-y-1.5 rounded border border-accent p-2 text-[11px]" role="group" aria-label={voice ? `Add a way of speaking to ${voice.name}` : "Add my voice"}>
      <p className="text-ink-muted">
        A clear recording of you alone, {MIN_REFERENCE_SEC} to {MAX_REFERENCE_SEC} seconds, spoken the way the lines should sound. The narrator copies your voice and your manner in it. The recording stays on this computer.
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
      {!voice && (
        <label className="block text-ink-muted">
          Name
          <input className={field} value={name} maxLength={40} placeholder="My voice" onChange={(e) => setName(e.target.value)} />
        </label>
      )}
      <label className="block text-ink-muted">
        Way of speaking
        <input className={field} value={style} maxLength={40} list="voice-style-ideas" placeholder="Storytelling" onChange={(e) => setStyle(e.target.value)} />
      </label>
      <datalist id="voice-style-ideas">
        {STYLE_IDEAS.filter((idea) => !voice?.styles.some((s) => s.name === idea)).map((idea) => (
          <option key={idea} value={idea} />
        ))}
      </datalist>
      <label className="block text-ink-muted">
        What you say in it, word for word
        <textarea dir="auto" rows={2} className={field} value={text} maxLength={600} onChange={(e) => setText(e.target.value)} />
      </label>
      <label className="flex items-start gap-1.5 text-ink">
        <input type="checkbox" className="mt-0.5" checked={own} onChange={(e) => setOwn(e.target.checked)} />
        This is my own voice, and I agree to AI speech being made with it.
      </label>
      <div className="flex gap-1.5">
        <button type="button" className={btn} disabled={busy || !file || !own || !(voice || name.trim()) || !style.trim() || !text.trim()} onClick={() => void add()}>
          {busy ? "Adding…" : voice ? "Add way of speaking" : "Add voice"}
        </button>
        <button type="button" className={btn} disabled={busy} onClick={onClose}>
          Cancel
        </button>
      </div>
      {problem && <p role="alert" className="text-ink">{problem}</p>}
    </div>
  );
}
