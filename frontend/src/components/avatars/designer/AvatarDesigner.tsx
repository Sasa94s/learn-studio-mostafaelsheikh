"use client";

import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Dices, Download, FolderOpen, Pause, Play, Redo2, RotateCcw, SplitSquareHorizontal, Undo2 } from "lucide-react";
import type { AvatarProfile } from "@/types/avatar";
import { AvatarPortraitView } from "@/components/avatars/AvatarPortraitView";
import { Modal } from "@/components/project/ProjectDialogs";
import { downloadBlob } from "@/lib/export/encode";
import { validateAvatar } from "@/lib/avatars/library";
import { RECIPE_EXT, createDesignedAvatar, readRecipe, withDesign, writeRecipe } from "@/lib/avatars/designer/designedAvatar";
import { designView } from "@/lib/avatars/designer/draw";
import { previewFrame } from "@/lib/avatars/designer/previewTalk";
import { PLANNED, designOf, isShown, randomDesign, tabsOf, type AvatarDesign, type ChoiceSetting, type ColorSetting, type DesignFocus, type DesignValue, type Setting, type SliderSetting } from "@/lib/avatars/designer/settings";
import { STARTERS } from "@/lib/avatars/designer/starters";
import { FIGURE_STARTERS } from "@/lib/figures";
import { FigurePoses } from "@/components/figures/FigurePoses";
import { useDesignHistory } from "./useDesignHistory";

const button = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1.5 font-semibold text-ink hover:border-accent disabled:opacity-40";
const START = "start";

interface Props {
  /** The avatar to change, or null for a new one. */
  avatar: AvatarProfile | null;
  /** The library's other designed avatars, to start a new one from. */
  others: AvatarProfile[];
  onSave: (avatar: AvatarProfile) => Promise<void>;
  onClose: () => void;
}

/** Runs the preview's clock. It stops when nobody can see it. */
function useClock(running: boolean): number {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      // A picture every 30 ms is enough for a drawing, and leaves time for the tiles.
      if (now - last >= 30) {
        const by = Math.min(now - last, 100);
        last = now;
        setMs((t) => t + by);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);
  return ms;
}

/** The avatar itself, breathing and blinking, and saying a line without sound. */
function Live({ avatar, talking }: { avatar: AvatarProfile; talking: boolean }) {
  const ms = useClock(talking);
  return <AvatarPortraitView avatar={avatar} compact className="h-full w-full" faceFrame={previewFrame(ms, talking)} faceTimeMs={ms} />;
}

function Picture({ design, focus, label, className }: { design: AvatarDesign; focus: DesignFocus; label: string; className: string }) {
  const src = useMemo(() => designView(design, focus), [design, focus]);
  // eslint-disable-next-line @next/next/no-img-element -- a drawing made on the device
  return <img src={src} alt={label} draggable={false} className={`select-none object-contain ${className}`} />;
}

const withValue = (design: AvatarDesign, id: string, v: DesignValue): AvatarDesign => ({ ...design, values: { ...design.values, [id]: v } });

