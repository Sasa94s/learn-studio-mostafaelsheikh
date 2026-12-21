"use client";

import React, { useEffect, useRef, useState } from "react";
import type { BlueprintPreset, ContentSourceType, StageAnimationStyle, StageLayerId } from "@/types/blueprint";
import type { AvatarProfile } from "@/types/avatar";
import { BRAND_TOKENS, droneFileName, wrapCaption } from "@/lib/bundle/compile";
import { isBluePurple } from "@/lib/blueprint/contrast";
import { KIT_AVATARS } from "@/lib/avatars/library";
import {
  LAYER_LABELS,
  dragPatch,
  groupDragPatch,
  layerAnimation,
  presenterWidthPercent,
  resolveStageLayout,
  type DragMode,
  type StagePatch,
} from "@/lib/stage/layout";
import { AvatarPortraitView, GlassesOverlay } from "@/components/avatars/AvatarPortraitView";
import type { DroneStyle, StageTheme } from "@/types/theme";
import { THEMES, droneImageFor, stageDroneStyle } from "@/lib/themes/themes";
import { textDirection, textLayerCss } from "@/lib/typography/style";

interface Props {
  preset: BlueprintPreset;
  previewTheme: "light" | "dark";
  previewSource: ContentSourceType;
  reducedMotion: boolean;
  showSafeZones?: boolean;
  sampleCaption?: string;
  /** Avatars on stage; default to the kit originals. */
  primaryAvatar?: AvatarProfile;
  secondaryAvatar?: AvatarProfile;
  /** Lets the boxes be selected, dragged and resized. */
  interactive?: boolean;
  selectedLayer?: StageLayerId | null;
  /** Layer the inspector is pointing at; drawn with the hover outline. */
  highlightedLayer?: StageLayerId | null;
  onSelectLayer?: (layer: StageLayerId | null) => void;
  /** Every selected layer when several are selected; dragging one moves them all. */
  selectedLayers?: StageLayerId[];
  /** Shift or Cmd/Ctrl click: add the layer to the selection or take it out. */
  onToggleLayer?: (layer: StageLayerId) => void;
  onPatch?: (patch: StagePatch) => void;
  /** An animation style being tried on a layer before it is applied. */
  animationPreview?: { layer: StageLayerId; style: StageAnimationStyle } | null;
  /** Changing this replays one-shot animations (fade in, slide in). */
  replayKey?: number;
  /** The track's theme: drone style, badge style and palette. Defaults to the Studio theme. */
  theme?: StageTheme;
}

const ASPECT: Record<string, string> = { "16:9": "16 / 9", "9:16": "9 / 16", "1:1": "1 / 1" };
const ASPECT_RATIO: Record<string, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };
/** The kit's drone SVGs are 420 x 300. */
const DRONE_SVG_RATIO = 300 / 420;

/** Font size that scales with the stage (container query units), with a readable floor. */
function fs(px: number): string {
  return `max(${Math.round(px * 0.8)}px, ${(px / 5.6).toFixed(2)}cqw)`;
}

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

const droneSvgCache = new Map<string, Promise<string>>();

/**
 * The production kit's drone SVG for the lens (brand-kit/derived/drone), themed for the
 * preview without changing the file: the SVG picks its dark colors with a media query, so
 * the preview switches that query on or off. Shown through <img> so its styles stay inside it.
 */
