"use client";

import React, { useEffect, useRef, useState } from "react";
import type { BlueprintPreset, ContentSourceType, StageAnimationStyle, StageLayerId, StageTone } from "@/types/blueprint";
import type { AvatarProfile } from "@/types/avatar";
import { BRAND_TOKENS, droneFileName, wrapCaption } from "@/lib/bundle/compile";
import { isBluePurple } from "@/lib/blueprint/contrast";
import { KIT_AVATARS } from "@/lib/avatars/library";
import { poseTransform } from "@/lib/avatars/performance";
import type { PresenterPerformance } from "@/components/avatars/usePresenterPerformance";
import {
  assetLayerId,
  captionPlacement,
  dragPatch,
  findAsset,
  groupDragPatch,
  layerAnimation,
  layerLabel,
  presenterWidthPercent,
  resolveStageLayout,
  type DragMode,
  type StagePatch,
} from "@/lib/stage/layout";
import { AvatarPortraitView, GlassesOverlay } from "@/components/avatars/AvatarPortraitView";
import type { DroneStyle, StageTheme } from "@/types/theme";
import { THEMES, droneImageFor, stageDroneStyle } from "@/lib/themes/themes";
import { BOX_EM_PER_WIDTH } from "@/lib/export/frame";
import { textDirection, textLayerCss } from "@/lib/typography/style";
import { presentPoint, stageTemplate, zoneChecks, type CustomTemplate } from "@/lib/stage/templates";
import { measureDistances, moveBox, snapMove, snapThreshold, unionBox, type Guide, type Measure } from "@/lib/stage/snap";
import type { Box } from "@/lib/stage/layout";
import { assetUrl } from "@/lib/stage/assetStore";
import { STUDIO_BACKGROUNDS } from "@/lib/stage/componentTemplates";
import type { StageAsset } from "@/types/blueprint";
import type { MotionFrame } from "@/types/motion";
import { cameraTransform } from "@/lib/motion/camera";
import { layerFrameStyle } from "@/lib/motion/layer";
import { pathSvgD } from "@/lib/motion/motionPath";
import { layerAnchor } from "@/lib/motion/anchors";
import { layerEffects } from "@/lib/effects/effects";
import { backgroundLayers, cleanBackground } from "@/lib/effects/backgrounds";
import { removeBackgroundFromImage } from "@/lib/effects/removeBackground";
import type { BackgroundRemovalEffect, EffectStack } from "@/types/effects";
import { EffectLayer } from "@/components/effects/EffectLayer";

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
  /** Lesson playback: the moment's animation per layer, and the clock for imported videos. */
  /** The owner's saved templates, for their zones. */
  templates?: CustomTemplate[];
  /** Smart guides: dragging snaps to the stage, other layers and zones. On by default. */
  snapping?: boolean;
  playback?: { styles: Partial<Record<StageLayerId, StageAnimationStyle>>; timeSec: number; playing: boolean } | null;
  /**
   * Drawn over the stage layers and under the safe zones, filling the stage: time-based layers
   * such as annotations, which read the timeline themselves.
   */
  overlay?: React.ReactNode;
  /** Keyframes, paths, behaviors and camera at the playhead (lib/motion). Missing means none. */
  motionFrame?: MotionFrame | null;
  /** The timeline's animation script on the presenter: a rigged model, or a pose (and a face) for the picture. */
  presenterPerformance?: PresenterPerformance | null;
  /** The selected layer's motion path, drawn as a guide. */
  motionPath?: { layer: StageLayerId; points: { x: number; y: number }[] } | null;
  /** Effects of the timeline clips at the playhead, drawn after each layer's preset effects. */
  clipEffects?: Partial<Record<StageLayerId, EffectStack>>;
  /** Tells the studio when background removal fails, so it can say why. */
  onEffectError?: (message: string | null) => void;
}

