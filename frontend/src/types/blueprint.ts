import type { PresetAvatarSelection } from "./avatar";
import type { PresetTypography } from "./typography";

export type RoleLensId = "all" | "technical-lead" | "solution-architect";

/** Lens ids used by mostafaelsheikh.com components/role-lens (roleLens.types.ts). */
export type SiteRoleLensId = "all" | "leader" | "architect";

/**
 * Where the lens-switch timing comes from. "proposal-from-brand-kit-readme" is kept so
 * older presets still load; new presets use the synced value.
 */
export type RoleLensTransitionOrigin =
  | "proposal-from-brand-kit-readme"
  | "synced-roleLens.motion.ts@d328f34";
export type ThemeMode = "light" | "dark" | "dual-export";
export type ContentSourceType = "human-supervised" | "ai-generated";
export type AudioPathType = "path-a-human-recording" | "path-b-synthesized-script";

export interface PrimaryCharConfig {
  portraitReferenceFile: string;
  likenessLockStrength: number; // 0.70 - 1.00
  noGlassesEnforced: boolean;
  hairStyle: "short-cropped-dark" | "short-tapered-dark";
  eyebrowThickness: "natural-thick" | "medium";
  eyeColor: "warm-brown";
  beardLengthMm: number; // 1.5 - 6.0
  mustacheTrim: "neat-short" | "natural-short";
  skinSubsurfaceScattering: number; // 0.1 - 1.0
  skinWarmthKelvinShift: number; // -200 to +200
  renderTarget: "blender-cycles" | "unreal-metahuman" | "ai-video-keyframe";
  realismLevel: number; // 0.65 - 0.95
  materialRoughness: number; // 0.25 - 0.85
  rimLightIntensity: number; // 0.0 - 1.0
  rimLightColorToken: "--accent" | "--edge";
  garmentType: "dark-charcoal-crewneck" | "matte-dark-knit-polo" | "minimal-overshirt";
  garmentColorHex: string;
  chestLogoEnabled: boolean;
  aspectRatio: "16:9" | "9:16" | "1:1";
  shotType: "waist-up-medium" | "chest-up-closeup";
  focalLengthMm: number; // 35 - 85
  subjectCenterXPercent: number; // 50 - 72
  eyeLineYPercent: number; // 26 - 38
  rigStandard: "arkit-52" | "oculus-15-visemes";
  defaultExpression: "approachable-confident" | "warm-explaining" | "focused-emphasis";
  gestureIntensity: number; // 0.1 - 0.9
  blinkRatePerMin: number; // 10 - 22
  headNodAmplitudeDeg: number; // 1 - 8
  badgeTextAr: string;
  badgeTextEn: string;
  discloseSynthesizedAudioIfUsed: boolean;
}

export interface SecondaryCharConfig {
  inheritProportionsFromPrimary: boolean;
  noGlassesEnforced: boolean;
  stylizationLevel: number; // 0.40 - 0.85
  eyeScaleMultiplier: number; // 1.05 - 1.28
  jawSoftness: number; // 0.10 - 0.50
  silhouetteSimplification: number; // 0.30 - 0.80
  shaderModel: "matte-satin-adult" | "editorial-stylized-3d" | "soft-toon-3d";
  specularSoftness: number; // 0.2 - 0.9
  hairSculptClumping: number; // 0.2 - 0.8
  beardSculptStyle: "clean-sculpted-trim" | "soft-painted-stubble";
  exaggerationCap: number; // capped <= 0.25 to prevent children's mascot feel
  syncWardrobeWithPrimary: boolean;
  garmentColorHex: string;
  syncCameraWithPrimary: boolean;
  syncRigWithPrimary: boolean;
  badgeTextAr: string;
  badgeTextEn: string;
}

export interface BackgroundConfig {
  themeExportMode: ThemeMode;
  enforceBrandTokensOnly: boolean;
  forbidBluePurpleNeon: boolean;
  studioPreset: "warm-stone-minimalist" | "dark-architectural-study" | "clean-editorial-backdrop";
  wallTextureIntensity: number; // 0.0 - 1.0
  shelvingVisible: boolean;
  deskPropsDensity: "minimal" | "moderate" | "none";
  plantAccents: boolean;
  keyLightKelvinLightTheme: number; // 4800 - 5800
  keyLightKelvinDarkTheme: number; // 2800 - 3800
  keyLightAngleDeg: number; // 15 - 65
  fillLightRatio: number; // 0.2 - 0.8
  ambientOcclusionStrength: number; // 0.1 - 0.9
  apertureFStop: number; // 1.8 - 5.6
  backgroundBlurPx: number; // 0 - 18
  vignetteOpacity: number; // 0.0 - 0.35
  diagramZoneXPercent: number; // 4 - 12
  diagramZoneWidthPercent: number; // 30 - 44
  captionSafeBottomPercent: number; // 12 - 20
  topChromeSafePercent: number; // 8 - 14
}

