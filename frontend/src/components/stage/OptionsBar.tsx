"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Library,
  Lock,
  Minus,
  Plus,
  RotateCcw,
} from "lucide-react";
import type { BlueprintPreset, StageLayerId } from "@/types/blueprint";
import type { FontAsset, FontScript, TextAlign, TextLayerId, TextStyle } from "@/types/typography";
import { ensureFontLoaded } from "@/lib/typography/fontLoader";
import { FONT_WEIGHTS, TEXT_LAYERS, TEXT_LIMITS, cleanTextStyle, setTextStyle, textStyleWarnings } from "@/lib/typography/style";
import { nextFontScale, optionsTextLayer } from "@/lib/typography/optionsBar";

interface Props {
  preset: BlueprintPreset;
  fonts: FontAsset[];
  canWrite: boolean;
  selectedLayer: StageLayerId | null;
  onChangePreset: (next: BlueprintPreset) => void;
  /** Opens the Typography panel: the font library (upload, links) and every text setting. */
  onOpenFontLibrary: () => void;
  /** The selected layer's animation group, drawn after the text groups. */
  animation?: React.ReactNode;
}

const WEIGHT_LABEL: Record<number, string> = { 400: "Regular", 500: "Medium", 600: "Semibold", 700: "Bold", 800: "Extra bold" };
const SCRIPT_LABEL: Record<FontScript, string> = { arabic: "Arabic", latin: "Latin", mono: "Monospace" };

const ctl = "h-7 rounded border border-edge bg-raised px-1.5 text-ink hover:border-accent disabled:opacity-40 disabled:hover:border-edge";
const iconBtn = "flex h-7 w-7 items-center justify-center rounded border text-ink disabled:opacity-40";
const sep = <span className="mx-0.5 h-6 w-px shrink-0 bg-line" aria-hidden />;

/**
 * The options bar over the stage: the common settings of what is selected in one row, like
 * Photoshop's options bar and the Font and Paragraph groups of Office's Home ribbon. It starts
 * with the text of the selected box (font, size, weight, bold, alignment, spacing, direction and
 * color), so styling text needs no side panel. The Typography panel stays for the font library.
 */
