"use client";

/**
 * The Story frame panel: turns the project's videos into an upright page with the series' name,
 * the episode's name, the scene in a wide window and the part number on tiles. The picture at the
 * top is drawn by the same code as the export. See docs/Picture-Stories.md#a-story-frame.
 */
import React, { useEffect, useRef, useState } from "react";
import type { BlueprintPreset } from "@/types/blueprint";
import { Check, Pick, Range, Section, Words, field, pressed } from "@/components/cinema/fields";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import {
  MAX_EPISODE_NAME,
  MAX_PART_LABEL,
  MAX_SERIES_NAME,
  STORY_FONTS,
  STORY_FRAME_LIMITS,
  STORY_FRAME_LOOKS,
  STORY_INTROS,
  TILE_MODES,
  TILE_STYLES,
  allowsNeon,
  drawInWindow,
  drawStoryFrame,
  offPalette,
  sceneRatio,
  storyFrameSettings,
  withLook,
  withStoryFrame,
  type StoryFrameColors,
  type StoryFrameSettings,
} from "@/lib/storyFrame";
import { loadStoryFonts } from "@/lib/storyFrame/fonts";

interface Props {
  preset: BlueprintPreset;
  canWrite: boolean;
  onChangePreset: (preset: BlueprintPreset) => void;
}

const COLOR_NAMES: { id: keyof StoryFrameColors; label: string }[] = [
  { id: "page", label: "Page" },
  { id: "series", label: "Series name" },
  { id: "episode", label: "Episode name" },
  { id: "tile", label: "Tiles" },
  { id: "tileText", label: "Letters on the tiles" },
  { id: "number", label: "Number tile" },
  { id: "numberText", label: "The number" },
];

const FONTS = STORY_FONTS.map((f) => ({ id: f as string, label: f as string }));
const PREVIEW = { width: 360, height: 640 };

/** What plays in the window, when the stage is showing its final picture. */
function finalPicture(): HTMLCanvasElement | null {
  const el = typeof document === "undefined" ? null : document.querySelector<HTMLCanvasElement>('[data-final-picture="ready"] canvas');
  return el && el.width > 0 && el.height > 0 ? el : null;
}

