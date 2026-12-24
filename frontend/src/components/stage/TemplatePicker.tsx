"use client";

import React, { useEffect, useRef, useState } from "react";
import { Drama, ImagePlus, LayoutTemplate, Trash2, X } from "lucide-react";
import type { BlueprintPreset, ContentSourceType } from "@/types/blueprint";
import type { AvatarProfile } from "@/types/avatar";
import type { StageTheme } from "@/types/theme";
import { allTemplates, applyTemplate, stageTemplate, type CustomTemplate } from "@/lib/stage/templates";
import { resolveStageLayout } from "@/lib/stage/layout";
import { stageDroneStyle } from "@/lib/themes/themes";
import {
  COMPONENT_SLOTS,
  COMPONENT_TEMPLATES,
  applyComponentTemplate,
  applyOwnBackground,
  backgroundItem,
  isComponentActive,
  type ComponentSlot,
  type ComponentTemplate,
  type OwnBackground,
} from "@/lib/stage/componentTemplates";
import { IMAGE_TYPES, VIDEO_TYPES } from "@/lib/stage/importFiles";
import { StagePreview } from "@/components/blueprint/StagePreview";

interface Props {
  preset: BlueprintPreset;
  theme: StageTheme;
  primaryAvatar: AvatarProfile;
  secondaryAvatar: AvatarProfile;
  templates: CustomTemplate[];
  /** What the stage shows now, for the component thumbnails. */
  previewTheme: "light" | "dark";
  previewSource: ContentSourceType;
  /** The tab to open on: whole stages, or one part of the stage. */
  initialTab?: PickerTab;
  onCreate: (templateId: string) => void;
  /** Changes one part of the stage; the dialog stays open to change another. */
  onApplyComponent: (template: ComponentTemplate) => void;
  ownBackgrounds: OwnBackground[];
  onApplyBackground: (background: OwnBackground) => void;
  /** Adds an image, SVG or video to the user's backgrounds and puts it on the stage. */
  onBrowseBackground: (file: File) => Promise<void>;
  onDeleteBackground: (id: string) => void;
  onDeleteTemplate?: (id: string) => void;
  /** Opens the acted scenes, which are made in their own panel. */
  onActedScenes: () => void;
  onClose: () => void;
}

export type PickerTab = "stage" | ComponentSlot;

