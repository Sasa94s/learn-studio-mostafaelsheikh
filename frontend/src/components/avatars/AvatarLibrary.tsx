"use client";

import React, { useRef, useState } from "react";
import { Copy, Lock, Pencil, Plus, Trash2, Upload, UserRound } from "lucide-react";
import type { AvatarKind, AvatarProfile } from "@/types/avatar";
import type { BlueprintPreset } from "@/types/blueprint";
import {
  AVATAR_SECTIONS,
  FRAMING_LIMITS,
  avatarSelection,
  cloneAvatar,
  createAvatar,
  presetsUsingAvatar,
  validateAvatar,
} from "@/lib/avatars/library";
import { ACCEPTED_PORTRAIT_TYPES, readPortraitFile } from "@/lib/avatars/portrait";
import { isBluePurple } from "@/lib/blueprint/contrast";
import { AvatarPortraitView } from "./AvatarPortraitView";

const KIND_LABEL: Record<AvatarKind, string> = {
  "primary-human-3d": "Real presenter (recorded video)",
  "secondary-cartoon-3d": "Cartoon avatar (generated animation)",
};

interface Props {
  avatars: AvatarProfile[];
  preset: BlueprintPreset;
  presets: BlueprintPreset[];
  /** May change which avatars the active preset puts on stage. */
  canWrite: boolean;
  /** May create, edit, clone and delete avatars (owner only). */
  canManage: boolean;
  onAssign: (avatar: AvatarProfile) => void;
  onSave: (avatar: AvatarProfile) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

/** Hidden file input behind a button; calls back with a processed portrait. */
export function PortraitPicker({
  label,
  disabled,
  onPicked,
  onError,
}: {
  label: string;
  disabled?: boolean;
  onPicked: (portrait: Awaited<ReturnType<typeof readPortraitFile>>) => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => input.current?.click()}
        className="inline-flex items-center gap-1.5 rounded border border-edge bg-raised px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent disabled:opacity-40"
      >
        <Upload className="h-3.5 w-3.5" /> {busy ? "Reading…" : label}
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED_PORTRAIT_TYPES.join(",")}
        className="hidden"
        aria-label={label}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          try {
            await onPicked(await readPortraitFile(file));
          } catch (err) {
            onError(err instanceof Error ? err.message : String(err));
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}

export function AvatarLibrary({ avatars, preset, presets, canWrite, canManage, onAssign, onSave, onDelete }: Props) {
  const [draft, setDraft] = useState<AvatarProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const sel = avatarSelection(preset);

  const startEdit = (a: AvatarProfile) => {
    setError(null);
    setDraft(JSON.parse(JSON.stringify(a)));
  };

  const save = async () => {
    if (!draft) return;
    const problems = validateAvatar(draft);
    if (problems.length) {
      setError(problems.join(" "));
      return;
    }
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

  const clone = async (a: AvatarProfile) => {
    setError(null);
    const copy = cloneAvatar(a);
    try {
      await onSave(copy);
      startEdit(copy);
    } catch (err) {
      setError(`Not cloned: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const patch = (p: Partial<AvatarProfile>) => {
    if (draft) setDraft({ ...draft, ...p });
  };
  const patchFraming = (key: keyof AvatarProfile["framing"], v: number) => {
    if (draft) setDraft({ ...draft, framing: { ...draft.framing, [key]: v } });
  };

  return (
    <section className="rounded-xl border border-line bg-surface p-5" aria-labelledby="avatar-library-title">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserRound className="h-4 w-4 text-accent" />
          <h2 id="avatar-library-title" className="text-base font-bold text-ink">
            Avatar library
          </h2>
        </div>
        {canManage ? (
          <div className="flex gap-1.5">
            {(Object.keys(KIND_LABEL) as AvatarKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => startEdit(createAvatar(kind))}
                className="inline-flex items-center gap-1 rounded border border-edge bg-raised px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent"
              >
                <Plus className="h-3.5 w-3.5" /> {kind === "primary-human-3d" ? "New real avatar" : "New cartoon avatar"}
              </button>
            ))}
          </div>
        ) : (
          <span className="rounded-full border border-edge bg-raised px-2.5 py-0.5 text-[11px] text-ink-muted">
            Only the owner edits avatars
          </span>
        )}
      </div>
      <p className="mb-4 text-xs text-ink-muted">
        Kit originals are read-only. Clone one to change its portrait or look; the clone keeps a link to its source.
        Glasses and the palette (brand or neon) are settings on each avatar, and the stage&apos;s parameters can change
        them for a preset.
      </p>

      {error && !draft && (
        <div role="alert" className="mb-3 rounded border border-danger/50 bg-raised px-3 py-2 text-xs text-danger">
          {error}
        </div>
      )}

      {AVATAR_SECTIONS.map((section) => (
      <div key={section.kind} className="mb-5">
        <h3 className="mb-1 text-sm font-bold text-ink">{section.label}</h3>
        <p className="mb-2 text-xs text-ink-muted">{section.motionLabel}.</p>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label={`${section.label} avatars`}>
        {avatars.filter((a) => a.kind === section.kind).map((a) => {
          const onStage = a.id === sel.primaryId || a.id === sel.secondaryId;
          const usedBy = presetsUsingAvatar(presets, a.id);
          return (
            <li
              key={a.id}
              className={`flex flex-col rounded-lg border bg-ground p-3 text-xs ${onStage ? "border-accent" : "border-line"}`}
            >
              <AvatarPortraitView avatar={a} className="mb-2 aspect-square w-full rounded-md" />
              <div className="flex items-start justify-between gap-1">
                <strong className="text-ink">{a.name}</strong>
                {a.locked && (
                  <span title="Kit original: read-only" className="shrink-0 text-ink-muted">
                    <Lock className="h-3.5 w-3.5" aria-label="Read-only kit original" />
                  </span>
                )}
              </div>
              <span className="text-ink-muted">
                {KIND_LABEL[a.kind]} · {a.noGlassesEnforced ? "no glasses" : "glasses"} · {a.palette === "neon" ? "neon palette" : "brand palette"}
              </span>
              <span className="mt-1 truncate font-mono text-[10px] text-ink-muted" title={a.portraitReferenceFile}>
                {a.portraitReferenceFile}
              </span>
              {a.clonedFromId && (
                <span className="text-[10px] text-ink-muted">
                  Cloned from {avatars.find((x) => x.id === a.clonedFromId)?.name ?? a.clonedFromId}
                </span>
              )}
              <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
                <button
                  type="button"
                  disabled={!canWrite || onStage}
                  onClick={() => onAssign(a)}
                  className="rounded bg-accent px-2 py-1 font-semibold text-accent-ink disabled:opacity-50"
                >
                  {onStage ? "On stage" : "Put on stage"}
                </button>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => void clone(a)}
                    className="inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent"
                  >
                    <Copy className="h-3 w-3" /> Clone
                  </button>
                )}
                {canManage && !a.locked && (
                  <button
                    type="button"
                    onClick={() => startEdit(a)}
                    className="inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent"
                  >
                    <Pencil className="h-3 w-3" /> Edit
                  </button>
                )}
                {canManage && !a.locked && (
                  <button
                    type="button"
                    onClick={() => {
                      if (confirmDelete === a.id) {
                        setConfirmDelete(null);
                        void onDelete(a.id);
                      } else setConfirmDelete(a.id);
                    }}
                    title={usedBy.length ? `Used by ${usedBy.map((p) => p.name).join(", ")}; they fall back to the kit original.` : undefined}
                    className="inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-danger hover:border-danger"
                  >
                    <Trash2 className="h-3 w-3" /> {confirmDelete === a.id ? "Confirm delete" : "Delete"}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      </div>
      ))}

      {draft && (
        <div className="mt-5 rounded-lg border border-accent bg-ground p-4 text-xs" aria-label="Avatar editor">
          <h3 className="mb-3 text-sm font-semibold text-ink">
            {avatars.some((a) => a.id === draft.id) ? `Edit ${draft.name}` : "New avatar"}
          </h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-[180px_1fr]">
            <div className="space-y-2">
              <AvatarPortraitView avatar={draft} className="aspect-square w-full rounded-md border border-line" />
              <PortraitPicker
                label={draft.portrait ? "Replace portrait…" : "Browse portrait…"}
                onError={setError}
                onPicked={(portrait) =>
                  patch({ portrait, portraitReferenceFile: portrait.fileName })
                }
              />
              {draft.portrait && (
                <p className="text-[10px] text-ink-muted">
                  {draft.portrait.width}×{draft.portrait.height}, stored scaled down
                </p>
              )}
              {(["zoom", "offsetXPercent", "offsetYPercent"] as const).map((key) => (
                <label key={key} className="block">
                  <span className="flex justify-between text-ink-muted">
                    {key === "zoom" ? "Zoom" : key === "offsetXPercent" ? "Move sideways" : "Move up/down"}
                    <span className="font-mono text-accent">{draft.framing[key]}</span>
                  </span>
                  <input
                    type="range"
                    min={FRAMING_LIMITS[key].min}
                    max={FRAMING_LIMITS[key].max}
                    step={key === "zoom" ? 0.05 : 1}
                    value={draft.framing[key]}
                    onChange={(e) => patchFraming(key, Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </label>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label>
                <span className="text-ink-muted">Name</span>
                <input
                  value={draft.name}
                  onChange={(e) => patch({ name: e.target.value })}
                  className="mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 text-ink"
                />
              </label>
              <label>
                <span className="text-ink-muted">Kind</span>
                <select
                  value={draft.kind}
                  onChange={(e) => patch({ kind: e.target.value as AvatarKind })}
                  className="mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 text-ink"
                >
                  {(Object.keys(KIND_LABEL) as AvatarKind[]).map((k) => (
                    <option key={k} value={k}>
                      {KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sm:col-span-2">
                <span className="text-ink-muted">Portrait reference file</span>
                <input
                  value={draft.portraitReferenceFile}
                  onChange={(e) => patch({ portraitReferenceFile: e.target.value })}
                  className="mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 font-mono text-ink"
                />
              </label>
              <label className="sm:col-span-2">
                <span className="text-ink-muted">Look notes</span>
                <textarea
                  rows={3}
                  value={draft.lookDescription}
                  onChange={(e) => patch({ lookDescription: e.target.value })}
                  className="mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 text-ink"
                />
              </label>
              <label>
                <span className="text-ink-muted">Wardrobe</span>
                <input
                  value={draft.garmentLabel}
                  onChange={(e) => patch({ garmentLabel: e.target.value })}
                  className="mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 text-ink"
                />
              </label>
              <label>
                <span className="text-ink-muted">Wardrobe color</span>
                <span className="mt-1 flex gap-2">
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(draft.garmentColorHex) ? draft.garmentColorHex : "#2f3336"}
                    onChange={(e) => patch({ garmentColorHex: e.target.value.toUpperCase() })}
                    className="h-8 w-10 rounded border border-edge"
                    aria-label="Wardrobe color picker"
                  />
                  <input
                    value={draft.garmentColorHex}
                    onChange={(e) => patch({ garmentColorHex: e.target.value })}
                    className="w-full rounded border border-edge bg-surface px-2.5 py-1.5 font-mono text-ink"
                  />
                </span>
                {isBluePurple(draft.garmentColorHex) && draft.palette !== "neon" && (
                  <span className="mt-1 block text-danger">Blue or purple needs the neon palette.</span>
                )}
              </label>
              <label className="flex items-center justify-between rounded border border-line bg-surface px-3 py-2">
                <span className="text-ink-body">Wears glasses</span>
                <input
                  type="checkbox"
                  checked={!draft.noGlassesEnforced}
                  onChange={(e) => patch({ noGlassesEnforced: !e.target.checked })}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>
              <label className="block">
                <span className="text-ink-muted">Palette</span>
                <select
                  value={draft.palette ?? "brand"}
                  onChange={(e) => patch({ palette: e.target.value as "brand" | "neon" })}
                  className="mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 text-ink"
                >
                  <option value="brand">Brand (no blue or purple neon)</option>
                  <option value="neon">Neon accents allowed</option>
                </select>
              </label>
              <p className="text-ink-muted sm:col-span-2">
                These are the avatar&apos;s defaults. Putting it on stage copies them into the preset, where the Parameters tab
                can change them for that preset.
              </p>
            </div>
          </div>
          {error && (
            <div role="alert" className="mt-3 rounded border border-danger/50 bg-raised px-3 py-2 text-danger">
              {error}
            </div>
          )}
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="rounded bg-accent px-3 py-1.5 font-semibold text-accent-ink disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save avatar"}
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
