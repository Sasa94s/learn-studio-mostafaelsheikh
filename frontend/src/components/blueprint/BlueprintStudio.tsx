"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LessonVideo } from "@/types/timeline";
import { SpacePlayback } from "@/components/timeline/SpacePlayback";
import { StudioSceneProvider } from "@/components/timeline/useStudioScene";
import { VideoExportPanel } from "@/components/export/VideoExportPanel";
import { TimelinePanel } from "@/components/timeline/TimelinePanel";
import { TimelineDock } from "@/components/timeline/TimelineDock";
import { AudioPanel } from "@/components/audio/AudioPanel";
import { PrivateAvatarNotice } from "@/components/avatars/PrivateAvatarNotice";
import { usesPrivateAvatar } from "@/lib/avatars/privateAvatars";
import { MotionCapturePanel } from "@/components/avatars/MotionCapturePanel";
import { MOTION_CAPTURE_EVENT } from "@/lib/avatars/captureRequest";
import { AudioMixPlayer, useMixPlayback } from "@/components/audio/AudioMixPlayer";
import { AutoVoiceLayer } from "@/components/voice/AutoVoice";
import { NarrationHost } from "@/components/voice/NarrationHost";
import { narratedTimeline } from "@/lib/voice/narration";
import { SceneStage } from "@/components/timeline/SceneStage";
import { InteractionsPanel } from "@/components/interactive/InteractionsPanel";
import { Captions, Download, Save, Copy, Sliders, Layers, Maximize2, Minimize2, RotateCcw, RefreshCw, Play, UserRound, Type, Mic, GitCompare, AudioLines, MessageSquare, Cloud, Circle, Move, FolderOpen, ListChecks, ZoomIn, ZoomOut, Hand, MousePointer2, LayoutTemplate, Upload, Clapperboard, Drama, Laugh, BookImage, Film, PenTool, Wand2, MousePointerClick, ScanFace, Radio, GalleryVertical, AppWindow } from "lucide-react";
import { BlueprintPreset, BuiltinLayerId, CaptionEdge, ContentSourceType, StageAnimationStyle, StageAsset, StageLayerId } from "@/types/blueprint";
import { RecordingPanel } from "@/components/recording/RecordingPanel";
import { CaptionTakesHost } from "@/components/recording/CaptionTakes";
import { RecordingBar } from "@/components/recording/RecordingBar";
import { LiveBar } from "@/components/live/LiveBar";
import { LivePanel } from "@/components/live/LivePanel";
import { RecordedMediaLayer } from "@/components/recording/RecordedMediaLayer";
import { CaptionsPanel } from "@/components/captions/CaptionsPanel";
import { StageCaption } from "@/components/captions/StageCaption";
import type { StudioUser } from "@/types/auth";
import type { ProjectView } from "@/types/project";
import type { AvatarKind, AvatarPortrait, AvatarProfile } from "@/types/avatar";
import { Lesson } from "@/types/course";
import { exportVideoGeneratorBundle } from "@/lib/bundleExporter";
import { SceneStagePreview } from "@/components/effects/SceneStagePreview";
import { EffectsPanel } from "./EffectsPanel";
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
import { CloudStoragePanel } from "@/components/cloud/CloudStoragePanel";
import type { VoiceModelVersion } from "@/types/persona";
import { AvatarPortraitView } from "@/components/avatars/AvatarPortraitView";
import { KIT_AVATARS, assignAvatar, cloneAvatar, isOriginalLookFile } from "@/lib/avatars/library";
import { DRONE_STYLES, THEMES, resolveTheme, stageDroneStyle, themeAvatar } from "@/lib/themes/themes";
import { enterElement, fullScreenElement, leaveElement } from "@/components/workspace/fullScreen";
import { FloatingPanel } from "@/components/workspace/FloatingPanel";
import { SideDock, type DockedContent } from "@/components/workspace/SideDock";
import { OptionsBar } from "@/components/stage/OptionsBar";
import { dockHintAt, type DropHint } from "@/components/workspace/dockDrop";
import { StudioCursorEffectsPanel } from "@/components/cursor/CursorEffectsPanel";
import { MediaBin } from "@/components/media/MediaBin";
import { StageTitles } from "@/components/media/StageTitles";
import type { MediaItem } from "@/types/media";
import type { UserRole } from "@/types/auth";
import { FILE_COMMAND_EVENT, type Workspace } from "@/components/workspace/useWorkspaceLayout";
import { TOOLBAR_H, STAGE_COMMANDS, type FileCommandDetail, type StageCommand, type PanelId, groupFront, isDocked, isPanelVisible, panelDef, panelHome, panelInsets, placeRect, sideInset, timelineInsets } from "@/lib/workspace/panels";
import { isTypingTarget, zoomLabel } from "@/lib/workspace/viewport";
import { TalkMenu } from "@/components/cinema/TalkMenu";
import { CinemaPanel } from "@/components/cinema/CinemaPanel";
import { SkitPanel } from "@/components/skits/SkitPanel";
import { StoryPanel } from "@/components/story/StoryPanel";
import { WalkPanel } from "@/components/walk/WalkPanel";
import { ReactionsPanel } from "@/components/reactions/ReactionsPanel";
import { StoryFramePanel } from "@/components/storyFrame/StoryFramePanel";
import { FinalPicture } from "@/components/cinema/FinalPicture";
import { useCanvasView } from "@/components/workspace/useCanvasView";
import { ContextMenu, type MenuEntry } from "@/components/workspace/ContextMenu";
import { ChangeAvatarDialog } from "@/components/avatars/ChangeAvatarDialog";
import { SceneAnnotationsPanel, StageAnnotations } from "@/components/annotations/SceneAnnotations";
import { BRAND_TOKENS } from "@/lib/bundle/compile";
import { MotionPanel } from "@/components/motion/MotionPanel";
import {
  CAPTION_EDGES,
  DOMAIN_TAB,
  LAYER_FIELDS,
  addAssets,
  animationStylesFor,
  applyStagePatch,
  captionPlacement,
  dragPatch,
  findAsset,
  isAssetLayer,
  layerFields,
  layerLabel,
  removeAssets,
  setAssetBackground,
  layerAnimation,
  layersInBox,
  boxFromPoints,
  moveLayer,
  moveLayersToEdge,
  toggleSelection,
  type Box,
  resolveStageLayout,
  type StagePatch,
} from "@/lib/stage/layout";
import {
  allTemplates,
  applyTemplate,
  fitToZone,
  stageTemplate,
  templateFromStage,
  zonesFromBoxes,
  type CustomTemplate,
} from "@/lib/stage/templates";
import { loadCustomTemplates, mergeTemplates, saveCustomTemplates } from "@/lib/stage/templateStore";
import { IMPORT_ACCEPT, classifyFile, newAssetId } from "@/lib/stage/importFiles";
import {
  BACKGROUND_ID_PREFIX,
  COMPONENT_TEMPLATES,
  MAX_OWN_BACKGROUNDS,
  applyComponentTemplate,
  applyOwnBackground,
  isComponentActive,
  withTone,
  type ComponentSlot,
  type ComponentTemplate,
  type OwnBackground,
} from "@/lib/stage/componentTemplates";
import { loadOwnBackgrounds, saveOwnBackgrounds } from "@/lib/stage/backgroundStore";
import { putAssetFile } from "@/lib/stage/assetStore";
import { lessonTimelines, playbackStyles, sampleTimeline } from "@/lib/stage/playback";
import { readFontFile } from "@/lib/typography/fontLoader";
import { fontFromUpload } from "@/lib/typography/fonts";
import { TemplatePicker, SaveTemplateDialog, type PickerTab } from "@/components/stage/TemplatePicker";
import { PROJECT_EXT } from "@/lib/stage/projectFile";
import type { CanvasMemory } from "@/lib/project/canvasMemory";
import { mediaSize, useFileImport } from "@/components/stage/useFileImport";
import { PlaybackBar, useLessonPlayback } from "@/components/stage/PlaybackBar";
import { PositionFields } from "@/components/stage/PositionFields";

const EDGE_LABELS: Record<CaptionEdge, string> = { bottom: "Bottom", top: "Top", left: "Left", right: "Right" };


/** Which stage layer a parameter moves, for hover highlighting from the inspector. */
const FIELD_LAYER: Record<string, StageLayerId> = Object.fromEntries(
  (Object.keys(LAYER_FIELDS) as BuiltinLayerId[]).flatMap((layer) =>
    LAYER_FIELDS[layer].flatMap(({ domain, keys }) => keys.map((k) => [`${domain}.${k}`, layer] as const))
  )
);