export interface DialogueThemeConfig {
  arabicFont: "IBM Plex Sans Arabic" | "Cairo" | "Readex Pro";
  latinFont: "Plus Jakarta Sans" | "Avenir Next" | "Inter";
  monoFont: "JetBrains Mono" | "IBM Plex Mono";
  defaultDirection: "rtl" | "ltr" | "auto";
  dialectStyle: "egyptian-arabic-tech-english" | "modern-standard-arabic-tech-english" | "english-concise";
  teachingPersona: "experienced-colleague-engineer" | "staff-architect-mentor";
  pacingWpm: number; // 115 - 165
  pedagogicalStructure: "problem-why-example-result" | "concept-demo-pitfalls";
  forbidSalesFiller: boolean;
  captionPosition: "bottom-center" | "bottom-left";
  captionBgOpacity: number; // 0.70 - 0.95
  captionFontSizePx: number; // 16 - 28
  maxCharsPerCaptionLine: number; // 34 - 56
  highlightTechTermsWithAccent: boolean;
  exportSubtitleFormats: ("vtt" | "srt")[];
  diagramCardRadiusPx: number; // 6 - 18
  badgePlacement: "top-right" | "top-left";
  showBadgeMetadataTooltip: boolean;
  audioPath: AudioPathType;
  forbidUnauthorizedVoiceClone: boolean;
  visemeStandard: "Oculus_15_ARKit_Mapped" | "ARKit_52_Raw";
  forcedAlignmentTool: "whisperx" | "mfa" | "rhubarb" | "manual-json";
  separateAudioCaptionsLipsync: boolean;
}

export interface DroneDesignConfig {
  activeLens: RoleLensId;
  useExactBrandKitSvgPaths: true; // locked to Tier 1 authority
  brandKitCommitRef: string;
  bodyFormFactor: "spherical-disc";
  scalePercentOfFrame: number; // 8 - 14
  shellFinish: "matte-warm-ceramic" | "anodized-warm-stone";
  shellHexLight: string;
  shellHexDark: string;
  bezelHex: string;
  thrusterStyle: "slim-brushed-bronze-pods" | "flush-ring-vents";
  equatorialRingAccent: boolean;
  anchorXPercent: number; // 78 - 90
  anchorYPercent: number; // 24 - 44
  minHeadClearancePercent: number; // 5 - 12
  idleHoverAmplitudePx: number; // 0 - 8
  idleHoverPeriodSec: number; // 4.0 - 9.0
  presenterYawTrackingDeg: number; // 0 - 6
  conceptCueNodDeg: number; // 0 - 4
  returnToCalmIdleDuringSpeech: boolean;
  allOrbitalSweepSec: number; // 4.5
  tlStructuralPulseSec: number; // 4.5
  tlBreatheScaleMax: number; // 1.018
  saDrawingTraceSec: number; // 4.8
  switchTransitionMs: number; // 330, synced with mostafaelsheikh.com roleLens.motion.ts @ d328f34
  switchTransitionEasing: string; // cubic-bezier(0.22, 1, 0.36, 1)
  switchTransitionOrigin: RoleLensTransitionOrigin;
  reducedMotionStaticLens: boolean;
  exportStillFrameAlternative: boolean;
}

export interface BlueprintPreset {
  id: string;
  name: string;
  slug: string;
  version: string;
  description: string;
  tags: string[];
  updatedAt: string;
  createdBy: string;
  primaryChar: PrimaryCharConfig;
  secondaryChar: SecondaryCharConfig;
  background: BackgroundConfig;
  dialogueTheme: DialogueThemeConfig;
  droneDesign: DroneDesignConfig;
  /** Avatars on the stage, from the avatar library. Missing means the kit originals. */
  avatars?: PresetAvatarSelection;
  /** Stage positions set by dragging boxes that have no field in the 5 domains. */
  stageLayout?: StageLayout;
  /** Per-text-layer typography from the Typography panel. Missing means the brand defaults. */
  typography?: PresetTypography;
}

/**
 * Where the diagram card and captions sit on the stage, in percent of the frame. The
 * presenter, drone and diagram width are stored in their domain fields instead.
 */
export interface StageLayout {
  diagramTopPercent: number; // 14 - 70
  captionBottomPercent: number; // 2 - 40
  captionWidthPercent: number; // 40 - 96
  /** Stage layers from back to front. */
  layerOrder: StageLayerId[];
  /** Layers hidden in the preview and the exported layout. */
  hiddenLayers: StageLayerId[];
  /** Animation style per layer; a missing layer uses "idle". */
  animations: Partial<Record<StageLayerId, StageAnimationStyle>>;
  /** Drone design for this preset; missing means the theme's drone. */
  droneStyleId?: string;
}

/**
 * "idle" is each layer's own calm loop (drone hover from the drone domain, a slow breathe
 * for the presenter, still for cards and captions).
 */
export type StageAnimationStyle = "idle" | "none" | "float" | "pulse" | "fade-in" | "slide-in";

/** Boxes on the stage that can be selected, dragged, resized and reordered. */
export type StageLayerId = "diagram" | "presenter" | "drone" | "captions";
