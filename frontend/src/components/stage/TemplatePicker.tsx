"use client";

import React, { useEffect, useRef, useState } from "react";
import { LayoutTemplate, Trash2, X } from "lucide-react";
import type { BlueprintPreset } from "@/types/blueprint";
import type { AvatarProfile } from "@/types/avatar";
import type { StageTheme } from "@/types/theme";
import { allTemplates, applyTemplate, stageTemplate, type CustomTemplate } from "@/lib/stage/templates";
import { resolveStageLayout } from "@/lib/stage/layout";
import { StagePreview } from "@/components/blueprint/StagePreview";

interface Props {
  preset: BlueprintPreset;
  theme: StageTheme;
  primaryAvatar: AvatarProfile;
  secondaryAvatar: AvatarProfile;
  templates: CustomTemplate[];
  onCreate: (templateId: string) => void;
  onDeleteTemplate?: (id: string) => void;
  onClose: () => void;
}

/** File > New from Template: pick a starting stage, like a design tool's new-document gallery. */
export function TemplatePicker({ preset, theme, primaryAvatar, secondaryAvatar, templates, onCreate, onDeleteTemplate, onClose }: Props) {
  const [picked, setPicked] = useState(stageTemplate(resolveStageLayout(preset), templates).id);
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>("[aria-checked=true]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/50 p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="template-title" className="w-full max-w-3xl rounded-xl border border-edge bg-surface p-4 text-xs shadow-brand">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="template-title" className="flex items-center gap-2 text-sm font-bold text-ink">
            <LayoutTemplate className="h-4 w-4 text-accent" /> New from template
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-ink hover:bg-raised">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div role="radiogroup" aria-label="Templates" className="grid max-h-[65vh] gap-3 overflow-y-auto sm:grid-cols-2">
          {allTemplates(templates).map((t) => {
            const on = picked === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setPicked(t.id)}
                onDoubleClick={() => onCreate(t.id)}
                className={`rounded-lg border p-2 text-start ${on ? "border-accent bg-raised" : "border-line hover:border-accent"}`}
              >
                <div className="pointer-events-none">
                  <StagePreview
                    preset={applyTemplate(preset, t.id, templates)}
                    templates={templates}
                    previewTheme="light"
                    previewSource="human-supervised"
                    reducedMotion
                    showSafeZones
                    primaryAvatar={primaryAvatar}
                    secondaryAvatar={secondaryAvatar}
                    theme={theme}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 font-semibold text-ink">
                  <span>
                    {t.name}
                    {t.custom && <span className="ms-1.5 rounded bg-ground px-1 text-[10px] font-normal text-ink-muted">yours</span>}
                  </span>
                  {t.custom && onDeleteTemplate && (
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label={`Delete template ${t.name}`}
                      title="Delete template"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteTemplate(t.id);
                        if (picked === t.id) setPicked("lesson-frame");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          e.stopPropagation();
                          onDeleteTemplate(t.id);
                        }
                      }}
                      className="rounded p-1 text-ink-muted hover:text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </span>
                  )}
                </div>
                <p className="text-ink-muted">{t.description}</p>
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-ink-muted">
          The template replaces this preset&apos;s stage layout (positions, shown layers and imported items). Looks, lighting,
          voices and typography stay. Save the preset to keep it.
        </p>
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded border border-edge px-3 py-1.5 text-ink hover:border-accent">
            Cancel
          </button>
          <button type="button" onClick={() => onCreate(picked)} className="rounded bg-accent px-3 py-1.5 font-semibold text-accent-ink">
            Create
          </button>
        </div>
      </div>
    </div>
  );
}

/** File > Save as Template: names a template made from the stage as it is now. */
export function SaveTemplateDialog({ zoneCount, onSave, onClose }: { zoneCount: number; onSave: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/50 p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-template-title"
        className="w-full max-w-sm space-y-3 rounded-xl border border-edge bg-surface p-4 text-xs shadow-brand"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(name);
        }}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <h2 id="save-template-title" className="flex items-center gap-2 text-sm font-bold text-ink">
          <LayoutTemplate className="h-4 w-4 text-accent" /> Save as template
        </h2>
        <label className="block">
          <span className="text-ink-muted">Template name</span>
          <input
            autoFocus
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Split screen, dark wall"
            className="mt-1 w-full rounded border border-edge bg-ground px-2.5 py-1.5 text-ink"
          />
        </label>
        <p className="text-ink-muted">
          Keeps the layout: where each layer sits, which layers show, the subtitle edge, the drone link, imported
          backgrounds and logos, and the brand lockup setting. The {zoneCount} zones are measured from the layers as they
          are now. Templates and their files stay on this device and travel inside project files.
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded border border-edge px-3 py-1.5 text-ink hover:border-accent">
            Cancel
          </button>
          <button type="submit" className="rounded bg-accent px-3 py-1.5 font-semibold text-accent-ink">
            Save template
          </button>
        </div>
      </form>
    </div>
  );
}