interface Props {
  /** Which floating panels are open and where (the Window menu drives it). */
  workspace: Workspace;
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
  /** The owner's private avatars with their archive; missing for anyone else. */
  privateAvatars?: AvatarProfile[];
  onRestorePrivateAvatar?: (id: string) => Promise<void>;
  onDeletePrivateAvatar?: (id: string) => Promise<void>;
  onKeepAvatarVersion?: (avatar: AvatarProfile) => Promise<void>;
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
  /** Saves the selected lesson's video timeline. */
  onChangeLessonVideo?: (lessonId: string, video: LessonVideo) => void;
  /** Saves a preset from a dropped .json and puts it on the stage. */
  canImportPresets?: boolean;
  onImportPreset?: (preset: BlueprintPreset) => Promise<void>;
  /** Opens a dropped .lstudio project file. */
  onOpenProjectFile?: (file: File) => void;
  /** Theme picked for this project; missing follows the track. */
  projectThemeId?: string;
  onChangeTheme?: (themeId: string | undefined) => void;
  /** How the stage was last looked at in this project, and where to keep it. */
  initialView?: ProjectView;
  onViewChange?: (view: ProjectView) => void;
  /** Undo, playhead and zoom of this project, kept while another tab is shown. */
  memory?: CanvasMemory;
  /** Media bin and library records; the files stay on this device. */
  mediaItems?: MediaItem[];
  role?: UserRole;
  canManageMedia?: boolean;
  onSaveMediaItem?: (item: MediaItem) => Promise<void>;
  onDeleteMediaItem?: (id: string) => Promise<void>;
  /** The Review panel's content (comments, links, verdict); it reads the shared scene. */
  reviewPanel?: React.ReactNode;
  /** The signed-in user, for caption sign-off. */
  user?: StudioUser | null;
}

