"use client";

import React from "react";
import { Sun } from "lucide-react";
import {
  LIGHT_LABELS,
  LIGHT_NAMES,
  LIGHTING_PRESETS,
  PRESET_LABELS,
  presetLighting,
  setLightingFor,
  type LightingPresetId,
  type LightName,
  type RigLight,
  type RigLighting,
  type ToneMap,
} from "@/lib/avatars/rigLighting";
import { useAvatarLighting } from "./usePresenterPerformance";

const field = "w-full rounded border border-edge bg-surface px-2 py-1 text-ink";
const TONE_LABELS: Record<ToneMap, string> = { aces: "Film (ACES)", neutral: "Neutral", none: "None (flat colours)" };

function Slider({ label, value, min, max, step, unit = "", onChange }: { label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="flex justify-between text-ink-muted">
        <span>{label}</span>
        <span>
          {Number.isInteger(step) ? Math.round(value) : value.toFixed(2)}
          {unit}
        </span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} className="w-full accent-[var(--accent)]" />
    </label>
  );
}

/**
 * The avatar's studio lighting for its 3D model: a preset, then exposure, ambient, and the key,
 * fill and rim lights one by one. Saved on this device for the avatar; the stage, Follow me live
 * and the export all use it. See docs/Motion-Capture.md#lighting.
 */
export function RigLightingControls({ avatarId, avatarName }: { avatarId: string; avatarName: string }) {
  const lighting = useAvatarLighting(avatarId);
  if (!lighting) return null;
  const save = (next: RigLighting) => setLightingFor(avatarId, next);
  const edit = (change: Partial<RigLighting>) => save({ ...lighting, ...change, preset: "custom" });
  const editLight = (name: LightName, change: Partial<RigLight>) => edit({ [name]: { ...lighting[name], ...change } });

  return (
    <details className="rounded border border-edge p-2">
      <summary className="flex cursor-pointer items-center gap-1 text-ink">
        <Sun className="h-3 w-3" /> Lighting for {avatarName}&apos;s model
      </summary>
      <div className="mt-2 space-y-3">
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          <label className="block">
            <span className="text-ink-muted">Preset</span>
            <select
              value={lighting.preset}
              onChange={(e) => e.target.value !== "custom" && save(presetLighting(e.target.value as LightingPresetId))}
              className={field}
            >
              {(Object.keys(LIGHTING_PRESETS) as LightingPresetId[]).map((id) => (
                <option key={id} value={id}>
                  {PRESET_LABELS[id]}
                </option>
              ))}
              {lighting.preset === "custom" && <option value="custom">Custom</option>}
            </select>
          </label>
          <label className="block">
            <span className="text-ink-muted">Tone mapping</span>
            <select value={lighting.toneMapping} onChange={(e) => edit({ toneMapping: e.target.value as ToneMap })} className={field}>
              {(Object.keys(TONE_LABELS) as ToneMap[]).map((t) => (
                <option key={t} value={t}>
                  {TONE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <Slider label="Exposure" value={lighting.exposure} min={0.3} max={2.5} step={0.05} onChange={(exposure) => edit({ exposure })} />
          <Slider label="Ambient" value={lighting.ambient.intensity} min={0} max={4} step={0.05} onChange={(intensity) => edit({ ambient: { ...lighting.ambient, intensity } })} />
          <label className="flex items-center justify-between gap-2">
            <span className="text-ink-muted">Ambient from above</span>
            <input type="color" value={lighting.ambient.sky} onChange={(e) => edit({ ambient: { ...lighting.ambient, sky: e.target.value } })} aria-label="Ambient colour from above" />
          </label>
          <label className="flex items-center justify-between gap-2">
            <span className="text-ink-muted">Ambient from below</span>
            <input type="color" value={lighting.ambient.ground} onChange={(e) => edit({ ambient: { ...lighting.ambient, ground: e.target.value } })} aria-label="Ambient colour from below" />
          </label>
        </div>
        {LIGHT_NAMES.map((name) => {
          const l = lighting[name];
          return (
            <fieldset key={name} className="grid grid-cols-1 gap-2 rounded border border-edge p-2 md:grid-cols-2">
              <legend className="px-1 text-ink">{LIGHT_LABELS[name]}</legend>
              <Slider label="Strength" value={l.intensity} min={0} max={6} step={0.05} onChange={(intensity) => editLight(name, { intensity })} />
              <label className="flex items-center justify-between gap-2">
                <span className="text-ink-muted">Colour</span>
                <input type="color" value={l.color} onChange={(e) => editLight(name, { color: e.target.value })} aria-label={`${LIGHT_LABELS[name]} colour`} />
              </label>
              <Slider label="Around (0 = front)" value={l.azimuth} min={-180} max={180} step={1} unit="°" onChange={(azimuth) => editLight(name, { azimuth })} />
              <Slider label="Height" value={l.elevation} min={-30} max={85} step={1} unit="°" onChange={(elevation) => editLight(name, { elevation })} />
            </fieldset>
          );
        })}
      </div>
    </details>
  );
}
