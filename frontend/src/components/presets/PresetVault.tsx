"use client";

import React, { useRef, useState } from "react";
import { Download, Trash2, Upload, Copy, Check } from "lucide-react";
import { BlueprintPreset } from "@/types/blueprint";
import { Lesson } from "@/types/course";
import { exportVideoGeneratorBundle } from "@/lib/bundleExporter";

interface Props {
  presets: BlueprintPreset[];
  activePresetId: string;
  selectedLesson?: Lesson | null;
  canManage: boolean;
  canExport: boolean;
  onSelect: (id: string) => void;
  onImportPreset: (preset: BlueprintPreset) => Promise<void>;
  onClonePreset: (preset: BlueprintPreset) => Promise<void>;
  onDeletePreset: (id: string) => Promise<void>;
}

export function PresetVault({
  presets,
  activePresetId,
  selectedLesson,
  canManage,
  canExport,
  onSelect,
  onImportPreset,
  onClonePreset,
  onDeletePreset,
}: Props) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    e.target.value = "";
    let parsed: BlueprintPreset;
    try {
      parsed = JSON.parse(text) as BlueprintPreset;
    } catch {
      setImportError(`${file.name} is not valid JSON.`);
      return;
    }
    if (!parsed || typeof parsed !== "object" || !parsed.primaryChar || !parsed.droneDesign) {
      setImportError(`${file.name} is not a blueprint preset.`);
      return;
    }
    setImportError(null);
    // Storage fills missing fields and re-applies guardrails on save.
    await onImportPreset({
      ...parsed,
      id: `preset_imp_${Date.now()}`,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-4">
      {importError && (
        <div role="alert" className="rounded-md border border-danger bg-raised px-3 py-2 text-xs font-medium text-danger">
          {importError}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4">
        <div>
          <h2 className="text-base font-bold text-ink">Preset Vault &amp; AI Video Generator Kits</h2>
          <p className="text-xs text-ink-muted">
            Save, version, import JSON presets, or download complete `.zip` production kits with SHA-256 manifests.
          </p>
        </div>
        {canManage && (
          <div>
            <input ref={fileRef} type="file" accept=".json" onChange={handleImportFile} className="hidden" />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-1.5 rounded-md border border-edge bg-raised px-3 py-2 text-xs font-semibold text-ink hover:border-accent"
            >
              <Upload className="h-3.5 w-3.5" /> Import Preset JSON
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {presets.map((p) => {
          const isActive = p.id === activePresetId;
          return (
            <div
              key={p.id}
              className={`rounded-xl border p-4 transition ${
                isActive ? "border-accent bg-surface shadow-tip" : "border-line bg-surface"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-ink">{p.name}</h3>
                    <span className="rounded bg-raised px-1.5 py-0.5 font-mono text-[10px] text-accent">
                      v{p.version}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">{p.description}</p>
                </div>
                {isActive && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-accent-ink">
                    <Check className="h-3 w-3" /> Active
                  </span>
                )}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-line bg-ground p-2.5 font-mono text-[11px] text-ink-body">
                <div>Lens: {p.droneDesign.activeLens}</div>
                <div>Theme: {p.background.themeExportMode}</div>
                <div>Audio: {p.dialogueTheme.audioPath}</div>
                <div>Rig: {p.primaryChar.rigStandard}</div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelect(p.id)}
                  className="rounded-md border border-edge bg-raised px-3 py-1.5 text-xs font-medium text-ink hover:border-accent"
                >
                  Load into Studio
                </button>
                {canExport && (
                  <button
                    type="button"
                    onClick={() =>
                      exportVideoGeneratorBundle(p, selectedLesson).catch((err: unknown) =>
                        setImportError(err instanceof Error ? `Export failed: ${err.message}` : "Export failed.")
                      )
                    }
                    className="flex items-center gap-1 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink"
                  >
                    <Download className="h-3.5 w-3.5" /> Download Kit (.zip)
                  </button>
                )}
                {canManage && (
                  <>
                    <button
                      type="button"
                      onClick={() => onClonePreset(p)}
                      className="rounded-md border border-edge bg-ground p-1.5 text-ink hover:border-accent"
                      title="Clone preset"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    {presets.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeletePreset(p.id)}
                        className="rounded-md border border-edge bg-ground p-1.5 text-danger hover:border-danger"
                        title="Delete preset"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
