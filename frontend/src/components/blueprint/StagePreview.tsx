"use client";

import React from "react";
import { BlueprintPreset, ContentSourceType } from "@/types/blueprint";
import { RoleLensMark } from "@/components/brand/RoleLensMark";

interface Props {
  preset: BlueprintPreset;
  previewTheme: "light" | "dark";
  previewSource: ContentSourceType;
  reducedMotion: boolean;
  sampleCaption?: string;
}

export function StagePreview({
  preset,
  previewTheme,
  previewSource,
  reducedMotion,
  sampleCaption = "خلّينا نفترض إن عندنا خدمة بتعالج المدفوعات. لو نفس الطلب اتبعت مرتين، إزاي نضمن إن المبلغ ما يتخصمش مرتين؟",
}: Props) {
  const isDark = previewTheme === "dark";
  const isHuman = previewSource === "human-supervised";
  const bg = preset.background;
  const p = preset.primaryChar;
  const s = preset.secondaryChar;
  const d = preset.droneDesign;
  const dlg = preset.dialogueTheme;

  const ground = isDark ? "#0e0f0c" : "#f3f2eb";
  const surface = isDark ? "#171814" : "#fbfbf7";
  const raised = isDark ? "#21231d" : "#e7e6de";
  const ink = isDark ? "#f2f3ee" : "#161713";
  const line = isDark ? "#2c2e28" : "#ddd9cc";
  const accent = isDark ? "#e4b15a" : "#7a4e0d";
  const accentInk = isDark ? "#1a140c" : "#fffaf3";
  const ok = isDark ? "#b7e0c8" : "#145c45";

  return (
    <div
      className="relative aspect-video w-full overflow-hidden rounded-xl border border-edge shadow-brand select-none"
      style={{ background: ground, color: ink }}
    >
      {/* Subtle Architectural Studio Wall */}
      <div
        className="absolute inset-0 transition-all"
        style={{
          background: isDark
            ? `radial-gradient(circle at 72% 35%, rgba(228,177,90,${0.08 + p.rimLightIntensity * 0.14}), transparent 55%), linear-gradient(120deg, #171814 0%, #0e0f0c 100%)`
            : `radial-gradient(circle at 72% 35%, rgba(122,78,13,${0.05 + p.rimLightIntensity * 0.08}), transparent 55%), linear-gradient(120deg, #fbfbf7 0%, #f3f2eb 100%)`,
          filter: `blur(${Math.min(bg.backgroundBlurPx * 0.3, 4)}px)`,
        }}
      />

      {/* Top-Left Compact Lockup */}
      <div className="absolute left-4 top-3 z-20 flex items-center gap-2 text-xs font-bold tracking-tight">
        <span>Mostafa ElSheikh</span>
        <span style={{ color: accent }}>|</span>
        <span style={{ color: accent }}>Learn</span>
      </div>

      {/* Top-Right Persistent Content-Source Badge */}
      <div
        dir="rtl"
        className="absolute right-4 top-3 z-20 rounded-full px-3 py-1 text-xs font-semibold shadow-sm"
        style={{
          background: isHuman ? accent : raised,
          color: isHuman ? accentInk : ink,
          border: `1.5px solid ${accent}`,
        }}
      >
        {isHuman ? p.badgeTextAr : s.badgeTextAr}
      </div>

      {/* Left Diagram Safe Zone */}
      <div
        className="absolute top-[28%] z-10 border p-3.5 shadow-sm"
        style={{
          left: `${bg.diagramZoneXPercent}%`,
          width: `${bg.diagramZoneWidthPercent}%`,
          background: surface,
          borderColor: line,
          borderRadius: `${dlg.diagramCardRadiusPx}px`,
        }}
      >
        <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
          <span
            className="rounded px-1.5 py-0.5 font-bold"
            style={{ background: isDark ? raised : ink, color: isDark ? ink : "#fbfbf7" }}
          >
            POST
          </span>
          <span className="font-semibold">/pay</span>
          <span style={{ color: accent }}>───▶</span>
          <span className="font-bold" style={{ color: ok }}>
            ✓ 1x Charge
          </span>
        </div>
        <div className="mt-2 font-mono text-[10px] opacity-80">Idempotency-Key: pay_9481</div>
      </div>

      {/* Presenter Silhouette Representation (Primary vs Secondary Style) */}
      <div
        className="absolute bottom-0 z-10 flex -translate-x-1/2 flex-col items-center"
        style={{ left: `${p.subjectCenterXPercent}%`, height: "82%" }}
      >
        {/* Head */}
        <div
          className="relative flex flex-col items-center justify-center border shadow-md"
          style={{
            width: isHuman ? 76 : 80,
            height: isHuman ? 92 : 94,
            borderRadius: isHuman ? "42% 42% 46% 46%" : "46% 46% 48% 48%",
            background: isHuman
              ? "linear-gradient(180deg, #c99a7a 0%, #b38060 100%)"
              : "linear-gradient(180deg, #d7a885 0%, #c18d69 100%)",
            borderColor: accent,
            borderWidth: isHuman ? 1 : 2,
          }}
        >
          {/* Short dark hair cap */}
          <div
            className="absolute -top-1 left-1 right-1 h-7 rounded-t-full"
            style={{ background: "#1f1b18" }}
          />
          {/* Eyes (no glasses enforced) */}
          <div className="mt-3 flex gap-4">
            <span
              className="rounded-full bg-[#2a1c14]"
              style={{
                width: isHuman ? 7 : Math.round(7 * s.eyeScaleMultiplier),
                height: isHuman ? 7 : Math.round(7 * s.eyeScaleMultiplier),
              }}
            />
            <span
              className="rounded-full bg-[#2a1c14]"
              style={{
                width: isHuman ? 7 : Math.round(7 * s.eyeScaleMultiplier),
                height: isHuman ? 7 : Math.round(7 * s.eyeScaleMultiplier),
              }}
            />
          </div>
          {/* Trimmed beard band */}
          <div
            className="mt-4 h-5 w-14 rounded-b-full opacity-80"
            style={{ background: "#26201c" }}
          />
          <span className="absolute -bottom-5 whitespace-nowrap rounded bg-black/60 px-1.5 py-0.5 font-mono text-[9px] text-white">
            {isHuman ? `Primary 3D (${p.focalLengthMm}mm)` : `Cartoon 3D (x${s.eyeScaleMultiplier})`}
          </span>
        </div>

        {/* Crewneck Torso */}
        <div
          className="mt-4 h-full w-44 rounded-t-[44px] border-t"
          style={{
            background: isHuman ? p.garmentColorHex : s.garmentColorHex,
            borderColor: "rgba(255,255,255,0.12)",
          }}
        />
      </div>

      {/* Companion Drone in Upper-Right Safe Pocket */}
      <div
        className="drone-hover-motion absolute z-20 -translate-x-1/2 -translate-y-1/2"
        data-paused={reducedMotion ? "true" : undefined}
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
          className="relative flex aspect-square w-full items-center justify-center rounded-full border-2 p-1.5 shadow-lg"
          style={{
            background: isDark ? d.shellHexDark : d.shellHexLight,
            borderColor: accent,
          }}
        >
          <div
            className="flex h-full w-full items-center justify-center rounded-full p-1 text-[#f2f3ee]"
            style={{ background: d.bezelHex }}
          >
            <RoleLensMark lens={d.activeLens} size={46} paused={reducedMotion} />
          </div>
        </div>
      </div>

      {/* Bottom Safe-Zone Caption Bar */}
      <div
        dir={dlg.defaultDirection}
        className="absolute bottom-2.5 left-1/2 z-20 max-w-[82%] -translate-x-1/2 rounded-md px-3 py-1.5 text-center leading-snug"
        style={{
          background: `rgba(14, 15, 12, ${dlg.captionBgOpacity})`,
          color: "#f2f3ee",
          fontSize: `${Math.max(11, Math.round(dlg.captionFontSizePx * 0.62))}px`,
        }}
      >
        {sampleCaption}
      </div>
    </div>
  );
}