function Choice({ setting, design, onPick }: { setting: ChoiceSetting; design: AvatarDesign; onPick: (v: string) => void }) {
  // The tiles follow a moving slider when there is time for them.
  const shown = useDeferredValue(design);
  const value = design.values[setting.id];
  return (
    <fieldset>
      <legend className="mb-1 font-semibold text-ink">{setting.label}</legend>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(98px,1fr))] gap-1.5">
        {setting.options.map((o) => (
          <label
            key={o.id}
            className={`relative cursor-pointer overflow-hidden rounded-lg border-2 bg-raised text-center focus-within:outline focus-within:outline-2 focus-within:outline-accent ${value === o.id ? "border-accent" : "border-transparent hover:border-edge"}`}
          >
            <input type="radio" name={`design-${setting.id}`} value={o.id} checked={value === o.id} onChange={() => onPick(o.id)} className="sr-only" />
            <Tile design={shown} id={setting.id} option={o.id} focus={setting.focus} />
            <span className="block px-1 py-0.5 text-[11px] leading-tight text-ink">
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** One option on the avatar being designed, close to where it shows. */
const Tile = React.memo(function Tile({ design, id, option, focus }: { design: AvatarDesign; id: string; option: string; focus: DesignFocus }) {
  const picture = useMemo(() => withValue(design, id, option), [design, id, option]);
  return <Picture design={picture} focus={focus} label="" className={`pointer-events-none w-full ${focus === "eyes" ? "aspect-[25/17]" : "aspect-square"}`} />;
});

function Color({ setting, design, onPick }: { setting: ColorSetting; design: AvatarDesign; onPick: (v: string, dragging?: boolean) => void }) {
  const value = String(design.values[setting.id]);
  const own = value !== "" && !setting.swatches.includes(value);
  const ring = (on: boolean) => (on ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "");
  return (
    <fieldset>
      <legend className="mb-1.5 font-semibold text-ink">{setting.label}</legend>
      <div className="flex flex-wrap items-center gap-2">
        {setting.auto && (
          <button type="button" aria-pressed={value === ""} onClick={() => onPick("")} className={`rounded-full border border-edge bg-raised px-2.5 py-1 text-ink ${ring(value === "")}`}>
            {setting.auto}
          </button>
        )}
        {setting.swatches.map((c) => (
          <button key={c} type="button" title={c} aria-label={`${setting.label} ${c}`} aria-pressed={value === c} onClick={() => onPick(c)} className={`h-7 w-7 rounded-full border border-edge ${ring(value === c)}`} style={{ background: c }} />
        ))}
        <label className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-edge bg-raised py-0.5 pl-1 pr-2.5 text-ink ${ring(own)}`}>
          <input type="color" value={value || setting.swatches[0]} onChange={(e) => onPick(e.target.value, true)} aria-label={`${setting.label}, any color`} className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0" />
          Any color
        </label>
      </div>
    </fieldset>
  );
}

function Slider({ setting, design, onPick }: { setting: SliderSetting; design: AvatarDesign; onPick: (v: number, dragging?: boolean) => void }) {
  const value = Number(design.values[setting.id]);
  return (
    <div className="flex items-center gap-2">
      <label className="flex min-w-0 flex-1 items-center gap-2">
        <span className="w-28 shrink-0 text-ink-body">{setting.label}</span>
        <input type="range" min={setting.min} max={setting.max} value={value} onChange={(e) => onPick(Number(e.target.value), true)} className="min-w-0 flex-1 accent-[var(--accent)]" />
        <span className="w-8 text-right font-mono text-ink-muted">{value}</span>
      </label>
      <button type="button" aria-label={`Reset ${setting.label.toLowerCase()}`} disabled={value === setting.default} onClick={() => onPick(setting.default)} className="rounded p-1 text-ink-muted hover:text-ink disabled:opacity-0">
        <RotateCcw className="h-3 w-3" />
      </button>
    </div>
  );
}

/** Around zero means a shape to tune; the others say how strong the option above them is. */
const tunes = (s: Setting) => s.type === "slider" && s.min < 0;

export function AvatarDesigner({ avatar, others, onSave, onClose }: Props) {
  const [start] = useState(() => avatar ?? createDesignedAvatar(STARTERS[0].design));
  const [name, setName] = useState(avatar?.name ?? "");
  const [neon, setNeon] = useState(avatar?.palette === "neon");
  const [tabId, setTabId] = useState(avatar ? tabsOf(avatar.design?.base)[0].id : START);
  const { design, change, undo, redo, canUndo, canRedo } = useDesignHistory(start.design ?? designOf());
  const [before, setBefore] = useState(false);
  const [talking, setTalking] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [closeUp, setCloseUp] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const original = start.design ?? design;
  const shown = before ? original : design;
  const tabs = tabsOf(design.base);
  // A tab of the other kind of avatar falls back to the ready ones.
  const tab = tabs.find((t) => t.id === tabId);
  const focus = tab?.focus ?? "figure";
  const profile = useMemo(() => withDesign(start, shown), [start, shown]);
  const dirty = canUndo || (avatar ? name !== avatar.name || neon !== (avatar.palette === "neon") : name !== "");

  const set = (s: Setting) => (v: DesignValue, dragging = false) => change(withValue(design, s.id, v), dragging ? s.id : undefined);
  const close = () => (dirty && !leaving ? setLeaving(true) : onClose());

  const save = async () => {
    const next: AvatarProfile = { ...withDesign(start, design), name: name.trim(), palette: neon ? "neon" : "brand", updatedAt: new Date().toISOString() };
    const problems = validateAvatar(next);
    if (problems.length) return setProblem(problems.join(" "));
    setSaving(true);
    setProblem(null);
    try {
      await onSave(next);
      onClose();
    } catch (err) {
      setProblem(`Not saved: ${err instanceof Error ? err.message : String(err)}`);
      setSaving(false);
    }
  };

  const openRecipe = async (picked: File | undefined) => {
    if (!picked) return;
    try {
      const recipe = readRecipe(await picked.text());
      change(recipe.design);
      if (!name) setName(recipe.name);
      setProblem(null);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z") return;
    // Undo in the name field is the field's own.
    if (e.target instanceof HTMLInputElement && e.target.type === "text") return;
    e.preventDefault();
    e.stopPropagation();
    if (e.shiftKey) redo();
    else undo();
  };

  const near = closeUp && focus !== "figure";
  const live = <Live avatar={profile} talking={talking} />;

  const settings = tab?.settings.filter((s) => isShown(s, design)) ?? [];
  const row = (s: Setting) => {
    switch (s.type) {
      case "choice":
        return <Choice key={s.id} setting={s} design={design} onPick={set(s)} />;
      case "color":
        return <Color key={s.id} setting={s} design={design} onPick={set(s)} />;
      case "slider":
        return <Slider key={s.id} setting={s} design={design} onPick={set(s)} />;
      case "switch":
        return (
          <label key={s.id} className="flex items-center gap-2 font-semibold text-ink">
            <input type="checkbox" checked={design.values[s.id] === true} onChange={(e) => set(s)(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
            {s.label}
          </label>
        );
    }
  };

  const ready: { id: string; name: string; design: AvatarDesign }[] = [...STARTERS, ...others.flatMap((a) => (a.design ? [{ id: a.id, name: a.name, design: a.design }] : []))];

  return createPortal(
    <Modal title={avatar ? `Design ${avatar.name}` : "Design an avatar"} huge onClose={close}>
      <div className="grid gap-4 md:grid-cols-[minmax(260px,5fr)_7fr]" onKeyDown={onKeyDown}>
        <div className="space-y-2 md:sticky md:top-0 md:self-start">
          <div className="relative aspect-[30/31] w-full overflow-hidden rounded-xl border border-line bg-ground" data-testid="designer-preview">
            {near ? (
              <>
                <Picture design={shown} focus={focus} label={`Close view of the ${tab!.label.toLowerCase()}`} className="h-full w-full" />
                <button type="button" onClick={() => setCloseUp(false)} aria-label="Show the whole avatar" className="absolute bottom-2 right-2 h-[30%] w-[29%] overflow-hidden rounded-lg border border-edge bg-raised shadow-brand hover:border-accent">
                  {live}
                </button>
              </>
            ) : (
              <>
                {live}
                {focus !== "figure" && (
                  <button type="button" onClick={() => setCloseUp(true)} aria-label={`Look closely at the ${tab!.label.toLowerCase()}`} className="absolute bottom-2 right-2 h-[24%] w-[24%] overflow-hidden rounded-lg border border-edge bg-raised shadow-brand hover:border-accent">
                    <Picture design={shown} focus={focus} label="" className="h-full w-full" />
                  </button>
                )}
              </>
            )}
            {before && <span className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 font-semibold text-white">Before</span>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={button} disabled={!canUndo} onClick={undo}>
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </button>
            <button type="button" className={button} disabled={!canRedo} onClick={redo}>
              <Redo2 className="h-3.5 w-3.5" /> Redo
            </button>
            <button type="button" className={button} aria-pressed={before} disabled={!canUndo} onClick={() => setBefore(!before)}>
              <SplitSquareHorizontal className="h-3.5 w-3.5" /> {before ? "Show after" : "Show before"}
            </button>
            <button type="button" className={button} onClick={() => setTalking(!talking)}>
              {talking ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {talking ? "Stop talking" : "Talk"}
            </button>
            <button type="button" className={button} onClick={() => change(randomDesign(Math.random, {}, design.base))}>
              <Dices className="h-3.5 w-3.5" /> Surprise me
            </button>
          </div>
          <label className="block">
            <span className="text-ink-muted">Name</span>
            <input type="text" value={name} maxLength={120} placeholder="Give the avatar a name" onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded border border-edge bg-ground px-2.5 py-1.5 text-ink" />
          </label>
          <label className="flex items-center gap-2 text-ink-body">
            <input type="checkbox" checked={neon} onChange={(e) => setNeon(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
            Allow blue and purple (neon palette)
          </label>
          {problem && (
            <p role="alert" className="rounded border border-danger/50 bg-raised px-3 py-2 text-danger">
              {problem}
            </p>
          )}
          {leaving ? (
            <div role="alert" className="flex flex-wrap items-center gap-2 rounded border border-edge bg-raised px-3 py-2">
              <span className="flex-1 text-ink">Close without saving your changes?</span>
              <button type="button" className={button} onClick={onClose}>
                Discard changes
              </button>
              <button type="button" className={button} onClick={() => setLeaving(false)}>
                Keep designing
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              <button type="button" disabled={saving} onClick={() => void save()} className="rounded bg-accent px-4 py-1.5 font-semibold text-accent-ink disabled:opacity-50">
                {saving ? "Saving…" : "Save avatar"}
              </button>
              <button type="button" className={button} onClick={() => file.current?.click()}>
                <FolderOpen className="h-3.5 w-3.5" /> Open recipe…
              </button>
              <button type="button" className={button} onClick={() => downloadBlob(new Blob([writeRecipe(name.trim() || "New avatar", design)], { type: "application/json" }), `${(name.trim() || "avatar").replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}${RECIPE_EXT}`)}>
                <Download className="h-3.5 w-3.5" /> Save recipe
              </button>
              <input
                ref={file}
                type="file"
                accept=".json,application/json"
                className="hidden"
                aria-label="Open an avatar recipe"
                onChange={(e) => {
                  void openRecipe(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
          )}
        </div>

        <div className="min-w-0">
          <div role="tablist" aria-label="Parts of the avatar" className="mb-3 flex flex-wrap gap-1">
            {[{ id: START, label: "Ready faces" }, ...tabs].map((t) => (
              <button key={t.id} type="button" role="tab" id={`design-tab-${t.id}`} aria-selected={(tab ? tabId : START) === t.id} aria-controls="design-panel" onClick={() => setTabId(t.id)} className={`rounded-full px-3 py-1.5 font-semibold ${(tab ? tabId : START) === t.id ? "bg-accent text-accent-ink" : "bg-raised text-ink-body hover:text-ink"}`}>
                {t.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" id="design-panel" aria-labelledby={`design-tab-${tab ? tabId : START}`} className="space-y-4">
            {tab ? (
              <>
                {settings.filter((s) => !tunes(s)).map(row)}
                {settings.some(tunes) && (
                  <fieldset className="space-y-1 rounded-lg border border-line px-3 pb-3 pt-1">
                    <legend className="px-1 font-semibold text-ink">Fine tuning</legend>
                    {settings.filter(tunes).map(row)}
                  </fieldset>
                )}
                {design.base === "figure" && tab.id === "pose" && <FigurePoses design={design} />}
              </>
            ) : (
              <>
                <p className="text-ink-muted">Start from a face you like, then change any part of it.</p>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2">
                  {ready.map((r) => (
                    <button key={r.id} type="button" onClick={() => change(r.design)} className="overflow-hidden rounded-lg border-2 border-transparent bg-raised text-center hover:border-edge">
                      <Picture design={r.design} focus="figure" label="" className="aspect-[30/31] w-full" />
                      <span className="block truncate px-1 py-1 text-ink">{r.name}</span>
                    </button>
                  ))}
                </div>
                <h3 className="font-semibold text-ink">Simple figures</h3>
                <p className="text-ink-muted">A whole figure with a round head and a few face marks, for picture stories. It stands, sits, points, pushes and walks.</p>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2">
                  {FIGURE_STARTERS.map((r) => (
                    <button key={r.id} type="button" onClick={() => change(r.design)} className="overflow-hidden rounded-lg border-2 border-transparent bg-raised text-center hover:border-edge">
                      <Picture design={r.design} focus="figure" label="" className="aspect-[30/31] w-full" />
                      <span className="block truncate px-1 py-1 text-ink">{r.name}</span>
                    </button>
                  ))}
                </div>
                <details className="rounded-lg border border-line px-3 py-2 text-ink-body">
                  <summary className="cursor-pointer font-semibold text-ink">Coming to the designer</summary>
                  <ul className="mt-2 list-disc space-y-1 pl-4">
                    {PLANNED.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </details>
              </>
            )}
          </div>
        </div>
      </div>
    </Modal>,
    document.body
  );
}
