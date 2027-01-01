"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import type { StudioProject } from "@/types/project";
import type { Series, SeriesPart } from "@/types/series";
import { loadSeries, saveSeries } from "@/lib/series/store";
import { MAX_CAPTION, MAX_PART_TITLE, MAX_SERIES, MAX_SERIES_NAME, addPart, createSeries, movePart, parseHashtags, partHandoff, partPostText, removePart, updatePart } from "@/lib/series/series";
import { card, field, ghost, linkButton, primary } from "@/components/social/ui";
import { CloudBackup } from "./CloudBackup";
import { DEFAULT_STORY_FRAME } from "@/lib/storyFrame/settings";
import { drawStoryFrame } from "@/lib/storyFrame/draw";
import type { StoryFrameSettings } from "@/lib/storyFrame/types";
import type { BlueprintPreset } from "@/types/blueprint";
import { partFrame, presetWithPartFrame, setSeriesFrame } from "@/lib/series/series";

interface Props {
  /** Whose series these are on this device. */
  scope: string;
  /** The projects this device has, open or saved. */
  projects: StudioProject[];
  /** Puts a text in the New post composer (it asks first when the composer has text). */
  onUseText: (text: string) => void;
  /** Opens the media picker on a project, to add its video to the post. */
  onPickProject: (projectId: string) => void;
  /** Says why something was refused, or null. */
  onError: (message: string | null) => void;
  /** Writes a project's preset, when the project is open in a tab. Returns false when it is not. */
  onApplyPreset: (projectId: string, preset: BlueprintPreset) => boolean;
}

/** A picture of one part's frame, drawn with the same code the export uses. */
function FrameThumb({ frame, label }: { frame: StoryFrameSettings; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx || !ref.current) return;
    const { width: w, height: h } = ref.current;
    ctx.clearRect(0, 0, w, h);
    // Late in the intro, so every tile is in.
    drawStoryFrame(ctx, 60_000, frame, { x: 0, y: 0, w, h });
  }, [frame]);
  return <canvas ref={ref} width={180} height={320} role="img" aria-label={label} className="h-64 w-auto rounded border border-line" />;
}

