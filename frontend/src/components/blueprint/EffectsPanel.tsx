"use client";

import React, { useState } from "react";
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from "lucide-react";
import type { BlueprintPreset, StageLayerId } from "@/types/blueprint";
import type { AnimatedBackground, BackgroundMotion, Effect, EffectKind, EffectStack } from "@/types/effects";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { clipEffects, layerClipAt, setSceneClipEffects } from "@/lib/effects/timeline";
import { STAGE_LAYERS, isAssetLayer, layerLabel, resolveStageLayout } from "@/lib/stage/layout";
import {
  DEVICE_KINDS,
  EFFECT_KINDS,
  EFFECT_LIMITS,
  FILTER_LOOKS,
  addEffect,
  effectAllowedOn,
  effectKind,
  effectWarnings,
  layerEffects,
  moveEffect,
  removeEffect,
  setLayerEffects,
  updateEffect,
} from "@/lib/effects/effects";
import { DEVICE_FRAMES } from "@/lib/effects/deviceFrames";
import {
  BACKGROUND_LIMITS,
  BACKGROUND_MOTIONS,
  backgroundWarnings,
  cleanBackground,
  defaultBackground,
} from "@/lib/effects/backgrounds";

interface Props {
  preset: BlueprintPreset;
  canWrite: boolean;
  selectedLayer: StageLayerId | null;
  onSelectLayer: (layer: StageLayerId) => void;
  onChangePreset: (next: BlueprintPreset) => void;
  /** Why background removal failed on the stage, if it did. */
  effectError?: string | null;
}

const FIELD_LABELS: Record<string, { label: string; unit?: string }> = {
  brightness: { label: "Brightness", unit: "%" },
  contrast: { label: "Contrast", unit: "%" },
  saturation: { label: "Saturation", unit: "%" },
  hueDeg: { label: "Hue", unit: "°" },
  temperature: { label: "Temperature (cool to warm)" },
  amount: { label: "Amount" },
  radiusPx: { label: "Radius", unit: "px" },
  offsetXPx: { label: "Offset X", unit: "px" },
  offsetYPx: { label: "Offset Y", unit: "px" },
  blurPx: { label: "Blur", unit: "px" },
  opacity: { label: "Opacity" },
  widthPx: { label: "Width", unit: "px" },
  radiusPercent: { label: "Radius", unit: "%" },
  gapPx: { label: "Gap", unit: "px" },
  tolerance: { label: "Tolerance" },
  softness: { label: "Edge softness" },
  spillSuppression: { label: "Spill suppression" },
};

