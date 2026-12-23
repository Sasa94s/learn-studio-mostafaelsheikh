"use client";

import React, { useRef, useState } from "react";
import { Mic, Plus, Trash2, Upload } from "lucide-react";
import type { AvatarProfile } from "@/types/avatar";
import type { VoiceModelVersion } from "@/types/persona";
import {
  VOICE_INDEX_FILE,
  VOICE_MODEL_FILE,
  avatarsUsingVoice,
  newVoiceModelId,
  sha256OfFile,
  validateVoiceModel,
} from "@/lib/avatars/persona";
import { ACCEPTED_PREVIEW_TYPES, readVoiceSampleFile } from "@/lib/audio/voicePreview";
import { VoicePreviewButton } from "./VoicePreviewButton";
import { KindBadge, VoicesOnThisMac } from "./VoicesOnThisMac";

interface Props {
  voices: VoiceModelVersion[];
  avatars: AvatarProfile[];
  onSave: (voice: VoiceModelVersion) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

function emptyVoice(): VoiceModelVersion {
  return {
    id: newVoiceModelId(),
    name: "Mostafa",
    versionLabel: "",
    engine: "rvc-applio",
    modelFileName: "",
    modelSha256: "",
    consent: { ownVoice: false as true, confirmedAt: "" },
    notes: "",
    createdAt: new Date().toISOString(),
  };
}

function FilePick({
  label,
  accept,
  onPicked,
  busyLabel = "Hashing…",
}: {
  label: string;
  accept: string;
  onPicked: (f: File) => Promise<void>;
  busyLabel?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        className="inline-flex items-center gap-1.5 rounded border border-edge bg-raised px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent disabled:opacity-40"
      >
        <Upload className="h-3.5 w-3.5" /> {busy ? busyLabel : label}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        className="hidden"
        aria-label={label}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          try {
            await onPicked(file);
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}

/**
 * Versions of the owner's own voice. Only names, hashes and consent are saved: the .pth and
 * .index files stay on the owner's machine until the voice worker is built.
 */
export function VoiceLibrary({ voices, avatars, onSave, onDelete }: Props) {
  const [draft, setDraft] = useState<VoiceModelVersion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [sampleText, setSampleText] = useState("");

  const patch = (v: Partial<VoiceModelVersion>) => setDraft((d) => (d ? { ...d, ...v } : d));

  const save = async () => {
    if (!draft) return;
    const problems = validateVoiceModel(draft);
    if (problems.length) return setError(problems.join(" "));
    setSaving(true);
    try {
      await onSave(draft);
      setDraft(null);
      setError(null);
    } catch (err) {
      setError(`Not saved: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mt-5 rounded-xl border border-line bg-surface p-5 text-xs" aria-labelledby="voice-library-title">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Mic className="h-4 w-4 text-accent" />
          <h2 id="voice-library-title" className="text-base font-bold text-ink">
            Voice library
          </h2>
        </div>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setSampleText("");
            setDraft(emptyVoice());
          }}
          className="inline-flex items-center gap-1 rounded border border-edge bg-raised px-2.5 py-1.5 font-semibold text-ink hover:border-accent"
        >
          <Plus className="h-3.5 w-3.5" /> Add voice version
        </button>
      </div>
      <p className="mb-3 text-ink-muted">
        Versions of your own voice (RVC models from Applio). Each avatar picks one in its persona and can restyle it. Only
        the file names, their SHA-256, your consent and an optional short preview clip are saved; the model files stay on
        your machine for now. Other people&apos;s voices are never accepted.
      </p>

      <VoicesOnThisMac />

      {voices.length === 0 && !draft && <p className="text-ink-muted">No voice versions yet.</p>}
      <ul className="space-y-2">
        {voices.map((v) => {
          const usedBy = avatarsUsingVoice(avatars, v.id);
          return (
            <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-line bg-ground p-3">
              <div>
                <strong className="text-ink">
                  {v.name} · {v.versionLabel}
                </strong>{" "}
                <KindBadge kind={v.kind ?? null} />
                <div className="font-mono text-[10px] text-ink-muted" title={v.modelSha256}>
                  {v.modelFileName} · {v.modelSha256.slice(0, 12)}…{v.indexFileName ? ` · ${v.indexFileName}` : ""}
                </div>
                <div className="text-ink-muted">
                  {usedBy.length ? `Used by ${usedBy.map((a) => a.name).join(", ")}` : "Not used by any avatar"}
                  {v.notes ? ` · ${v.notes}` : ""}
                </div>
              </div>
              <div className="flex flex-wrap items-start gap-1.5">
              <VoicePreviewButton voice={v} />
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setSampleText(v.previewSample?.text ?? "");
                  setDraft(JSON.parse(JSON.stringify(v)));
                }}
                className="inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmDelete === v.id) {
                    setConfirmDelete(null);
                    void onDelete(v.id);
                  } else setConfirmDelete(v.id);
                }}
                className="inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-danger hover:border-danger"
              >
                <Trash2 className="h-3 w-3" /> {confirmDelete === v.id ? "Confirm delete" : "Delete"}
              </button>
              </div>
            </li>
          );
        })}
      </ul>

      {draft && (
        <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg border border-accent bg-ground p-4 sm:grid-cols-2" aria-label="Voice version editor">
          <label>
            <span className="text-ink-muted">Name</span>
            <input value={draft.name} onChange={(e) => patch({ name: e.target.value })} className="mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 text-ink" />
          </label>
          <label>
            <span className="text-ink-muted">Version</span>
            <input
              placeholder="v2"
              value={draft.versionLabel}
              onChange={(e) => patch({ versionLabel: e.target.value })}
              className="mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 text-ink"
            />
          </label>
          <fieldset className="flex flex-wrap gap-4 sm:col-span-2">
            <legend className="mb-1 text-ink-muted">What was it trained on?</legend>
            {(["speaking", "singing"] as const).map((kind) => (
              <label key={kind} className="flex items-center gap-2 text-ink-body">
                <input type="radio" name="voice-kind" checked={draft.kind === kind} onChange={() => patch({ kind })} className="h-4 w-4 accent-[var(--accent)]" />
                {kind === "speaking" ? "Speech, for lessons" : "Songs, for singing styles only"}
              </label>
            ))}
          </fieldset>
          <div>
            <FilePick
              label={draft.modelFileName ? `Model: ${draft.modelFileName}` : "Pick .pth model…"}
              accept=".pth"
              onPicked={async (f) => {
                if (!VOICE_MODEL_FILE.test(f.name)) return setError("Pick the .pth file Applio saved.");
                setError(null);
                patch({ modelFileName: f.name, modelSha256: await sha256OfFile(f) });
              }}
            />
          </div>
          <div>
            <FilePick
              label={draft.indexFileName ? `Index: ${draft.indexFileName}` : "Pick .index file (optional)…"}
              accept=".index"
              onPicked={async (f) => {
                if (!VOICE_INDEX_FILE.test(f.name)) return setError("Pick the .index file Applio saved.");
                setError(null);
                patch({ indexFileName: f.name, indexSha256: await sha256OfFile(f) });
              }}
            />
          </div>
          <div className="rounded border border-line bg-surface p-3 sm:col-span-2">
            <span className="mb-1 block font-semibold text-ink">Preview clip</span>
            <p className="mb-2 text-ink-muted">
              A short line (up to 10 seconds) you made with this model in Applio. Preview plays it here and in each
              avatar&apos;s persona with its pitch restyle.
            </p>
            <input
              dir="auto"
              placeholder="What the clip says"
              value={sampleText}
              maxLength={300}
              onChange={(e) => {
                setSampleText(e.target.value);
                if (draft?.previewSample) patch({ previewSample: { ...draft.previewSample, text: e.target.value } });
              }}
              className="mb-2 w-full rounded border border-edge bg-ground px-2.5 py-1.5 text-ink"
              aria-label="What the clip says"
            />
            <div className="flex flex-wrap items-start gap-2">
              <FilePick
                label={draft.previewSample ? `Clip: ${draft.previewSample.durationSec} s` : "Pick a clip (WAV, MP3, M4A)…"}
                accept={ACCEPTED_PREVIEW_TYPES.join(",")}
                busyLabel="Reading…"
                onPicked={async (f) => {
                  try {
                    setError(null);
                    patch({ previewSample: await readVoiceSampleFile(f, sampleText) });
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  }
                }}
              />
              <VoicePreviewButton voice={draft} />
              {draft.previewSample && (
                <button
                  type="button"
                  onClick={() => patch({ previewSample: undefined })}
                  className="rounded border border-edge px-2 py-1 text-danger hover:border-danger"
                >
                  Remove clip
                </button>
              )}
            </div>
          </div>
          <label className="sm:col-span-2">
            <span className="text-ink-muted">Notes</span>
            <input
              value={draft.notes}
              onChange={(e) => patch({ notes: e.target.value })}
              className="mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 text-ink"
            />
          </label>
          <label className="flex items-start gap-2 sm:col-span-2">
            <input
              type="checkbox"
              checked={draft.consent.ownVoice === true}
              onChange={(e) =>
                patch({ consent: { ownVoice: e.target.checked as true, confirmedAt: e.target.checked ? new Date().toISOString() : "" } })
              }
              className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
            />
            <span className="text-ink-body">
              This model was trained only on recordings of my own voice, and I agree to Learn Studio using it for my lessons.
            </span>
          </label>
          {error && (
            <div role="alert" className="rounded border border-danger/50 bg-raised px-3 py-2 text-danger sm:col-span-2">
              {error}
            </div>
          )}
          <div className="flex gap-2 sm:col-span-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="rounded bg-accent px-3 py-1.5 font-semibold text-accent-ink disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save voice version"}
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setError(null);
              }}
              className="rounded border border-edge px-3 py-1.5 text-ink hover:border-accent"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