/** Series: the parts of a series in order, each with its project, caption and hashtags. Nothing is posted from here. */
export function SeriesView({ scope, projects, onUseText, onPickProject, onError, onApplyPreset }: Props) {
  const [list, setList] = useState<Series[]>(() => loadSeries(scope));
  const [selected, setSelected] = useState<string | null>(list[0]?.id ?? null);
  const [newName, setNewName] = useState("");
  const [partTitle, setPartTitle] = useState("");
  const [partProject, setPartProject] = useState("");
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    setSaveFailed(!saveSeries(scope, list));
  }, [list, scope]);

  const series = list.find((s) => s.id === selected) ?? null;
  const change = (fn: (s: Series) => Series) => setList((l) => l.map((s) => (s.id === selected ? fn(s) : s)));
  const projectOf = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const create = () => {
    if (!newName.trim() || list.length >= MAX_SERIES) return;
    const s = createSeries(newName);
    setList((l) => [...l, s]);
    setSelected(s.id);
    setNewName("");
  };

  const add = () => {
    if (!series) return;
    const project = partProject ? projects.find((p) => p.id === partProject) ?? null : null;
    change((s) => addPart(s, { title: partTitle, project }));
    setPartTitle("");
    setPartProject("");
  };

  const use = (part: SeriesPart) => {
    if (!series) return;
    try {
      const { text } = partHandoff(series, part, projects);
      onError(null);
      onUseText(text);
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    }
  };

  /** Writes the part's frame to its project, when the project is open in a tab (its edits are kept with the tab). */
  const applyFrame = (part: SeriesPart) => {
    if (!series) return;
    const project = part.projectId ? projects.find((p) => p.id === part.projectId) ?? null : null;
    if (!project) return onError("This part has no project on this device.");
    try {
      const preset = presetWithPartFrame(series, part, project);
      if (!onApplyPreset(project.id, preset)) return onError(`Open "${project.name}" in a tab first, then put its frame on.`);
      onError(null);
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[16rem_1fr]">
      <section className={`${card} space-y-3`} aria-label="Series">
        <h2 className="font-semibold">Series</h2>
        {list.length === 0 && <p className="text-ink-muted">No series yet. Name the first one below.</p>}
        <ul className="space-y-1">
          {list.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                aria-current={s.id === selected ? "true" : undefined}
                onClick={() => setSelected(s.id)}
                className={`w-full truncate rounded px-2 py-1.5 text-start ${s.id === selected ? "bg-raised font-semibold text-ink" : "text-ink-body hover:bg-raised"}`}
                dir="auto"
              >
                {s.name} <span className="text-ink-muted">· {s.parts.length}</span>
              </button>
            </li>
          ))}
        </ul>
        <form
          className="space-y-2 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <label className="block">
            <span className="text-ink-muted">New series</span>
            <input className={field} dir="auto" maxLength={MAX_SERIES_NAME} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name of the series" />
          </label>
          <button type="submit" className={ghost} disabled={!newName.trim() || list.length >= MAX_SERIES}>Create series</button>
        </form>
        {saveFailed && <p className="text-danger">This browser would not keep the series, so they last only until it closes.</p>}
        <CloudBackup scope={scope} list={list} onMerged={setList} />
      </section>

      {!series ? (
        <section className={card}>
          <p className="text-ink-body">Pick a series, or create one. Each part is one video, numbered in order, with its own caption and hashtags.</p>
        </section>
      ) : (
        <div className="space-y-4">
          <section className={card}>
            <label className="block">
              <span className="mb-1 block font-semibold">Name</span>
              <input
                className={field}
                dir="auto"
                maxLength={MAX_SERIES_NAME}
                value={series.name}
                onChange={(e) => change((s) => ({ ...s, name: e.target.value }))}
                onBlur={(e) => change((s) => ({ ...s, name: e.target.value.trim() || "Untitled series" }))}
              />
            </label>
            <label className="mt-3 flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={!!series.frame?.enabled}
                onChange={(e) => change((s) => setSeriesFrame(s, e.target.checked ? { ...DEFAULT_STORY_FRAME, enabled: true } : null))}
              />
              <span>Shared frame: every part is upright, with the series name on top, the episode name in quotes and the part number as tiles.</span>
            </label>
            {series.frame && (
              <div className="mt-3 flex flex-wrap gap-3" aria-label="Frame preview">
                {series.parts.slice(0, 2).map((part) => {
                  const f = partFrame(series, part);
                  return f ? <FrameThumb key={part.id} frame={f} label={`Frame of part ${part.number}`} /> : null;
                })}
                {series.parts.length === 0 && <p className="text-ink-muted">Add a part to see its frame here.</p>}
              </div>
            )}
          </section>

          <section className={`${card} space-y-2`} aria-label="Parts">
            <h2 className="font-semibold">Parts</h2>
            {series.parts.length === 0 && <p className="text-ink-muted">No parts yet. Add the first one below.</p>}
            <ol className="space-y-3">
              {series.parts.map((part, i) => (
                <li key={part.id} className="rounded-lg border border-line p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-raised px-2 py-0.5 font-bold">Part {part.number}</span>
                    <input
                      className={`${field} min-w-0 flex-1`}
                      dir="auto"
                      maxLength={MAX_PART_TITLE}
                      aria-label={`Title of part ${part.number}`}
                      value={part.title}
                      onChange={(e) => change((s) => updatePart(s, part.id, { title: e.target.value }))}
                      placeholder="Title of this part"
                    />
                    <button type="button" className={linkButton} disabled={i === 0} aria-label={`Move part ${part.number} up`} onClick={() => change((s) => movePart(s, part.id, -1))}><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button type="button" className={linkButton} disabled={i === series.parts.length - 1} aria-label={`Move part ${part.number} down`} onClick={() => change((s) => movePart(s, part.id, 1))}><ArrowDown className="h-3.5 w-3.5" /></button>
                    <button type="button" className={linkButton} aria-label={`Remove part ${part.number}`} onClick={() => change((s) => removePart(s, part.id))}><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                  <p className="mt-1 text-ink-muted">
                    {part.projectId && projectOf.has(part.projectId) ? `Video: ${projectOf.get(part.projectId)!.name}` : part.projectName ? `Video: ${part.projectName} (no longer on this device)` : "No video yet"}
                    {part.projectId && projectOf.has(part.projectId) && (
                      <>
                        {" "}
                        <button type="button" className={linkButton} onClick={() => onPickProject(part.projectId!)}>Add its video to a post</button>
                      </>
                    )}
                  </p>
                  <div className="mt-2 grid gap-2">
                    <label className="block">
                      <span className="text-ink-muted">Caption</span>
                      <textarea
                        className={`${field} text-sm`}
                        rows={3}
                        dir="auto"
                        maxLength={MAX_CAPTION}
                        aria-label={`Caption of part ${part.number}`}
                        value={part.caption}
                        onChange={(e) => change((s) => updatePart(s, part.id, { caption: e.target.value }))}
                      />
                    </label>
                    <label className="block">
                      <span className="text-ink-muted">Hashtags, with spaces or commas between</span>
                      <input
                        className={field}
                        dir="auto"
                        aria-label={`Hashtags of part ${part.number}`}
                        defaultValue={part.hashtags.join(" ")}
                        onBlur={(e) => change((s) => updatePart(s, part.id, { hashtags: parseHashtags(e.target.value) }))}
                      />
                    </label>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button type="button" className={ghost} onClick={() => use(part)}>Use in New post</button>
                    {series.frame && part.projectId && (
                      <button type="button" className={ghost} onClick={() => applyFrame(part)}>Put this part&apos;s frame on its project</button>
                    )}
                    <span className="text-ink-muted" dir="auto">{partPostText(series, part).split("\n\n")[0]}</span>
                  </div>
                </li>
              ))}
            </ol>
            <div className="grid gap-2 border-t border-line pt-3 sm:grid-cols-[1fr_1fr_auto]">
              <input className={field} dir="auto" maxLength={MAX_PART_TITLE} aria-label="Title of the new part" value={partTitle} onChange={(e) => setPartTitle(e.target.value)} placeholder="Title of the new part" />
              <select className={field} aria-label="Video of the new part" value={partProject} onChange={(e) => setPartProject(e.target.value)}>
                <option value="">No video yet</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
              <button type="button" className={primary} onClick={add}>Add part</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