function useKitDrone(lens: BlueprintPreset["droneDesign"]["activeLens"], theme: "light" | "dark", shellHex: string, still: boolean) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const url = `/brand-kit/derived/drone/${droneFileName(lens)}`;
    if (!droneSvgCache.has(url)) {
      droneSvgCache.set(
        url,
        fetch(url).then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.text();
        })
      );
    }
    droneSvgCache
      .get(url)!
      .then((svg) => {
        if (!alive) return;
        let themed = svg.replace("@media (prefers-color-scheme: dark)", theme === "dark" ? "@media all" : "@media not all");
        // The preset's hover drives the motion; the SVG's own float is turned off.
        const extra = `.drone-float{animation:none!important}svg{--shell:${shellHex}!important}${still ? "*{animation:none!important}" : ""}`;
        themed = themed.replace("</style>", `${extra}</style>`);
        setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(themed)}`);
      })
      .catch(() => {
        droneSvgCache.delete(url);
        if (alive) setSrc(null);
      });
    return () => {
      alive = false;
    };
  }, [lens, theme, shellHex, still]);
  return src;
}

export function StagePreview({
  preset,
  previewTheme,
  previewSource,
  reducedMotion,
  showSafeZones = false,
  sampleCaption = "خلّينا نفترض إن عندنا خدمة بتعالج الـ payments. لو نفس الـ request اتبعت مرتين، إزاي نضمن إن المبلغ ما يتخصمش مرتين؟",
  primaryAvatar = KIT_AVATARS[0],
  secondaryAvatar = KIT_AVATARS[1],
  interactive = false,
  selectedLayer = null,
  highlightedLayer = null,
  onSelectLayer,
  selectedLayers,
  onToggleLayer,
  onPatch,
  animationPreview = null,
  replayKey = 0,
  theme = THEMES[0],
}: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    layer: StageLayerId;
    mode: DragMode;
    x: number;
    y: number;
    start: BlueprintPreset;
    moved: boolean;
    /** Layers that move together (a multiple selection). */
    group: StageLayerId[];
  } | null>(null);
  const selection = selectedLayers ?? (selectedLayer ? [selectedLayer] : []);
  const [dragging, setDragging] = useState<StageLayerId | null>(null);

  const isDark = previewTheme === "dark";
  const isHuman = previewSource === "human-supervised";
  const t = BRAND_TOKENS[previewTheme];
  const bg = preset.background;
  const p = preset.primaryChar;
  const s = preset.secondaryChar;
  const d = preset.droneDesign;
  const dlg = preset.dialogueTheme;
  const layout = resolveStageLayout(preset);
  const avatar = isHuman ? primaryAvatar : secondaryAvatar;

  const kelvin = isDark ? bg.keyLightKelvinDarkTheme : bg.keyLightKelvinLightTheme;
  const rimColor = p.rimLightColorToken === "--accent" ? t.accent : t.edge;
  const frameRatio = ASPECT_RATIO[p.aspectRatio] ?? 16 / 9;

  // Camera: secondary follows primary framing when synced.
  const centerX = isHuman || s.syncCameraWithPrimary ? p.subjectCenterXPercent : 60;
  const presenterW = presenterWidthPercent(preset);
  const headTopPercent = Math.max(bg.topChromeSafePercent + 2, p.eyeLineYPercent - 9 * (presenterW / 30));
  const garment = isHuman ? p.garmentColorHex : s.syncWardrobeWithPrimary ? p.garmentColorHex : s.garmentColorHex;
  const avatarFilter = isHuman
    ? `saturate(${0.8 + p.skinSubsurfaceScattering * 0.4})`
    : `saturate(${1 + s.stylizationLevel * 0.35}) contrast(${1 + s.stylizationLevel * 0.12})`;

  // Neon is allowed when the preset no longer forbids it (a theme or avatar palette setting).
  const offPalette = bg.forbidBluePurpleNeon
    ? [p.garmentColorHex, s.garmentColorHex, d.shellHexLight, d.shellHexDark, d.bezelHex].filter(isBluePurple)
    : [];
  const neon = !bg.forbidBluePurpleNeon && theme.palette === "neon";

  // Glasses: the look setting for the presenter on stage, against what the image shows.
  const wantsNoGlasses = isHuman ? p.noGlassesEnforced : s.noGlassesEnforced;
  const imageHasGlasses = !avatar.portrait && Boolean(avatar.imageUrl) && !avatar.noGlassesEnforced;
  const drawGlasses = !wantsNoGlasses && !imageHasGlasses && Boolean(avatar.glassesAnchor) && !avatar.portrait;
  const glassesMismatch = wantsNoGlasses && imageHasGlasses;

  // Kit cut-outs are drawn whole, from the head down, sized like the approved lesson frames.
  const cutout = !avatar.portrait && Boolean(avatar.imageUrl);
  const cutoutHeight = presenterW * 2.9;
  const cutoutTop = headTopPercent - 11 * (presenterW / 30);
  const droneStyle: DroneStyle = stageDroneStyle(preset, theme);
  const droneRender = droneImageFor(droneStyle, d.activeLens);

  // Drone box height in percent of the stage height.
  const droneHalfHeight = (d.scalePercentOfFrame * (droneRender ? 1 / droneStyle.aspect : DRONE_SVG_RATIO) * frameRatio) / 2;
  const clearance = (cutout ? cutoutTop : headTopPercent) - (d.anchorYPercent + droneHalfHeight);
  const headClearanceOk = clearance >= d.minHeadClearancePercent || Math.abs(d.anchorXPercent - centerX) > 18;
  const droneSrc = useKitDrone(d.activeLens, previewTheme, isDark ? d.shellHexDark : d.shellHexLight, reducedMotion);

  const captionLines = wrapCaption(sampleCaption, dlg.maxCharsPerCaptionLine);
  const badgeSide = dlg.badgePlacement === "top-right" ? { right: "1rem" } : { left: "1rem" };
  const lockupSide = dlg.badgePlacement === "top-right" ? { left: "1rem" } : { right: "1rem" };
  const z = (layer: StageLayerId) => 10 + layout.layerOrder.indexOf(layer);
  const hidden = (layer: StageLayerId) => layout.hiddenLayers.includes(layer);
  const animFor = (layer: StageLayerId): StageAnimationStyle =>
    animationPreview?.layer === layer ? animationPreview.style : layerAnimation(layout, layer);
  /** CSS class for a layer's animation style; the drone's idle is its hover wrapper. */
  const animClass = (layer: StageLayerId): string => {
    const style = animFor(layer);
    if (style === "none") return "";
    if (style === "idle") return layer === "presenter" ? "stage-anim-breathe" : "";
    return `stage-anim-${style}`;
  };
  const animKey = (layer: StageLayerId) => `${animFor(layer)}-${replayKey}`;

  const pointerPercent = (e: React.PointerEvent) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - drag.current!.x) / rect.width) * 100, y: ((e.clientY - drag.current!.y) / rect.height) * 100 };
  };

  const startDrag = (layer: StageLayerId, mode: DragMode) => (e: React.PointerEvent) => {
    if (!interactive) return;
    // Right-click selects the layer for its context menu; the middle button pans the canvas.
    if (e.button !== 0) {
      if (e.button === 2 && !selection.includes(layer)) onSelectLayer?.(layer);
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    if (mode === "move" && (e.shiftKey || e.metaKey || e.ctrlKey) && onToggleLayer) {
      onToggleLayer(layer);
      return;
    }
    // Dragging a layer of a multiple selection moves the whole selection.
    const group = mode === "move" && selection.length > 1 && selection.includes(layer) ? selection : [layer];
    if (group.length === 1) onSelectLayer?.(layer);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { layer, mode, x: e.clientX, y: e.clientY, start: preset, moved: false, group };
    setDragging(layer);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current || !onPatch) return;
    const { x, y } = pointerPercent(e);
    if (!drag.current.moved && Math.abs(x) + Math.abs(y) < 0.4) return;
    drag.current.moved = true;
    const { group, layer, mode, start } = drag.current;
    onPatch(group.length > 1 ? groupDragPatch(group, start, x, y) : dragPatch(layer, mode, start, x, y));
  };

  const endDrag = () => {
    drag.current = null;
    setDragging(null);
  };

  /** Arrow keys nudge the selected layer by 1% (Shift: 5%); Alt+arrows resize. */
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!interactive || !selection.length || !onPatch) return;
    const step = e.shiftKey ? 5 : 1;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (e.key === "Escape") {
      onSelectLayer?.(null);
      return;
    }
    const dxy = delta[e.key];
    if (!dxy) return;
    e.preventDefault();
    if (selection.length > 1) onPatch(groupDragPatch(selection, preset, dxy[0], dxy[1]));
    else onPatch(dragPatch(selection[0], e.altKey ? "resize" : "move", preset, dxy[0], dxy[1]));
  };

  /** Hover and selected outlines plus the resize handle, shared by every layer. */
  const layerProps = (layer: StageLayerId) => {
    const selected = selection.includes(layer);
    const outline = selected
      ? `2px solid ${t.accent}`
      : highlightedLayer === layer
        ? `2px dashed ${t.accent}`
        : undefined;
    return {
      "data-layer": layer,
      "data-selected": selected ? "true" : undefined,
      title: interactive ? `${LAYER_LABELS[layer]}: drag to move, corner to resize` : undefined,
      onPointerDown: startDrag(layer, "move"),
      className: interactive
        ? `stage-layer ${dragging === layer ? "cursor-grabbing" : "cursor-grab"}`
        : undefined,
      style: { outline, outlineOffset: 2 } as React.CSSProperties,
    };
  };

  const resizeHandle = (layer: StageLayerId) =>
    interactive && selection.length === 1 && selection[0] === layer ? (
      <span
        role="presentation"
        onPointerDown={startDrag(layer, "resize")}
        className="absolute -bottom-1.5 -right-1.5 z-50 h-3 w-3 cursor-nwse-resize rounded-sm border-2"
        style={{ background: t.surface, borderColor: t.accent }}
      />
    ) : null;

  return (
    <div
      ref={stageRef}
      className="relative mx-auto w-full overflow-hidden rounded-xl border border-edge shadow-brand select-none outline-none"
      style={{
        aspectRatio: ASPECT[p.aspectRatio] ?? "16 / 9",
        maxWidth: p.aspectRatio === "9:16" ? "48%" : p.aspectRatio === "1:1" ? "75%" : "100%",
        background: t.ground,
        color: t.ink,
        fontFamily: `"${dlg.latinFont}", "${dlg.arabicFont}", system-ui, sans-serif`,
        containerType: "inline-size",
        touchAction: interactive ? "none" : undefined,
      }}
      role={interactive ? "application" : "img"}
      aria-roledescription="stage preview"
      aria-label={`Stage preview, ${previewTheme} theme, ${isHuman ? "primary presenter" : "AI avatar"}${
        selection.length > 1
          ? `, ${selection.length} layers selected`
          : selection.length
            ? `, ${LAYER_LABELS[selection[0]]} selected`
            : ""
      }`}
      data-paused={reducedMotion ? "true" : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={onKeyDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerDown={(e) => e.button === 0 && !e.shiftKey && interactive && onSelectLayer?.(null)}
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

      {/* Top chrome: compact lockup and content-source badge. Always on top, never draggable. */}
      <div
        className="pointer-events-none absolute top-3 z-40 flex items-center gap-2 font-bold tracking-tight"
        style={{ ...lockupSide, ...textLayerCss(preset, "lockup", { fontFamilies: [dlg.latinFont, dlg.arabicFont], baseSize: fs(12) }) }}
      >
        <span>Mostafa ElSheikh</span>
        <span style={{ color: t.accent }}>|</span>
        <span style={{ color: t.accent }}>Learn</span>
      </div>
      <div
        dir="rtl"
        className="absolute top-3 z-40 rounded-full px-3 py-1 font-semibold shadow-sm"
        title={dlg.showBadgeMetadataTooltip ? (isHuman ? p.badgeTextEn : s.badgeTextEn) : undefined}
        style={{
          ...badgeSide,
          ...textLayerCss(preset, "badge", { fontFamilies: [dlg.arabicFont], baseSize: fs(12) }),
          background: isHuman ? t.accent : t.raised,
          color: isHuman ? t["accent-ink"] : t.ink,
          border: `1.5px solid ${t.accent}`,
          boxShadow:
            theme.badgeStyle === "glow-pill"
              ? `0 0 10px ${neon ? "rgba(120,150,255,0.7)" : t.accent}`
              : undefined,
        }}
      >
        {isHuman ? p.badgeTextAr : s.badgeTextAr}
      </div>

      {/* Diagram card */}
      {!hidden("diagram") && (
        <div
          {...layerProps("diagram")}
          className={`absolute border p-[2.4%] shadow-sm ${layerProps("diagram").className ?? ""}`}
          style={{
            ...layerProps("diagram").style,
            zIndex: z("diagram"),
            top: `${layout.diagramTopPercent}%`,
            left: `${bg.diagramZoneXPercent}%`,
            width: `${bg.diagramZoneWidthPercent}%`,
            background: t.surface,
            borderColor: t.line,
            borderRadius: `${dlg.diagramCardRadiusPx}px`,
            ...textLayerCss(preset, "diagram", { fontFamilies: [dlg.monoFont], baseSize: fs(11) }),
          }}
          dir={textDirection(preset, "diagram")}
        >
          <div key={animKey("diagram")} className={animClass("diagram")}>
          <div className="flex items-center justify-between gap-2" style={{ fontSize: "1em" }}>
            <span className="rounded px-1.5 py-0.5 font-bold" style={{ background: isDark ? t.raised : t.ink, color: isDark ? t.ink : t.surface }}>
              POST
            </span>
            <span className="font-semibold">/pay</span>
            <span style={{ color: t.accent }}>───▶</span>
            <span className="font-bold" style={{ color: t.ok }}>
              ✓ 1x Charge
            </span>
          </div>
          <div className="mt-2 opacity-80" style={{ fontSize: "0.91em" }}>
            Idempotency-Key: pay_9481
          </div>
          </div>
          {resizeHandle("diagram")}
        </div>
      )}

      {/* Presenter: the selected avatar's portrait, cropped by its framing, over its wardrobe */}
      {!hidden("presenter") && (
        <div
          {...layerProps("presenter")}
          className={`absolute flex -translate-x-1/2 flex-col items-center ${cutout ? "" : "bottom-0"} ${layerProps("presenter").className ?? ""}`}
          style={{
            ...layerProps("presenter").style,
            zIndex: z("presenter"),
            left: `${centerX}%`,
            ...(cutout
              ? { top: `${cutoutTop}%`, height: `${cutoutHeight}%`, width: `${(cutoutHeight / frameRatio) * 1.0}%` }
              : { top: `${headTopPercent}%`, width: `${presenterW}%` }),
          }}
        >
          <div key={animKey("presenter")} className={`relative h-full w-full ${animClass("presenter")}`}>
          <AvatarPortraitView
            avatar={avatar}
            filter={cutout ? undefined : avatarFilter}
            className="h-full w-full"
            style={
              cutout
                ? { filter: `drop-shadow(${2 + p.rimLightIntensity * 4}px 0 ${4 + p.rimLightIntensity * 6}px ${rimColor})` }
                : {
                    borderRadius: isHuman ? "42% 42% 8% 8% / 30% 30% 4% 4%" : "46% 46% 10% 10% / 34% 34% 5% 5%",
                    boxShadow: `${4 + p.rimLightIntensity * 6}px 0 ${6 + p.rimLightIntensity * 10}px -4px ${rimColor}`,
                    borderBottom: `${Math.max(4, presenterW * 0.6)}px solid ${garment}`,
                  }
            }
          />
          {drawGlasses && avatar.glassesAnchor && <GlassesOverlay anchor={avatar.glassesAnchor} />}
          </div>
          <span
            className="absolute bottom-1 whitespace-nowrap rounded bg-black/60 px-1.5 py-0.5 font-mono text-white"
            style={{ fontSize: fs(9) }}
          >
            {avatar.name} · {isHuman ? `${p.focalLengthMm}mm · ${p.renderTarget}` : `x${s.eyeScaleMultiplier} · ${s.shaderModel}`}
          </span>
          {p.chestLogoEnabled && isHuman && !cutout && (
            <span className="absolute bottom-[3%] left-[62%] h-2 w-2 rounded-full" style={{ background: t.accent }} />
          )}
          {resizeHandle("presenter")}
        </div>
      )}

      {/* Companion drone: the production kit's SVG for the active lens */}
      {!hidden("drone") && (
        <div
          {...layerProps("drone")}
          className={`absolute -translate-x-1/2 -translate-y-1/2 ${layerProps("drone").className ?? ""}`}
          style={{
            ...layerProps("drone").style,
            zIndex: z("drone"),
            left: `${d.anchorXPercent}%`,
            top: `${d.anchorYPercent}%`,
            width: `${d.scalePercentOfFrame}%`,
          }}
        >
          <div
            key={animKey("drone")}
            className={animFor("drone") === "idle" ? "drone-hover-motion" : animClass("drone")}
            data-paused={reducedMotion ? "true" : undefined}
            style={
              {
                "--drone-hover-amp": `${d.idleHoverAmplitudePx}px`,
                "--drone-hover-period": `${d.idleHoverPeriodSec}s`,
              } as React.CSSProperties
            }
          >
            {droneRender ? (
              // eslint-disable-next-line @next/next/no-img-element -- brand-kit drone render
              <img
                src={droneRender}
                alt={`Companion drone (${droneStyle.name}), ${d.activeLens} lens`}
                draggable={false}
                className="pointer-events-none block w-full"
                style={{ filter: neon ? "drop-shadow(0 0 6px rgba(120,150,255,0.55))" : "drop-shadow(0 6px 8px rgba(0,0,0,0.18))" }}
              />
            ) : droneSrc ? (
              // eslint-disable-next-line @next/next/no-img-element -- themed copy of a brand-kit SVG
              <img src={droneSrc} alt={`Companion drone, ${d.activeLens} lens`} draggable={false} className="pointer-events-none block w-full" />
            ) : (
              <div className="aspect-[420/300] w-full rounded-full" style={{ background: isDark ? d.shellHexDark : d.shellHexLight, border: `2px solid ${t.edge}` }} />
            )}
          </div>
          {resizeHandle("drone")}
        </div>
      )}

      {/* Captions */}
      {!hidden("captions") && (
        <div
          {...layerProps("captions")}
          dir={textDirection(preset, "captions") ?? dlg.defaultDirection}
          className={`absolute rounded-md px-3 py-1.5 leading-snug ${
            dlg.captionPosition === "bottom-center" ? "left-1/2 -translate-x-1/2 text-center" : "left-[4%] text-start"
          } ${layerProps("captions").className ?? ""}`}
          style={{
            ...layerProps("captions").style,
            zIndex: z("captions"),
            bottom: `${layout.captionBottomPercent}%`,
            maxWidth: `${layout.captionWidthPercent}%`,
            background: `rgba(14, 15, 12, ${dlg.captionBgOpacity})`,
            color: "#f2f3ee",
            ...textLayerCss(preset, "captions", {
              fontFamilies: [dlg.arabicFont, dlg.latinFont],
              baseSize: `max(11px, ${(dlg.captionFontSizePx * 0.11).toFixed(2)}cqw)`,
            }),
          }}
        >
          <div key={animKey("captions")} className={animClass("captions")}>
            {captionLines.map((line, i) => (
              <div key={i}>{highlightTerms(line, BRAND_TOKENS.dark.accent, dlg.highlightTechTermsWithAccent)}</div>
            ))}
          </div>
          {resizeHandle("captions")}
        </div>
      )}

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

      {(!headClearanceOk || offPalette.length > 0 || (!avatar.portrait && !avatar.imageUrl) || glassesMismatch) && (
        <div className="pointer-events-none absolute bottom-1 right-1 z-50 space-y-0.5 text-right text-[9px] font-semibold">
          {glassesMismatch && (
            <div className="rounded px-1.5 py-0.5" style={{ background: t.raised, color: t.ink, border: `1px solid ${t.edge}` }}>
              This image wears glasses; the look says none
            </div>
          )}
          {!avatar.portrait && !avatar.imageUrl && (
            <div className="rounded px-1.5 py-0.5" style={{ background: t.raised, color: t.ink, border: `1px solid ${t.edge}` }}>
              Portrait missing: {avatar.portraitReferenceFile}
            </div>
          )}
          {!headClearanceOk && <div className="rounded px-1.5 py-0.5" style={{ background: t.danger, color: t.surface }}>Drone too close to head</div>}
          {offPalette.length > 0 && <div className="rounded px-1.5 py-0.5" style={{ background: t.danger, color: t.surface }}>Off-palette blue/purple color</div>}
        </div>
      )}
    </div>
  );
}
