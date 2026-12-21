"use client";

import React, { useState } from "react";
import { Download, Save, Copy, Sliders, Layers } from "lucide-react";
import { BlueprintPreset, ContentSourceType } from "@/types/blueprint";
import { Lesson } from "@/types/course";
import { exportVideoGeneratorBundle } from "@/lib/bundleExporter";
import { StagePreview } from "./StagePreview";
import { SchemaField } from "./SchemaField";
import { PresetDiffViewer } from "./PresetDiffViewer";
import { DOMAINS, DomainKey, DomainTab, applyGuardrails, compareVersions } from "@/lib/blueprint/schema";
import { DEFAULT_PRESETS } from "@/lib/defaults";


interface Props {
  preset: BlueprintPreset;
  presets: BlueprintPreset[];
  selectedLesson?: Lesson | null;
  canWrite: boolean;
  canExport: boolean;
  onSelectPreset: (id: string) => void;
  onChangePreset: (next: BlueprintPreset) => void;
  onSavePreset: (preset: BlueprintPreset) => Promise<void>;
  onClonePreset: (preset: BlueprintPreset) => Promise<void>;
}

export function BlueprintStudio({
  preset,
  presets,
  selectedLesson,
  canWrite,
  canExport,
  onSelectPreset,
  onChangePreset,
  onSavePreset,
  onClonePreset,
}: Props) {
  const [domain, setDomain] = useState<DomainTab>("primary");
  const [previewTheme, setPreviewTheme] = useState<"light" | "dark">("light");
  const [previewSource, setPreviewSource] = useState<ContentSourceType>("human-supervised");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const activeDomain = DOMAINS.find((d) => d.tab === domain);

  // Diff the active preset against another version of the same slug, older version on the left.
  const sibling = presets.find((p) => p.slug === preset.slug && p.id !== preset.id);
  const diffPair: [string, string] = sibling
    ? compareVersions(sibling.version, preset.version) <= 0
      ? [sibling.id, preset.id]
      : [preset.id, sibling.id]
    : [presets[0]?.id ?? preset.id, preset.id];

  const patchField = (section: DomainKey, key: string, value: unknown) => {
    if (!canWrite) return;
    const values = { ...(preset[section] as unknown as Record<string, unknown>), [key]: value };
    const next = { ...preset, [section]: values } as BlueprintPreset;
    // Guardrails (no glasses, exaggeration cap, brand tokens, ...) win over any edit.
    onChangePreset(applyGuardrails(next, DEFAULT_PRESETS[0]).preset);
  };

  const handleSave = async () => {
    await onSavePreset(preset);
    setStatusMsg(`Saved preset "${preset.name}" (v${preset.version})`);
    setTimeout(() => setStatusMsg(null), 3000);
  };

  const handleExport = async (treatments = false) => {
    try {
      const res = await exportVideoGeneratorBundle(preset, selectedLesson, { treatments });
      setStatusMsg(`Exported ${res.filename} (${res.fileCount} files, SHA-256 manifest)`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? `Export failed: ${err.message}` : "Export failed.");
    }
    setTimeout(() => setStatusMsg(null), 5000);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* LEFT: Live 16:9 Preview + Quick Governance & Export */}
      <div className="space-y-4 lg:col-span-5">
        <div className="rounded-xl border border-line bg-surface p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink">Live 16:9 Stage Preview</h2>
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setPreviewTheme(previewTheme === "light" ? "dark" : "light")}
                className="rounded border border-edge bg-raised px-2 py-1 text-ink hover:border-accent"
              >
                Theme: {previewTheme.toUpperCase()}
              </button>
              <button
                type="button"
                onClick={() =>
                  setPreviewSource(
                    previewSource === "human-supervised" ? "ai-generated" : "human-supervised"
                  )
                }
                className="rounded border border-edge bg-raised px-2 py-1 text-ink hover:border-accent"
              >
                {previewSource === "human-supervised" ? "Primary 3D" : "Cartoon AI"}
              </button>
              <button
                type="button"
                onClick={() => setReducedMotion(!reducedMotion)}
                className="rounded border border-edge bg-raised px-2 py-1 text-ink hover:border-accent"
              >
                {reducedMotion ? "Static" : "Animated"}
              </button>
              <button
                type="button"
                aria-pressed={showSafeZones}
                onClick={() => setShowSafeZones(!showSafeZones)}
                className="rounded border border-edge bg-raised px-2 py-1 text-ink hover:border-accent"
              >
                Safe zones: {showSafeZones ? "on" : "off"}
              </button>
            </div>
          </div>

          <StagePreview
            preset={preset}
            previewTheme={previewTheme}
            previewSource={previewSource}
            reducedMotion={reducedMotion}
            showSafeZones={showSafeZones}
          />

          <div className="mt-4 space-y-2">
            <label className="block text-xs font-medium text-ink-muted">Active Blueprint Preset</label>
            <select
              value={preset.id}
              onChange={(e) => onSelectPreset(e.target.value)}
              className="w-full rounded-md border border-edge bg-ground px-3 py-2 text-sm text-ink"
            >
              {presets.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} (v{item.version})
                </option>
              ))}
            </select>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                disabled={!canWrite}
                onClick={handleSave}
                className="flex items-center justify-center gap-1.5 rounded-md border border-edge bg-raised px-3 py-2 text-xs font-semibold text-ink hover:border-accent disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5" /> Save Preset
              </button>
              <button
                type="button"
                disabled={!canWrite}
                onClick={() => onClonePreset(preset)}
                className="flex items-center justify-center gap-1.5 rounded-md border border-edge bg-raised px-3 py-2 text-xs font-semibold text-ink hover:border-accent disabled:opacity-40"
              >
                <Copy className="h-3.5 w-3.5" /> Clone Version
              </button>
            </div>

            <button
              type="button"
              disabled={!canExport}
              onClick={() => handleExport(false)}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-accent px-4 py-2.5 text-xs font-semibold text-accent-ink transition hover:opacity-95 disabled:opacity-40"
            >
              <Download className="h-4 w-4" />
              Download AI Video Generator Kit (.zip)
            </button>
            <button
              type="button"
              disabled={!canExport}
              onClick={() => handleExport(true)}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-accent bg-raised px-4 py-2 text-xs font-semibold text-ink transition hover:bg-ground disabled:opacity-40"
            >
              <Layers className="h-4 w-4" />
              Export all pilot treatments (Primary/Secondary x Light/Dark)
            </button>

            {selectedLesson && (
              <p className="text-[11px] text-ink-muted">
                Bundle includes active lesson: <strong className="text-ink">{selectedLesson.titleAr}</strong> (script, VTT/SRT, lip-sync cues &amp; brand SVGs).
              </p>
            )}
            {statusMsg && (
              <div className="rounded-md border border-ok/40 bg-raised px-3 py-2 text-xs font-medium text-ok">
                {statusMsg}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* RIGHT: 5-Domain Parameter Fine-Tuner */}
      <div className="rounded-xl border border-line bg-surface p-5 lg:col-span-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-accent" />
            <h2 className="text-base font-bold text-ink">Blueprint Parameter Inspector</h2>
          </div>
          {!canWrite && (
            <span className="rounded-full border border-edge bg-raised px-2.5 py-0.5 text-[11px] text-ink-muted">
              Read-only for current role
            </span>
          )}
        </div>

        {/* 5 Domain Tabs */}
        <div role="tablist" aria-label="Blueprint domains" className="mb-5 flex flex-wrap gap-1.5 border-b border-line pb-3 text-xs font-medium">
          {DOMAINS.map(({ tab: id, title: label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={domain === id}
              onClick={() => setDomain(id)}
              className={`rounded-md px-3 py-1.5 transition ${
                domain === id
                  ? "bg-accent text-accent-ink"
                  : "border border-line bg-ground text-ink-body hover:border-accent"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Preset Metadata Row */}
        <div className="mb-5 grid grid-cols-1 gap-3 rounded-lg border border-line bg-ground p-3 sm:grid-cols-3">
          <label className="text-xs">
            <span className="text-ink-muted">Preset Name</span>
            <input
              disabled={!canWrite}
              value={preset.name}
              onChange={(e) => onChangePreset({ ...preset, name: e.target.value })}
              className="mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 text-xs text-ink"
            />
          </label>
          <label className="text-xs">
            <span className="text-ink-muted">Slug</span>
            <input
              disabled={!canWrite}
              value={preset.slug}
              onChange={(e) => onChangePreset({ ...preset, slug: e.target.value })}
              className="mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 font-mono text-xs text-ink"
            />
          </label>
          <label className="text-xs">
            <span className="text-ink-muted">Version</span>
            <input
              disabled={!canWrite}
              value={preset.version}
              onChange={(e) => onChangePreset({ ...preset, version: e.target.value })}
              className="mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 font-mono text-xs text-ink"
            />
          </label>
        </div>

        {activeDomain && (
          <div className="space-y-5 text-xs">
            {activeDomain.groups.map((group) => (
              <fieldset key={group.title}>
                <legend className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  {group.title}
                </legend>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {group.fields.map((field) => {
                    const values = preset[activeDomain.key] as unknown as Record<string, unknown>;
                    return (
                      <SchemaField
                        key={field.key}
                        field={field}
                        value={values[field.key]}
                        canWrite={canWrite}
                        inactive={field.disabledWhen ? Boolean(values[field.disabledWhen]) : false}
                        onChange={(v) => patchField(activeDomain.key, field.key, v)}
                      />
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>
        )}
      </div>

      <div className="lg:col-span-12">
        <PresetDiffViewer
          key={preset.id}
          presets={presets}
          defaultLeftId={diffPair[0]}
          defaultRightId={diffPair[1]}
        />
      </div>
    </div>
  );
}