export function OptionsBar({ preset, fonts, canWrite, selectedLayer, onChangePreset, onOpenFontLibrary, animation }: Props) {
  const [picked, setPicked] = useState<TextLayerId>(optionsTextLayer(selectedLayer, "captions"));
  const [lastSelected, setLastSelected] = useState(selectedLayer);
  const [msg, setMsg] = useState<string | null>(null);
  if (selectedLayer !== lastSelected) {
    setLastSelected(selectedLayer);
    setPicked(optionsTextLayer(selectedLayer, picked));
  }
  const layer = picked;
  const meta = TEXT_LAYERS.find((l) => l.id === layer)!;
  const style = cleanTextStyle(layer, preset.typography?.[layer]);
  const warnings = textStyleWarnings(layer, style);
  const weight = style.fontWeight ?? 400;
  const scale = style.fontSizeScale ?? 1;

  const update = (patch: Partial<TextStyle>) => {
    if (!canWrite) return;
    const next: TextStyle = { ...style, ...patch };
    for (const k of Object.keys(patch) as (keyof TextStyle)[]) if (patch[k] === undefined) delete next[k];
    onChangePreset(setTextStyle(preset, layer, next));
  };

  const pickFont = async (font: FontAsset | null) => {
    setMsg(null);
    if (!font) return update({ fontFamily: undefined });
    try {
      await ensureFontLoaded(font);
      update({ fontFamily: font.family });
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const number = (key: "lineHeight" | "letterSpacingEm", label: string, fallback: number) => {
    const lim = TEXT_LIMITS[key];
    return (
      <label className="flex items-center gap-1" title={`${label} (${lim.min} to ${lim.max})`}>
        <span className="text-[10px] text-ink-muted">{key === "lineHeight" ? "↕" : "↔"}</span>
        <input
          type="number"
          aria-label={label}
          disabled={!canWrite || !meta.colorEditable}
          min={lim.min}
          max={lim.max}
          step={lim.step}
          value={style[key] ?? fallback}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) update({ [key]: v } as Partial<TextStyle>);
          }}
          className={`${ctl} w-14 font-mono`}
        />
      </label>
    );
  };

  const alignBtn = (a: TextAlign, Icon: typeof AlignLeft, label: string) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={style.align === a}
      disabled={!canWrite || !meta.colorEditable}
      onClick={() => update({ align: style.align === a ? undefined : a })}
      className={`${iconBtn} ${style.align === a ? "border-accent bg-raised" : "border-edge bg-surface hover:border-accent"}`}
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );

  return (
    <div
      role="toolbar"
      aria-label="Options for the selection"
      data-options-bar={layer}
      className="flex max-w-full flex-wrap items-center justify-center gap-1 rounded-xl border border-edge bg-surface px-2 py-1 text-xs shadow-brand"
    >
      <label className="flex items-center gap-1" title="The text these options change; selecting a box on the stage picks its text">
        <span className="font-semibold text-ink">Text</span>
        <select aria-label="Text layer" value={layer} onChange={(e) => setPicked(e.target.value as TextLayerId)} className={`${ctl} max-w-[8.5rem]`}>
          {TEXT_LAYERS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.id === "lockup" ? "Lockup" : l.label}
              {preset.typography?.[l.id] ? " •" : ""}
            </option>
          ))}
        </select>
      </label>
      {sep}
      <FontPicker fonts={fonts} value={style.fontFamily ?? null} disabled={!canWrite} onPick={pickFont} />
      <div className="flex items-center" role="group" aria-label="Font size">
        <button
          type="button"
          aria-label="Smaller text"
          title="Smaller (5%)"
          disabled={!canWrite || scale <= TEXT_LIMITS.fontSizeScale.min}
          onClick={() => update({ fontSizeScale: nextFontScale(scale, -1) })}
          className={`${iconBtn} rounded-e-none border-edge bg-surface hover:border-accent`}
        >
          <Minus className="h-3 w-3" />
        </button>
        <input
          type="number"
          aria-label="Font size, percent of the layer's size"
          title="Size, % of the layer's own size"
          disabled={!canWrite}
          min={TEXT_LIMITS.fontSizeScale.min * 100}
          max={TEXT_LIMITS.fontSizeScale.max * 100}
          step={5}
          value={Math.round(scale * 100)}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v > 0) update({ fontSizeScale: v / 100 === 1 ? undefined : v / 100 });
          }}
          className={`${ctl} w-14 rounded-none border-x-0 text-center font-mono`}
        />
        <button
          type="button"
          aria-label="Bigger text"
          title="Bigger (5%)"
          disabled={!canWrite || scale >= TEXT_LIMITS.fontSizeScale.max}
          onClick={() => update({ fontSizeScale: nextFontScale(scale, 1) })}
          className={`${iconBtn} rounded-s-none border-edge bg-surface hover:border-accent`}
        >
          <Plus className="h-3 w-3" />
        </button>
        <span className="ms-0.5 text-[10px] text-ink-muted">%</span>
      </div>
      <select
        aria-label="Font weight"
        title="Weight"
        disabled={!canWrite}
        value={weight}
        onChange={(e) => {
          const w = Number(e.target.value) as TextStyle["fontWeight"];
          update({ fontWeight: w === 400 && !style.fontWeight ? undefined : w });
        }}
        className={`${ctl} w-[6.5rem]`}
      >
        {FONT_WEIGHTS.map((w) => (
          <option key={w} value={w}>
            {WEIGHT_LABEL[w]}
          </option>
        ))}
      </select>
      <button
        type="button"
        aria-label="Bold"
        title="Bold"
        aria-pressed={weight >= 700}
        disabled={!canWrite}
        onClick={() => update({ fontWeight: weight >= 700 ? undefined : 700 })}
        className={`${iconBtn} ${weight >= 700 ? "border-accent bg-raised" : "border-edge bg-surface hover:border-accent"}`}
      >
        <Bold className="h-3.5 w-3.5" />
      </button>
      {sep}
      <div className="flex items-center gap-0.5" role="group" aria-label="Paragraph">
        {alignBtn("start", AlignLeft, "Align to the start of the line")}
        {alignBtn("center", AlignCenter, "Centre")}
        {alignBtn("end", AlignRight, "Align to the end of the line")}
      </div>
      {number("lineHeight", "Line height", 1.4)}
      {number("letterSpacingEm", "Letter spacing, em", 0)}
      <select
        aria-label="Text direction"
        title="Direction: Auto follows the text; Arabic reads right to left"
        disabled={!canWrite || !meta.colorEditable}
        value={style.direction ?? "auto"}
        onChange={(e) => update({ direction: e.target.value === "auto" ? undefined : (e.target.value as TextStyle["direction"]) })}
        className={`${ctl} w-[4.5rem]`}
      >
        <option value="auto">Auto</option>
        <option value="rtl">RTL</option>
        <option value="ltr">LTR</option>
      </select>
      {sep}
      {meta.colorEditable ? (
        <label className="flex items-center gap-1" title="Text color">
          <span className="sr-only">Text color</span>
          <input
            type="color"
            aria-label="Text color"
            disabled={!canWrite}
            value={style.colorHex ?? (layer === "captions" ? "#F5F2EA" : "#1F1A14")}
            onChange={(e) => update({ colorHex: e.target.value })}
            className="h-7 w-8 cursor-pointer rounded border border-edge bg-raised p-0.5 disabled:opacity-40"
          />
        </label>
      ) : (
        <span className="flex items-center gap-1 text-[10px] text-ink-muted" title="Brand layer: only the typeface, size and weight change; colors stay on brand">
          <Lock className="h-3 w-3" /> Brand colors
        </span>
      )}
      {warnings.length > 0 && (
        <span role="img" aria-label={warnings.join(" ")} title={warnings.join(" ")} className="text-danger">
          <AlertTriangle className="h-4 w-4" />
        </span>
      )}
      <button
        type="button"
        aria-label="Reset to brand"
        title="Reset this text to the brand style"
        disabled={!canWrite || !preset.typography?.[layer]}
        onClick={() => onChangePreset(setTextStyle(preset, layer, {}))}
        className={`${iconBtn} border-edge bg-surface hover:border-accent`}
      >
        <RotateCcw className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={onOpenFontLibrary}
        title="Font library: add fonts from a file or a link, and every text setting (Typography panel)"
        className={`${ctl} flex items-center gap-1`}
      >
        <Library className="h-3.5 w-3.5 text-accent" /> Fonts…
      </button>
      {animation && (
        <>
          {sep}
          {animation}
        </>
      )}
      {msg && (
        <span role="status" className="basis-full text-center text-[11px] text-danger">
          {msg}
        </span>
      )}
    </div>
  );
}