/** An imported image, SVG or video, from this device's asset library. */
function AssetMedia({ asset, still, playback, cover = false }: { asset: StageAsset; still: boolean; playback?: Props["playback"]; cover?: boolean }) {
  const [src, setSrc] = useState<string | null | undefined>(undefined);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let alive = true;
    assetUrl(asset.id).then((u) => alive && setSrc(u ?? null));
    return () => {
      alive = false;
    };
  }, [asset.id]);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (playback) {
      if (Number.isFinite(v.duration) && v.duration > 0) {
        const want = playback.timeSec % v.duration;
        if (Math.abs(v.currentTime - want) > 0.35) v.currentTime = want;
      }
      if (playback.playing) void v.play().catch(() => {});
      else v.pause();
    } else if (still) v.pause();
    else void v.play().catch(() => {});
  }, [still, playback, src]);
  if (src === undefined) return <div className="h-full w-full animate-pulse rounded bg-black/10" />;
  if (src === null)
    return (
      <div className="flex h-full w-full items-center justify-center rounded border-2 border-dashed border-current p-1 text-center opacity-60" style={{ fontSize: fs(9) }}>
        {asset.name}: not on this device
      </div>
    );
  return asset.kind === "video" ? (
    <video ref={video} src={src} muted loop playsInline autoPlay={!still} className={`pointer-events-none block h-full w-full ${cover ? "object-cover" : "object-contain"}`} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element -- a local file from the asset library
    <img src={src} alt={asset.name} draggable={false} className={`pointer-events-none block h-full w-full ${cover ? "object-cover" : "object-contain"}`} />
  );
}

const ASPECT: Record<string, string> = { "16:9": "16 / 9", "9:16": "9 / 16", "1:1": "1 / 1" };
const ASPECT_RATIO: Record<string, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };
/** The kit's drone SVGs are 420 x 300. */
const DRONE_SVG_RATIO = 300 / 420;

/** Font size that scales with the stage (container query units), with a readable floor. */
function fs(px: number): string {
  return `max(${Math.round(px * 0.8)}px, ${(px / 5.6).toFixed(2)}cqw)`;
}

