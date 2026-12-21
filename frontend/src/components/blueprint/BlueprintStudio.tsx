"use client";

import React, { useEffect, useRef, useState } from "react";
import { Download, Save, Copy, Sliders, Layers, Maximize2, Minimize2, RotateCcw, Play, UserRound, Type } from "lucide-react";
import { BlueprintPreset, ContentSourceType, StageAnimationStyle, StageLayerId } from "@/types/blueprint";
import type { AvatarKind, AvatarPortrait, AvatarProfile } from "@/types/avatar";
import { Lesson } from "@/types/course";
import { exportVideoGeneratorBundle } from "@/lib/bundleExporter";
import { StagePreview } from "./StagePreview";
import { SchemaField } from "./SchemaField";
import { PresetDiffViewer } from "./PresetDiffViewer";
import { DOMAINS, DomainKey, DomainTab, applyGuardrails, compareVersions } from "@/lib/blueprint/schema";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { LayersPanel } from "./LayersPanel";
import { TypographyPanel } from "./TypographyPanel";
import type { FontAsset } from "@/types/typography";
import { BUILT_IN_FONTS } from "@/lib/typography/fonts";
import { ensureFontLoaded } from "@/lib/typography/fontLoader";
import { usedFontFamilies } from "@/lib/typography/style";
import { AvatarLibrary, PortraitPicker } from "@/components/avatars/AvatarLibrary";
import { VoiceLibrary } from "@/components/avatars/VoiceLibrary";
import type { VoiceModelVersion } from "@/types/persona";
import { AvatarPortraitView } from "@/components/avatars/AvatarPortraitView";
import { KIT_AVATARS, assignAvatar, cloneAvatar } from "@/lib/avatars/library";
import { DRONE_STYLES, THEMES, resolveTheme, stageDroneStyle, themeAvatar } from "@/lib/themes/themes";
import {
  ANIMATION_STYLES,
  DOMAIN_TAB,
  LAYER_FIELDS,
  LAYER_LABELS,
  applyStagePatch,
  layerAnimation,
  resolveStageLayout,
  type StagePatch,
} from "@/lib/stage/layout";

type SideTab = "parameters" | "layers" | "typography" | "avatars";

