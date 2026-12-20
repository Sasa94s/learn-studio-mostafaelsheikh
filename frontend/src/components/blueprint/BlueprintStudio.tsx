"use client";

import React, { useState } from "react";
import { Download, Save, Copy, RotateCcw, Sparkles, Sliders } from "lucide-react";
import {
  BlueprintPreset,
  ContentSourceType,
  RoleLensId,
} from "@/types/blueprint";
import { Lesson } from "@/types/course";
import { exportVideoGeneratorBundle } from "@/lib/bundleExporter";
import { StagePreview } from "./StagePreview";

type DomainTab = "primary" | "secondary" | "background" | "dialogue" | "drone";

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
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const patch = <K extends keyof BlueprintPreset>(section: K, value: BlueprintPreset[K]) => {
    if (!canWrite) return;
    onChangePreset({ ...preset, [section]: value });
  };

  const handleSave = async () => {
    await onSavePreset(preset);
    setStatusMsg(`Saved preset "${preset.name}" (v${preset.version})`);
    setTimeout(() => setStatusMsg(null), 3000);
  };

  const handleExport = async () => {
    const res = await exportVideoGeneratorBundle(preset, selectedLesson);
    setStatusMsg(`Exported ${res.filename} (${res.fileCount} files + SHA-256 manifest)`);
    setTimeout(() => setStatusMsg(null), 4000);
  };

  const p = preset.primaryChar;
  const s = preset.secondaryChar;
  const b = preset.background;
  const dlg = preset.dialogueTheme;
  const d = preset.droneDesign;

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
            </div>
          </div>

          <StagePreview
            preset={preset}
            previewTheme={previewTheme}
            previewSource={previewSource}
            reducedMotion={reducedMotion}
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
              onClick={handleExport}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-accent px-4 py-2.5 text-xs font-semibold text-accent-ink transition hover:opacity-95 disabled:opacity-40"
            >
              <Download className="h-4 w-4" />
              Download AI Video Generator Kit (.zip)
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
        <div className="mb-5 flex flex-wrap gap-1.5 border-b border-line pb-3 text-xs font-medium">
          {(
            [
              ["primary", "1. Primary Char 3D"],
              ["secondary", "2. Secondary Cartoon AI"],
              ["background", "3. Background"],
              ["dialogue", "4. Dialogue Theme"],
              ["drone", "5. Drone Design"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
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

        {/* DOMAIN 1: PRIMARY CHAR MODEL */}
        {domain === "primary" && (
          <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
            <RangeField label="Likeness Lock Strength" value={p.likenessLockStrength} min={0.7} max={1} step={0.01} disabled={!canWrite} onChange={(v) => patch("primaryChar", { ...p, likenessLockStrength: v })} />
            <RangeField label="Realism Level" value={p.realismLevel} min={0.65} max={0.95} step={0.01} disabled={!canWrite} onChange={(v) => patch("primaryChar", { ...p, realismLevel: v })} />
            <RangeField label="Beard Length (mm)" value={p.beardLengthMm} min={1.5} max={6} step={0.5} disabled={!canWrite} onChange={(v) => patch("primaryChar", { ...p, beardLengthMm: v })} />
            <RangeField label="Skin Subsurface Scattering" value={p.skinSubsurfaceScattering} min={0.1} max={1} step={0.05} disabled={!canWrite} onChange={(v) => patch("primaryChar", { ...p, skinSubsurfaceScattering: v })} />
            <RangeField label="Focal Length (mm)" value={p.focalLengthMm} min={35} max={85} step={5} disabled={!canWrite} onChange={(v) => patch("primaryChar", { ...p, focalLengthMm: v })} />
            <RangeField label="Subject Center X (%)" value={p.subjectCenterXPercent} min={50} max={72} step={1} disabled={!canWrite} onChange={(v) => patch("primaryChar", { ...p, subjectCenterXPercent: v })} />
            <RangeField label="Rim Light Intensity" value={p.rimLightIntensity} min={0} max={1} step={0.02} disabled={!canWrite} onChange={(v) => patch("primaryChar", { ...p, rimLightIntensity: v })} />
            <RangeField label="Gesture Intensity" value={p.gestureIntensity} min={0.1} max={0.9} step={0.05} disabled={!canWrite} onChange={(v) => patch("primaryChar", { ...p, gestureIntensity: v })} />

            <SelectField label="Render Target" value={p.renderTarget} options={["blender-cycles", "unreal-metahuman", "ai-video-keyframe"]} disabled={!canWrite} onChange={(v) => patch("primaryChar", { ...p, renderTarget: v as typeof p.renderTarget })} />
            <SelectField label="Garment Style" value={p.garmentType} options={["dark-charcoal-crewneck", "matte-dark-knit-polo", "minimal-overshirt"]} disabled={!canWrite} onChange={(v) => patch("primaryChar", { ...p, garmentType: v as typeof p.garmentType })} />
            <SelectField label="Facial Rig Standard" value={p.rigStandard} options={["arkit-52", "oculus-15-visemes"]} disabled={!canWrite} onChange={(v) => patch("primaryChar", { ...p, rigStandard: v as typeof p.rigStandard })} />
            <SelectField label="Default Expression" value={p.defaultExpression} options={["approachable-confident", "warm-explaining", "focused-emphasis"]} disabled={!canWrite} onChange={(v) => patch("primaryChar", { ...p, defaultExpression: v as typeof p.defaultExpression })} />

            <ToggleField label="Enforce No Glasses (Portrait Lock)" checked={p.noGlassesEnforced} disabled={!canWrite} onChange={(c) => patch("primaryChar", { ...p, noGlassesEnforced: c })} />
            <ToggleField label="Disclose Synthesized Audio if Used" checked={p.discloseSynthesizedAudioIfUsed} disabled={!canWrite} onChange={(c) => patch("primaryChar", { ...p, discloseSynthesizedAudioIfUsed: c })} />
          </div>
        )}

        {/* DOMAIN 2: SECONDARY CARTOON CHAR MODEL */}
        {domain === "secondary" && (
          <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
            <RangeField label="Stylization Level" value={s.stylizationLevel} min={0.4} max={0.85} step={0.01} disabled={!canWrite} onChange={(v) => patch("secondaryChar", { ...s, stylizationLevel: v })} />
            <RangeField label="Eye Scale Multiplier" value={s.eyeScaleMultiplier} min={1.05} max={1.28} step={0.01} disabled={!canWrite} onChange={(v) => patch("secondaryChar", { ...s, eyeScaleMultiplier: v })} />
            <RangeField label="Silhouette Simplification" value={s.silhouetteSimplification} min={0.3} max={0.8} step={0.02} disabled={!canWrite} onChange={(v) => patch("secondaryChar", { ...s, silhouetteSimplification: v })} />
            <RangeField label="Exaggeration Cap (Adult Educator <= 0.25)" value={s.exaggerationCap} min={0.05} max={0.25} step={0.01} disabled={!canWrite} onChange={(v) => patch("secondaryChar", { ...s, exaggerationCap: v })} />
            <RangeField label="Jaw Softness" value={s.jawSoftness} min={0.1} max={0.5} step={0.02} disabled={!canWrite} onChange={(v) => patch("secondaryChar", { ...s, jawSoftness: v })} />
            <RangeField label="Specular Softness" value={s.specularSoftness} min={0.2} max={0.9} step={0.02} disabled={!canWrite} onChange={(v) => patch("secondaryChar", { ...s, specularSoftness: v })} />

            <SelectField label="Stylized Shader Model" value={s.shaderModel} options={["matte-satin-adult", "editorial-stylized-3d", "soft-toon-3d"]} disabled={!canWrite} onChange={(v) => patch("secondaryChar", { ...s, shaderModel: v as typeof s.shaderModel })} />
            <SelectField label="Beard Sculpt Style" value={s.beardSculptStyle} options={["clean-sculpted-trim", "soft-painted-stubble"]} disabled={!canWrite} onChange={(v) => patch("secondaryChar", { ...s, beardSculptStyle: v as typeof s.beardSculptStyle })} />

            <ToggleField label="Inherit Facial Proportions from Primary" checked={s.inheritProportionsFromPrimary} disabled={!canWrite} onChange={(c) => patch("secondaryChar", { ...s, inheritProportionsFromPrimary: c })} />
            <ToggleField label="Enforce No Glasses" checked={s.noGlassesEnforced} disabled={!canWrite} onChange={(c) => patch("secondaryChar", { ...s, noGlassesEnforced: c })} />
            <ToggleField label="Sync Wardrobe with Primary" checked={s.syncWardrobeWithPrimary} disabled={!canWrite} onChange={(c) => patch("secondaryChar", { ...s, syncWardrobeWithPrimary: c })} />
            <ToggleField label="Sync Rig & Camera Framing" checked={s.syncRigWithPrimary} disabled={!canWrite} onChange={(c) => patch("secondaryChar", { ...s, syncRigWithPrimary: c })} />
          </div>
        )}

        {/* DOMAIN 3: BACKGROUND */}
        {domain === "background" && (
          <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
            <SelectField label="Theme Export Mode" value={b.themeExportMode} options={["light", "dark", "dual-export"]} disabled={!canWrite} onChange={(v) => patch("background", { ...b, themeExportMode: v as typeof b.themeExportMode })} />
            <SelectField label="Studio Environment Preset" value={b.studioPreset} options={["warm-stone-minimalist", "dark-architectural-study", "clean-editorial-backdrop"]} disabled={!canWrite} onChange={(v) => patch("background", { ...b, studioPreset: v as typeof b.studioPreset })} />
            <RangeField label="Light Theme Key Light (K)" value={b.keyLightKelvinLightTheme} min={4800} max={5800} step={100} disabled={!canWrite} onChange={(v) => patch("background", { ...b, keyLightKelvinLightTheme: v })} />
            <RangeField label="Dark Theme Tungsten Key (K)" value={b.keyLightKelvinDarkTheme} min={2800} max={3800} step={100} disabled={!canWrite} onChange={(v) => patch("background", { ...b, keyLightKelvinDarkTheme: v })} />
            <RangeField label="Background Blur (px)" value={b.backgroundBlurPx} min={0} max={18} step={1} disabled={!canWrite} onChange={(v) => patch("background", { ...b, backgroundBlurPx: v })} />
            <RangeField label="Aperture (f-stop)" value={b.apertureFStop} min={1.8} max={5.6} step={0.2} disabled={!canWrite} onChange={(v) => patch("background", { ...b, apertureFStop: v })} />
            <RangeField label="Diagram Safe X (%)" value={b.diagramZoneXPercent} min={4} max={12} step={1} disabled={!canWrite} onChange={(v) => patch("background", { ...b, diagramZoneXPercent: v })} />
            <RangeField label="Diagram Width (%)" value={b.diagramZoneWidthPercent} min={30} max={44} step={1} disabled={!canWrite} onChange={(v) => patch("background", { ...b, diagramZoneWidthPercent: v })} />
            <RangeField label="Caption Safe Bottom (%)" value={b.captionSafeBottomPercent} min={12} max={20} step={1} disabled={!canWrite} onChange={(v) => patch("background", { ...b, captionSafeBottomPercent: v })} />
            <ToggleField label="Forbid Blue/Purple Neon Lighting" checked={b.forbidBluePurpleNeon} disabled={!canWrite} onChange={(c) => patch("background", { ...b, forbidBluePurpleNeon: c })} />
            <ToggleField label="Lock Strictly to Brand-Kit Tokens" checked={b.enforceBrandTokensOnly} disabled={!canWrite} onChange={(c) => patch("background", { ...b, enforceBrandTokensOnly: c })} />
          </div>
        )}

        {/* DOMAIN 4: DIALOGUE THEME DESIGN */}
        {domain === "dialogue" && (
          <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
            <SelectField label="Dialect & Technical Register" value={dlg.dialectStyle} options={["egyptian-arabic-tech-english", "modern-standard-arabic-tech-english", "english-concise"]} disabled={!canWrite} onChange={(v) => patch("dialogueTheme", { ...dlg, dialectStyle: v as typeof dlg.dialectStyle })} />
            <SelectField label="Audio Path" value={dlg.audioPath} options={["path-a-human-recording", "path-b-synthesized-script"]} disabled={!canWrite} onChange={(v) => patch("dialogueTheme", { ...dlg, audioPath: v as typeof dlg.audioPath })} />
            <SelectField label="Arabic Typeface" value={dlg.arabicFont} options={["IBM Plex Sans Arabic", "Cairo", "Readex Pro"]} disabled={!canWrite} onChange={(v) => patch("dialogueTheme", { ...dlg, arabicFont: v as typeof dlg.arabicFont })} />
            <SelectField label="Forced Alignment Tool" value={dlg.forcedAlignmentTool} options={["whisperx", "mfa", "rhubarb", "manual-json"]} disabled={!canWrite} onChange={(v) => patch("dialogueTheme", { ...dlg, forcedAlignmentTool: v as typeof dlg.forcedAlignmentTool })} />
            <RangeField label="Speaking Pacing (WPM)" value={dlg.pacingWpm} min={115} max={165} step={1} disabled={!canWrite} onChange={(v) => patch("dialogueTheme", { ...dlg, pacingWpm: v })} />
            <RangeField label="Caption Font Size (px)" value={dlg.captionFontSizePx} min={16} max={28} step={1} disabled={!canWrite} onChange={(v) => patch("dialogueTheme", { ...dlg, captionFontSizePx: v })} />
            <RangeField label="Caption Backdrop Opacity" value={dlg.captionBgOpacity} min={0.7} max={0.95} step={0.01} disabled={!canWrite} onChange={(v) => patch("dialogueTheme", { ...dlg, captionBgOpacity: v })} />
            <RangeField label="Diagram Corner Radius (px)" value={dlg.diagramCardRadiusPx} min={6} max={18} step={1} disabled={!canWrite} onChange={(v) => patch("dialogueTheme", { ...dlg, diagramCardRadiusPx: v })} />
            <ToggleField label="Forbid Unauthorized Voice Cloning" checked={dlg.forbidUnauthorizedVoiceClone} disabled={!canWrite} onChange={(c) => patch("dialogueTheme", { ...dlg, forbidUnauthorizedVoiceClone: c })} />
            <ToggleField label="Keep Script/Audio/Captions/LipSync Decoupled" checked={dlg.separateAudioCaptionsLipsync} disabled={!canWrite} onChange={(c) => patch("dialogueTheme", { ...dlg, separateAudioCaptionsLipsync: c })} />
          </div>
        )}

        {/* DOMAIN 5: DRONE DESIGN SETTINGS */}
        {domain === "drone" && (
          <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
            <SelectField label="Active Role Lens (Exact Brand-Kit SVG)" value={d.activeLens} options={["all", "technical-lead", "solution-architect"]} disabled={!canWrite} onChange={(v) => patch("droneDesign", { ...d, activeLens: v as RoleLensId })} />
            <SelectField label="Shell Material Finish" value={d.shellFinish} options={["matte-warm-ceramic", "anodized-warm-stone"]} disabled={!canWrite} onChange={(v) => patch("droneDesign", { ...d, shellFinish: v as typeof d.shellFinish })} />
            <RangeField label="Drone Scale (% Frame Width)" value={d.scalePercentOfFrame} min={8} max={14} step={0.5} disabled={!canWrite} onChange={(v) => patch("droneDesign", { ...d, scalePercentOfFrame: v })} />
            <RangeField label="Safe Anchor X (%)" value={d.anchorXPercent} min={78} max={90} step={1} disabled={!canWrite} onChange={(v) => patch("droneDesign", { ...d, anchorXPercent: v })} />
            <RangeField label="Safe Anchor Y (%)" value={d.anchorYPercent} min={24} max={44} step={1} disabled={!canWrite} onChange={(v) => patch("droneDesign", { ...d, anchorYPercent: v })} />
            <RangeField label="Calm Hover Amplitude (px)" value={d.idleHoverAmplitudePx} min={0} max={8} step={0.5} disabled={!canWrite} onChange={(v) => patch("droneDesign", { ...d, idleHoverAmplitudePx: v })} />
            <RangeField label="Calm Hover Period (sec)" value={d.idleHoverPeriodSec} min={4} max={9} step={0.5} disabled={!canWrite} onChange={(v) => patch("droneDesign", { ...d, idleHoverPeriodSec: v })} />
            <RangeField label="Proposed Switch Transition (ms)" value={d.switchTransitionMs} min={200} max={500} step={10} disabled={!canWrite} onChange={(v) => patch("droneDesign", { ...d, switchTransitionMs: v })} />
            <ToggleField label="Return to Calm Idle During Explanation" checked={d.returnToCalmIdleDuringSpeech} disabled={!canWrite} onChange={(c) => patch("droneDesign", { ...d, returnToCalmIdleDuringSpeech: c })} />
            <ToggleField label="Include Reduced-Motion Static Lens & Still Frame" checked={d.reducedMotionStaticLens} disabled={!canWrite} onChange={(c) => patch("droneDesign", { ...d, reducedMotionStaticLens: c })} />
          </div>
        )}
      </div>
    </div>
  );
}

function RangeField({
  label,
  value,
  min,
  max,
  step,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block rounded-lg border border-line bg-ground p-3">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="font-medium text-ink-body">{label}</span>
        <span className="font-mono font-semibold text-accent">{value}</span>
      </div>
      <input
        type="range"
        disabled={disabled}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full accent-[var(--accent)]"
      />
    </label>
  );
}

function SelectField({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block rounded-lg border border-line bg-ground p-3">
      <span className="mb-1.5 block font-medium text-ink-body">{label}</span>
      <select
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded border border-edge bg-surface px-2.5 py-1.5 font-mono text-xs text-ink"
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </label>
  );
}

function ToggleField({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (c: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-line bg-ground p-3">
      <span className="font-medium text-ink-body">{label}</span>
      <input
        type="checkbox"
        disabled={disabled}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[var(--accent)]"
      />
    </label>
  );
}
