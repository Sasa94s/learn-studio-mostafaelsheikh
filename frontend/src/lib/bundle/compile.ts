/**
 * Pure, deterministic compiler for the AI Video Generator Kit.
 *
 * backend/app/services/bundle_builder.py mirrors this file line for line. Both are checked
 * against shared/fixtures/bundle-golden.json, so any change here needs the same change there.
 */
import { hasAiNarration } from "@/lib/voice/narration";
import type { BlueprintPreset, ContentSourceType, RoleLensId } from "@/types/blueprint";
import type { Lesson, ScriptSegment } from "@/types/course";
import { formatValue, parameterSheet } from "@/lib/blueprint/schema";

export const BUNDLE_SCHEMA_VERSION = "1.1.0";

export const BRAND_TOKENS = {
  light: {
    ground: "#f3f2eb",
    surface: "#fbfbf7",
    raised: "#e7e6de",
    ink: "#161713",
    "ink-body": "#3a3d34",
    "ink-muted": "#4e5248",
    line: "#ddd9cc",
    edge: "#cfcab8",
    accent: "#7a4e0d",
    "accent-ink": "#fffaf3",
    danger: "#8f1d1d",
    ok: "#145c45",
  },
  dark: {
    ground: "#0e0f0c",
    surface: "#171814",
    raised: "#21231d",
    ink: "#f2f3ee",
    "ink-body": "#c6c8bf",
    "ink-muted": "#9aa094",
    line: "#2c2e28",
    edge: "#3d4038",
    accent: "#e4b15a",
    "accent-ink": "#1a140c",
    danger: "#ffb4a8",
    ok: "#b7e0c8",
  },
} as const;

export const AI_BADGE_AR = "مولّد بالذكاء الاصطناعي";
export const AI_BADGE_EN = "AI-generated";
export const HUMAN_BADGE_AR = "بإشراف مصطفى";
export const HUMAN_BADGE_EN = "Human-supervised";

/** Brand asset text the exporter fetches from /brand-kit (or the backend reads from disk). */
export interface BundleAssets {
  roleLensSvg: string;
  droneSvg: string;
  wordmarkLightSvg: string;
  wordmarkDarkSvg: string;
  tokensCss: string;
}

export interface BundleOptions {
  /** Adds treatments/*.json: Primary/Secondary x Light/Dark pilot treatment specs. */
  treatments?: boolean;
}

export function roleLensFileName(lens: RoleLensId): string {
  if (lens === "all") return "complete-experience-hover.svg";
  if (lens === "solution-architect") return "solution-architect-hover.svg";
  return "technical-lead-hover.svg";
}

export function droneFileName(lens: RoleLensId): string {
  return `drone-${lens}.svg`;
}

function pad(n: number, width: number): string {
  return String(n).padStart(width, "0");
}

function splitTime(sec: number): [number, number, number, number] {
  const totalMs = Math.floor(sec * 1000 + 0.5);
  const ms = totalMs % 1000;
  const totalSec = (totalMs - ms) / 1000;
  return [Math.floor(totalSec / 3600), Math.floor((totalSec % 3600) / 60), totalSec % 60, ms];
}

export function formatVttTime(sec: number): string {
  const [h, m, s, ms] = splitTime(sec);
  return `${pad(h, 2)}:${pad(m, 2)}:${pad(s, 2)}.${pad(ms, 3)}`;
}

export function formatSrtTime(sec: number): string {
  const [h, m, s, ms] = splitTime(sec);
  return `${pad(h, 2)}:${pad(m, 2)}:${pad(s, 2)},${pad(ms, 3)}`;
}

function codePointLength(text: string): number {
  return Array.from(text).length;
}

/** Greedy word wrap by Unicode code points. A single word longer than the limit stays whole. */
export function wrapCaption(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && codePointLength(candidate) > maxChars) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function buildVtt(segments: ScriptSegment[], maxChars: number): string {
  const blocks = segments.map(
    (s) =>
      `${formatVttTime(s.startSec)} --> ${formatVttTime(s.endSec)}\n${wrapCaption(s.spokenText, maxChars).join("\n")}`
  );
  return `WEBVTT\n\n${blocks.join("\n\n")}\n`;
}