/** Which stage layer a parameter moves, for hover highlighting from the inspector. */
const FIELD_LAYER: Record<string, StageLayerId> = Object.fromEntries(
  (Object.keys(LAYER_FIELDS) as StageLayerId[]).flatMap((layer) =>
    LAYER_FIELDS[layer].flatMap(({ domain, keys }) => keys.map((k) => [`${domain}.${k}`, layer] as const))
  )
);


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
  avatars?: AvatarProfile[];
  canManageAvatars?: boolean;
  onSaveAvatar?: (avatar: AvatarProfile) => Promise<void>;
  onDeleteAvatar?: (id: string) => Promise<void>;
  /** Versions of the owner's own voice; empty for anyone else. */
  voiceModels?: VoiceModelVersion[];
  canManageVoices?: boolean;
  onSaveVoiceModel?: (voice: VoiceModelVersion) => Promise<void>;
  onDeleteVoiceModel?: (id: string) => Promise<void>;
  fonts?: FontAsset[];
  /** Theme of the selected lesson's track. */
  trackThemeId?: string;
  canManageFonts?: boolean;
  onSaveFont?: (font: FontAsset) => Promise<void>;
  onDeleteFont?: (id: string) => Promise<void>;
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
  avatars = KIT_AVATARS,
  canManageAvatars = false,
  onSaveAvatar = async () => {},
  onDeleteAvatar = async () => {},
  voiceModels = [],
  canManageVoices = false,
  onSaveVoiceModel = async () => {},
  onDeleteVoiceModel = async () => {},
  fonts = BUILT_IN_FONTS,
  trackThemeId,
  canManageFonts = false,
  onSaveFont = async () => {},
  onDeleteFont = async () => {},
}: Props) {
  const [domain, setDomain] = useState<DomainTab>("primary");
  const [previewTheme, setPreviewTheme] = useState<"light" | "dark">("light");
  const [previewSource, setPreviewSource] = useState<ContentSourceType>("human-supervised");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [sideTab, setSideTab] = useState<SideTab>("parameters");
  const [selectedLayer, setSelectedLayer] = useState<StageLayerId | null>(null);
  const [hoverLayer, setHoverLayer] = useState<StageLayerId | null>(null);
  const [animDraft, setAnimDraft] = useState<{ layer: StageLayerId; style: StageAnimationStyle } | null>(null);
  const [replayKey, setReplayKey] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const stageBox = useRef<HTMLDivElement>(null);

  // The stage shows the track's theme; the picker tries another without changing the track.
  const [themeOverride, setThemeOverride] = useState<string | null>(null);
  const theme = resolveTheme(themeOverride ?? trackThemeId);
  const primaryAvatar = themeAvatar(preset, theme, "primary-human-3d", avatars);
  const secondaryAvatar = themeAvatar(preset, theme, "secondary-cartoon-3d", avatars);
  const droneStyle = stageDroneStyle(preset, theme);
  const layout = resolveStageLayout(preset);
  const highlighted = new Set(
    selectedLayer ? LAYER_FIELDS[selectedLayer].flatMap(({ domain, keys }) => keys.map((k) => `${domain}.${k}`)) : []
  );

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === stageBox.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Load the library fonts this preset's text layers use, so the stage draws with them.
  const usedFamilies = usedFontFamilies(preset).join("|");
  useEffect(() => {
    const wanted = new Set(usedFamilies.split("|").filter(Boolean));
    for (const f of fonts) {
      if (wanted.has(f.family)) ensureFontLoaded(f).catch(() => setStatusMsg(`Could not load the font ${f.family}; the stage uses the brand fonts.`));
    }
  }, [usedFamilies, fonts]);

  // Bring the selected layer's first parameter into view.
  useEffect(() => {
    if (!selectedLayer || sideTab !== "parameters") return;
    document.querySelector('[data-stage-highlight="true"]')?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedLayer, domain, sideTab]);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stageBox.current?.requestFullscreen();
    } catch {
      setStatusMsg("This browser refused full screen.");
    }
  };

  const selectLayer = (layer: StageLayerId | null) => {
    setSelectedLayer(layer);
    if (animDraft && animDraft.layer !== layer) setAnimDraft(null);
    if (!layer) return;
    setDomain(DOMAIN_TAB[LAYER_FIELDS[layer][0].domain]);
    if (sideTab === "avatars") setSideTab("parameters");
  };

  const patchStage = (patch: StagePatch) => {
    if (!canWrite) return;
    onChangePreset(applyStagePatch(preset, patch));
  };

  const applyAnimation = () => {
    if (!animDraft) return;
    patchStage({ stageLayout: { animations: { ...layout.animations, [animDraft.layer]: animDraft.style } } });
    setAnimDraft(null);
    setStatusMsg(`${LAYER_LABELS[animDraft.layer]} animation set to ${animDraft.style}. Save the preset to keep it.`);
    setTimeout(() => setStatusMsg(null), 3000);
  };

  /**
   * A new portrait for the avatar on stage. A kit original is never changed: it is cloned
   * first, and the clone gets the portrait and goes on stage.
   */
  /** Shows a slot in the preview: Real uses the human-supervised badge, Cartoon the AI one. */
  const showSlot = (kind: AvatarKind) =>
    setPreviewSource(kind === "primary-human-3d" ? "human-supervised" : "ai-generated");

  const replacePortrait = async (kind: AvatarKind, portrait: AvatarPortrait) => {
    const current = kind === "primary-human-3d" ? primaryAvatar : secondaryAvatar;
    const base = current.locked ? cloneAvatar(current) : current;
    const updated: AvatarProfile = {
      ...base,
      name: current.locked ? (kind === "primary-human-3d" ? "My presenter" : "My AI avatar") : base.name,
      portrait,
      portraitReferenceFile: portrait.fileName,
    };
    try {
      await onSaveAvatar(updated);
      if (canWrite) onChangePreset(assignAvatar(preset, updated));
      setStatusMsg(
        current.locked
          ? `Saved "${updated.name}" with ${portrait.fileName}. The kit original is unchanged. Save the preset to keep it on stage.`
          : `Replaced the portrait of "${updated.name}" with ${portrait.fileName}.`
      );
    } catch (err) {
      setStatusMsg(`Portrait not saved: ${err instanceof Error ? err.message : String(err)}`);
    }
    setTimeout(() => setStatusMsg(null), 6000);
  };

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
          <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
            <label className="block">
              <span className="text-ink-muted">Theme{trackThemeId && !themeOverride ? " (from the track)" : ""}</span>
              <select
                aria-label="Stage theme"
                value={theme.id}
                onChange={(e) => setThemeOverride(e.target.value === (trackThemeId ?? THEMES[0].id) ? null : e.target.value)}
                className="mt-1 w-full rounded border border-edge bg-raised px-2 py-1 text-ink"
              >
                {THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-ink-muted">Drone{preset.stageLayout?.droneStyleId ? " (this preset)" : " (from the theme)"}</span>
              <select
                aria-label="Drone style"
                value={droneStyle.id}
                disabled={!canWrite}
                onChange={(e) =>
                  patchStage({ stageLayout: { droneStyleId: e.target.value === theme.droneStyleId ? undefined : e.target.value } })
                }
                className="mt-1 w-full rounded border border-edge bg-raised px-2 py-1 text-ink"
              >
                {DRONE_STYLES.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div
            ref={stageBox}
            className={fullscreen ? "flex h-full w-full items-center justify-center bg-[#0e0f0c] p-4" : "relative"}
          >
            <div style={fullscreen ? { width: "min(100%, calc((100vh - 2rem) * 16 / 9))" } : undefined} className="relative w-full">
              <StagePreview
                preset={preset}
                previewTheme={previewTheme}
                previewSource={previewSource}
                reducedMotion={reducedMotion}
                showSafeZones={showSafeZones}
                primaryAvatar={primaryAvatar}
                secondaryAvatar={secondaryAvatar}
                interactive={canWrite}
                selectedLayer={selectedLayer}
                highlightedLayer={hoverLayer}
                onSelectLayer={selectLayer}
                onPatch={patchStage}
                animationPreview={animDraft}
                replayKey={replayKey}
                theme={theme}
              />
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={fullscreen ? "Exit full screen" : "Full screen stage preview"}
                title={fullscreen ? "Exit full screen (Esc)" : "Full screen"}
                className="absolute bottom-2 left-2 z-[60] rounded border border-edge bg-surface/90 p-1.5 text-ink hover:border-accent"
              >
                {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
          <p className="mt-2 text-[11px] text-ink-muted">
            {canWrite
              ? selectedLayer
                ? `${LAYER_LABELS[selectedLayer]} selected: drag to move, drag the corner to resize, Esc to deselect.`
                : "Click a box on the stage to select it and edit its parameters."
              : "Read-only for your role."}
          </p>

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
        <div role="tablist" aria-label="Studio panels" className="mb-4 flex flex-wrap gap-1 rounded-lg border border-line bg-ground p-1 text-xs font-semibold">
          {(
            [
              ["parameters", "Parameters", Sliders],
              ["layers", "Layers", Layers],
              ["typography", "Typography", Type],
              ["avatars", "Avatars", UserRound],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={sideTab === id}
              onClick={() => setSideTab(id)}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 ${sideTab === id ? "bg-accent text-accent-ink" : "text-ink-body hover:bg-raised"}`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>

        {sideTab === "layers" && (
          <div className="space-y-4">
            <LayersPanel
              preset={preset}
              canWrite={canWrite}
              selectedLayer={selectedLayer}
              onSelectLayer={(l) => selectLayer(l)}
              onHoverLayer={setHoverLayer}
              onPatch={patchStage}
            />
            {selectedLayer ? (
              <div className="rounded-lg border border-accent bg-ground p-3 text-xs">
                <div className="mb-2 flex items-center justify-between">
                  <strong className="text-ink">{LAYER_LABELS[selectedLayer]}: animation style</strong>
                  <button type="button" onClick={() => setSideTab("parameters")} className="text-accent underline">
                    Edit parameters
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {ANIMATION_STYLES.map((a) => {
                    const current = (animDraft?.layer === selectedLayer ? animDraft.style : layerAnimation(layout, selectedLayer)) === a.id;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        title={a.note}
                        aria-pressed={current}
                        onClick={() => {
                          setAnimDraft(
                            a.id === layerAnimation(layout, selectedLayer) ? null : { layer: selectedLayer, style: a.id }
                          );
                          setReplayKey((k) => k + 1);
                        }}
                        className={`rounded border px-2 py-1.5 text-start ${current ? "border-accent bg-raised text-ink" : "border-line text-ink-body hover:border-accent"}`}
                      >
                        {a.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-ink-muted">
                  {animDraft
                    ? `Previewing ${animDraft.style} on the stage. Apply to keep it.`
                    : `Applied: ${layerAnimation(layout, selectedLayer)}.`}{" "}
                  {reducedMotion && "Motion is off (Static); switch to Animated to see it."}
                </p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    disabled={!animDraft || !canWrite}
                    onClick={applyAnimation}
                    className="rounded bg-accent px-3 py-1.5 font-semibold text-accent-ink disabled:opacity-40"
                  >
                    Apply
                  </button>
                  <button
                    type="button"
                    disabled={!animDraft}
                    onClick={() => setAnimDraft(null)}
                    className="inline-flex items-center gap-1 rounded border border-edge px-3 py-1.5 text-ink disabled:opacity-40"
                  >
                    <RotateCcw className="h-3 w-3" /> Revert
                  </button>
                  <button
                    type="button"
                    onClick={() => setReplayKey((k) => k + 1)}
                    className="inline-flex items-center gap-1 rounded border border-edge px-3 py-1.5 text-ink hover:border-accent"
                  >
                    <Play className="h-3 w-3" /> Replay
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-ink-muted">Select a layer to choose its animation style.</p>
            )}
          </div>
        )}

        {sideTab === "typography" && (
          <TypographyPanel
            preset={preset}
            fonts={fonts}
            canWrite={canWrite}
            canManageFonts={canManageFonts}
            selectedLayer={selectedLayer}
            onChangePreset={onChangePreset}
            onSaveFont={onSaveFont}
            onDeleteFont={onDeleteFont}
          />
        )}

        {sideTab === "avatars" && (
          <AvatarLibrary
            avatars={avatars}
            preset={preset}
            presets={presets}
            canWrite={canWrite}
            canManage={canManageAvatars}
            stageKind={previewSource === "human-supervised" ? "primary-human-3d" : "secondary-cartoon-3d"}
            stageAvatars={{ "primary-human-3d": primaryAvatar, "secondary-cartoon-3d": secondaryAvatar }}
            onAssign={(a) => {
              onChangePreset(assignAvatar(preset, a));
              showSlot(a.kind);
            }}
            onShow={showSlot}
            onSave={onSaveAvatar}
            onDelete={onDeleteAvatar}
            voiceModels={voiceModels}
            canSeeVoices={canManageVoices}
          />
        )}
        {sideTab === "avatars" && canManageVoices && (
          <VoiceLibrary voices={voiceModels} avatars={avatars} onSave={onSaveVoiceModel} onDelete={onDeleteVoiceModel} />
        )}

        {sideTab === "parameters" && (<>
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

        {(domain === "primary" || domain === "secondary") && (
          <PortraitStrip
            avatar={domain === "primary" ? primaryAvatar : secondaryAvatar}
            canManage={canManageAvatars}
            onPicked={(portrait) => replacePortrait(domain === "primary" ? "primary-human-3d" : "secondary-cartoon-3d", portrait)}
            onError={(m) => setStatusMsg(m)}
            onOpenLibrary={() => setSideTab("avatars")}
          />
        )}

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
                    const fieldId = `${activeDomain.key}.${field.key}`;
                    const isHighlighted = highlighted.has(fieldId);
                    const layer = FIELD_LAYER[fieldId];
                    return (
                      <div
                        key={field.key}
                        data-stage-highlight={isHighlighted ? "true" : undefined}
                        onMouseEnter={() => layer && setHoverLayer(layer)}
                        onMouseLeave={() => layer && setHoverLayer(null)}
                        className={`rounded-lg transition ${isHighlighted ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : layer ? "hover:ring-1 hover:ring-edge" : ""}`}
                        title={layer ? `Moves the ${LAYER_LABELS[layer].toLowerCase()} on the stage` : undefined}
                      >
                        <SchemaField
                          field={field}
                          value={values[field.key]}
                          canWrite={canWrite}
                          inactive={field.disabledWhen ? Boolean(values[field.disabledWhen]) : false}
                          onChange={(v) => patchField(activeDomain.key, field.key, v)}
                        />
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>
        )}
        </>)}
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

/** The avatar on stage for this tab, with Browse to upload a new portrait reference file. */
function PortraitStrip({
  avatar,
  canManage,
  onPicked,
  onError,
  onOpenLibrary,
}: {
  avatar: AvatarProfile;
  canManage: boolean;
  onPicked: (portrait: AvatarPortrait) => Promise<void>;
  onError: (message: string) => void;
  onOpenLibrary: () => void;
}) {
  return (
    <div className="mb-5 flex items-center gap-3 rounded-lg border border-line bg-ground p-3 text-xs">
      <AvatarPortraitView avatar={avatar} compact className="h-16 w-16 shrink-0 rounded-md border border-line" />
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-ink">{avatar.name}</div>
        <div className="truncate font-mono text-[10px] text-ink-muted" title={avatar.portraitReferenceFile}>
          {avatar.portraitReferenceFile} {avatar.portrait ? "" : "(not uploaded yet)"}
        </div>
        {avatar.locked && canManage && (
          <div className="text-[10px] text-ink-muted">Kit original: a new portrait goes on a clone, and the original stays as it is.</div>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <PortraitPicker
          label={avatar.portrait ? "Replace portrait…" : "Browse portrait…"}
          disabled={!canManage}
          onPicked={onPicked}
          onError={onError}
        />
        <button type="button" onClick={onOpenLibrary} className="text-[11px] text-accent underline">
          Avatar library
        </button>
      </div>
    </div>
  );
}
