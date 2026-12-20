import JSZip from "jszip";
import { BlueprintPreset, RoleLensId } from "@/types/blueprint";
import { Lesson, ScriptSegment } from "@/types/course";

function formatVttTime(sec: number): string {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  const ms = Math.round((sec - Math.floor(sec)) * 1000);
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

function formatSrtTime(sec: number): string {
  return formatVttTime(sec).replace(".", ",");
}

export function buildVttFromSegments(segments: ScriptSegment[]): string {
  const blocks = segments.map(
    (s) => `${formatVttTime(s.startSec)} --> ${formatVttTime(s.endSec)}
${s.spokenText}`
  );
  return `WEBVTT

${blocks.join("\n\n")}
`;
}

export function buildSrtFromSegments(segments: ScriptSegment[]): string {
  return (
    segments
      .map(
        (s, idx) =>
          `${idx + 1}
${formatSrtTime(s.startSec)} --> ${formatSrtTime(s.endSec)}
${s.spokenText}`
      )
      .join("\n\n") + "\n"
  );
}

async function sha256Hex(text: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const buf = new TextEncoder().encode(text);
    const hash = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return "unavailable-in-non-secure-context";
}

function lensFileName(lens: RoleLensId): string {
  if (lens === "all") return "complete-experience-hover.svg";
  if (lens === "solution-architect") return "solution-architect-hover.svg";
  return "technical-lead-hover.svg";
}

function compilePrompts(preset: BlueprintPreset) {
  const p = preset.primaryChar;
  const s = preset.secondaryChar;
  const b = preset.background;
  const d = preset.droneDesign;

  const primaryPrompt = [
    `Semi-realistic stylized 3D presenter modeled strictly after portrait ${p.portraitReferenceFile} (likeness lock ${p.likenessLockStrength}).`,
    `Features: ${p.hairStyle}, ${p.eyebrowThickness} eyebrows, ${p.eyeColor} eyes, ${p.beardLengthMm}mm beard, ${p.mustacheTrim} mustache. ${p.noGlassesEnforced ? "STRICT: NO glasses." : ""}`,
    `Wardrobe: ${p.garmentType} (${p.garmentColorHex}), chest logo: ${p.chestLogoEnabled ? "subtle" : "none"}.`,
    `Camera: ${p.aspectRatio}, ${p.shotType}, ${p.focalLengthMm}mm lens, subject X=${p.subjectCenterXPercent}%, eye-line Y=${p.eyeLineYPercent}%.`,
    `Render target: ${p.renderTarget}, realism=${p.realismLevel}, roughness=${p.materialRoughness}, rim=${p.rimLightIntensity} (${p.rimLightColorToken}).`,
    `Rig: ${p.rigStandard}, expression=${p.defaultExpression}, gesture=${p.gestureIntensity}.`,
    `Governance badge: "${p.badgeTextAr}" / "${p.badgeTextEn}".`,
  ].join("\n");

  const secondaryPrompt = [
    `Adult educational cartoon-styled 3D avatar derived from ${p.portraitReferenceFile} (proportions inherited: ${s.inheritProportionsFromPrimary}).`,
    `Stylization=${s.stylizationLevel}, eyeScale=${s.eyeScaleMultiplier}x, silhouetteSimplification=${s.silhouetteSimplification}, shader=${s.shaderModel}, exaggerationCap<=${s.exaggerationCap} (NEVER children's mascot).`,
    `${s.noGlassesEnforced ? "STRICT: NO glasses." : ""} Wardrobe synced: ${s.syncWardrobeWithPrimary} (${s.garmentColorHex}).`,
    `Governance badge: "${s.badgeTextAr}" / "${s.badgeTextEn}".`,
  ].join("\n");

  const bgLight = [
    `Light Theme studio (${b.studioPreset}) locked strictly to mostafaelsheikh.com palette: ground #F3F2EB, surface #FBFBF7, raised #E7E6DE, ink #161713, accent #7A4E0D, ok #145C45, danger #8F1D1D.`,
    `Key light ${b.keyLightKelvinLightTheme}K at ${b.keyLightAngleDeg}deg, fill=${b.fillLightRatio}, f/${b.apertureFStop}, blur=${b.backgroundBlurPx}px.`,
    `Safe zones: diagram left X=${b.diagramZoneXPercent}% W=${b.diagramZoneWidthPercent}%, bottom caption safe=${b.captionSafeBottomPercent}%.`,
    b.forbidBluePurpleNeon ? "STRICT: ZERO blue or purple neon lighting." : "",
  ].join("\n");

  const bgDark = [
    `Dark Theme studio (${b.studioPreset}) locked strictly to mostafaelsheikh.com palette: ground #0E0F0C, surface #171814, raised #21231D, ink #F2F3EE, accent #E4B15A, ok #B7E0C8, danger #FFB4A8.`,
    `Warm tungsten key light ${b.keyLightKelvinDarkTheme}K at ${b.keyLightAngleDeg}deg, fill=${b.fillLightRatio}, f/${b.apertureFStop}, blur=${b.backgroundBlurPx}px.`,
    `Safe zones: diagram left X=${b.diagramZoneXPercent}% W=${b.diagramZoneWidthPercent}%, bottom caption safe=${b.captionSafeBottomPercent}%.`,
    b.forbidBluePurpleNeon ? "STRICT: ZERO blue or purple neon lighting." : "",
  ].join("\n");

  const dronePrompt = [
    `Companion drone (${d.bodyFormFactor}, ${d.scalePercentOfFrame}% frame width, ${d.shellFinish}) positioned at X=${d.anchorXPercent}%, Y=${d.anchorYPercent}% with >=${d.minHeadClearancePercent}% head clearance.`,
    `Front flat glass lens MUST display exact unmodified Role Lens SVG (${d.activeLens}) from ${d.brandKitCommitRef}.`,
    `Motion: calm hover +/-${d.idleHoverAmplitudePx}px over ${d.idleHoverPeriodSec}s, yaw tracking +/-${d.presenterYawTrackingDeg}deg, return to calm idle during speech: ${d.returnToCalmIdleDuringSpeech}.`,
    `Reduced-motion static fallback: ${d.reducedMotionStaticLens}; Still-frame video export: ${d.exportStillFrameAlternative}.`,
  ].join("\n");

  return { primaryPrompt, secondaryPrompt, bgLight, bgDark, dronePrompt };
}

export async function exportVideoGeneratorBundle(
  preset: BlueprintPreset,
  lesson?: Lesson | null
): Promise<{ filename: string; fileCount: number }> {
  const zip = new JSZip();
  const files: Record<string, string> = {};

  const prompts = compilePrompts(preset);
  files["blueprint/preset.json"] = JSON.stringify(preset, null, 2);
  files["blueprint/tokens.json"] = JSON.stringify(
    {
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
    },
    null,
    2
  );

  files["prompts/primary-presenter.prompt.txt"] = prompts.primaryPrompt;
  files["prompts/secondary-avatar.prompt.txt"] = prompts.secondaryPrompt;
  files["prompts/background-light.prompt.txt"] = prompts.bgLight;
  files["prompts/background-dark.prompt.txt"] = prompts.bgDark;
  files["prompts/drone-overlay.prompt.txt"] = prompts.dronePrompt;

  // Try fetching original SVGs from /brand-kit/
  try {
    const [lensRes, wmLightRes, wmDarkRes, tokensCssRes] = await Promise.all([
      fetch(`/brand-kit/original/logos/${lensFileName(preset.droneDesign.activeLens)}`),
      fetch("/brand-kit/derived/wordmark-compact-light.svg"),
      fetch("/brand-kit/derived/wordmark-compact-dark.svg"),
      fetch("/brand-kit/original/theme-colors.css"),
    ]);
    if (lensRes.ok) files["brand-assets/original-role-lens.svg"] = await lensRes.text();
    if (wmLightRes.ok) files["brand-assets/wordmark-compact-light.svg"] = await wmLightRes.text();
    if (wmDarkRes.ok) files["brand-assets/wordmark-compact-dark.svg"] = await wmDarkRes.text();
    if (tokensCssRes.ok) files["blueprint/tokens.css"] = await tokensCssRes.text();
  } catch {
    // Non-fatal in offline/test environments
  }

  if (lesson) {
    const videoConcepts = lesson.concepts.filter((c) => c.videoMeta?.scriptSegments?.length);
    const allSegments = videoConcepts.flatMap((c) => c.videoMeta?.scriptSegments || []);

    files["lesson/lesson-metadata.json"] = JSON.stringify(
      {
        lessonId: lesson.id,
        slug: lesson.slug,
        titleAr: lesson.titleAr,
        titleEn: lesson.titleEn,
        kind: lesson.kind,
        activeLens: lesson.activeLens,
        contentSource: lesson.contentSource,
        recommendedPresenter:
          lesson.contentSource === "human-supervised"
            ? "primary-human-stylized-3d"
            : "secondary-cartoon-3d",
        badgeAr:
          lesson.contentSource === "human-supervised"
            ? preset.primaryChar.badgeTextAr
            : preset.secondaryChar.badgeTextAr,
        badgeEn:
          lesson.contentSource === "human-supervised"
            ? preset.primaryChar.badgeTextEn
            : preset.secondaryChar.badgeTextEn,
        audioPath: preset.dialogueTheme.audioPath,
        forbidUnauthorizedVoiceClone: preset.dialogueTheme.forbidUnauthorizedVoiceClone,
        reviewerSignoff: lesson.reviewerSignoff || null,
      },
      null,
      2
    );

    files["lesson/script.ar.md"] =
      `# ${lesson.titleAr}

` +
      allSegments
        .map(
          (s) =>
            `## ${s.shotCode} (${s.startSec}s - ${s.endSec}s) | Drone: \`${s.droneCue}\` | Expression: \`${s.expression}\`
> ${s.spokenText}

*Visual:* ${s.visualNote}
`
        )
        .join("\n");

    files["lesson/captions.ar.vtt"] = buildVttFromSegments(allSegments);
    files["lesson/captions.ar.srt"] = buildSrtFromSegments(allSegments);
    files["lesson/lipsync-cues.json"] = JSON.stringify(
      {
        lessonId: lesson.id,
        visemeStandard: preset.dialogueTheme.visemeStandard,
        forcedAlignmentTool: preset.dialogueTheme.forcedAlignmentTool,
        cues: allSegments.map((s) => ({
          shotCode: s.shotCode,
          tStart: s.startSec,
          tEnd: s.endSec,
          expression: s.expression,
          droneState: s.droneCue,
          text: s.spokenText,
        })),
      },
      null,
      2
    );
  }

  // Compute SHA-256 checksums for manifest
  const checksums: Record<string, string> = {};
  for (const [path, content] of Object.entries(files)) {
    zip.file(path, content);
    checksums[path] = await sha256Hex(content);
  }

  const manifest = {
    schemaVersion: "1.0.0",
    generatedAt: new Date().toISOString(),
    platform: "learn.mostafaelsheikh.com",
    presetId: preset.id,
    presetVersion: preset.version,
    lessonSlug: lesson?.slug || null,
    governance: {
      forbidUnauthorizedVoiceClone: preset.dialogueTheme.forbidUnauthorizedVoiceClone,
      enforceBrandTokensOnly: preset.background.enforceBrandTokensOnly,
      useExactBrandKitSvgPaths: preset.droneDesign.useExactBrandKitSvgPaths,
    },
    checksums,
  };
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));

  const blob = await zip.generateAsync({ type: "blob" });
  const filename = `${preset.slug}_${lesson ? lesson.slug : "kit"}_v${preset.version}.zip`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  return { filename, fileCount: Object.keys(files).length + 1 };
}