/** The lesson frames' text box in a fixed tone. Sized in em, so it grows with the box's width. */
function FrameBox({ tone, radiusPx, monoFont, animKey, animClass }: { tone: StageTone; radiusPx: number; monoFont: string; animKey: string; animClass: string }) {
  const t = BRAND_TOKENS[tone];
  const dark = tone === "dark";
  return (
    <div
      data-box={tone}
      dir="ltr"
      style={{ background: t.surface, color: t.ink, border: `1.5px solid ${t.line}`, borderRadius: `${radiusPx}px`, padding: "1.7em 1.2em", boxShadow: "0 0.3em 0.8em rgba(0,0,0,0.18)", lineHeight: 1.2 }}
    >
      <div key={animKey} className={`flex items-center justify-between ${animClass}`} style={{ gap: "0.6em" }}>
        <div className="min-w-0 flex-1">
          <div className="flex items-center font-bold" style={{ gap: "0.5em" }}>
            <span style={{ background: dark ? t.raised : t.ink, color: dark ? t.ink : t.surface, border: `1px solid ${dark ? t.edge : t.ink}`, borderRadius: "0.3em", padding: "0.25em 0.5em" }}>POST</span>
            <span>/pay</span>
            <svg viewBox="0 0 80 16" className="min-w-0 flex-1" style={{ height: "0.8em" }} preserveAspectRatio="xMaxYMid slice" fill="none" stroke={t.accent} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M-200 8H78M70 1l8 7-8 7" />
            </svg>
          </div>
          <div style={{ fontFamily: `"${monoFont}", monospace`, fontSize: "0.6em", marginTop: "1.1em", whiteSpace: "nowrap" }}>Idempotency-Key: pay_9481</div>
        </div>
        <div className="flex shrink-0 flex-col items-center font-bold" style={{ color: t.ok, gap: "0.45em" }}>
          <svg viewBox="0 0 24 24" style={{ width: "1.9em", height: "1.9em" }} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx={12} cy={12} r={11} />
            <path d="M7 12.4l3.4 3.4L17 9" />
          </svg>
          <span style={{ fontSize: "0.85em", whiteSpace: "nowrap" }}>1x Charge</span>
        </div>
      </div>
    </div>
  );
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

/**
 * The presenter image with its background removed, or null while it is being made (or when
 * there is no removal). Errors go to `onError` and the original image stays on stage.
 */
function useRemovedBackground(src: string | undefined, effect: BackgroundRemovalEffect | null, onError?: (m: string | null) => void) {
  const [out, setOut] = useState<string | null>(null);
  const key = effect && effect.enabled ? JSON.stringify(effect) : "";
  useEffect(() => {
    let alive = true;
    if (!src || !key) {
      setOut(null);
      return;
    }
    const e = JSON.parse(key) as BackgroundRemovalEffect;
    removeBackgroundFromImage(src, e).then(
      (url) => {
        if (!alive) return;
        setOut(url);
        onError?.(null);
      },
      (err: unknown) => {
        if (!alive) return;
        setOut(null);
        onError?.(err instanceof Error ? err.message : String(err));
      }
    );
    return () => {
      alive = false;
    };
    // onError is a callback prop; re-running on its identity would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, key]);
  return out;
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
  playback = null,
  templates = [],
  overlay,
  motionFrame = null,
  presenterPerformance = null,
  motionPath = null,
  clipEffects,
  onEffectError,
  snapping = true,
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
    /** For smart guides: the moving box and the others, in stage percent. */
    box: Box | null;
    others: Box[];
    stagePx: number;
  } | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [measures, setMeasures] = useState<Measure[]>([]);
  const [altHeld, setAltHeld] = useState(false);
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
  // Component templates: a part with its own tone does not follow the preview theme.
  const parts = layout.components ?? {};
  const chromeTokens = BRAND_TOKENS[parts.chrome ?? previewTheme];
  const chromeInset = parts.chrome ? "5%" : "1rem";
  const chromeTop = parts.chrome ? "8.5%" : "0.75rem";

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
  // Effect colors may be blue or purple only where the preset allows neon.
  const allowNeon = !bg.forbidBluePurpleNeon;
  const fxScope = React.useId().replace(/[^A-Za-z0-9_-]/g, "");
  const fxFor = (layer: StageLayerId): EffectStack => [...layerEffects(preset, layer), ...(clipEffects?.[layer] ?? [])];
  const presenterRemoval =
    (fxFor("presenter").find((e) => e.kind === "background-removal" && e.enabled) as BackgroundRemovalEffect | undefined) ?? null;
  const removedSrc = useRemovedBackground(avatar.portrait?.dataUrl ?? avatar.imageUrl, presenterRemoval, onEffectError);
  const motionLayers = backgroundLayers(cleanBackground(preset.effects?.background), { accent: t.accent, allowNeon });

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
  const badgeSide = dlg.badgePlacement === "top-right" ? { right: chromeInset } : { left: chromeInset };
  const lockupSide = dlg.badgePlacement === "top-right" ? { left: chromeInset } : { right: chromeInset };
  const z = (layer: StageLayerId) => 10 + layout.layerOrder.indexOf(layer);
  const hidden = (layer: StageLayerId) => layout.hiddenLayers.includes(layer);
  const animFor = (layer: StageLayerId): StageAnimationStyle =>
    animationPreview?.layer === layer
      ? animationPreview.style
      : playback?.styles[layer] ?? (playback ? "none" : layerAnimation(layout, layer));
  /** CSS class for a layer's animation style; the drone's idle is its hover wrapper. */
  const animClass = (layer: StageLayerId): string => {
    const style = animFor(layer);
    if (style === "none" || style === "drone-presents") return "";
    if (style === "idle") return layer === "presenter" ? "stage-anim-breathe" : "";
    return `stage-anim-${style}`;
  };
  const animKey = (layer: StageLayerId) => `${animFor(layer)}-${replayKey}`;
  /** The layer's motion at the playhead, as translate, scale, rotate and opacity. */
  const motionStyle = (layer: StageLayerId) => layerFrameStyle(motionFrame?.layers[layer], frameRatio) as React.CSSProperties | undefined;
  const zoom = motionFrame?.camera.zoom ?? 1;
  const camTransform = motionFrame ? cameraTransform(motionFrame.camera) : undefined;
  /** Zoom and pan: the wall and the layers move with the camera; badge, lockup and captions stay put. */
  const cameraStyle: React.CSSProperties | undefined = camTransform
    ? { position: "absolute", inset: 0, transform: camTransform, transformOrigin: "0 0" }
    : undefined;

  // "Drone presents": the drone flies to the box's place, the box opens there, the drone flies back.
  const presented = layout.layerOrder.find((l) => !hidden(l) && !hidden("drone") && animFor(l) === "drone-presents") ?? null;
  const flyTo = presented ? presentPoint(preset, presented) : null;
  const fly = flyTo
    ? ({
        "--fly-x": `${(flyTo.x - d.anchorXPercent).toFixed(2)}cqw`,
        "--fly-y": `${((flyTo.y - d.anchorYPercent) / frameRatio).toFixed(2)}cqw`,
        "--fly-tilt": flyTo.x < d.anchorXPercent ? "-10deg" : "10deg",
      } as React.CSSProperties)
    : undefined;
  // The drone leans toward the box it belongs to.
  const linkTo = layout.droneLink && !hidden(layout.droneLink) ? presentPoint(preset, layout.droneLink) : null;
  const lean = linkTo ? (linkTo.x < d.anchorXPercent ? -6 : 6) : 0;
  const zones = showSafeZones ? zoneChecks(preset, templates) : [];
  const caption = captionPlacement(preset);

  /** Every visible layer's box on the stage, in percent; backgrounds are left out. */
  const layerBoxes = (): Partial<Record<StageLayerId, Box>> => {
    const stage = stageRef.current;
    const out: Partial<Record<StageLayerId, Box>> = {};
    if (!stage) return out;
    const r = stage.getBoundingClientRect();
    stage.querySelectorAll<HTMLElement>("[data-layer]").forEach((el) => {
      const id = el.dataset.layer as StageLayerId;
      if (findAsset(layout, id)?.role === "background") return;
      const b = el.getBoundingClientRect();
      out[id] = {
        left: ((b.left - r.left) / r.width) * 100,
        right: ((b.right - r.left) / r.width) * 100,
        top: ((b.top - r.top) / r.height) * 100,
        bottom: ((b.bottom - r.top) / r.height) * 100,
      };
    });
    return out;
  };
  const zoneBoxes = (): Box[] => stageTemplate(layout, templates).zones(preset).map((z) => z.box);

  // Alt/Option shows the selected layer's distances to the edges and its neighbours.
  useEffect(() => {
    if (!interactive) return;
    const on = (e: KeyboardEvent) => setAltHeld(e.altKey);
    const off = () => setAltHeld(false);
    window.addEventListener("keydown", on);
    window.addEventListener("keyup", on);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("keydown", on);
      window.removeEventListener("keyup", on);
      window.removeEventListener("blur", off);
    };
  }, [interactive]);
  const selectionKey = selection.join(",");
  useEffect(() => {
    if (!altHeld || drag.current || selection.length !== 1) {
      if (!drag.current) setMeasures([]);
      return;
    }
    const boxes = layerBoxes();
    const mine = boxes[selection[0]];
    if (!mine) return;
    const others = Object.entries(boxes)
      .filter(([id]) => id !== selection[0])
      .map(([, b]) => b as Box);
    setMeasures(measureDistances(mine, others, p.aspectRatio));
    // Measured from the page after each render while Alt is held.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [altHeld, selectionKey, preset]);

  const pointerPercent = (e: React.PointerEvent) => {
    const rect = stageRef.current!.getBoundingClientRect();
    // Under a camera zoom a drag covers less of the stage.
    return {
      x: ((e.clientX - drag.current!.x) / rect.width / zoom) * 100,
      y: ((e.clientY - drag.current!.y) / rect.height / zoom) * 100,
    };
  };

  const startDrag = (layer: StageLayerId, mode: DragMode) => (e: React.PointerEvent) => {
    if (!interactive) return;
    // Right-click selects the layer for its context menu; the middle button pans the canvas.
    if (e.button !== 0) {
      if (e.button === 2 && !selection.includes(layer)) onSelectLayer?.(layer);
      return;
    }
    // A background is picked from its right-click menu or the Layers panel; a press on it starts a selection window.
    if (findAsset(layout, layer)?.role === "background") return;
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
    const boxes = mode === "move" ? layerBoxes() : {};
    const box = unionBox(group.map((l) => boxes[l]).filter((b): b is Box => Boolean(b)));
    const others = Object.entries(boxes)
      .filter(([id]) => !group.includes(id as StageLayerId))
      .map(([, b]) => b as Box);
    const stagePx = stageRef.current?.getBoundingClientRect().width ?? 0;
    drag.current = { layer, mode, x: e.clientX, y: e.clientY, start: preset, moved: false, group, box, others, stagePx };
    setDragging(layer);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current || !onPatch) return;
    const raw = pointerPercent(e);
    if (!drag.current.moved && Math.abs(raw.x) + Math.abs(raw.y) < 0.4) return;
    drag.current.moved = true;
    const { group, layer, mode, start, box, others, stagePx } = drag.current;
    // Shift locks the move to the axis that moved more.
    const lockX = mode === "move" && e.shiftKey && Math.abs(raw.y) > Math.abs(raw.x);
    const lockY = mode === "move" && e.shiftKey && !lockX;
    let x = lockX ? 0 : raw.x;
    let y = lockY ? 0 : raw.y;
    const mod = e.metaKey || e.ctrlKey;
    if (mode === "move" && box) {
      // ⌘/Ctrl while dragging turns snapping off, as in Figma.
      if (snapping && !mod) {
        const targets = [...others.map((b) => ({ box: b })), ...zoneBoxes().map((b) => ({ box: b }))];
        const snapped = snapMove(box, x, y, targets, snapThreshold(stagePx));
        if (!lockX) x = snapped.dx;
        if (!lockY) y = snapped.dy;
        setGuides(snapped.guides.filter((g) => (g.axis === "x" ? !lockX : !lockY)));
      } else setGuides([]);
      setMeasures(e.altKey || mod ? measureDistances(moveBox(box, x, y), others, p.aspectRatio) : []);
    }
    onPatch(group.length > 1 ? groupDragPatch(group, start, x, y) : dragPatch(layer, mode, start, x, y));
  };

  const endDrag = () => {
    drag.current = null;
    setDragging(null);
    setGuides([]);
    setMeasures([]);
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
      title: interactive ? `${layerLabel(layout, layer)}: drag to move, corner to resize` : undefined,
      onPointerDown: startDrag(layer, "move"),
      className: [
        interactive ? `stage-layer ${dragging === layer ? "cursor-grabbing" : "cursor-grab"}` : "",
        presented === layer ? "stage-anim-drone-reveal" : "",
      ].join(" "),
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
      data-stage-frame=""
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
      role={interactive ? "application" : overlay ? "region" : "img"}
      aria-roledescription="stage preview"
      aria-label={`Stage preview, ${previewTheme} theme, ${isHuman ? "primary presenter" : "AI avatar"}${
        selection.length > 1
          ? `, ${selection.length} layers selected`
          : selection.length
            ? `, ${layerLabel(layout, selection[0])} selected`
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
      <div style={cameraStyle} className={cameraStyle ? undefined : "contents"}>
      {/* Studio wall: texture, key light direction and color temperature. A studio photo brings its own. */}
      {parts.background ? (
        // eslint-disable-next-line @next/next/no-img-element -- brand-kit studio background
        <img
          src={STUDIO_BACKGROUNDS[parts.background]}
          alt=""
          draggable={false}
          data-background={parts.background}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
      ) : (
      <>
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
      </>
      )}
      {/* Animated background (Effects panel): over the wall, under every layer */}
      {motionLayers.map((l, i) => (
        <div key={i} aria-hidden="true" data-paused={reducedMotion ? "true" : undefined} className={`pointer-events-none absolute ${l.className}`} style={l.style} />
      ))}
      {/* Fill light: darker shadow side as fill ratio drops; ambient occlusion in corners */}
      {!parts.background && (
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `linear-gradient(90deg, rgba(0,0,0,${(1 - bg.fillLightRatio) * (isDark ? 0.35 : 0.12)}) 0%, transparent 45%)`,
          boxShadow: `inset 0 0 ${40 + bg.ambientOcclusionStrength * 60}px rgba(0,0,0,${bg.ambientOcclusionStrength * 0.25})`,
        }}
      />
      )}

      {/* Imported backgrounds fill the stage behind every layer. */}
      {(layout.assets ?? [])
        .filter((a) => a.role === "background" && !hidden(assetLayerId(a.id)))
        .map((a) => (
          <div
            key={a.id}
            {...layerProps(assetLayerId(a.id))}
            className={`absolute inset-0 ${interactive ? "cursor-default" : ""}`}
            style={{ ...layerProps(assetLayerId(a.id)).style, zIndex: 1, outlineOffset: -2 }}
          >
            <EffectLayer stack={fxFor(assetLayerId(a.id))} allowNeon={allowNeon} scope={`${fxScope}-${a.id}`} className="h-full w-full">
              <AssetMedia asset={a} still={reducedMotion} playback={playback} cover />
            </EffectLayer>
          </div>
        ))}
      </div>

      {/* Top chrome: compact lockup and content-source badge. Always on top, never draggable. */}
      {layout.showLockup !== false && (
      <div
        className="pointer-events-none absolute z-40 flex items-center gap-2 font-bold tracking-tight"
        style={{ ...lockupSide, top: chromeTop, color: chromeTokens.ink, ...textLayerCss(preset, "lockup", { fontFamilies: [dlg.latinFont, dlg.arabicFont], baseSize: fs(12) }) }}
      >
        <span>Mostafa ElSheikh</span>
        <span style={{ color: chromeTokens.accent }}>|</span>
        <span style={parts.chrome ? { fontWeight: 400 } : { color: chromeTokens.accent }}>Learn</span>
      </div>
      )}
      <div
        dir="rtl"
        className="absolute z-40 rounded-full px-3 py-1 font-semibold shadow-sm"
        title={dlg.showBadgeMetadataTooltip ? (isHuman ? p.badgeTextEn : s.badgeTextEn) : undefined}
        style={{
          ...badgeSide,
          top: chromeTop,
          ...textLayerCss(preset, "badge", { fontFamilies: [dlg.arabicFont], baseSize: fs(12) }),
          background: isHuman ? chromeTokens.accent : chromeTokens.raised,
          color: isHuman ? chromeTokens["accent-ink"] : chromeTokens.ink,
          border: `1.5px solid ${chromeTokens.accent}`,
          boxShadow:
            theme.badgeStyle === "glow-pill"
              ? `0 0 10px ${neon ? "rgba(120,150,255,0.7)" : chromeTokens.accent}`
              : undefined,
        }}
      >
        {isHuman ? p.badgeTextAr : s.badgeTextAr}
      </div>

      <div style={cameraStyle} className={cameraStyle ? undefined : "contents"}>
      {/* Diagram card */}
      {!hidden("diagram") && (
        <div
          key={presented === "diagram" ? `present-${replayKey}` : "diagram"}
          {...layerProps("diagram")}
          className={`absolute ${layerProps("diagram").className ?? ""}`}
          style={{
            ...layerProps("diagram").style,
            ...motionStyle("diagram"),
            zIndex: z("diagram"),
            top: `${layout.diagramTopPercent}%`,
            left: `${bg.diagramZoneXPercent}%`,
            width: `${bg.diagramZoneWidthPercent}%`,
            borderRadius: `${dlg.diagramCardRadiusPx}px`,
            ...textLayerCss(preset, "diagram", parts.box
              ? { fontFamilies: [dlg.latinFont], baseSize: `${(bg.diagramZoneWidthPercent * BOX_EM_PER_WIDTH).toFixed(3)}cqw` }
              : { fontFamilies: [dlg.monoFont], baseSize: fs(11) }),
          }}
          dir={textDirection(preset, "diagram")}
        >
          <EffectLayer stack={fxFor("diagram")} allowNeon={allowNeon} scope={`${fxScope}-diagram`} style={{ borderRadius: `${dlg.diagramCardRadiusPx}px` }}>
          {parts.box ? (
            <FrameBox tone={parts.box} radiusPx={dlg.diagramCardRadiusPx} monoFont={dlg.monoFont} animKey={animKey("diagram")} animClass={animClass("diagram")} />
          ) : (
          <div
            className="border p-[2.4%] shadow-sm"
            style={{ background: t.surface, borderColor: t.line, borderRadius: `${dlg.diagramCardRadiusPx}px` }}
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
          </div>
          )}
          </EffectLayer>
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
            ...motionStyle("presenter"),
            zIndex: z("presenter"),
            left: `${centerX}%`,
            ...(cutout
              ? { top: `${cutoutTop}%`, height: `${cutoutHeight}%`, width: `${(cutoutHeight / frameRatio) * 1.0}%` }
              : { top: `${headTopPercent}%`, width: `${presenterW}%` }),
          }}
        >
          <div key={animKey("presenter")} className={`relative h-full w-full ${animClass("presenter")}`}>
          <EffectLayer stack={fxFor("presenter")} allowNeon={allowNeon} scope={`${fxScope}-presenter`} className="relative h-full w-full">
          {presenterPerformance?.rig ? (
            presenterPerformance.rig
          ) : (
          <div
            className="h-full w-full"
            style={presenterPerformance?.pose ? { transform: poseTransform(presenterPerformance.pose), transformOrigin: "50% 100%" } : undefined}
          >
          <AvatarPortraitView
            avatar={avatar}
            srcOverride={removedSrc ?? undefined}
            faceFrame={presenterPerformance?.face}
            faceTimeMs={presenterPerformance?.timeMs}
            filter={cutout ? undefined : avatarFilter}
            className="h-full w-full"
            style={
              cutout && parts.background
                ? // The studio photo has its own light: a soft shadow seats the presenter in it, with no rim outline.
                  { filter: "drop-shadow(0 0 10px rgba(0,0,0,0.28))" }
                : cutout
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
          )}
          </EffectLayer>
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
            ...motionStyle("drone"),
            zIndex: z("drone"),
            left: `${d.anchorXPercent}%`,
            top: `${d.anchorYPercent}%`,
            width: `${d.scalePercentOfFrame}%`,
          }}
        >
          <div key={fly ? `fly-${presented}-${replayKey}` : "still"} className={fly ? "stage-anim-drone-fly" : undefined} style={fly}>
          <div style={lean ? { transform: `rotate(${lean}deg)`, transition: "transform 400ms ease" } : undefined}>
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
            <EffectLayer stack={fxFor("drone")} allowNeon={allowNeon} scope={`${fxScope}-drone`}>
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
            </EffectLayer>
          </div>
          </div>
          </div>
          {resizeHandle("drone")}
        </div>
      )}

      {/* Imported images, SVGs and videos */}
      {(layout.assets ?? []).map((a) => {
        const id = assetLayerId(a.id);
        if (hidden(id) || a.role === "background") return null;
        const props = layerProps(id);
        return (
          <div
            key={presented === id ? `present-${replayKey}-${a.id}` : a.id}
            {...props}
            className={`absolute -translate-x-1/2 -translate-y-1/2 ${props.className ?? ""}`}
            style={{ ...props.style, ...motionStyle(id), zIndex: z(id), left: `${a.xPercent}%`, top: `${a.yPercent}%`, width: `${a.widthPercent}%`, aspectRatio: `${a.aspect}` }}
          >
            <div key={animKey(id)} className={`h-full w-full ${animClass(id)}`}>
              <EffectLayer stack={fxFor(id)} allowNeon={allowNeon} scope={`${fxScope}-${a.id}`} className="h-full w-full">
                <AssetMedia asset={a} still={reducedMotion} playback={playback} />
              </EffectLayer>
            </div>
            {resizeHandle(id)}
          </div>
        );
      })}

      {motionPath && interactive && (
        <svg
          aria-hidden
          className="pointer-events-none absolute inset-0 z-[45] h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <path
            d={pathSvgD(motionPath.points, layerAnchor(preset, motionPath.layer).x, layerAnchor(preset, motionPath.layer).y)}
            fill="none"
            stroke={t.accent}
            strokeWidth={0.4}
            strokeDasharray="1.2 0.8"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      </div>

      {/* Captions */}
      {!hidden("captions") && (
        <div
          key={presented === "captions" ? `present-${replayKey}` : "captions"}
          {...layerProps("captions")}
          dir={textDirection(preset, "captions") ?? dlg.defaultDirection}
          className={`absolute rounded-md leading-snug ${
            caption.edge === "left" || caption.edge === "right"
              ? "-translate-y-1/2 text-start"
              : `-translate-x-1/2 ${dlg.captionPosition === "bottom-center" || caption.edge === "top" ? "text-center" : "text-start"}`
          } ${layerProps("captions").className ?? ""}`}
          data-edge={caption.edge}
          style={{
            ...layerProps("captions").style,
            ...motionStyle("captions"),
            zIndex: z("captions"),
            ...(caption.edge === "left" || caption.edge === "right"
              ? { [caption.edge]: `${caption.inset}%`, top: `${caption.along}%`, width: `${caption.width}%` }
              : { [caption.edge]: `${caption.inset}%`, left: `${caption.along}%`, maxWidth: `${caption.width}%`, width: "max-content" }),
            color: "#f2f3ee",
            ...textLayerCss(preset, "captions", {
              fontFamilies: [dlg.arabicFont, dlg.latinFont],
              baseSize: `max(11px, ${(dlg.captionFontSizePx * 0.11).toFixed(2)}cqw)`,
            }),
          }}
        >
          <EffectLayer
            stack={fxFor("captions")}
            allowNeon={allowNeon}
            scope={`${fxScope}-captions`}
            className="rounded-md px-3 py-1.5"
            style={{ background: `rgba(14, 15, 12, ${dlg.captionBgOpacity})` }}
          >
          <div key={animKey("captions")} className={animClass("captions")}>
            {captionLines.map((line, i) => (
              <div key={i}>{highlightTerms(line, BRAND_TOKENS.dark.accent, dlg.highlightTechTermsWithAccent)}</div>
            ))}
          </div>
          </EffectLayer>
          {resizeHandle("captions")}
        </div>
      )}

      {/* Vignette */}
      <div
        className="pointer-events-none absolute inset-0 z-30"
        style={{ background: `radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,${bg.vignetteOpacity}) 100%)` }}
      />

      {/* Annotations are placed in stage percent, so they zoom and pan with the camera. */}
      {overlay && (
        <div style={cameraStyle && { ...cameraStyle, zIndex: 32 }} className={cameraStyle ? "pointer-events-none" : "contents"}>
          {overlay}
        </div>
      )}

      {/* Smart guides and distances while moving a layer (Alt/Option shows distances) */}
      {(guides.length > 0 || measures.length > 0) && (
        <div className="pointer-events-none absolute inset-0 z-[45]" aria-hidden="true" data-guides="true">
          <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
            {guides.map((g, i) =>
              g.axis === "x" ? (
                <line key={`g${i}`} x1={g.at} x2={g.at} y1={g.from} y2={g.to} stroke={g.centre ? t.accent : t.danger} strokeWidth={1} vectorEffect="non-scaling-stroke" data-guide={g.axis} />
              ) : (
                <line key={`g${i}`} y1={g.at} y2={g.at} x1={g.from} x2={g.to} stroke={g.centre ? t.accent : t.danger} strokeWidth={1} vectorEffect="non-scaling-stroke" data-guide={g.axis} />
              )
            )}
            {measures.map((m, i) =>
              m.axis === "x" ? (
                <line key={`m${i}`} y1={m.at} y2={m.at} x1={m.from} x2={m.to} stroke={t.danger} strokeWidth={1} strokeDasharray="4 2" vectorEffect="non-scaling-stroke" />
              ) : (
                <line key={`m${i}`} x1={m.at} x2={m.at} y1={m.from} y2={m.to} stroke={t.danger} strokeWidth={1} strokeDasharray="4 2" vectorEffect="non-scaling-stroke" />
              )
            )}
          </svg>
          {measures.map((m, i) => (
            <span
              key={`l${i}`}
              data-measure={m.px}
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded px-1 font-mono text-[10px] font-semibold text-white"
              style={{
                background: t.danger,
                left: `${m.axis === "x" ? (m.from + m.to) / 2 : m.at}%`,
                top: `${m.axis === "y" ? (m.from + m.to) / 2 : m.at}%`,
              }}
            >
              {m.px}
            </span>
          ))}
        </div>
      )}

      {/* The template's zones: where the portrait, the text box, the subtitles and the drone belong. */}
      {zones.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-40 font-mono text-[9px]" aria-hidden="true" data-zones="true">
          {zones.map(({ zone, ok }) => (
            <div
              key={zone.id}
              data-zone={zone.id}
              data-zone-ok={ok ? "true" : "false"}
              className="absolute border border-dashed"
              style={{
                left: `${zone.box.left}%`,
                top: `${zone.box.top}%`,
                width: `${zone.box.right - zone.box.left}%`,
                height: `${zone.box.bottom - zone.box.top}%`,
                borderColor: ok ? (zone.layer ? t.ok : t.accent) : t.danger,
                background: zone.layer ? undefined : `color-mix(in srgb, ${t.accent} 8%, transparent)`,
              }}
            >
              <span className="absolute left-1 top-0.5 rounded px-1" style={{ background: t.surface, color: ok ? t.ink : t.danger }}>
                {zone.label}
                {!ok && " (moved out)"}
              </span>
            </div>
          ))}
          {linkTo && !hidden("drone") && (
            <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
              <line
                x1={d.anchorXPercent}
                y1={d.anchorYPercent}
                x2={linkTo.x}
                y2={linkTo.y}
                stroke={t.accent}
                strokeWidth={1.2}
                strokeDasharray="3 2"
                vectorEffect="non-scaling-stroke"
                data-drone-link="true"
              />
            </svg>
          )}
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
