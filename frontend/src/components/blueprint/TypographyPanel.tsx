"use client";

import React, { useRef, useState } from "react";
import { Link2, Lock, RotateCcw, Trash2, Upload } from "lucide-react";
import type { BlueprintPreset, StageLayerId } from "@/types/blueprint";
import type { FontAsset, FontScript, TextLayerId, TextStyle } from "@/types/typography";
import { FONT_CSS_HOSTS, fontFromUpload, fontFromUrl } from "@/lib/typography/fonts";
import { ensureFontLoaded, readFontFile } from "@/lib/typography/fontLoader";
import {
  FONT_WEIGHTS,
  TEXT_LAYERS,
  TEXT_LIMITS,
  cleanTextStyle,
  setTextStyle,
  textStyleWarnings,
} from "@/lib/typography/style";

interface Props {
  preset: BlueprintPreset;
  fonts: FontAsset[];
  canWrite: boolean;
  /** Owner and authors can add and delete library fonts. */
  canManageFonts: boolean;
  /** The stage layer that is selected, so the panel opens on its text. */
  selectedLayer: StageLayerId | null;
  onChangePreset: (next: BlueprintPreset) => void;
  onSaveFont: (font: FontAsset) => Promise<void>;
  onDeleteFont: (id: string) => Promise<void>;
}

const SCRIPT_LABEL: Record<FontScript, string> = { arabic: "Arabic", latin: "Latin", mono: "Monospace" };
const SAMPLE: Record<FontScript, string> = {
  arabic: "تعلّم الهندسة خطوة بخطوة",
  latin: "Idempotency keys, step by step",
  mono: "POST /pay  →  200 OK",
};

const NUMBER_FIELDS: { key: keyof typeof TEXT_LIMITS; label: string; unit: string; fallback: number }[] = [
  { key: "fontSizeScale", label: "Size", unit: "x", fallback: 1 },
  { key: "lineHeight", label: "Line height", unit: "", fallback: 1.4 },
  { key: "letterSpacingEm", label: "Letter spacing", unit: "em", fallback: 0 },
];

/** The text layer that goes with a selected stage box. */
function textLayerFor(layer: StageLayerId | null): TextLayerId {
  return layer === "diagram" ? "diagram" : "captions";
}

