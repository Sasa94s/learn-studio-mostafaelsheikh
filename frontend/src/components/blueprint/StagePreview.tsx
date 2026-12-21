"use client";

import React from "react";
import { BlueprintPreset, ContentSourceType } from "@/types/blueprint";
import { RoleLensMark } from "@/components/brand/RoleLensMark";
import { BRAND_TOKENS, wrapCaption } from "@/lib/bundle/compile";
import { isBluePurple } from "@/lib/blueprint/contrast";

interface Props {
  preset: BlueprintPreset;
  previewTheme: "light" | "dark";
  previewSource: ContentSourceType;
  reducedMotion: boolean;
  showSafeZones?: boolean;
  sampleCaption?: string;
}

const ASPECT: Record<string, string> = { "16:9": "16 / 9", "9:16": "9 / 16", "1:1": "1 / 1" };

/** Approximate RGB tint of a light source color temperature, for the preview only. */
function kelvinTint(kelvin: number): string {
  const warm = Math.max(0, Math.min(1, (6500 - kelvin) / 3700));
  return `rgba(${255}, ${Math.round(214 - warm * 40)}, ${Math.round(170 - warm * 90)}, ${0.06 + warm * 0.1})`;
}

/** Splits a caption so Latin technical terms can be drawn in the accent color. */
function highlightTerms(text: string, accent: string, enabled: boolean): React.ReactNode {
  if (!enabled) return text;
  return text.split(/([A-Za-z][A-Za-z0-9_\-./]*)/g).map((part, i) =>
    /^[A-Za-z]/.test(part) ? (
      <span key={i} style={{ color: accent }} dir="ltr">
        {part}
      </span>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

export function StagePreview({
  preset,
  previewTheme,
  previewSource,
  reducedMotion,
  showSafeZones = false,
  sampleCaption = "خلّينا نفترض إن عندنا خدمة بتعالج الـ payments. لو نفس الـ request اتبعت مرتين، إزاي نضمن إن المبلغ ما يتخصمش مرتين؟",
}: Props) {
  const isDark = previewTheme === "dark";
  const isHuman = previewSource === "human-supervised";
  const t = BRAND_TOKENS[previewTheme];
  const bg = preset.background;
  const p = preset.primaryChar;
  const s = preset.secondaryChar;
  const d = preset.droneDesign;
  const dlg = preset.dialogueTheme;

  const staticMotion = reducedMotion;
  const kelvin = isDark ? bg.keyLightKelvinDarkTheme : bg.keyLightKelvinLightTheme;
  const rimColor = p.rimLightColorToken === "--accent" ? t.accent : t.edge;

  // Camera: secondary follows primary framing when synced.
  const centerX = isHuman || s.syncCameraWithPrimary ? p.subjectCenterXPercent : 60;
  const closeup = p.shotType === "chest-up-closeup";
  const zoom = (p.focalLengthMm / 50) * (closeup ? 1.25 : 1);
  const headTopPercent = Math.max(bg.topChromeSafePercent + 2, p.eyeLineYPercent - 9 * zoom);
  const garment = isHuman ? p.garmentColorHex : s.syncWardrobeWithPrimary ? p.garmentColorHex : s.garmentColorHex;

  // Cartoon avatar: softer, simpler silhouette; eye scale and jaw from the secondary domain.
  const headW = Math.round((isHuman ? 74 : 78) * zoom);
  const headH = Math.round((isHuman ? 92 : 90) * zoom);
  const jaw = isHuman ? 46 : 46 + s.jawSoftness * 20;
  const eye = Math.round(7 * zoom * (isHuman ? 1 : s.eyeScaleMultiplier));
  const beardH = Math.round(p.beardLengthMm * 2.4 * zoom * (isHuman ? 1 : 1 - s.silhouetteSimplification * 0.4));
  const hairH = Math.round((p.hairStyle === "short-cropped-dark" ? 22 : 28) * zoom);

  const offPalette = [p.garmentColorHex, s.garmentColorHex, d.shellHexLight, d.shellHexDark, d.bezelHex].filter(isBluePurple);

  const droneTopPercent = d.anchorYPercent;
  const droneHalf = d.scalePercentOfFrame / 2;
  const clearance = headTopPercent - (droneTopPercent + droneHalf * 1.78);
  const headClearanceOk = clearance >= d.minHeadClearancePercent || Math.abs(d.anchorXPercent - centerX) > 18;

  const captionLines = wrapCaption(sampleCaption, dlg.maxCharsPerCaptionLine);
  const badgeSide = dlg.badgePlacement === "top-right" ? { right: "1rem" } : { left: "1rem" };
  const lockupSide = dlg.badgePlacement === "top-right" ? { left: "1rem" } : { right: "1rem" };

  return (
    <div
      className="relative mx-auto w-full overflow-hidden rounded-xl border border-edge shadow-brand select-none"
      style={{
        aspectRatio: ASPECT[p.aspectRatio] ?? "16 / 9",
        maxWidth: p.aspectRatio === "9:16" ? "48%" : p.aspectRatio === "1:1" ? "75%" : "100%",
        background: t.ground,
        color: t.ink,
        fontFamily: `"${dlg.latinFont}", "${dlg.arabicFont}", system-ui, sans-serif`,
      }}
      role="img"
      aria-label={`Stage preview, ${previewTheme} theme, ${isHuman ? "primary presenter" : "AI avatar"}`}
    >
      {/* Studio wall: texture, key light direction and color temperature */}
      <div
        className="absolute inset-0"
        style={{
          background: [
            `radial-gradient(circle at ${50 + (bg.keyLightAngleDeg - 40) * 0.6}% 30%, ${kelvinTint(kelvin)}, transparent 60%)`,
            `repeating-linear-gradient(90deg, rgba(0,0,0,${bg.wallTextureIntensity * 0.035}) 0 2px, transparent 2px 9px)`,
            `linear-gradient(120deg, ${t.surface} 0%, ${t.ground} 100%)`,
          ].join(", "),
          filter: `blur(${Math.min(bg.backgroundBlurPx * 0.3, 4)}px)`,
        }}
      />
      {bg.shelvingVisible && (
        <div className="absolute right-[6%] top-[22%] h-[30%] w-[22%] opacity-60" style={{ filter: `blur(${bg.backgroundBlurPx * 0.25}px)` }}>
          {[0, 1, 2].map((i) => (
            <div key={i} className="mb-[18%] h-[3px] w-full" style={{ background: t.edge }} />
          ))}
        </div>
      )}
      {bg.plantAccents && (
        <div className="absolute bottom-[18%] left-[3%] h-[16%] w-[5%] rounded-t-full opacity-50" style={{ background: t.ok, filter: `blur(${bg.backgroundBlurPx * 0.25}px)` }} />
      )}
      {/* Fill light: darker shadow side as fill ratio drops; ambient occlusion in corners */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `linear-gradient(90deg, rgba(0,0,0,${(1 - bg.fillLightRatio) * (isDark ? 0.35 : 0.12)}) 0%, transparent 45%)`,
          boxShadow: `inset 0 0 ${40 + bg.ambientOcclusionStrength * 60}px rgba(0,0,0,${bg.ambientOcclusionStrength * 0.25})`,
        }}
      />

      {/* Top chrome: compact lockup and content-source badge */}
      <div className="absolute top-3 z-20 flex items-center gap-2 text-xs font-bold tracking-tight" style={lockupSide}>
        <span>Mostafa ElSheikh</span>
        <span style={{ color: t.accent }}>|</span>
        <span style={{ color: t.accent }}>Learn</span>
      </div>
      <div
        dir="rtl"
        className="absolute top-3 z-20 rounded-full px-3 py-1 text-xs font-semibold shadow-sm"
        title={dlg.showBadgeMetadataTooltip ? (isHuman ? p.badgeTextEn : s.badgeTextEn) : undefined}
        style={{
          ...badgeSide,
          fontFamily: `"${dlg.arabicFont}", sans-serif`,
          background: isHuman ? t.accent : t.raised,
          color: isHuman ? t["accent-ink"] : t.ink,
          border: `1.5px solid ${t.accent}`,
        }}
      >
        {isHuman ? p.badgeTextAr : s.badgeTextAr}
      </div>

      {/* Diagram card in the left safe zone */}
      <div
        className="absolute top-[28%] z-10 border p-3.5 shadow-sm"
        style={{
          left: `${bg.diagramZoneXPercent}%`,
          width: `${bg.diagramZoneWidthPercent}%`,
          background: t.surface,
          borderColor: t.line,
          borderRadius: `${dlg.diagramCardRadiusPx}px`,
          fontFamily: `"${dlg.monoFont}", monospace`,
        }}
      >
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="rounded px-1.5 py-0.5 font-bold" style={{ background: isDark ? t.raised : t.ink, color: isDark ? t.ink : t.surface }}>
            POST
          </span>
          <span className="font-semibold">/pay</span>
          <span style={{ color: t.accent }}>───▶</span>
          <span className="font-bold" style={{ color: t.ok }}>
            ✓ 1x Charge
          </span>
        </div>
        <div className="mt-2 text-[10px] opacity-80">Idempotency-Key: pay_9481</div>
      </div>

      {/* Presenter */}
      <div
        className="absolute bottom-0 z-10 flex -translate-x-1/2 flex-col items-center"
        style={{ left: `${centerX}%`, top: `${headTopPercent}%` }}
      >
        <div
          className="relative flex flex-col items-center"
          style={{
            width: headW,
            height: headH,
            borderRadius: `42% 42% ${jaw}% ${jaw}%`,
            background: isHuman
              ? `linear-gradient(180deg, #c99a7a 0%, #b38060 100%)`
              : `linear-gradient(180deg, #d7a885 0%, #c18d69 100%)`,
            boxShadow: `${4 + p.rimLightIntensity * 6}px 0 ${6 + p.rimLightIntensity * 10}px -4px ${rimColor}`,
            filter: isHuman ? `saturate(${0.8 + p.skinSubsurfaceScattering * 0.4})` : `saturate(${1 + s.stylizationLevel * 0.2})`,
          }}
        >
          <div className="absolute -top-1 left-1 right-1 rounded-t-full" style={{ height: hairH, background: "#1f1b18" }} />
          <div className="flex" style={{ marginTop: hairH + 4 * zoom, gap: 14 * zoom }}>
            <span className="rounded-full" style={{ width: eye, height: eye, background: "#2a1c14" }} />
            <span className="rounded-full" style={{ width: eye, height: eye, background: "#2a1c14" }} />
          </div>
          <div
            className="absolute bottom-0 rounded-b-full opacity-80"
            style={{ height: beardH + 8 * zoom, width: "78%", background: "#26201c", borderRadius: `0 0 ${jaw}% ${jaw}%` }}
          />
        </div>
        <span className="mt-1 whitespace-nowrap rounded bg-black/60 px-1.5 py-0.5 font-mono text-[9px] text-white">
          {isHuman ? `Primary 3D · ${p.focalLengthMm}mm · ${p.renderTarget}` : `Cartoon 3D · x${s.eyeScaleMultiplier} · ${s.shaderModel}`}
        </span>
        <div
          className="relative mt-1 h-full rounded-t-[44px]"
          style={{ width: 176 * zoom, background: garment, borderTop: "1px solid rgba(255,255,255,0.12)" }}
        >
          {p.chestLogoEnabled && isHuman && (
            <span className="absolute left-[62%] top-[14%] h-2 w-2 rounded-full" style={{ background: t.accent }} />
          )}
        </div>
      </div>

      {/* Companion drone in the upper-right safe pocket */}
      <div
        className="drone-hover-motion absolute z-20 -translate-x-1/2 -translate-y-1/2"
        data-paused={staticMotion ? "true" : undefined}
        style={
          {
            left: `${d.anchorXPercent}%`,
            top: `${d.anchorYPercent}%`,
            width: `${d.scalePercentOfFrame}%`,
            "--drone-hover-amp": `${d.idleHoverAmplitudePx}px`,
            "--drone-hover-period": `${d.idleHoverPeriodSec}s`,
          } as React.CSSProperties
        }
      >
        <div
          className="relative flex aspect-square w-full items-center justify-center rounded-full p-1.5 shadow-lg"
          style={{
            background: isDark ? d.shellHexDark : d.shellHexLight,
            border: `2px solid ${d.equatorialRingAccent ? t.accent : t.edge}`,
            filter: d.shellFinish === "anodized-warm-stone" ? "contrast(1.05) saturate(0.9)" : undefined,
          }}
        >
          <div className="flex h-full w-full items-center justify-center rounded-full p-1 text-[#f2f3ee]" style={{ background: d.bezelHex }}>
            <RoleLensMark lens={d.activeLens} size={46} paused={staticMotion} />
          </div>
          {d.thrusterStyle === "slim-brushed-bronze-pods" && (
            <>
              <span className="absolute -left-1.5 top-1/2 h-1.5 w-2 -translate-y-1/2 rounded-full" style={{ background: t.accent }} />
              <span className="absolute -right-1.5 top-1/2 h-1.5 w-2 -translate-y-1/2 rounded-full" style={{ background: t.accent }} />
            </>
          )}
        </div>
      </div>

      {/* Captions above the bottom safe line */}
      <div
        dir={dlg.defaultDirection}
        className={`absolute z-20 max-w-[82%] rounded-md px-3 py-1.5 leading-snug ${
          dlg.captionPosition === "bottom-center" ? "left-1/2 -translate-x-1/2 text-center" : "left-[4%] text-start"
        }`}
        style={{
          bottom: `${Math.max(2, bg.captionSafeBottomPercent - 12)}%`,
          background: `rgba(14, 15, 12, ${dlg.captionBgOpacity})`,
          color: "#f2f3ee",
          fontFamily: `"${dlg.arabicFont}", "${dlg.latinFont}", sans-serif`,
          fontSize: `${Math.max(11, Math.round(dlg.captionFontSizePx * 0.62))}px`,
        }}
      >
        {captionLines.map((line, i) => (
          <div key={i}>{highlightTerms(line, BRAND_TOKENS.dark.accent, dlg.highlightTechTermsWithAccent)}</div>
        ))}
      </div>

      {/* Vignette */}
      <div
        className="pointer-events-none absolute inset-0 z-30"
        style={{ background: `radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,${bg.vignetteOpacity}) 100%)` }}
      />

      {showSafeZones && (
        <div className="pointer-events-none absolute inset-0 z-40 font-mono text-[9px]" aria-hidden="true">
          <div className="absolute inset-x-0 top-0 border-b border-dashed" style={{ height: `${bg.topChromeSafePercent}%`, borderColor: t.accent }}>
            <span className="absolute bottom-0.5 left-1" style={{ color: t.accent }}>top chrome {bg.topChromeSafePercent}%</span>
          </div>
          <div className="absolute inset-x-0 bottom-0 border-t border-dashed" style={{ height: `${bg.captionSafeBottomPercent}%`, borderColor: t.accent }}>
            <span className="absolute left-1 top-0.5" style={{ color: t.accent }}>captions {bg.captionSafeBottomPercent}%</span>
          </div>
          <div
            className="absolute bottom-0 border-x border-dashed"
            style={{ left: `${bg.diagramZoneXPercent}%`, width: `${bg.diagramZoneWidthPercent}%`, top: `${bg.topChromeSafePercent}%`, borderColor: t.ok }}
          />
        </div>
      )}

      {(!headClearanceOk || offPalette.length > 0) && (
        <div className="absolute bottom-1 right-1 z-50 space-y-0.5 text-[9px] font-semibold">
          {!headClearanceOk && <div className="rounded px-1.5 py-0.5" style={{ background: t.danger, color: t.surface }}>Drone too close to head</div>}
          {offPalette.length > 0 && <div className="rounded px-1.5 py-0.5" style={{ background: t.danger, color: t.surface }}>Off-palette blue/purple color</div>}
        </div>
      )}
    </div>
  );
}