export function buildSrt(segments: ScriptSegment[], maxChars: number): string {
  const blocks = segments.map(
    (s, i) =>
      `${i + 1}\n${formatSrtTime(s.startSec)} --> ${formatSrtTime(s.endSec)}\n${wrapCaption(s.spokenText, maxChars).join("\n")}`
  );
  return `${blocks.join("\n\n")}\n`;
}

export interface LessonGovernance {
  declaredContentSource: ContentSourceType;
  effectiveContentSource: ContentSourceType;
  downgradedReason: string | null;
  recommendedPresenter: "primary-human-stylized-3d" | "secondary-cartoon-3d";
  badgeAr: string;
  badgeEn: string;
}

/**
 * A lesson only ships as human-supervised when it also carries a reviewer sign-off.
 * Anything else (AI pipeline output, unreviewed drafts) is labelled AI-generated.
 */
export function lessonGovernance(lesson: Lesson): LessonGovernance {
  const signed = Boolean(lesson.reviewerSignoff?.approvedBy && lesson.reviewerSignoff?.approvedAt);
  const human = lesson.contentSource === "human-supervised" && signed;
  return {
    declaredContentSource: lesson.contentSource,
    effectiveContentSource: human ? "human-supervised" : "ai-generated",
    downgradedReason:
      lesson.contentSource === "human-supervised" && !signed
        ? "Declared human-supervised without a reviewer sign-off."
        : null,
    recommendedPresenter: human ? "primary-human-stylized-3d" : "secondary-cartoon-3d",
    badgeAr: human ? HUMAN_BADGE_AR : AI_BADGE_AR,
    badgeEn: human ? HUMAN_BADGE_EN : AI_BADGE_EN,
  };
}

function themesFor(preset: BlueprintPreset): ("light" | "dark")[] {
  const mode = preset.background.themeExportMode;
  if (mode === "light") return ["light"];
  if (mode === "dark") return ["dark"];
  return ["light", "dark"];
}

function lines(...items: (string | false | null | undefined)[]): string {
  return items.filter((x): x is string => typeof x === "string").join("\n") + "\n";
}

function paletteLine(theme: "light" | "dark"): string {
  const t = BRAND_TOKENS[theme];
  return `Palette (${theme}, brand-kit tokens only): ground ${t.ground}, surface ${t.surface}, raised ${t.raised}, ink ${t.ink}, line ${t.line}, edge ${t.edge}, accent ${t.accent}, ok ${t.ok}, danger ${t.danger}.`;
}

/** Negative prompt. Glasses and neon drop out when the preset allows them (a look setting, not a lock). */
function negativeLine(noGlasses: boolean, noNeon: boolean): string {
  return `Negative: ${[noGlasses && "glasses, eyewear", noNeon && "blue neon, purple neon, cyberpunk lighting", "off-palette accent colors, logos other than the supplied Role Lens"]
    .filter(Boolean)
    .join(", ")}.`;
}