export function BlueprintStudio({
  workspace,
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
  privateAvatars,
  onRestorePrivateAvatar,
  onDeletePrivateAvatar,
  onKeepAvatarVersion,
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
  onChangeLessonVideo,
  canImportPresets = false,
  onImportPreset,
  onOpenProjectFile = () => {},
  projectThemeId,
  onChangeTheme = () => {},
  initialView,
  onViewChange,
  memory,
  mediaItems = [],
  role = "learner",
  canManageMedia = false,
  onSaveMediaItem = async () => {},
  onDeleteMediaItem = async () => {},
  reviewPanel,
  user = null,
}: Props) {
  const [domain, setDomain] = useState<DomainTab>("primary");
  const [previewTheme, setPreviewTheme] = useState<"light" | "dark">(initialView?.tone ?? "light");
  const [previewSource, setPreviewSource] = useState<ContentSourceType>(initialView?.source ?? "human-supervised");
  const keepView = useRef(onViewChange);
  keepView.current = onViewChange;
  const firstView = useRef(true);
  useEffect(() => {
    if (firstView.current) firstView.current = false;
    else keepView.current?.({ tone: previewTheme, source: previewSource });
  }, [previewTheme, previewSource]);
  const [reducedMotion, setReducedMotion] = useState(false);
  // Template zones show by default; a blank stage has none.
  const [showSafeZones, setShowSafeZones] = useState(true);
  const [customTemplates, setCustomTemplates] = useState<CustomTemplate[]>([]);
  const [pickerTab, setPickerTab] = useState<PickerTab | null>(null);
  const [ownBackgrounds, setOwnBackgrounds] = useState<OwnBackground[]>([]);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);
  const [timelineId, setTimelineId] = useState<string | null>(null);
  const [snapping, setSnapping] = useState(true);
  const [selectedBox, setSelectedBox] = useState<Box | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  /** The room the panels live in: the canvas without the timeline. */
  const panelsRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 1280, height: 720 });
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [toolbarH, setToolbarH] = useState(TOOLBAR_H - 12);
  /** Selected layers; the last one is the primary selection the panels follow. */
  const [selection, setSelection] = useState<StageLayerId[]>([]);
  const selectedLayer: StageLayerId | null = selection.length ? selection[selection.length - 1] : null;
  const [menu, setMenu] = useState<{ x: number; y: number; layer: StageLayerId | null } | null>(null);
  const [changeAvatarOpen, setChangeAvatarOpen] = useState(false);
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [hoverLayer, setHoverLayer] = useState<StageLayerId | null>(null);
  const [animDraft, setAnimDraft] = useState<{ layer: StageLayerId; style: StageAnimationStyle } | null>(null);
  const [replayKey, setReplayKey] = useState(0);
  const [effectError, setEffectError] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const stageBox = useRef<HTMLDivElement>(null);
  /** The selected annotation (a clip id); selecting a layer clears it and the other way round. */
  const [selectedAnnotation, setSelectedAnnotation] = useState<string | null>(null);

  // The stage shows the track's theme; the picker sets another for this project only.
  const theme = resolveTheme(projectThemeId ?? trackThemeId);
  const primaryAvatar = themeAvatar(preset, theme, "primary-human-3d", avatars);
  const secondaryAvatar = themeAvatar(preset, theme, "secondary-cartoon-3d", avatars);
  const droneStyle = stageDroneStyle(preset, theme);
  const layout = resolveStageLayout(preset);
  const highlighted = new Set(
    selectedLayer ? layerFields(selectedLayer).flatMap(({ domain, keys }) => keys.map((k) => `${domain}.${k}`)) : []
  );
  const template = stageTemplate(layout, customTemplates);

  useEffect(() => setCustomTemplates(loadCustomTemplates()), []);
  const updateTemplates = (next: CustomTemplate[]) => {
    setCustomTemplates(next);
    saveCustomTemplates(next);
  };

  // ---- Lesson preview: the selected lesson's video, or the sample lesson ----
  const timelines = lessonTimelines(selectedLesson);
  const sample = timelines.length || selectedLesson ? null : sampleTimeline();
  const allTimelines = timelines.length ? timelines : sample ? [sample] : [];
  const scriptTimeline = allTimelines.find((t) => t.id === timelineId) ?? allTimelines[0] ?? null;
  // The scene made from this script, when it has been edited: its narration sets the times.
  const previewScene = selectedLesson?.video?.scenes.find((s) => s.conceptId === scriptTimeline?.id) ?? null;
  const timeline = useMemo(() => scriptTimeline && narratedTimeline(scriptTimeline, previewScene), [scriptTimeline, previewScene]);
  const player = useLessonPlayback(timeline);
  useMixPlayback(previewScene, player.playing, player.time * 1000);
  const segment = timeline && player.index >= 0 ? timeline.segments[player.index] : null;
  // Each new segment replays its one-shot animations.
  useEffect(() => {
    if (player.open && player.index >= 0) setReplayKey((k) => k + 1);
  }, [player.index, player.open]);
  const playback =
    player.open && timeline
      ? { styles: playbackStyles(layout, timeline.segments, Math.max(0, player.index)), timeSec: player.time, playing: player.playing }
      : null;

  const parametersOpen = isPanelVisible(workspace.layout, "parameters");
  // Behind another tab of its dock the Cinema panel is not being used, so the stage stays as it is edited.
  const cinemaHome = panelHome(workspace.layout, "cinema");
  const cinemaInFront = isPanelVisible(workspace.layout, "cinema") && (!cinemaHome || groupFront(workspace.layout, cinemaHome.group, workspace.available) === "cinema");

  // Track the canvas size so panels stay on it and the stage fits the free space.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const measure = () => setCanvasSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The toolbar wraps onto two rows when the panels leave it little room; keep the stage below it.
  const hideUi = workspace.layout.hideAll;
  useEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;
    const measure = () => setToolbarH(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hideUi]);

  // The timeline is docked under the stage, as in video editors, or beside it; the stage, the
  // panels and the status bar keep to the room it leaves.
  const timelineRoom = fullscreen ? { left: 0, right: 0, bottom: 0 } : timelineInsets(workspace.layout, workspace.available, canvasSize);
  const dockH = timelineRoom.bottom;
  const panelCanvas = {
    width: Math.max(200, canvasSize.width - timelineRoom.left - timelineRoom.right),
    height: Math.max(200, canvasSize.height - dockH),
  };
  const panelRoom = hideUi ? { left: 0, right: 0 } : panelInsets(workspace.layout, workspace.available, panelCanvas.width);
  const insets = { left: timelineRoom.left + panelRoom.left, right: timelineRoom.right + panelRoom.right };
  const maximized = workspace.maximized;
  const timelineMax = maximized && isDocked(maximized.id);
  const freeCenter = insets.left + (canvasSize.width - insets.left - insets.right) / 2;
  const [dropHint, setDropHint] = useState<DropHint | null>(null);
  const nav = useCanvasView({
    canvasRef,
    aspectRatio: preset.primaryChar.aspectRatio,
    canvasSize,
    free: {
      left: insets.left,
      right: insets.right,
      top: hideUi ? 0 : toolbarH + 12,
      bottom: hideUi ? 0 : dockH + 48,
    },
    enabled: !fullscreen,
    memory,
  });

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
    if (!selectedLayer || !parametersOpen) return;
    document.querySelector('[data-stage-highlight="true"]')?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedLayer, domain, parametersOpen]);

  const toggleFullscreen = async () => {
    try {
      const now = fullScreenElement();
      if (now) await leaveElement(now);
      else if (stageBox.current) await enterElement(stageBox.current);
    } catch {
      setStatusMsg("This browser refused full screen.");
    }
  };

  const selectAnnotation = (id: string | null) => {
    setSelectedAnnotation(id);
    if (id) setSelection([]);
  };

  const selectLayer = (layer: StageLayerId | null) => {
    setSelection(layer ? [layer] : []);
    setSelectedAnnotation(null);
    if (animDraft && animDraft.layer !== layer) setAnimDraft(null);
    if (!layer) return;
    const fields = layerFields(layer);
    if (fields.length) setDomain(DOMAIN_TAB[fields[0].domain]);
  };

  const patchStage = (patch: StagePatch) => {
    if (!canWrite) return;
    onChangePreset(applyStagePatch(preset, patch));
  };

  const applyAnimation = () => {
    if (!animDraft) return;
    patchStage({ stageLayout: { animations: { ...layout.animations, [animDraft.layer]: animDraft.style } } });
    setAnimDraft(null);
    setStatusMsg(`${layerLabel(layout, animDraft.layer)} animation set to ${animDraft.style}. Save the project to keep it.`);
    setTimeout(() => setStatusMsg(null), 3000);
  };

  const flash = (message: string, ms = 5000) => {
    setStatusMsg(message);
    setTimeout(() => setStatusMsg((m) => (m === message ? null : m)), ms);
  };

  // ---- Templates ----

  const createFromTemplate = (id: string) => {
    setPickerTab(null);
    if (!canWrite) return;
    onChangePreset(applyTemplate(preset, id, customTemplates));
    setSelection([]);
    const t = allTemplates(customTemplates).find((x) => x.id === id);
    if (t?.frame) {
      setPreviewTheme(t.frame.tone);
      setPreviewSource(t.frame.source);
    }
    flash(`Stage layout replaced with the "${t?.name ?? id}" template.`);
  };

  /** Light or Dark for the whole stage: the preview theme, and the parts that have their own tone. */
  const switchTone = () => {
    const tone = previewTheme === "light" ? "dark" : "light";
    setPreviewTheme(tone);
    if (canWrite && layout.components) onChangePreset(withTone(preset, tone));
  };

  // ---- Component templates and the user's own backgrounds ----

  const applyComponent = (t: ComponentTemplate) => {
    if (!canWrite) return;
    if (t.slot === "presenter") setPreviewSource(t.source);
    else onChangePreset(applyComponentTemplate(preset, t));
  };

  useEffect(() => setOwnBackgrounds(loadOwnBackgrounds()), []);
  const keepBackgrounds = (next: OwnBackground[]) => {
    setOwnBackgrounds(next);
    if (!saveOwnBackgrounds(next)) flash("This device's storage is full, so your background list is kept only until you close the app.");
  };
  const putBackground = (b: OwnBackground) => {
    if (canWrite) onChangePreset(applyOwnBackground(preset, b));
  };
  const browseBackground = async (file: File) => {
    const { kind, reason } = classifyFile(file.name, file.type, file.size);
    if (kind !== "image" && kind !== "svg" && kind !== "video") throw new Error(reason ?? `${file.name}: pick an image, an SVG or a video.`);
    if (ownBackgrounds.length >= MAX_OWN_BACKGROUNDS) throw new Error(`You can keep ${MAX_OWN_BACKGROUNDS} backgrounds. Remove one first.`);
    const { w, h } = await mediaSize(file, kind);
    const id = `${BACKGROUND_ID_PREFIX}${newAssetId()}`;
    const stored = await putAssetFile(id, file);
    const b: OwnBackground = { id, name: file.name.replace(/\.[^.]+$/, "").slice(0, 80) || "Background", kind, mimeType: file.type, aspect: w / h };
    putBackground(b);
    // Without a stored file the background would be missing after a restart, so it is not listed.
    if (!stored) throw new Error(`${file.name} is on the stage, but this device could not store it, so it is not in your list.`);
    keepBackgrounds([...ownBackgrounds, b]);
  };
  const componentMenu = (slot: ComponentSlot, label: string): MenuEntry => ({
    label,
    disabled: !canWrite,
    hint: readOnlyHint,
    submenu: COMPONENT_TEMPLATES.filter((t) => t.slot === slot).map((t) => ({
      label: t.name,
      checked: isComponentActive(preset, t, previewSource, droneStyle.id),
      onSelect: () => applyComponent(t),
    })),
  });

  const stageElement = () => stageBox.current?.querySelector<HTMLElement>('[aria-roledescription="stage preview"]') ?? null;

  /** Each visible built-in layer's box on the stage, in percent of the stage. */
  const measuredBoxes = (): Partial<Record<BuiltinLayerId, Box>> => {
    const stage = stageElement();
    const out: Partial<Record<BuiltinLayerId, Box>> = {};
    if (!stage) return out;
    const r = stage.getBoundingClientRect();
    stage.querySelectorAll<HTMLElement>("[data-layer]").forEach((el) => {
      const id = el.dataset.layer as StageLayerId;
      if (isAssetLayer(id)) return;
      const b = el.getBoundingClientRect();
      out[id] = {
        left: ((b.left - r.left) / r.width) * 100,
        top: ((b.top - r.top) / r.height) * 100,
        right: ((b.right - r.left) / r.width) * 100,
        bottom: ((b.bottom - r.top) / r.height) * 100,
      };
    });
    return out;
  };

  // The selected layer's box, for the X and Y fields; measured after each change.
  useEffect(() => {
    if (!selectedLayer) {
      setSelectedBox(null);
      return;
    }
    const raf = requestAnimationFrame(() => {
      const stage = stageElement();
      const el = stage?.querySelector<HTMLElement>(`[data-layer="${CSS.escape(selectedLayer)}"]`);
      if (!stage || !el) return setSelectedBox(null);
      const r = stage.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      setSelectedBox({
        left: ((b.left - r.left) / r.width) * 100,
        right: ((b.right - r.left) / r.width) * 100,
        top: ((b.top - r.top) / r.height) * 100,
        bottom: ((b.bottom - r.top) / r.height) * 100,
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [preset, selectedLayer, selection.length]);
  const selectedZone = selectedLayer ? template.zones(preset).find((z) => z.layer === selectedLayer) : undefined;
  const captionEdge = captionPlacement(preset).edge;

  const saveAsTemplate = (name: string) => {
    setSaveTemplateOpen(false);
    const tpl = templateFromStage(preset, name, zonesFromBoxes(preset, measuredBoxes()));
    updateTemplates(mergeTemplates(customTemplates, [tpl]));
    if (canWrite) onChangePreset(applyStagePatch(preset, { stageLayout: { templateId: tpl.id } }));
    flash(`Saved the template "${tpl.name}". It is in New Project and Change Template.`);
  };

  // ---- Import (drop, paste, File > Import) ----

  const frameRatio = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 }[preset.primaryChar.aspectRatio] ?? 16 / 9;

  const importPreset = async (p: BlueprintPreset) => {
    if (!canImportPresets || !onImportPreset) throw new Error("Importing presets is not allowed for your role.");
    await onImportPreset(p);
  };

  const importer = useFileImport({
    enabled: !fullscreen,
    getStage: stageElement,
    frameRatio,
    onAssets: (assets: StageAsset[]) => {
      if (!canWrite) throw new Error("Read-only for your role.");
      onChangePreset(addAssets(preset, assets));
      setSelection(assets.map((a) => `asset:${a.id}` as const));
    },
    onFont: async (file) => {
      if (!canManageFonts) throw new Error("Adding fonts is not allowed for your role.");
      const { dataUrl, fileName } = await readFontFile(file);
      const font = fontFromUpload(fileName, dataUrl, "", /arab|kufi|naskh|cairo|tajawal/i.test(fileName) ? "arabic" : "latin");
      await ensureFontLoaded(font);
      await onSaveFont(font);
    },
    onPreset: importPreset,
    onProject: async (file) => onOpenProjectFile(file),
    onMessage: (m) => flash(m, 7000),
  });

  const runFileCommand = useRef<(c: StageCommand) => void>(() => {});
  runFileCommand.current = (c: StageCommand) => {
    if (c === "new-from-template") setPickerTab("stage");
    else if (c === "save-template") setSaveTemplateOpen(true);
    else if (c === "import") importInput.current?.click();
    else if (c === "export-video") workspace.show("export");
    else if (c === "play-preview") player.toggle();
  };
  useEffect(() => {
    const onCommand = (e: Event) => {
      const c = (e as CustomEvent<FileCommandDetail>).detail.command as StageCommand;
      if (STAGE_COMMANDS.includes(c)) runFileCommand.current(c);
    };
    window.addEventListener(FILE_COMMAND_EVENT, onCommand);
    return () => window.removeEventListener(FILE_COMMAND_EVENT, onCommand);
  }, []);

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
          ? `Saved "${updated.name}" with ${portrait.fileName}. The kit original is unchanged. Save the project to keep it on stage.`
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

  // ---- Selection window (marquee) ----

  /** A press on empty canvas or stage background starts a selection window (Shift or Cmd adds). */
  const onSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || nav.handActive || fullscreen || !surfaceRef.current) return;
    const additive = e.shiftKey || e.metaKey || e.ctrlKey;
    const base = additive ? selection : [];
    if (!additive) selectLayer(null);
    const surface = surfaceRef.current.getBoundingClientRect();
    const start = { x: e.clientX - surface.left, y: e.clientY - surface.top };
    const onMove = (ev: PointerEvent) => {
      const now = { x: ev.clientX - surface.left, y: ev.clientY - surface.top };
      if (Math.abs(now.x - start.x) + Math.abs(now.y - start.y) < 4) return;
      const box = boxFromPoints(start, now);
      setMarquee(box);
      const boxes: Partial<Record<StageLayerId, Box>> = {};
      stageBox.current?.querySelectorAll<HTMLElement>("[data-layer]").forEach((el) => {
        const r = el.getBoundingClientRect();
        boxes[el.dataset.layer as StageLayerId] = {
          left: r.left - surface.left,
          top: r.top - surface.top,
          right: r.right - surface.left,
          bottom: r.bottom - surface.top,
        };
      });
      const hits = layersInBox(boxes, box, layout.layerOrder).filter(
        (l) => !layout.hiddenLayers.includes(l) && findAsset(layout, l)?.role !== "background"
      );
      setSelection([...base, ...hits.filter((l) => !base.includes(l))]);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setMarquee(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Cmd/Ctrl+A selects every visible layer, Esc clears the selection, and [ ] arrange it
  // (with Shift: to the back or front), as in design tools.
  const selectionKeys = useRef<(e: KeyboardEvent) => void>(() => {});
  selectionKeys.current = (e: KeyboardEvent) => {
    if (fullscreen || menu || isTypingTarget(e.target as HTMLElement) || (e.target as HTMLElement).closest?.("[role=dialog], [role=menu]")) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    // ⌘⇧I imports as in design tools; K plays the preview. The page owns the project shortcuts (⌘S, ⌘O).
    if (mod && e.shiftKey && !e.altKey && key === "i") {
      e.preventDefault();
      runFileCommand.current("import");
      return;
    }
    if (!mod && !e.altKey && key === "k") {
      e.preventDefault();
      player.toggle();
      return;
    }
    if ((e.key === "Delete" || e.key === "Backspace") && canWrite && selection.some(isAssetLayer)) {
      e.preventDefault();
      onChangePreset(removeAssets(preset, selection));
      setSelection(selection.filter((l) => !isAssetLayer(l)));
      return;
    }
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "a") {
      e.preventDefault();
      setSelection(layout.layerOrder.filter((l) => !layout.hiddenLayers.includes(l) && findAsset(layout, l)?.role !== "background"));
    } else if (e.key === "Escape") {
      setSelection([]);
    } else if ((e.code === "BracketRight" || e.code === "BracketLeft") && !e.metaKey && !e.ctrlKey && !e.altKey && selection.length && canWrite) {
      e.preventDefault();
      const up = e.code === "BracketRight";
      const ids = layout.layerOrder.filter((l) => selection.includes(l));
      const to = e.shiftKey ? (up ? "front" : "back") : up ? "forward" : "backward";
      patchStage({ stageLayout: { layerOrder: reorder(ids, to) } });
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => selectionKeys.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---- Right-click menus ----

  const closeMenu = useCallback(() => setMenu(null), []);

  const openContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (fullscreen) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-layer]");
    const layer = (el?.dataset.layer as StageLayerId | undefined) ?? null;
    setMenu({ x: e.clientX, y: e.clientY, layer });
  };

  const readOnlyHint = "Read-only for your role";
  const order = layout.layerOrder;
  const reorder = (ids: StageLayerId[], to: "front" | "back" | "forward" | "backward"): StageLayerId[] => {
    if (to === "front") return moveLayersToEdge(order, ids, 1);
    if (to === "back") return moveLayersToEdge(order, ids, -1);
    return ids.length === 1 ? moveLayer(order, ids[0], to === "forward" ? 1 : -1) : order;
  };
  const arrangeItems = (ids: StageLayerId[]): MenuEntry[] => {
    const frontMost = order.indexOf(ids[0]) === order.length - 1;
    const backMost = order.indexOf(ids[0]) === 0;
    const one = ids.length === 1;
    const item = (label: string, to: "front" | "back" | "forward" | "backward", shortcut: string, disabled: boolean): MenuEntry => ({
      label,
      shortcut,
      disabled: !canWrite || disabled,
      hint: canWrite ? undefined : readOnlyHint,
      onSelect: () => patchStage({ stageLayout: { layerOrder: reorder(ids, to) } }),
    });
    return [
      item("Bring to front", "front", "⇧]", one && frontMost),
      item("Bring forward", "forward", "]", !one || frontMost),
      item("Send backward", "backward", "[", !one || backMost),
      item("Send to back", "back", "⇧[", one && backMost),
    ];
  };
  const hideItem = (ids: StageLayerId[]): MenuEntry => ({
    label: ids.length > 1 ? `Hide ${ids.length} layers` : "Hide layer",
    disabled: !canWrite,
    hint: readOnlyHint,
    onSelect: () => {
      patchStage({ stageLayout: { hiddenLayers: [...new Set([...layout.hiddenLayers, ...ids])] } });
      setSelection([]);
    },
  });
  const openPanel = (id: PanelId, layer?: StageLayerId) => {
    if (layer) selectLayer(layer);
    workspace.show(id);
  };
  // "Make animation script" in the Recording panel or the script reader opens Motion capture.
  const showPanel = useRef(workspace.show);
  showPanel.current = workspace.show;
  useEffect(() => {
    const onCapture = () => showPanel.current("mocap");
    window.addEventListener(MOTION_CAPTURE_EVENT, onCapture);
    return () => window.removeEventListener(MOTION_CAPTURE_EVENT, onCapture);
  }, []);

  const canvasItems = (): MenuEntry[] => [
    { kind: "heading", label: "Canvas" },
    { label: "Change template…", disabled: !canWrite, hint: readOnlyHint, onSelect: () => setPickerTab("stage") },
    componentMenu("background", "Background"),
    { label: "Browse backgrounds…", disabled: !canWrite, hint: readOnlyHint, onSelect: () => setPickerTab("background") },
    componentMenu("chrome", "Lockup and badge"),
    { label: "Save as template…", onSelect: () => setSaveTemplateOpen(true) },
    { label: "Import…", shortcut: "⌘⇧I", disabled: !canWrite, hint: readOnlyHint, onSelect: () => importInput.current?.click() },
    { label: "Paste an image", hint: "⌘V pastes a copied image onto the stage", disabled: true },
    { label: "Play preview", shortcut: "K", disabled: !timeline, onSelect: player.toggle },
    { kind: "separator" },
    { label: "Zoom in", shortcut: "⌘+", onSelect: () => nav.command("zoom-in") },
    { label: "Zoom out", shortcut: "⌘−", onSelect: () => nav.command("zoom-out") },
    { label: "Zoom to fit", shortcut: "⌘0", checked: nav.fit, onSelect: () => nav.command("zoom-fit") },
    { label: "Actual size (100%)", shortcut: "⌘1", onSelect: () => nav.command("zoom-100") },
    { kind: "separator" },
    { label: "Select tool", shortcut: "V", checked: nav.tool === "select", onSelect: () => nav.setTool("select") },
    { label: "Hand tool", shortcut: "H", checked: nav.tool === "hand", onSelect: () => nav.setTool("hand") },
    { label: "Select all layers", shortcut: "⌘A", onSelect: () => setSelection(order.filter((l) => !layout.hiddenLayers.includes(l))) },
    {
      label: "Show hidden layers",
      disabled: !canWrite || !layout.hiddenLayers.length,
      onSelect: () => patchStage({ stageLayout: { hiddenLayers: [] } }),
    },
    { kind: "separator" },
    { label: "Dark preview", checked: previewTheme === "dark", onSelect: () => switchTone() },
    { label: "Animated", checked: !reducedMotion, onSelect: () => setReducedMotion(!reducedMotion) },
    { label: "Snap to guides", hint: "Hold ⌘ or Ctrl while dragging to move freely", checked: snapping, onSelect: () => setSnapping(!snapping) },
    { label: "Template zones", checked: showSafeZones, onSelect: () => setShowSafeZones(!showSafeZones) },
    {
      label: "Brand lockup",
      checked: layout.showLockup !== false,
      disabled: !canWrite,
      hint: readOnlyHint,
      onSelect: () => patchStage({ stageLayout: { showLockup: layout.showLockup === false ? undefined : false } }),
    },
    { label: "Full screen", onSelect: () => void toggleFullscreen() },
    { kind: "separator" },
    { label: "Show all panels", onSelect: workspace.showAll },
    { label: "Hide interface", shortcut: "⌘\\", onSelect: workspace.toggleHideAll },
    { label: "Reset workspace", onSelect: workspace.reset },
  ];

  const layerItems = (layer: StageLayerId, talk: MenuEntry): MenuEntry[] => {
    const items: MenuEntry[] = [{ kind: "heading", label: layerLabel(layout, layer) }];
    const asset = findAsset(layout, layer);
    if (asset) {
      const bg = asset.role === "background";
      items.push(
        {
          label: bg ? "Stop using as background" : "Use as background",
          disabled: !canWrite,
          hint: readOnlyHint,
          onSelect: () => onChangePreset(setAssetBackground(preset, layer, !bg)),
        },
        { label: "Animation…", onSelect: () => openPanel("animation", layer) },
        { kind: "separator" },
        ...arrangeItems([layer]),
        { kind: "separator" },
        hideItem([layer]),
        {
          label: "Delete",
          shortcut: "⌫",
          disabled: !canWrite,
          hint: readOnlyHint,
          onSelect: () => {
            onChangePreset(removeAssets(preset, [layer]));
            setSelection([]);
          },
        }
      );
      return items;
    }
    if (layer === "presenter") {
      const other = previewSource === "human-supervised" ? "Cartoon" : "Real";
      items.push(
        {
          label: "Change avatar…",
          disabled: !canWrite,
          hint: readOnlyHint,
          onSelect: () => setChangeAvatarOpen(true),
        },
        talk,
        {
          label: `Preview the ${other} avatar`,
          onSelect: () => setPreviewSource(previewSource === "human-supervised" ? "ai-generated" : "human-supervised"),
        },
        { label: "Open avatar library", onSelect: () => openPanel("avatars") },
        { kind: "separator" }
      );
    }
    if (layer === "drone") {
      const lensField = DOMAINS.flatMap((dm) => dm.groups.flatMap((g) => g.fields)).find((f) => f.key === "activeLens");
      items.push(
        {
          label: "Drone style",
          disabled: !canWrite,
          hint: readOnlyHint,
          submenu: DRONE_STYLES.map((d) => ({
            label: d.name,
            checked: droneStyle.id === d.id,
            onSelect: () => patchStage({ stageLayout: { droneStyleId: d.id === theme.droneStyleId ? undefined : d.id } }),
          })),
        },
        {
          label: "Presents",
          disabled: !canWrite,
          hint: readOnlyHint,
          submenu: [
            { label: "Nothing", checked: !layout.droneLink, onSelect: () => patchStage({ stageLayout: { droneLink: null } }) },
            ...order
              .filter((l) => l !== "drone" && l !== "presenter" && findAsset(layout, l)?.role !== "background")
              .map((l) => ({
                label: layerLabel(layout, l),
                checked: layout.droneLink === l,
                onSelect: () => patchStage({ stageLayout: { droneLink: l } }),
              })),
          ],
        },
        {
          label: "Role lens",
          disabled: !canWrite || !lensField?.options?.length,
          hint: readOnlyHint,
          submenu: (lensField?.options ?? []).map((o) => ({
            label: o,
            checked: preset.droneDesign.activeLens === o,
            onSelect: () => patchField("droneDesign", "activeLens", o),
          })),
        },
        { kind: "separator" }
      );
    }
    if (layer === "captions") {
      const edge = captionPlacement(preset).edge;
      items.push({
        label: "Subtitle edge",
        disabled: !canWrite,
        hint: readOnlyHint,
        submenu: CAPTION_EDGES.map((e) => ({
          label: EDGE_LABELS[e],
          checked: edge === e,
          onSelect: () =>
            patchStage({
              stageLayout: {
                captionEdge: e,
                captionAlongPercent: 50,
                captionBottomPercent: e === "top" ? preset.background.topChromeSafePercent + 2 : 4,
                captionWidthPercent: e === "left" || e === "right" ? 30 : 82,
              },
            }),
        })),
      });
    }
    if (layer === "diagram") items.push(componentMenu("box", "Box template"));
    if (layer === "diagram" || layer === "captions") {
      items.push({ label: "Text style…", onSelect: () => openPanel("typography", layer) }, { kind: "separator" });
    }
    if (template.zones(preset).some((z) => z.layer === layer)) {
      items.push({
        label: `Fit to ${template.name} zone`,
        disabled: !canWrite,
        hint: readOnlyHint,
        onSelect: () => onChangePreset(fitToZone(preset, layer as BuiltinLayerId)),
      });
    }
    items.push(
      { label: "Edit parameters", onSelect: () => openPanel("parameters", layer) },
      { label: "Animation…", onSelect: () => openPanel("animation", layer) },
      { label: "Motion (keyframes, path)…", onSelect: () => openPanel("motion", layer) },
      { label: "Effects…", onSelect: () => openPanel("effects", layer) },
      { kind: "separator" },
      ...arrangeItems([layer]),
      { kind: "separator" },
      hideItem([layer])
    );
    return items;
  };

  const groupItems = (ids: StageLayerId[]): MenuEntry[] => [
    { kind: "heading", label: `${ids.length} layers selected` },
    ...arrangeItems(order.filter((l) => ids.includes(l))),
    { kind: "separator" },
    hideItem(ids),
    ...(ids.some(isAssetLayer)
      ? [
          {
            label: "Delete imported items",
            shortcut: "⌫",
            disabled: !canWrite,
            hint: readOnlyHint,
            onSelect: () => {
              onChangePreset(removeAssets(preset, ids));
              setSelection(ids.filter((l) => !isAssetLayer(l)));
            },
          } as MenuEntry,
        ]
      : []),
    { label: "Select none", shortcut: "Esc", onSelect: () => setSelection([]) },
  ];

  const menuEntries = (talk: MenuEntry): MenuEntry[] => {
    if (!menu) return [];
    if (!menu.layer) return canvasItems();
    if (selection.length > 1 && selection.includes(menu.layer)) return groupItems(selection);
    return layerItems(menu.layer, talk);
  };

  const handleSave = async () => {
    if (usesPrivateAvatar(preset)) {
      setStatusMsg("This preset uses a private avatar, so it stays in your project and does not go into the shared preset vault.");
      setTimeout(() => setStatusMsg(null), 6000);
      return;
    }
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

  // Docking: a floating panel's title bar or a docked tab dragged onto a dock's tabs, into a
  // side dock or to the canvas's left or right edge docks there (Premiere Pro's drop zones).
  const dockedContent: Partial<Record<PanelId, DockedContent>> = {};
  const trackDrop = (x: number, y: number) => {
    const el = panelsRef.current;
    setDropHint(el ? dockHintAt(x, y, el, 0) : null);
  };
  const dropPanel = (id: PanelId, x: number, y: number, floatIfMissed: boolean): boolean => {
    const el = panelsRef.current;
    const hint = el ? dockHintAt(x, y, el, 0) : null;
    setDropHint(null);
    if (hint) {
      workspace.dock(id, hint.target);
      return true;
    }
    if (floatIfMissed && el) {
      const c = el.getBoundingClientRect();
      const def = panelDef(id);
      workspace.float(id, placeRect({ ...def.defaultRect }, x - c.left - 60, y - c.top - 14, panelCanvas));
      return true;
    }
    return false;
  };

  const panel = (id: PanelId, icon: React.ReactNode, children: React.ReactNode, actions?: React.ReactNode) => {
    if (!workspace.available.includes(id) || isDocked(id) || !isPanelVisible(workspace.layout, id)) return null;
    if (panelHome(workspace.layout, id)) {
      dockedContent[id] = { icon, actions, children };
      return null;
    }
    return (
      <FloatingPanel
        key={id}
        id={id}
        rect={workspace.layout.rects[id]}
        z={20 + workspace.layout.order.indexOf(id)}
        canvas={panelCanvas}
        onMove={(r) => workspace.move(id, r)}
        onFocus={() => workspace.focus(id)}
        onClose={() => workspace.hide(id)}
        mode={workspace.modeOf(id)}
        onMode={(m) => workspace.setMode(id, m)}
        onDragAt={trackDrop}
        onDragEnd={(x, y) => dropPanel(id, x, y, false)}
        onDockSide={(side) => workspace.dock(id, { kind: "new-group", side, index: workspace.layout.side[side].groups.length })}
        icon={icon}
        actions={actions}
      >
        {children}
      </FloatingPanel>
    );
  };

  const tool = "rounded border border-edge bg-raised px-2 py-1 text-ink hover:border-accent";

  return (
    <StudioSceneProvider lesson={selectedLesson ?? null} preset={preset} canEdit={canWrite} memory={memory} onChangeLessonVideo={onChangeLessonVideo}>
    <SpacePlayback preview={player} />
    <RecordingBar maxCharsPerLine={preset.dialogueTheme.maxCharsPerCaptionLine} />
    <CaptionTakesHost />
    <LiveBar
      preset={preset}
      avatar={previewSource === "human-supervised" ? primaryAvatar : secondaryAvatar}
      cartoon={secondaryAvatar}
      stageTheme={theme}
      theme={previewTheme}
      presenter={previewSource === "human-supervised" ? "primary" : "secondary"}
      reducedMotion={reducedMotion}
    />
    <div
      ref={canvasRef}
      // In full screen the canvas covers the top bar too, so the panel gets the whole screen.
      className={`isolate overflow-hidden ${maximized?.full ? "fixed inset-0 z-50" : "relative h-full w-full"}`}
      style={{
        backgroundColor: "var(--ground)",
        backgroundImage: "radial-gradient(var(--line) 1px, transparent 1px)",
        backgroundSize: "20px 20px",
      }}
    >
      {/* The canvas: the stage, centred in the room the open panels leave; pan and zoom like a design tool. */}
      <div
        ref={surfaceRef}
        className="absolute inset-0 isolate overflow-hidden"
        style={{ cursor: nav.handActive ? (nav.panning ? "grabbing" : "grab") : undefined }}
        onPointerDownCapture={(e) => {
          // The middle button pans from anywhere on the canvas.
          if (e.button === 1) nav.startPan(e);
        }}
        onPointerDown={onSurfacePointerDown}
        onContextMenu={openContextMenu}
        onAuxClick={(e) => e.button === 1 && e.preventDefault()}
      >
          <div
            ref={stageBox}
            className={fullscreen ? "flex h-full w-full items-center justify-center bg-[#0e0f0c] p-4" : "absolute"}
            style={
              fullscreen
                ? undefined
                : { left: nav.stageCenter.x, top: nav.stageCenter.y, width: nav.boxWidth, transform: "translate(-50%, -50%)" }
            }
          >
            <div style={fullscreen ? { width: "min(100%, calc((100vh - 2rem) * 16 / 9))" } : undefined} className="relative w-full">
                  <SceneStage preset={preset}>
                    {(stagePreset) => (
                  <StageCaption>
                    {(caption) => (
                  <SceneStagePreview
                    preset={stagePreset}
                    previewTheme={previewTheme}
                    previewSource={previewSource}
                    reducedMotion={reducedMotion}
                    showSafeZones={showSafeZones}
                    primaryAvatar={primaryAvatar}
                    secondaryAvatar={secondaryAvatar}
                    interactive={canWrite}
                    selectedLayer={selectedLayer}
                    selectedLayers={selection}
                    onToggleLayer={(l) => setSelection((sel) => toggleSelection(sel, l))}
                    highlightedLayer={hoverLayer}
                    onSelectLayer={selectLayer}
                    onPatch={patchStage}
                    animationPreview={animDraft}
                    replayKey={replayKey}
                    theme={theme}
                    templates={customTemplates}
                    snapping={snapping}
                    playback={playback}
                    sampleCaption={caption?.cue.text ?? segment?.spokenText}
                    overlay={
                      <>
                        <StageTitles />
                        <StageAnnotations
                          tokens={BRAND_TOKENS[previewTheme]}
                          aspect={{ "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 }[preset.primaryChar.aspectRatio] ?? 16 / 9}
                          still={reducedMotion}
                          interactive={canWrite}
                          selectedId={selectedAnnotation}
                          onSelect={selectAnnotation}
                        />
                      </>
                    }
                    onEffectError={setEffectError}
                  />
                    )}
                  </StageCaption>
                    )}
                  </SceneStage>
                  <RecordedMediaLayer />
                  <FinalPicture
                    preset={preset}
                    avatar={previewSource === "human-supervised" ? primaryAvatar : secondaryAvatar}
                    cartoon={secondaryAvatar}
                    stageTheme={theme}
                    theme={previewTheme}
                    presenter={previewSource === "human-supervised" ? "primary" : "secondary"}
                    reducedMotion={reducedMotion}
                    editing={cinemaInFront}
                    off={player.open}
                  />
                  <AudioMixPlayer />
                  <NarrationHost />
                  <AutoVoiceLayer canManageVoices={canManageVoices} />
              {fullscreen && (
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  aria-label="Exit full screen"
                  title="Exit full screen (Esc)"
                  className="absolute bottom-2 left-2 z-[60] rounded border border-edge bg-surface p-1.5 text-ink hover:border-accent"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        {/* While the hand is active, a cover takes the presses so layers are not dragged. */}
        {nav.handActive && !fullscreen && <div className="absolute inset-0 z-[100]" onPointerDown={(e) => e.button === 0 && nav.startPan(e)} />}
        {marquee && (
          <div
            aria-hidden
            className="pointer-events-none absolute z-[100] border border-accent"
            style={{
              left: marquee.left,
              top: marquee.top,
              width: marquee.right - marquee.left,
              height: marquee.bottom - marquee.top,
              background: "color-mix(in srgb, var(--accent) 12%, transparent)",
            }}
          />
        )}
      </div>

      {/* Stage toolbar, and under it the options bar for the selection (Photoshop, Office) */}
      {!hideUi && (
        <div
          ref={toolbarRef}
          className="absolute top-3 z-10 flex w-max -translate-x-1/2 flex-col items-center gap-1.5"
          style={{ left: freeCenter, maxWidth: Math.max(240, canvasSize.width - insets.left - insets.right - 16) }}
        >
        <div
          role="toolbar"
          aria-label="Stage"
          className="flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-xl border border-edge bg-surface px-2 py-1.5 text-xs shadow-brand"
        >
          <div className="flex items-center rounded border border-edge bg-raised p-0.5" role="group" aria-label="Tools">
            {(
              [
                ["select", "Select (V)", MousePointer2],
                ["hand", "Hand: drag to move the view (H, or hold Space and drag)", Hand],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                aria-label={label}
                title={label}
                aria-pressed={nav.tool === id}
                onClick={() => nav.setTool(id)}
                className={`rounded p-1 ${nav.tool === id ? "bg-accent text-accent-ink" : "text-ink hover:bg-ground"}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>
          <span className="mx-0.5 h-5 w-px bg-line" aria-hidden />
          <label className="flex items-center gap-1">
            <select
              aria-label="Stage theme"
              title={trackThemeId && !projectThemeId ? "Stage theme (from the track)" : "Stage theme"}
              value={theme.id}
              disabled={!canWrite}
              onChange={(e) => onChangeTheme(e.target.value === (trackThemeId ?? THEMES[0].id) ? undefined : e.target.value)}
              className="rounded border border-edge bg-raised px-1.5 py-1 text-ink"
            >
              {THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1">
            <select
              aria-label="Drone style"
              title={preset.stageLayout?.droneStyleId ? "Drone style (this preset)" : "Drone style (from the theme)"}
              value={droneStyle.id}
              disabled={!canWrite}
              onChange={(e) =>
                patchStage({ stageLayout: { droneStyleId: e.target.value === theme.droneStyleId ? undefined : e.target.value } })
              }
              className="rounded border border-edge bg-raised px-1.5 py-1 text-ink"
            >
              {DRONE_STYLES.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <span className="mx-0.5 h-5 w-px bg-line" aria-hidden />
          <button
            type="button"
            onClick={() => setPickerTab("stage")}
            disabled={!canWrite}
            title={`Template: ${template.name}. Change template`}
            className={`${tool} inline-flex items-center gap-1 disabled:opacity-40`}
          >
            <LayoutTemplate className="h-3.5 w-3.5" /> {template.name}
          </button>
          <button
            type="button"
            onClick={() => importInput.current?.click()}
            disabled={!canWrite}
            aria-label="Import files"
            title="Import images, SVG, video, fonts, presets or a project (⌘⇧I). You can also drop files on the canvas."
            className={`${tool} disabled:opacity-40`}
          >
            <Upload className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={player.toggle}
            disabled={!timeline}
            aria-pressed={player.open}
            title={timeline ? `Play the lesson preview: ${timeline.title} (K)` : "No video segments to preview"}
            className={`${tool} inline-flex items-center gap-1 disabled:opacity-40`}
          >
            <Clapperboard className="h-3.5 w-3.5" /> {player.playing ? "Pause" : "Preview"}
          </button>
          <span className="mx-0.5 h-5 w-px bg-line" aria-hidden />
          <button type="button" onClick={() => switchTone()} className={tool}>
            {previewTheme === "light" ? "Light" : "Dark"}
          </button>
          <button
            type="button"
            onClick={() => setPreviewSource(previewSource === "human-supervised" ? "ai-generated" : "human-supervised")}
            className={tool}
          >
            {previewSource === "human-supervised" ? "Primary 3D" : "Cartoon AI"}
          </button>
          <button type="button" onClick={() => setReducedMotion(!reducedMotion)} className={tool}>
            {reducedMotion ? "Static" : "Animated"}
          </button>
          <button type="button" aria-pressed={showSafeZones} onClick={() => setShowSafeZones(!showSafeZones)} className={tool}>
            Zones {showSafeZones ? "on" : "off"}
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label="Full screen stage preview"
            title="Full screen"
            className={tool}
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
        {!fullscreen && (
          <OptionsBar
            preset={preset}
            fonts={fonts}
            canWrite={canWrite}
            selectedLayer={selectedLayer}
            onChangePreset={onChangePreset}
            onOpenFontLibrary={() => workspace.show("typography")}
            animation={
              selectedLayer ? (
                <div className="flex items-center gap-1" role="group" aria-label="Animation">
                  <label className="flex items-center gap-1" title={`${layerLabel(layout, selectedLayer)}: animation style. Picking one previews it on the stage; Apply keeps it.`}>
                    <Play className="h-3.5 w-3.5 text-accent" aria-hidden />
                    <span className="sr-only">Animation style</span>
                    <select
                      aria-label="Animation style"
                      disabled={!canWrite}
                      value={animDraft?.layer === selectedLayer ? animDraft.style : layerAnimation(layout, selectedLayer)}
                      onChange={(e) => {
                        const style = e.target.value as StageAnimationStyle;
                        setAnimDraft(style === layerAnimation(layout, selectedLayer) ? null : { layer: selectedLayer, style });
                        setReplayKey((k) => k + 1);
                      }}
                      className="h-7 rounded border border-edge bg-raised px-1.5 text-ink hover:border-accent disabled:opacity-40"
                    >
                      {animationStylesFor(selectedLayer).map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {animDraft?.layer === selectedLayer && (
                    <>
                      <button type="button" onClick={applyAnimation} disabled={!canWrite} className="h-7 rounded bg-accent px-2 font-semibold text-accent-ink disabled:opacity-40">
                        Apply
                      </button>
                      <button type="button" onClick={() => setAnimDraft(null)} aria-label="Revert animation" title="Revert" className="flex h-7 w-7 items-center justify-center rounded border border-edge text-ink hover:border-accent">
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  <button type="button" onClick={() => setReplayKey((k) => k + 1)} aria-label="Replay animation" title="Replay" className="flex h-7 w-7 items-center justify-center rounded border border-edge text-ink hover:border-accent">
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : undefined
            }
          />
        )}
        </div>
      )}

      {/* Panels */}
      {!hideUi && (
        <div
          ref={panelsRef}
          className={`pointer-events-none absolute ${maximized && !timelineMax ? "z-[85]" : "z-20"}`}
          style={maximized && !timelineMax ? { inset: 0 } : { top: 0, left: timelineRoom.left, right: timelineRoom.right, bottom: dockH }}
        >
          {panel(
            "preset",
            <Save className="h-3.5 w-3.5 text-accent" />,
                <div className="space-y-2">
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
                  <button
                    type="button"
                    onClick={() => workspace.show("export")}
                    className="flex w-full items-center justify-center gap-2 rounded-md border border-edge bg-raised px-4 py-2 text-xs font-semibold text-ink transition hover:border-accent"
                  >
                    <Film className="h-4 w-4" />
                    Export video (MP4, WebM, GIF, thumbnail)
                  </button>

                  {selectedLesson && (
                    <p className="text-[11px] text-ink-muted">
                      Bundle includes active lesson: <strong className="text-ink">{selectedLesson.titleAr}</strong> (script, VTT/SRT, lip-sync cues &amp; brand SVGs).
                    </p>
                  )}
                </div>
          )}
          {panel(
            "layers",
            <Layers className="h-3.5 w-3.5 text-accent" />,
            <LayersPanel
              preset={preset}
              canWrite={canWrite}
              selectedLayer={selectedLayer}
              onSelectLayer={(l) => selectLayer(l)}
              onHoverLayer={setHoverLayer}
              onPatch={patchStage}
              onDeleteAssets={(ids) => {
                onChangePreset(removeAssets(preset, ids));
                setSelection((sel) => sel.filter((l) => !ids.includes(l)));
              }}
              onNewFromTemplate={() => setPickerTab("stage")}
            />
          )}
          {panel(
            "annotations",
            <PenTool className="h-3.5 w-3.5 text-accent" />,
            <SceneAnnotationsPanel selectedId={selectedAnnotation} onSelect={selectAnnotation} />
          )}
          {panel(
            "animation",
            <Play className="h-3.5 w-3.5 text-accent" />,
            <div className="text-xs">
                {selectedLayer ? (
                  <div className="rounded-lg border border-accent bg-ground p-3 text-xs">
                    <div className="mb-2 flex items-center justify-between">
                      <strong className="text-ink">{layerLabel(layout, selectedLayer)}: animation style</strong>
                      <button type="button" onClick={() => workspace.show("parameters")} className="text-accent underline">
                        Edit parameters
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {animationStylesFor(selectedLayer).map((a) => {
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
          {panel(
            "parameters",
            <Sliders className="h-3.5 w-3.5 text-accent" />,
            <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-accent" />
                <h2 className="text-sm font-bold text-ink">Blueprint Parameter Inspector</h2>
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

            {selectedLayer && selection.length === 1 && selectedBox && findAsset(layout, selectedLayer)?.role !== "background" && (
              <PositionFields
                box={selectedBox}
                zone={selectedZone?.box ?? { left: 0, top: 0, right: 100, bottom: 100 }}
                zoneLabel={selectedZone ? `the ${selectedZone.label} zone` : "the stage"}
                aspectRatio={preset.primaryChar.aspectRatio}
                canWrite={canWrite}
                lockX={selectedLayer === "captions" && (captionEdge === "left" || captionEdge === "right")}
                lockY={selectedLayer === "captions" && (captionEdge === "top" || captionEdge === "bottom")}
                onMove={(dx, dy) => patchStage(dragPatch(selectedLayer, "move", preset, dx, dy))}
              />
            )}

            {/* Preset Metadata Row */}
            <div className="mb-5 grid grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-3 rounded-lg border border-line bg-ground p-3">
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
                onOpenLibrary={() => workspace.show("avatars")}
              />
            )}

            {activeDomain && (
              <div className="space-y-5 text-xs">
                {activeDomain.groups.map((group) => (
                  <fieldset key={group.title}>
                    <legend className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                      {group.title}
                    </legend>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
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
                            title={layer ? `Moves the ${layerLabel(layout, layer).toLowerCase()} on the stage` : undefined}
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
            </>
          )}
          {panel(
            "typography",
            <Type className="h-3.5 w-3.5 text-accent" />,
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
          {panel(
            "effects",
            <Wand2 className="h-3.5 w-3.5 text-accent" />,
            <EffectsPanel
              preset={preset}
              canWrite={canWrite}
              selectedLayer={selectedLayer}
              onSelectLayer={(l) => selectLayer(l)}
              onChangePreset={onChangePreset}
              effectError={effectError}
            />
          )}
          {panel(
            "avatars",
            <UserRound className="h-3.5 w-3.5 text-accent" />,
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
              privateAvatars={privateAvatars}
              onRestorePrivate={onRestorePrivateAvatar}
              onDeletePrivateForever={onDeletePrivateAvatar}
              voiceModels={voiceModels}
              canSeeVoices={canManageVoices}
            />
          )}
          {panel(
            "voices",
            <Mic className="h-3.5 w-3.5 text-accent" />,
            <VoiceLibrary voices={voiceModels} avatars={avatars} onSave={onSaveVoiceModel} onDelete={onDeleteVoiceModel} />
          )}
          {user
            ? panel(
                "captions",
                <Captions className="h-3.5 w-3.5 text-accent" />,
                <CaptionsPanel user={user} maxCharsPerLine={preset.dialogueTheme.maxCharsPerCaptionLine} />
              )
            : null}
          {panel(
            "versions",
            <GitCompare className="h-3.5 w-3.5 text-accent" />,
            <PresetDiffViewer key={preset.id} presets={presets} defaultLeftId={diffPair[0]} defaultRightId={diffPair[1]} />
          )}
          {panel("cloud", <Cloud className="h-3.5 w-3.5 text-accent" />, <CloudStoragePanel />)}
          {panel(
            "export",
            <Film className="h-3.5 w-3.5 text-accent" />,
            <VideoExportPanel
              preset={preset}
              primaryAvatar={primaryAvatar}
              secondaryAvatar={secondaryAvatar}
              stageTheme={theme}
              previewTheme={previewTheme}
              previewPresenter={previewSource === "human-supervised" ? "primary" : "secondary"}
              reducedMotion={reducedMotion}
              canExport={canExport}
              onChangePreset={canWrite ? onChangePreset : undefined}
            />
          )}
          {panel("cinema", <Clapperboard className="h-3.5 w-3.5 text-accent" />, <CinemaPanel avatar={previewSource === "human-supervised" ? primaryAvatar : secondaryAvatar} />)}
          {panel("skit", <Drama className="h-3.5 w-3.5 text-accent" />, <SkitPanel />)}
          {panel("story", <BookImage className="h-3.5 w-3.5 text-accent" />, <StoryPanel />)}
          {panel("walk", <AppWindow className="h-3.5 w-3.5 text-accent" />, <WalkPanel />)}
          {panel("reactions", <Laugh className="h-3.5 w-3.5 text-accent" />, <ReactionsPanel />)}
          {panel("storyFrame", <GalleryVertical className="h-3.5 w-3.5 text-accent" />, <StoryFramePanel preset={preset} canWrite={canWrite} onChangePreset={onChangePreset} />)}
          {panel(
            "motion",
            <Move className="h-3.5 w-3.5 text-accent" />,
            <MotionPanel
              preset={preset}
              selectedLayer={selectedLayer}
              reducedMotion={reducedMotion}
              onStatus={(msg) => {
                setStatusMsg(msg);
                setTimeout(() => setStatusMsg(null), 4000);
              }}
            />
          )}
          {panel("cursor", <MousePointerClick className="h-3.5 w-3.5 text-accent" />, <StudioCursorEffectsPanel canWrite={canWrite} />)}
          {panel("interactions", <ListChecks className="h-3.5 w-3.5 text-accent" />, <InteractionsPanel />)}
          {panel(
            "media",
            <FolderOpen className="h-3.5 w-3.5 text-accent" />,
            <MediaBin
              items={mediaItems}
              projectId={preset.id}
              projectName={preset.name}
              role={role}
              canManage={canManageMedia}
              onSave={onSaveMediaItem}
              onDelete={onDeleteMediaItem}
            />
          )}
          {reviewPanel && panel("review", <MessageSquare className="h-3.5 w-3.5 text-accent" />, reviewPanel)}
          {panel("recording", <Circle className="h-3.5 w-3.5 text-danger" />, <RecordingPanel maxCharsPerLine={preset.dialogueTheme.maxCharsPerCaptionLine} />)}
          {panel("live", <Radio className="h-3.5 w-3.5 text-danger" />, <><PrivateAvatarNotice preset={preset} onChangePreset={canWrite ? onChangePreset : undefined} /><LivePanel /></>)}
          {panel("audio", <AudioLines className="h-3.5 w-3.5 text-accent" />, <AudioPanel canManageVoices={canManageVoices} />)}
          {panel("mocap", <ScanFace className="h-3.5 w-3.5 text-accent" />, <MotionCapturePanel avatars={avatars} onKeepVersion={onKeepAvatarVersion} />)}
          {(["left", "right"] as const).map((side) => (
            <SideDock
              key={side}
              side={side}
              workspace={workspace}
              width={fullscreen ? 0 : sideInset(workspace.layout, side, workspace.available)}
              bottom={0}
              content={dockedContent}
              onTabDrag={(_id, x, y) => trackDrop(x, y)}
              onTabDrop={(id, x, y) => dropPanel(id, x, y, true)}
            />
          ))}
          {dropHint && (
            <div
              aria-hidden
              data-drop-hint={dropHint.target.kind}
              className="pointer-events-none absolute z-[90] rounded-md border-2 border-accent bg-accent/15"
              style={dropHint.box}
            />
          )}
        </div>
      )}

      {/* The timeline, docked under the stage or beside it */}
      {(dockH || timelineRoom.left || timelineRoom.right) > 0 && (
        <TimelineDock
          edge={workspace.layout.dock.edge}
          size={dockH || timelineRoom.left || timelineRoom.right}
          canvas={canvasSize}
          taken={sideInset(workspace.layout, "left", workspace.available) + sideInset(workspace.layout, "right", workspace.available)}
          big={!!timelineMax}
          onResize={(size) => workspace.setDock({ [workspace.layout.dock.edge === "bottom" ? "height" : "width"]: size, collapsed: false })}
          onMove={(edge) => workspace.moveTimeline(edge, canvasSize.width)}
          onToggleCollapsed={() => workspace.setDock({ collapsed: !workspace.layout.dock.collapsed })}
        >
          <TimelinePanel
            mediaItems={mediaItems}
            edge={workspace.layout.dock.edge}
            onEdge={(edge) => workspace.moveTimeline(edge, canvasSize.width)}
            mode={timelineMax ? workspace.modeOf("timeline") : workspace.layout.dock.collapsed ? "min" : "normal"}
            onMode={(m) => {
              workspace.setDock({ collapsed: m === "min" });
              if (timelineMax || m !== "min") workspace.setMode("timeline", m);
            }}
            onHide={() => workspace.hide("timeline")}
            previewing={player.playing}
            canManageVoices={canManageVoices}
          />
        </TimelineDock>
      )}

      {/* Lesson preview transport, above the status bar */}
      {player.open && timeline && !fullscreen && (
        <div className="pointer-events-none absolute z-10 flex justify-center px-2" style={{ bottom: hideUi ? 8 : dockH + 48, left: insets.left, right: insets.right }}>
          <PlaybackBar playback={player} timelines={allTimelines} timeline={timeline} onPickTimeline={setTimelineId} />
        </div>
      )}

      {/* Drop to import */}
      {importer.dropping && (
        <div className="pointer-events-none absolute inset-2 z-[120] flex items-center justify-center rounded-xl border-2 border-dashed border-accent bg-black/30">
          <div className="rounded-xl border border-edge bg-surface px-4 py-3 text-center text-xs text-ink shadow-brand">
            <Upload className="mx-auto mb-1 h-5 w-5 text-accent" />
            <strong>Drop to import</strong>
            <div className="text-ink-muted">
              Images, SVG and video go on the stage where you drop them. Fonts, preset .json and {PROJECT_EXT} projects work too.
            </div>
          </div>
        </div>
      )}
      <input
        ref={importInput}
        type="file"
        multiple
        accept={IMPORT_ACCEPT}
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) void importer.importFiles(files);
        }}
      />

      {/* Status bar: hint, messages and zoom */}
      {!hideUi ? (
        <div className="pointer-events-none absolute z-10 flex justify-center px-2" style={{ bottom: dockH + 8, left: insets.left, right: insets.right }}>
          <div className="pointer-events-auto flex max-w-full flex-wrap items-center gap-2 rounded-xl border border-edge bg-surface px-3 py-1.5 text-[11px] text-ink-muted shadow-brand">
            <span role="status" className={statusMsg ? "font-medium text-ok" : undefined}>
              {statusMsg ??
                (canWrite
                  ? selection.length > 1
                    ? `${selection.length} layers selected: drag one to move them together. Shift-click adds or removes.`
                    : selectedLayer
                      ? `${layerLabel(layout, selectedLayer)} selected: drag to move, corner to resize, right-click for options.`
                      : "Click a box to select it, drag on empty space to select several. Drop files to import. Space plays and pauses, Space + drag pans, ⌘ + scroll zooms."
                  : "Read-only for your role.")}
            </span>
            <span className="h-4 w-px bg-line" aria-hidden />
            <div className="flex items-center gap-1" aria-label="Zoom">
              <button type="button" aria-label="Zoom out" title="Zoom out (⌘−)" onClick={() => nav.command("zoom-out")} className="rounded p-1 text-ink hover:bg-raised">
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => nav.command("zoom-100")}
                title="Actual size (⌘1)"
                className="w-11 rounded text-center font-mono text-ink hover:bg-raised"
              >
                {zoomLabel(nav.zoom)}
              </button>
              <button type="button" aria-label="Zoom in" title="Zoom in (⌘+)" onClick={() => nav.command("zoom-in")} className="rounded p-1 text-ink hover:bg-raised">
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-pressed={nav.fit}
                onClick={() => nav.command("zoom-fit")}
                className={`rounded px-1.5 py-0.5 hover:bg-raised ${nav.fit ? "font-semibold text-accent" : "text-ink"}`}
                title="Fit the stage to the free space (⌘0)"
              >
                Fit
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={workspace.toggleHideAll}
          className="absolute bottom-3 right-3 z-40 rounded-full border border-edge bg-surface px-3 py-1.5 text-xs font-medium text-ink shadow-brand hover:border-accent"
        >
          Show interface
        </button>
      )}

      {menu && (
        <TalkMenu avatar={previewSource === "human-supervised" ? primaryAvatar : secondaryAvatar} onPick={() => openPanel("cinema", "presenter")}>
          {(talk) => (
            <ContextMenu
              entries={menuEntries(talk)}
              x={menu.x}
              y={menu.y}
              label={menu.layer ? `${layerLabel(layout, menu.layer)} options` : "Canvas options"}
              onClose={closeMenu}
            />
          )}
        </TalkMenu>
      )}
      {pickerTab && (
        <TemplatePicker
          preset={preset}
          theme={theme}
          primaryAvatar={primaryAvatar}
          secondaryAvatar={secondaryAvatar}
          templates={customTemplates}
          previewTheme={previewTheme}
          previewSource={previewSource}
          initialTab={pickerTab}
          onApplyComponent={applyComponent}
          ownBackgrounds={ownBackgrounds}
          onApplyBackground={putBackground}
          onBrowseBackground={browseBackground}
          onDeleteBackground={(id) => keepBackgrounds(ownBackgrounds.filter((b) => b.id !== id))}
          onCreate={createFromTemplate}
          onActedScenes={() => {
            setPickerTab(null);
            openPanel("skit");
          }}
          onDeleteTemplate={(id) => updateTemplates(customTemplates.filter((t) => t.id !== id))}
          onClose={() => setPickerTab(null)}
        />
      )}
      {saveTemplateOpen && (
        <SaveTemplateDialog
          zoneCount={zonesFromBoxes(preset, measuredBoxes()).length}
          onSave={saveAsTemplate}
          onClose={() => setSaveTemplateOpen(false)}
        />
      )}
      {changeAvatarOpen && (
        <ChangeAvatarDialog
          avatars={avatars}
          preset={preset}
          stageKind={previewSource === "human-supervised" ? "primary-human-3d" : "secondary-cartoon-3d"}
          stageAvatars={{ "primary-human-3d": primaryAvatar, "secondary-cartoon-3d": secondaryAvatar }}
          onAssign={(a) => {
            onChangePreset(assignAvatar(preset, a));
            showSlot(a.kind);
            setStatusMsg(`"${a.name}" is on stage. Save the project to keep it.`);
            setTimeout(() => setStatusMsg(null), 4000);
          }}
          onShow={showSlot}
          onClose={() => setChangeAvatarOpen(false)}
        />
      )}
    </div>
    </StudioSceneProvider>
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
          {avatar.portraitReferenceFile} {avatar.portrait || avatar.design || isOriginalLookFile(avatar.portraitReferenceFile) ? "" : "(not uploaded yet)"}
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