/** A plain stand-in for the scene, so the window is never an empty hole. */
function standIn(width: number, height: number): HTMLCanvasElement {
  const c = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  const g = ctx.createLinearGradient(0, 0, 0, height);
  g.addColorStop(0, "#21231d");
  g.addColorStop(1, "#171814");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#9aa094";
  ctx.font = `600 ${Math.round(height * 0.09)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("Your scene plays here", width / 2, height / 2);
  return c;
}

function Preview({ settings, preset }: { settings: StoryFrameSettings; preset: BlueprintPreset }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { timeMs } = useStudioScene();
  const [fonts, setFonts] = useState(0);
  const fontKey = [settings.seriesFont, settings.episodeFont, settings.tileFont].join("|");
  const fontsOf = useRef(settings);
  fontsOf.current = settings;
  useEffect(() => {
    let live = true;
    void loadStoryFonts(fontsOf.current).then(() => live && setFonts((n) => n + 1));
    return () => {
      live = false;
    };
  }, [fontKey]);

  const ratio = sceneRatio(preset.primaryChar.aspectRatio);
  const neon = allowsNeon(preset);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const opts = { allowNeon: neon, sceneRatio: ratio };
    // The panel shows the frame as it ends up, so the tiles are all in.
    const layout = drawStoryFrame(ctx, 60_000, settings, { x: 0, y: 0, w: PREVIEW.width, h: PREVIEW.height }, opts);
    drawInWindow(ctx, settings, layout, finalPicture() ?? standIn(Math.round(layout.window.w), Math.round(layout.window.h)), opts);
  }, [settings, ratio, neon, fonts, timeMs]);

  return <canvas ref={canvas} {...PREVIEW} role="img" aria-label="The story frame as it is exported" data-story-frame-preview className="mx-auto block h-80 rounded border border-edge" />;
}

export function StoryFramePanel({ preset, canWrite, onChangePreset }: Props) {
  const s = storyFrameSettings(preset);
  const set = (change: Partial<StoryFrameSettings>) => canWrite && onChangePreset(withStoryFrame(preset, change));
  const L = STORY_FRAME_LIMITS;
  const off = !canWrite;
  const blocked = offPalette(s, allowsNeon(preset));

  return (
    <div className="space-y-3 text-xs" data-story-frame={s.enabled ? "on" : "off"}>
      <Check label="Put this project's videos in a story frame" checked={s.enabled} disabled={off} onChange={(enabled) => set({ enabled })} />
      <p className="text-ink-muted">
        {s.enabled
          ? "Every export and every post of this project now comes out upright (1080 x 1920 with the 1080p presets), with the scene playing in the window. The stage still shows the scene itself."
          : "Off: videos come out as the stage shows them. The settings below are kept for when you turn it on."}
      </p>
      <Preview settings={s} preset={preset} />

      <Section title="Names">
        <Words label="Series name" value={s.seriesName} max={MAX_SERIES_NAME} disabled={off} onCommit={(seriesName) => set({ seriesName })} />
        <Words label="Episode name" value={s.episodeName} max={MAX_EPISODE_NAME} disabled={off} onCommit={(episodeName) => set({ episodeName })} />
        <Check label="Episode name in quotes" checked={s.episodeQuotes} disabled={off} onChange={(episodeQuotes) => set({ episodeQuotes })} />
      </Section>

      <Section title="Part tiles">
        <Check label="Show the part number" checked={s.showPart} disabled={off} onChange={(showPart) => set({ showPart })} />
        <div className="grid grid-cols-2 gap-2">
          <Words label="Word on the tiles" value={s.partLabel} max={MAX_PART_LABEL} disabled={off || !s.showPart} onCommit={(partLabel) => set({ partLabel })} />
          <label className="block">
            <span className="text-ink-muted">Part number</span>
            <input type="number" aria-label="Part number" className={field} min={L.partNumber.min} max={L.partNumber.max} value={s.partNumber} disabled={off || !s.showPart} onChange={(e) => set({ partNumber: Number(e.target.value) || 1 })} />
          </label>
        </div>
        <Pick label="Letters" value={s.tileMode} options={TILE_MODES} disabled={off || !s.showPart} onChange={(tileMode) => set({ tileMode })} />
        <Pick label="Tile shape" value={s.tileStyle} options={TILE_STYLES} disabled={off || !s.showPart} onChange={(tileStyle) => set({ tileStyle })} />
        <Range label="Tile size" value={s.tileScale} min={L.tileScale.min} max={L.tileScale.max} step={0.05} unit="x" disabled={off || !s.showPart} onCommit={(tileScale) => set({ tileScale })} />
        <Pick label="How the tiles come in" value={s.intro} options={STORY_INTROS} disabled={off || !s.showPart} onChange={(intro) => set({ intro })} />
      </Section>

      <Section title="Colours">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Ready looks">
          {STORY_FRAME_LOOKS.map((look) => (
            <button key={look.id} type="button" disabled={off} aria-pressed={s.lookId === look.id} className={pressed(s.lookId === look.id)} onClick={() => canWrite && onChangePreset({ ...preset, storyFrame: withLook(s, look.id) })}>
              <span aria-hidden className="h-3 w-3 rounded-sm border border-edge" style={{ background: look.colors.page }} />
              <span aria-hidden className="h-3 w-3 rounded-sm border border-edge" style={{ background: look.colors.number }} />
              {look.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1">
          {COLOR_NAMES.map((c) => (
            <label key={c.id} className="flex items-center justify-between gap-2 text-ink">
              {c.label}
              <input type="color" aria-label={`${c.label} colour`} value={s.colors[c.id]} disabled={off} onChange={(e) => set({ colors: { ...s.colors, [c.id]: e.target.value } })} className="h-6 w-9 rounded border border-edge bg-surface" />
            </label>
          ))}
        </div>
        {blocked.length ? (
          <p role="status" className="text-danger">
            Blue or purple is off-palette in this theme, so the frame draws its own colour instead for: {blocked.map((k) => COLOR_NAMES.find((c) => c.id === k)?.label).join(", ")}.
          </p>
        ) : null}
      </Section>

      <Section title="Fonts and sizes" open={false}>
        <Pick label="Series name font" value={s.seriesFont} options={FONTS} disabled={off} onChange={(seriesFont) => set({ seriesFont })} />
        <Range label="Series name size" value={s.seriesScale} min={L.seriesScale.min} max={L.seriesScale.max} step={0.05} unit="x" disabled={off} onCommit={(seriesScale) => set({ seriesScale })} />
        <Pick label="Episode name font" value={s.episodeFont} options={FONTS} disabled={off} onChange={(episodeFont) => set({ episodeFont })} />
        <Range label="Episode name size" value={s.episodeScale} min={L.episodeScale.min} max={L.episodeScale.max} step={0.05} unit="x" disabled={off} onCommit={(episodeScale) => set({ episodeScale })} />
        <Pick label="Tile font" value={s.tileFont} options={FONTS} disabled={off} onChange={(tileFont) => set({ tileFont })} />
      </Section>

      <Section title="Picture window" open={false}>
        <Range label="Width" value={s.windowWidthPercent} min={L.windowWidthPercent.min} max={L.windowWidthPercent.max} step={1} unit="%" disabled={off} onCommit={(windowWidthPercent) => set({ windowWidthPercent })} />
        <Range label="Height on the page" value={s.windowCenterPercent} min={L.windowCenterPercent.min} max={L.windowCenterPercent.max} step={1} unit="%" disabled={off} onCommit={(windowCenterPercent) => set({ windowCenterPercent })} />
        <Range label="Round corners" value={s.windowRadiusPercent} min={L.windowRadiusPercent.min} max={L.windowRadiusPercent.max} step={0.5} unit="%" disabled={off} onCommit={(windowRadiusPercent) => set({ windowRadiusPercent })} />
        <Range label="Soft dark edges" value={s.softEdges} min={L.softEdges.min} max={L.softEdges.max} step={0.05} disabled={off} onCommit={(softEdges) => set({ softEdges })} />
        <Range label="Kept empty at the bottom" value={s.lowerSafePercent} min={L.lowerSafePercent.min} max={L.lowerSafePercent.max} step={1} unit="%" disabled={off} onCommit={(lowerSafePercent) => set({ lowerSafePercent })} />
        <p className="text-ink-muted">The window keeps the scene&apos;s own shape and never cuts into it. The bottom stays empty for the caption and buttons that apps put there.</p>
      </Section>
    </div>
  );
}