export function compilePrompts(preset: BlueprintPreset): Record<string, string> {
  const p = preset.primaryChar;
  const s = preset.secondaryChar;
  const b = preset.background;
  const dlg = preset.dialogueTheme;
  const d = preset.droneDesign;

  const out: Record<string, string> = {};

  out["prompts/primary-presenter.prompt.txt"] = lines(
    `Semi-realistic stylized 3D presenter modeled strictly after portrait ${p.portraitReferenceFile} (likeness lock ${p.likenessLockStrength}).`,
    p.noGlassesEnforced ? "STRICT: no glasses or eyewear of any kind." : "Wears glasses, as set for this presenter.",
    `Wardrobe: ${p.garmentType} in ${p.garmentColorHex}, understated and dark.`,
    `Camera: ${p.aspectRatio}, ${p.shotType}, ${p.focalLengthMm}mm, subject center X ${p.subjectCenterXPercent}%, eye line Y ${p.eyeLineYPercent}%.`,
    `Render target: ${p.renderTarget}. Rig: ${p.rigStandard}, compatible with ${dlg.visemeStandard}.`,
    `Content-source badge: "${p.badgeTextAr}" / "${p.badgeTextEn}". Use only for reviewed lessons.`,
    negativeLine(p.noGlassesEnforced, b.forbidBluePurpleNeon),
    "",
    "Parameter sheet:",
    parameterSheet("primaryChar", p as unknown as Record<string, unknown>)
  );

  const garment = s.syncWardrobeWithPrimary ? p.garmentColorHex : s.garmentColorHex;
  out["prompts/secondary-avatar.prompt.txt"] = lines(
    `Adult educator cartoon-styled 3D avatar derived from portrait ${p.portraitReferenceFile}; inherits facial proportions: ${formatValue(s.inheritProportionsFromPrimary)}.`,
    `Exaggeration capped at ${s.exaggerationCap} (max 0.25). Never a children's mascot.`,
    s.noGlassesEnforced ? "STRICT: no glasses or eyewear of any kind." : "Wears glasses, as set for this avatar.",
    `Wardrobe: ${s.syncWardrobeWithPrimary ? `synced with primary (${p.garmentType})` : "independent"} in ${garment}.`,
    s.syncCameraWithPrimary &&
      `Camera synced with primary: ${p.aspectRatio}, ${p.shotType}, ${p.focalLengthMm}mm, X ${p.subjectCenterXPercent}%, eye line Y ${p.eyeLineYPercent}%.`,
    s.syncRigWithPrimary && `Rig synced with primary: ${p.rigStandard}, compatible with ${dlg.visemeStandard}.`,
    `Content-source badge: "${s.badgeTextAr}" / "${s.badgeTextEn}". Mandatory for AI pipeline output and unreviewed drafts.`,
    negativeLine(s.noGlassesEnforced, b.forbidBluePurpleNeon),
    "",
    "Parameter sheet:",
    parameterSheet("secondaryChar", s as unknown as Record<string, unknown>)
  );

  for (const theme of themesFor(preset)) {
    const kelvin = theme === "light" ? b.keyLightKelvinLightTheme : b.keyLightKelvinDarkTheme;
    out[`prompts/background-${theme}.prompt.txt`] = lines(
      `${theme === "light" ? "Light" : "Dark"} theme studio, preset ${b.studioPreset}.`,
      paletteLine(theme),
      `Key light ${kelvin}K at ${b.keyLightAngleDeg} degrees, fill ratio ${b.fillLightRatio}, ambient occlusion ${b.ambientOcclusionStrength}, f/${b.apertureFStop}, blur ${b.backgroundBlurPx}px, vignette ${b.vignetteOpacity}.`,
      `Keep clear: diagram zone from X ${b.diagramZoneXPercent}% (width ${b.diagramZoneWidthPercent}%), bottom ${b.captionSafeBottomPercent}% for captions, top ${b.topChromeSafePercent}% for chrome.`,
      b.forbidBluePurpleNeon && "STRICT: zero blue or purple neon light anywhere in frame.",
      negativeLine(p.noGlassesEnforced && s.noGlassesEnforced, b.forbidBluePurpleNeon),
      "",
      "Parameter sheet:",
      parameterSheet("background", b as unknown as Record<string, unknown>)
    );
  }

  out["prompts/dialogue-style.prompt.txt"] = lines(
    `Register: ${dlg.dialectStyle}. Persona: ${dlg.teachingPersona}. Pacing ${dlg.pacingWpm} wpm. Structure: ${dlg.pedagogicalStructure}.`,
    dlg.forbidSalesFiller && "No sales filler, hype or calls to action.",
    `Typography: Arabic ${dlg.arabicFont}, Latin ${dlg.latinFont}, code ${dlg.monoFont}; default direction ${dlg.defaultDirection}.`,
    `Audio: ${dlg.audioPath}. Alignment: ${dlg.forcedAlignmentTool}. Visemes: ${dlg.visemeStandard}.`,
    dlg.forbidUnauthorizedVoiceClone && "STRICT: never clone a voice without written consent.",
    dlg.separateAudioCaptionsLipsync && "Script, audio, captions and lip-sync cues are separate tracks.",
    "",
    "Parameter sheet:",
    parameterSheet("dialogueTheme", dlg as unknown as Record<string, unknown>)
  );

  out["prompts/drone-overlay.prompt.txt"] = lines(
    `Companion drone (${d.bodyFormFactor}, ${d.shellFinish}, ${d.scalePercentOfFrame}% of frame width) anchored at X ${d.anchorXPercent}%, Y ${d.anchorYPercent}%, at least ${d.minHeadClearancePercent}% above the presenter's head.`,
    `Front lens shows the exact unmodified Role Lens SVG "${d.activeLens}" from brand-kit ${d.brandKitCommitRef} (brand-assets/original-role-lens.svg).`,
    `Shell ${d.shellHexLight} (light) / ${d.shellHexDark} (dark), bezel ${d.bezelHex}, thrusters ${d.thrusterStyle}${d.equatorialRingAccent ? ", bronze equatorial ring" : ""}.`,
    `Motion: calm hover +/-${d.idleHoverAmplitudePx}px over ${d.idleHoverPeriodSec}s, yaw tracking +/-${d.presenterYawTrackingDeg} degrees, concept cue nod ${d.conceptCueNodDeg} degrees.`,
    d.returnToCalmIdleDuringSpeech && "Return to calm idle while the presenter explains.",
    `Lens switch ${d.switchTransitionMs}ms ${d.switchTransitionEasing} (${d.switchTransitionOrigin}).`,
    d.reducedMotionStaticLens && "Reduced motion: static lens, no hover.",
    d.exportStillFrameAlternative && "Also export a still-frame alternative.",
    negativeLine(p.noGlassesEnforced && s.noGlassesEnforced, b.forbidBluePurpleNeon),
    "",
    "Parameter sheet:",
    parameterSheet("droneDesign", d as unknown as Record<string, unknown>)
  );

  return out;
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function compileTreatments(preset: BlueprintPreset): Record<string, string> {
  const out: Record<string, string> = {};
  for (const presenter of ["primary", "secondary"] as const) {
    for (const theme of themesFor(preset)) {
      const human = presenter === "primary";
      const char = human ? preset.primaryChar : preset.secondaryChar;
      out[`treatments/${presenter}-${theme}.json`] = json({
        id: `${presenter}-${theme}`,
        presenter: human ? "primary-human-stylized-3d" : "secondary-cartoon-3d",
        allowedContentSource: human ? "human-supervised" : "ai-generated",
        badgeAr: char.badgeTextAr,
        badgeEn: char.badgeTextEn,
        theme,
        tokens: BRAND_TOKENS[theme],
        keyLightKelvin:
          theme === "light"
            ? preset.background.keyLightKelvinLightTheme
            : preset.background.keyLightKelvinDarkTheme,
        prompts: {
          presenter: human ? "prompts/primary-presenter.prompt.txt" : "prompts/secondary-avatar.prompt.txt",
          background: `prompts/background-${theme}.prompt.txt`,
          drone: "prompts/drone-overlay.prompt.txt",
          dialogue: "prompts/dialogue-style.prompt.txt",
        },
        brandAssets: {
          roleLens: "brand-assets/original-role-lens.svg",
          drone: `brand-assets/${droneFileName(preset.droneDesign.activeLens)}`,
          wordmark: `brand-assets/wordmark-compact-${theme}.svg`,
        },
        reducedMotionVariant: preset.droneDesign.reducedMotionStaticLens,
        stillFrameVariant: preset.droneDesign.exportStillFrameAlternative,
      });
    }
  }
  return out;
}

/** Every file of the kit except manifest.json, in a fixed order. */
export function compileBundleFiles(
  preset: BlueprintPreset,
  lesson: Lesson | null,
  assets: BundleAssets,
  options: BundleOptions = {}
): Record<string, string> {
  const files: Record<string, string> = {};
  const lens = preset.droneDesign.activeLens;

  files["blueprint/preset.json"] = json(preset);
  files["blueprint/tokens.css"] = assets.tokensCss;
  files["blueprint/tokens.json"] = json(BRAND_TOKENS);

  Object.assign(files, compilePrompts(preset));

  if (lesson) {
    const gov = lessonGovernance(lesson);
    const segments = lesson.concepts.flatMap((c) => c.videoMeta?.scriptSegments ?? []);
    const dlg = preset.dialogueTheme;

    files["lesson/lesson-metadata.json"] = json({
      lessonId: lesson.id,
      slug: lesson.slug,
      titleAr: lesson.titleAr,
      titleEn: lesson.titleEn,
      kind: lesson.kind,
      activeLens: lesson.activeLens,
      contentSource: gov.effectiveContentSource,
      declaredContentSource: gov.declaredContentSource,
      governanceNote: gov.downgradedReason,
      recommendedPresenter: gov.recommendedPresenter,
      badgeAr: gov.badgeAr,
      badgeEn: gov.badgeEn,
      audioPath: dlg.audioPath,
      synthesizedAudioDisclosed:
        hasAiNarration(lesson) || (dlg.audioPath === "path-b-synthesized-script" && preset.primaryChar.discloseSynthesizedAudioIfUsed),
      forbidUnauthorizedVoiceClone: dlg.forbidUnauthorizedVoiceClone,
      reviewerSignoff: lesson.reviewerSignoff ?? null,
    });

    files["lesson/script.ar.md"] =
      `# ${lesson.titleAr}\n\n` +
      segments
        .map(
          (s) =>
            `## ${s.shotCode} (${s.startSec}s - ${s.endSec}s) | Drone: \`${s.droneCue}\` | Expression: \`${s.expression}\`\n> ${s.spokenText}\n\n*Visual:* ${s.visualNote}\n`
        )
        .join("\n");

    if (dlg.exportSubtitleFormats.includes("vtt")) {
      files["lesson/captions.ar.vtt"] = buildVtt(segments, dlg.maxCharsPerCaptionLine);
    }
    if (dlg.exportSubtitleFormats.includes("srt")) {
      files["lesson/captions.ar.srt"] = buildSrt(segments, dlg.maxCharsPerCaptionLine);
    }
    files["lesson/lipsync-cues.json"] = json({
      lessonId: lesson.id,
      rigStandard: preset.primaryChar.rigStandard,
      visemeStandard: dlg.visemeStandard,
      forcedAlignmentTool: dlg.forcedAlignmentTool,
      cues: segments.map((s) => ({
        shotCode: s.shotCode,
        tStart: s.startSec,
        tEnd: s.endSec,
        expression: s.expression,
        droneState: s.droneCue,
        text: s.spokenText,
      })),
    });
  }

  if (options.treatments) Object.assign(files, compileTreatments(preset));

  files["brand-assets/original-role-lens.svg"] = assets.roleLensSvg;
  files[`brand-assets/${droneFileName(lens)}`] = assets.droneSvg;
  files["brand-assets/wordmark-compact-light.svg"] = assets.wordmarkLightSvg;
  files["brand-assets/wordmark-compact-dark.svg"] = assets.wordmarkDarkSvg;

  return files;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function buildManifest(
  files: Record<string, string>,
  preset: BlueprintPreset,
  lesson: Lesson | null
): Promise<Record<string, unknown>> {
  const checksums: Record<string, string> = {};
  for (const path of Object.keys(files)) checksums[path] = await sha256Hex(files[path]);
  const gov = lesson ? lessonGovernance(lesson) : null;
  return {
    schemaVersion: BUNDLE_SCHEMA_VERSION,
    platform: "learn.mostafaelsheikh.com",
    presetId: preset.id,
    presetVersion: preset.version,
    presetUpdatedAt: preset.updatedAt,
    lessonSlug: lesson ? lesson.slug : null,
    themes: themesFor(preset),
    governance: {
      contentSource: gov ? gov.effectiveContentSource : null,
      recommendedPresenter: gov ? gov.recommendedPresenter : null,
      badgeAr: gov ? gov.badgeAr : null,
      badgeEn: gov ? gov.badgeEn : null,
      audioPath: preset.dialogueTheme.audioPath,
      forbidUnauthorizedVoiceClone: preset.dialogueTheme.forbidUnauthorizedVoiceClone,
      separateAudioCaptionsLipsync: preset.dialogueTheme.separateAudioCaptionsLipsync,
      enforceBrandTokensOnly: preset.background.enforceBrandTokensOnly,
      forbidBluePurpleNeon: preset.background.forbidBluePurpleNeon,
      useExactBrandKitSvgPaths: preset.droneDesign.useExactBrandKitSvgPaths,
      brandKitCommitRef: preset.droneDesign.brandKitCommitRef,
    },
    checksums,
  };
}

/** Fixed timestamp for every zip entry so the same input always gives the same bytes. */
export const ZIP_ENTRY_DATE = new Date(Date.UTC(1980, 0, 1, 0, 0, 0));