/**
 * A font menu that shows each font in its own face, grouped by script, like the font list of
 * Office and Photoshop. Fonts load when the list opens (they ship with the app).
 */
function FontPicker({
  fonts,
  value,
  disabled,
  onPick,
}: {
  fonts: FontAsset[];
  value: string | null;
  disabled: boolean;
  onPick: (font: FontAsset | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    for (const f of fonts) ensureFontLoaded(f).catch(() => undefined);
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, fonts]);
  const groups = (["arabic", "latin", "mono"] as FontScript[]).map((s) => ({ script: s, fonts: fonts.filter((f) => f.script === s) }));
  const choose = (f: FontAsset | null) => {
    onPick(f);
    setOpen(false);
  };
  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Font: ${value ?? "Preset default"}`}
        title="Font"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={`${ctl} flex w-44 items-center gap-1 text-start`}
        style={value ? { fontFamily: `"${value}", system-ui, sans-serif` } : undefined}
      >
        <span className="flex-1 truncate">{value ?? "Preset default"}</span>
        <ChevronDown className="h-3 w-3 shrink-0 text-ink-muted" />
      </button>
      {open && (
        <div role="listbox" aria-label="Fonts" className="absolute left-0 top-full z-[80] mt-1 max-h-80 w-72 overflow-auto rounded-lg border border-edge bg-surface p-1 shadow-brand">
          <button type="button" role="option" aria-selected={!value} onClick={() => choose(null)} className="w-full rounded px-2 py-1.5 text-start hover:bg-raised">
            Preset default <span className="text-[10px] text-ink-muted">the dialogue theme&apos;s brand fonts</span>
          </button>
          {groups.map(
            (g) =>
              g.fonts.length > 0 && (
                <div key={g.script}>
                  <div className="px-2 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">{SCRIPT_LABEL[g.script]}</div>
                  {g.fonts.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      role="option"
                      aria-selected={value === f.family}
                      data-font={f.family}
                      onClick={() => choose(f)}
                      className={`flex w-full items-baseline gap-2 rounded px-2 py-1.5 text-start hover:bg-raised ${value === f.family ? "bg-raised text-accent" : "text-ink"}`}
                    >
                      <span className="flex-1 truncate text-sm" style={{ fontFamily: `"${f.family}", system-ui, sans-serif` }}>
                        {f.script === "arabic" ? `${f.family} · نص عربي` : f.family}
                      </span>
                      <span className="text-[10px] text-ink-muted">{f.source === "brand" ? "Brand" : f.source === "catalog" ? "" : "Yours"}</span>
                    </button>
                  ))}
                </div>
              )
          )}
        </div>
      )}
    </div>
  );
}