function Slider({
  id,
  label,
  unit,
  value,
  lim,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  unit?: string;
  value: number;
  lim: { min: number; max: number; step: number };
  disabled: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <label htmlFor={id} className="block">
      <span className="flex justify-between text-ink-body">
        <span>{label}</span>
        <span className="font-mono text-ink-muted">
          {value}
          {unit}
        </span>
      </span>
      <input
        id={id}
        type="range"
        min={lim.min}
        max={lim.max}
        step={lim.step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--accent,#7a4e0d)]"
      />
    </label>
  );
}

function ColorField({ id, label, value, disabled, onChange }: { id: string; label: string; value: string; disabled: boolean; onChange: (v: string) => void }) {
  return (
    <label htmlFor={id} className="flex items-center justify-between gap-2 text-ink-body">
      <span>{label}</span>
      <span className="flex items-center gap-1.5">
        <span className="font-mono text-ink-muted">{value}</span>
        <input id={id} type="color" value={value.toLowerCase()} disabled={disabled} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-6 w-8 rounded border border-edge bg-transparent" />
      </span>
    </label>
  );
}

function Select<T extends string>({
  id,
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: T;
  options: { id: T; label: string }[];
  disabled: boolean;
  onChange: (v: T) => void;
}) {
  return (
    <label htmlFor={id} className="flex items-center justify-between gap-2 text-ink-body">
      <span>{label}</span>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)} className="rounded border border-edge bg-surface px-1.5 py-1 text-ink">
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The fields of one effect. */
function EffectFields({ effect, disabled, onPatch }: { effect: Effect; disabled: boolean; onPatch: (p: Partial<Effect>) => void }) {
  const fid = (k: string) => `fx-${effect.id}-${k}`;
  const values = effect as unknown as Record<string, unknown>;
  return (
    <div className="space-y-2">
      {effect.kind === "filter" && (
        <Select id={fid("look")} label="Look" value={effect.look} options={FILTER_LOOKS} disabled={disabled} onChange={(look) => onPatch({ look } as Partial<Effect>)} />
      )}
      {effect.kind === "device-frame" && (
        <>
          <Select
            id={fid("device")}
            label="Device"
            value={effect.device}
            options={DEVICE_KINDS.map((d) => ({ id: d, label: DEVICE_FRAMES[d].label }))}
            disabled={disabled}
            onChange={(device) => onPatch({ device } as Partial<Effect>)}
          />
          <Select
            id={fid("finish")}
            label="Finish"
            value={effect.finish}
            options={[
              { id: "dark", label: "Dark" },
              { id: "light", label: "Light" },
            ]}
            disabled={disabled}
            onChange={(finish) => onPatch({ finish } as Partial<Effect>)}
          />
        </>
      )}
      {effect.kind === "background-removal" && (
        <Select
          id={fid("mode")}
          label="Method"
          value={effect.mode}
          options={[
            { id: "chroma", label: "Green screen (chroma key)" },
            { id: "ai", label: "AI (selfie segmentation)" },
          ]}
          disabled={disabled}
          onChange={(mode) => onPatch({ mode } as Partial<Effect>)}
        />
      )}
      {"colorHex" in effect && (
        <ColorField id={fid("color")} label="Color" value={effect.colorHex} disabled={disabled} onChange={(colorHex) => onPatch({ colorHex } as Partial<Effect>)} />
      )}
      {effect.kind === "background-removal" && effect.mode === "chroma" && (
        <ColorField id={fid("key")} label="Screen color" value={effect.keyColorHex} disabled={disabled} onChange={(keyColorHex) => onPatch({ keyColorHex } as Partial<Effect>)} />
      )}
      {Object.entries(EFFECT_LIMITS[effect.kind])
        .filter(([key]) => !(effect.kind === "background-removal" && effect.mode === "ai" && key !== "softness"))
        .map(([key, lim]) => (
          <Slider
            key={key}
            id={fid(key)}
            label={FIELD_LABELS[key]?.label ?? key}
            unit={FIELD_LABELS[key]?.unit}
            value={values[key] as number}
            lim={lim}
            disabled={disabled}
            onChange={(v) => onPatch({ [key]: v } as Partial<Effect>)}
          />
        ))}
      {effect.kind === "background-removal" && effect.mode === "ai" && (
        <p className="text-ink-muted">Runs in this browser with MediaPipe. The first use downloads a small model (about 250 KB); nothing is uploaded.</p>
      )}
    </div>
  );
}

/** Adds, orders, switches and edits the effects of one stack. */
function StackEditor({
  stack,
  layer,
  disabled,
  idPrefix,
  onChange,
}: {
  stack: EffectStack;
  layer: StageLayerId;
  disabled: boolean;
  idPrefix: string;
  onChange: (next: EffectStack) => void;
}) {
  const [adding, setAdding] = useState<EffectKind | "">("");
  const kinds = EFFECT_KINDS.filter((k) => effectAllowedOn(k.kind, layer));
  return (
    <>
        <div className="mb-3 flex gap-1.5">
          <label htmlFor={`${idPrefix}-add`} className="sr-only">
            Effect to add
          </label>
          <select
            id={`${idPrefix}-add`}
            value={adding}
            disabled={disabled}
            onChange={(e) => setAdding(e.target.value as EffectKind)}
            className="flex-1 rounded border border-edge bg-surface px-1.5 py-1.5 text-ink"
          >
            <option value="">Add an effect…</option>
            {(["picture", "edge"] as const).map((g) => (
              <optgroup key={g} label={g === "picture" ? "Picture" : "Edge and frame"}>
                {kinds
                  .filter((k) => k.group === g)
                  .map((k) => (
                    <option key={k.kind} value={k.kind} disabled={Boolean(k.single && stack.some((e) => e.kind === k.kind))}>
                      {k.label}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <button
            type="button"
            disabled={disabled || !adding}
            onClick={() => {
              if (!adding) return;
              onChange(addEffect(stack, adding, layer));
              setAdding("");
            }}
            className="inline-flex items-center gap-1 rounded bg-accent px-2.5 py-1.5 font-semibold text-accent-ink disabled:opacity-40"
          >
            <Plus className="h-3 w-3" /> Add
          </button>
        </div>
        {adding && <p className="mb-2 text-ink-muted">{effectKind(adding).note}</p>}
        {stack.length === 0 ? (
          <p className="text-ink-muted">No effects on this layer yet. Effects apply from top to bottom; frame effects go around the finished picture.</p>
        ) : (
          <ol className="space-y-2">
            {stack.map((e, i) => (
              <li key={e.id} className={`rounded border p-2 ${e.enabled ? "border-edge bg-surface" : "border-line opacity-70"}`}>
                <div className="mb-2 flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    id={`fx-${e.id}-on`}
                    checked={e.enabled}
                    disabled={disabled}
                    onChange={(ev) => onChange(updateEffect(stack, e.id, { enabled: ev.target.checked }))}
                    aria-label={`${effectKind(e.kind).label} on`}
                  />
                  <span className="flex-1 font-semibold text-ink">{effectKind(e.kind).label}</span>
                  <button type="button" aria-label="Move up" disabled={disabled || i === 0} onClick={() => onChange(moveEffect(stack, e.id, -1))} className="rounded p-1 hover:bg-raised disabled:opacity-30">
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move down"
                    disabled={disabled || i === stack.length - 1}
                    onClick={() => onChange(moveEffect(stack, e.id, 1))}
                    className="rounded p-1 hover:bg-raised disabled:opacity-30"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button type="button" aria-label="Remove effect" disabled={disabled} onClick={() => onChange(removeEffect(stack, e.id))} className="rounded p-1 hover:bg-raised disabled:opacity-30">
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
                <EffectFields effect={e} disabled={disabled || !e.enabled} onPatch={(p) => onChange(updateEffect(stack, e.id, p))} />
              </li>
            ))}
          </ol>
        )}
    </>
  );
}

export function EffectsPanel({ preset, canWrite, selectedLayer, onSelectLayer, onChangePreset, effectError }: Props) {
  const layer: StageLayerId = selectedLayer ?? "presenter";
  const stageLayout = resolveStageLayout(preset);
  const label = (l: StageLayerId) => layerLabel(stageLayout, l);
  // Built-in layers, then imported assets (from back to front).
  const choices: StageLayerId[] = [...STAGE_LAYERS, ...stageLayout.layerOrder.filter((l) => isAssetLayer(l))];
  const studio = useStudioScene();
  const clip = layerClipAt(studio.scene, layer, studio.timeMs);
  const clipStack = clip ? clipEffects(clip) : [];
  const stack = layerEffects(preset, layer);
  const allowNeon = !preset.background.forbidBluePurpleNeon;
  const bg = cleanBackground(preset.effects?.background);
  const warnings = [...effectWarnings([...stack, ...clipStack], allowNeon), ...backgroundWarnings(bg, allowNeon)];
  const disabled = !canWrite;

  const writeStack = (next: typeof stack) => canWrite && onChangePreset(setLayerEffects(preset, layer, next));
  const writeBackground = (next: AnimatedBackground | undefined) => {
    if (!canWrite) return;
    const effects = { ...preset.effects, background: next };
    if (!next) delete effects.background;
    const out: BlueprintPreset = { ...preset, effects };
    if (!effects.layers && !effects.background) delete out.effects;
    onChangePreset(out);
  };

  return (
    <div className="space-y-5 text-xs">
      <section aria-labelledby="fx-layer">
        <h3 id="fx-layer" className="mb-2 text-sm font-bold text-ink">
          Layer
        </h3>
        <div role="radiogroup" aria-label="Layer" className="flex flex-wrap gap-1.5">
          {choices.map((l) => {
            const n = layerEffects(preset, l).filter((e) => e.enabled).length;
            return (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={layer === l}
                onClick={() => onSelectLayer(l)}
                className={`rounded border px-2.5 py-1.5 ${layer === l ? "border-accent bg-raised text-ink" : "border-line text-ink-body hover:border-accent"}`}
              >
                {label(l)}
                {n > 0 && <span className="ms-1 text-accent">{n}</span>}
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="fx-stack" className="rounded-lg border border-line bg-ground p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 id="fx-stack" className="text-sm font-bold text-ink">
            {label(layer)} effects
          </h3>
          <button
            type="button"
            disabled={disabled || !stack.length}
            onClick={() => writeStack([])}
            className="inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" /> Remove all
          </button>
        </div>
        <StackEditor stack={stack} layer={layer} disabled={disabled} idPrefix="fx-preset" onChange={writeStack} />
        {effectError && stack.some((e) => e.kind === "background-removal" && e.enabled) && (
          <p role="alert" className="mt-2 rounded border border-danger px-2 py-1 text-danger">
            {effectError}
          </p>
        )}
      </section>

      {clip && (
        <section aria-labelledby="fx-clip" className="rounded-lg border border-line bg-ground p-3">
          <h3 id="fx-clip" className="mb-1 text-sm font-bold text-ink">
            This clip only
          </h3>
          <p className="mb-2 text-ink-muted">
            The timeline clip of this layer at the playhead ({(studio.timeMs / 1000).toFixed(1)} s). Drawn after the layer&apos;s effects, for this clip&apos;s time only. Undo with ⌘Z.
          </p>
          <StackEditor
            stack={clipStack}
            layer={layer}
            disabled={disabled || !studio.canEdit}
            idPrefix="fx-clip"
            onChange={(next) => studio.editScene((sc) => setSceneClipEffects(sc, clip.id, next))}
          />
        </section>
      )}

      <section aria-labelledby="fx-bg" className="rounded-lg border border-line bg-ground p-3">
        <h3 id="fx-bg" className="mb-2 text-sm font-bold text-ink">
          Animated background
        </h3>
        <div className="space-y-2">
          <Select<BackgroundMotion>
            id="fx-bg-motion"
            label="Motion"
            value={bg?.motion ?? "none"}
            options={BACKGROUND_MOTIONS}
            disabled={disabled}
            onChange={(motion) => writeBackground(motion === "none" ? undefined : { ...(defaultBackground(motion) as AnimatedBackground), ...(bg ? { speed: bg.speed, intensity: bg.intensity, colorHex: bg.colorHex } : {}), motion })}
          />
          {bg && (
            <>
              <p className="text-ink-muted">{BACKGROUND_MOTIONS.find((m) => m.id === bg.motion)?.note}</p>
              <Slider id="fx-bg-speed" label="Speed" unit="x" value={bg.speed} lim={BACKGROUND_LIMITS.speed} disabled={disabled} onChange={(speed) => writeBackground({ ...bg, speed })} />
              <Slider id="fx-bg-intensity" label="Intensity" value={bg.intensity} lim={BACKGROUND_LIMITS.intensity} disabled={disabled} onChange={(intensity) => writeBackground({ ...bg, intensity })} />
              <div className="flex items-center justify-between gap-2">
                <ColorField id="fx-bg-color" label="Color" value={bg.colorHex ?? "#E4B15A"} disabled={disabled} onChange={(colorHex) => writeBackground({ ...bg, colorHex })} />
                <button type="button" disabled={disabled || !bg.colorHex} onClick={() => writeBackground({ ...bg, colorHex: undefined })} className="rounded border border-edge px-2 py-1 text-ink disabled:opacity-40">
                  Theme accent
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      {warnings.length > 0 && (
        <ul className="space-y-1" aria-label="Effect warnings">
          {warnings.map((w) => (
            <li key={w} className="rounded border border-danger px-2 py-1 text-danger">
              {w}
            </li>
          ))}
        </ul>
      )}
      <p className="text-ink-muted">
        Effects are saved in the preset and drawn the same way on every stage and in the kit. Reduced motion shows the background&apos;s first frame.
      </p>
    </div>
  );
}