export function TypographyPanel({
  preset,
  fonts,
  canWrite,
  canManageFonts,
  selectedLayer,
  onChangePreset,
  onSaveFont,
  onDeleteFont,
}: Props) {
  const [layer, setLayer] = useState<TextLayerId>(textLayerFor(selectedLayer));
  const [lastSelected, setLastSelected] = useState(selectedLayer);
  const [url, setUrl] = useState("");
  const [family, setFamily] = useState("");
  const [script, setScript] = useState<FontScript>("arabic");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // Follow the stage: selecting the diagram or captions box opens its text style.
  if (selectedLayer !== lastSelected) {
    setLastSelected(selectedLayer);
    if (selectedLayer === "diagram" || selectedLayer === "captions") setLayer(selectedLayer);
  }

  const meta = TEXT_LAYERS.find((l) => l.id === layer)!;
  const style = cleanTextStyle(layer, preset.typography?.[layer]);
  const warnings = textStyleWarnings(layer, style);

  const update = (patch: Partial<TextStyle>) => {
    if (!canWrite) return;
    const next = { ...style, ...patch };
    for (const k of Object.keys(patch) as (keyof TextStyle)[]) if (patch[k] === undefined) delete next[k];
    onChangePreset(setTextStyle(preset, layer, next));
  };

  const pickFont = async (font: FontAsset | null) => {
    if (!font) return update({ fontFamily: undefined });
    try {
      await ensureFontLoaded(font);
      update({ fontFamily: font.family });
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const addFont = async (make: () => Promise<FontAsset> | FontAsset) => {
    setBusy(true);
    setMsg(null);
    try {
      const font = await make();
      await ensureFontLoaded(font); // fails early if the link or file does not load as a font
      await onSaveFont(font);
      setUrl("");
      setFamily("");
      setMsg(`Added ${font.family} to the font library.`);
    } catch (e) {
      setMsg(`Font not added: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const onFile = (file: File | undefined) => {
    if (!file) return;
    void addFont(async () => {
      const { dataUrl, fileName } = await readFontFile(file);
      return fontFromUpload(fileName, dataUrl, family, script);
    });
    if (fileInput.current) fileInput.current.value = "";
  };

  const groups = (["arabic", "latin", "mono"] as FontScript[]).map((s) => ({ script: s, fonts: fonts.filter((f) => f.script === s) }));

  return (
    <div className="space-y-5 text-xs">
      <section aria-labelledby="typo-layer">
        <h3 id="typo-layer" className="mb-2 text-sm font-bold text-ink">
          Text layer
        </h3>
        <div role="radiogroup" aria-label="Text layer" className="flex flex-wrap gap-1.5">
          {TEXT_LAYERS.map((l) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={layer === l.id}
              onClick={() => setLayer(l.id)}
              className={`rounded border px-2.5 py-1.5 ${layer === l.id ? "border-accent bg-raised text-ink" : "border-line text-ink-body hover:border-accent"}`}
            >
              {l.label}
              {preset.typography?.[l.id] && <span className="ms-1 text-accent">•</span>}
            </button>
          ))}
        </div>
        {!meta.colorEditable && (
          <p className="mt-2 flex items-center gap-1 text-ink-muted">
            <Lock className="h-3 w-3" /> Brand layer: only the typeface, size and weight change. Colors stay on brand.
          </p>
        )}
      </section>

      <section aria-labelledby="typo-font" className="rounded-lg border border-line bg-ground p-3">
        <div className="mb-2 flex items-center justify-between">
          <h3 id="typo-font" className="text-sm font-bold text-ink">
            Typeface
          </h3>
          <button
            type="button"
            disabled={!canWrite || !preset.typography?.[layer]}
            onClick={() => onChangePreset(setTextStyle(preset, layer, {}))}
            className="inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" /> Reset to brand
          </button>
        </div>
        <div className="max-h-72 space-y-3 overflow-y-auto pe-1">
          <button
            type="button"
            aria-pressed={!style.fontFamily}
            disabled={!canWrite}
            onClick={() => void pickFont(null)}
            className={`w-full rounded border px-2 py-1.5 text-start ${!style.fontFamily ? "border-accent bg-raised" : "border-line hover:border-accent"}`}
          >
            <span className="font-semibold text-ink">Preset default</span>
            <span className="ms-2 text-ink-muted">the dialogue theme&apos;s brand fonts</span>
          </button>
          {groups.map((g) => (
            <div key={g.script}>
              <div className="mb-1 font-semibold uppercase tracking-wide text-ink-muted">{SCRIPT_LABEL[g.script]}</div>
              <ul className="space-y-1">
                {g.fonts.map((f) => (
                  <li key={f.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-pressed={style.fontFamily === f.family}
                      disabled={!canWrite}
                      onClick={() => void pickFont(f)}
                      onMouseEnter={() => void ensureFontLoaded(f).catch(() => {})}
                      className={`flex-1 rounded border px-2 py-1.5 text-start ${style.fontFamily === f.family ? "border-accent bg-raised" : "border-line hover:border-accent"}`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-ink">{f.family}</span>
                        <span className="text-ink-muted">
                          {f.source === "brand" ? "Brand" : f.source === "catalog" ? "Catalog" : f.source === "upload" ? "Uploaded" : "Link"}
                          {f.locked && <Lock className="ms-1 inline h-3 w-3" aria-label="read-only" />}
                        </span>
                      </span>
                      <span
                        className="mt-0.5 block truncate text-sm text-ink-body"
                        dir={g.script === "arabic" ? "rtl" : "ltr"}
                        style={{ fontFamily: `"${f.family}", system-ui, sans-serif` }}
                      >
                        {SAMPLE[g.script]}
                      </span>
                    </button>
                    {!f.locked && canManageFonts && (
                      <button
                        type="button"
                        aria-label={`Delete ${f.family}`}
                        onClick={() => {
                          if (window.confirm(`Delete ${f.family} from the font library? Presets that use it fall back to the brand fonts.`)) {
                            void onDeleteFont(f.id);
                          }
                        }}
                        className="rounded border border-line p-1.5 text-ink-muted hover:border-danger hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="typo-style" className="space-y-3">
        <h3 id="typo-style" className="text-sm font-bold text-ink">
          Style
        </h3>
        {NUMBER_FIELDS.filter((f) => meta.colorEditable || f.key === "fontSizeScale").map((f) => {
          const lim = TEXT_LIMITS[f.key];
          const value = style[f.key] ?? f.fallback;
          return (
            <label key={f.key} className="block">
              <span className="flex justify-between text-ink-body">
                <span>{f.label}</span>
                <span className="font-mono text-ink">
                  {value}
                  {f.unit}
                </span>
              </span>
              <input
                type="range"
                min={lim.min}
                max={lim.max}
                step={lim.step}
                value={value}
                disabled={!canWrite}
                onChange={(e) => update({ [f.key]: Number(e.target.value) })}
                className="w-full accent-accent"
              />
            </label>
          );
        })}
        <label className="block">
          <span className="text-ink-body">Weight</span>
          <select
            value={style.fontWeight ?? ""}
            disabled={!canWrite}
            onChange={(e) => update({ fontWeight: e.target.value ? (Number(e.target.value) as TextStyle["fontWeight"]) : undefined })}
            className="mt-1 w-full rounded border border-edge bg-surface px-2 py-1.5 text-ink"
          >
            <option value="">Default</option>
            {FONT_WEIGHTS.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </label>
        {meta.colorEditable && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-ink-body">Align</span>
                <select
                  value={style.align ?? ""}
                  disabled={!canWrite}
                  onChange={(e) => update({ align: (e.target.value || undefined) as TextStyle["align"] })}
                  className="mt-1 w-full rounded border border-edge bg-surface px-2 py-1.5 text-ink"
                >
                  <option value="">Default</option>
                  <option value="start">Start</option>
                  <option value="center">Center</option>
                  <option value="end">End</option>
                </select>
              </label>
              <label className="block">
                <span className="text-ink-body">Direction</span>
                <select
                  value={style.direction ?? ""}
                  disabled={!canWrite}
                  onChange={(e) => update({ direction: (e.target.value || undefined) as TextStyle["direction"] })}
                  className="mt-1 w-full rounded border border-edge bg-surface px-2 py-1.5 text-ink"
                >
                  <option value="">Default</option>
                  <option value="rtl">Right to left</option>
                  <option value="ltr">Left to right</option>
                  <option value="auto">Auto</option>
                </select>
              </label>
            </div>
            <div className="flex items-end gap-2">
              <label className="block flex-1">
                <span className="text-ink-body">Text color</span>
                <input
                  type="color"
                  value={style.colorHex ?? (layer === "captions" ? "#f2f3ee" : "#161713")}
                  disabled={!canWrite}
                  onChange={(e) => update({ colorHex: e.target.value })}
                  className="mt-1 block h-8 w-full rounded border border-edge bg-surface"
                />
              </label>
              <button
                type="button"
                disabled={!canWrite || !style.colorHex}
                onClick={() => update({ colorHex: undefined })}
                className="rounded border border-edge px-2 py-1.5 text-ink disabled:opacity-40"
              >
                Default color
              </button>
            </div>
          </>
        )}
        {warnings.length > 0 && (
          <ul role="alert" className="space-y-1 rounded border border-danger bg-ground p-2 text-danger">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
        {!canWrite && <p className="text-ink-muted">Read-only for the current role.</p>}
      </section>

      <section aria-labelledby="typo-library" className="rounded-lg border border-line bg-ground p-3">
        <h3 id="typo-library" className="mb-1 text-sm font-bold text-ink">
          Add a font
        </h3>
        {canManageFonts ? (
          <>
            <p className="mb-2 text-ink-muted">
              Link a .woff2, .woff, .ttf or .otf file over https, or a stylesheet from {FONT_CSS_HOSTS.join(", ")}. Or upload a font file
              (520 KB at most). Brand fonts stay locked as the defaults.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label className="col-span-2 block">
                <span className="text-ink-body">Font link</span>
                <input
                  type="url"
                  value={url}
                  placeholder="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700"
                  onChange={(e) => setUrl(e.target.value)}
                  className="mt-1 w-full rounded border border-edge bg-surface px-2 py-1.5 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-ink-body">Family name</span>
                <input
                  value={family}
                  placeholder="From the link or file"
                  onChange={(e) => setFamily(e.target.value)}
                  className="mt-1 w-full rounded border border-edge bg-surface px-2 py-1.5 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-ink-body">Script</span>
                <select
                  value={script}
                  onChange={(e) => setScript(e.target.value as FontScript)}
                  className="mt-1 w-full rounded border border-edge bg-surface px-2 py-1.5 text-ink"
                >
                  <option value="arabic">Arabic</option>
                  <option value="latin">Latin</option>
                  <option value="mono">Monospace</option>
                </select>
              </label>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || !url.trim()}
                onClick={() => void addFont(() => fontFromUrl(url, family, script))}
                className="inline-flex items-center gap-1 rounded bg-accent px-3 py-1.5 font-semibold text-accent-ink disabled:opacity-40"
              >
                <Link2 className="h-3.5 w-3.5" /> Add from link
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInput.current?.click()}
                className="inline-flex items-center gap-1 rounded border border-edge px-3 py-1.5 text-ink hover:border-accent disabled:opacity-40"
              >
                <Upload className="h-3.5 w-3.5" /> Upload font file
              </button>
              <input
                ref={fileInput}
                type="file"
                accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf"
                className="hidden"
                aria-label="Font file"
                onChange={(e) => onFile(e.target.files?.[0])}
              />
            </div>
          </>
        ) : (
          <p className="text-ink-muted">The owner and authors can add fonts to the library.</p>
        )}
        {msg && (
          <p role="status" className="mt-2 text-ink">
            {msg}
          </p>
        )}
      </section>
    </div>
  );
}