/** File > Change Template: pick another starting stage, or a template for one part of the stage. */
export function TemplatePicker({ preset, theme, primaryAvatar, secondaryAvatar, templates, previewTheme, previewSource, initialTab = "stage", onCreate, onApplyComponent, ownBackgrounds, onApplyBackground, onBrowseBackground, onDeleteBackground, onDeleteTemplate, onActedScenes, onClose }: Props) {
  const [tab, setTab] = useState<PickerTab>(initialTab);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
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

  const thumb = (p: BlueprintPreset, source: ContentSourceType) => (
    <StagePreview
      preset={p}
      templates={templates}
      previewTheme={previewTheme}
      previewSource={source}
      reducedMotion
      primaryAvatar={primaryAvatar}
      secondaryAvatar={secondaryAvatar}
      theme={theme}
    />
  );

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/50 p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="template-title" className="w-full max-w-3xl rounded-xl border border-edge bg-surface p-4 text-xs shadow-brand">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="template-title" className="flex items-center gap-2 text-sm font-bold text-ink">
            <LayoutTemplate className="h-4 w-4 text-accent" /> Templates
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-ink hover:bg-raised">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div role="tablist" aria-label="Template type" className="mb-3 flex flex-wrap gap-1 border-b border-line pb-2">
          {[{ id: "stage" as PickerTab, label: "Whole stage" }, ...COMPONENT_SLOTS].map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={tab === s.id}
              onClick={() => setTab(s.id)}
              className={`rounded px-2.5 py-1 ${tab === s.id ? "bg-accent font-semibold text-accent-ink" : "text-ink hover:bg-raised"}`}
            >
              {s.label}
            </button>
          ))}
          <button type="button" onClick={onActedScenes} className="ml-auto inline-flex items-center gap-1 rounded px-2.5 py-1 text-ink hover:bg-raised">
            <Drama className="h-3.5 w-3.5 text-accent" /> Acted scenes…
          </button>
        </div>
        {tab !== "stage" && (
          <>
            {tab === "background" && (
              <div className="mb-3 flex items-center gap-3">
                <input
                  ref={fileInput}
                  type="file"
                  aria-label="Browse backgrounds"
                  className="hidden"
                  accept={[...IMAGE_TYPES, "image/svg+xml", ...VIDEO_TYPES].join(",")}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    setAdding(true);
                    setError(null);
                    try {
                      await onBrowseBackground(file);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : String(err));
                    } finally {
                      setAdding(false);
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={adding}
                  onClick={() => fileInput.current?.click()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded border border-edge px-3 py-1.5 font-semibold text-ink hover:border-accent disabled:opacity-40"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-accent" /> {adding ? "Adding…" : "Browse…"}
                </button>
                <span className="text-ink-muted">Add your own image or video. It stays in this list on this device.</span>
              </div>
            )}
            {error && <p role="alert" className="mb-2 text-danger">{error}</p>}
            <div role="group" aria-label={`${COMPONENT_SLOTS.find((s) => s.id === tab)?.label} templates`} className="grid max-h-[60vh] gap-3 overflow-y-auto sm:grid-cols-2">
              {COMPONENT_TEMPLATES.filter((c) => c.slot === tab).map((c) => (
                <ComponentCard
                  key={c.id}
                  name={c.name}
                  description={c.description}
                  active={isComponentActive(preset, c, previewSource, stageDroneStyle(preset, theme).id)}
                  onApply={() => onApplyComponent(c)}
                  thumb={thumb(applyComponentTemplate(preset, c), c.slot === "presenter" ? c.source : previewSource)}
                />
              ))}
              {tab === "background" &&
                ownBackgrounds.map((b) => (
                  <ComponentCard
                    key={b.id}
                    name={b.name}
                    description={b.kind === "video" ? "Your video background." : "Your background."}
                    active={backgroundItem(preset)?.id === b.id}
                    onApply={() => onApplyBackground(b)}
                    onDelete={() => onDeleteBackground(b.id)}
                    thumb={thumb(applyOwnBackground(preset, b), previewSource)}
                  />
                ))}
            </div>
            <p className="mt-3 text-ink-muted">Changes only this part of the stage. Save the project to keep it.</p>
            <div className="mt-3 flex justify-end">
              <button type="button" onClick={onClose} className="rounded bg-accent px-3 py-1.5 font-semibold text-accent-ink">
                Done
              </button>
            </div>
          </>
        )}
        {tab === "stage" && (
        <>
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
                    previewTheme={t.frame?.tone ?? "light"}
                    previewSource={t.frame?.source ?? "human-supervised"}
                    reducedMotion
                    showSafeZones={!t.frame}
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
          The template replaces this project&apos;s stage layout (positions, shown layers and imported items). Looks, lighting,
          voices and typography stay. Save the project to keep it.
        </p>
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded border border-edge px-3 py-1.5 text-ink hover:border-accent">
            Cancel
          </button>
          <button type="button" onClick={() => onCreate(picked)} className="rounded bg-accent px-3 py-1.5 font-semibold text-accent-ink">
            Use template
          </button>
        </div>
        </>
        )}
      </div>
    </div>
  );
}

function ComponentCard({ name, description, active, thumb, onApply, onDelete }: {
  name: string;
  description: string;
  active: boolean;
  thumb: React.ReactNode;
  onApply: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className={`relative rounded-lg border ${active ? "border-accent bg-raised" : "border-line hover:border-accent"}`}>
      <button type="button" aria-label={`${name}: ${description}`} aria-pressed={active} onClick={onApply} className="block w-full p-2 text-start">
        <div className="pointer-events-none">{thumb}</div>
        <div className="mt-2 truncate pe-7 font-semibold text-ink">
          {name}
          {onDelete && <span className="ms-1.5 rounded bg-ground px-1 text-[10px] font-normal text-ink-muted">yours</span>}
        </div>
        <p className="text-ink-muted">{description}</p>
      </button>
      {onDelete && (
        <button
          type="button"
          aria-label={`Remove ${name} from your backgrounds`}
          title="Remove from your backgrounds"
          onClick={onDelete}
          className="absolute bottom-6 end-2 rounded p-1 text-ink-muted hover:text-danger"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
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
