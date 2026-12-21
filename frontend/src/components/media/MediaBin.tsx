"use client";

/**
 * The media bin panel (Camtasia parity, PR N): a project's video, audio, images and titles, the
 * shared library and favourites. Files are stored on this device by the local media store; the
 * bin saves only their records. Items go on the timeline with "Add to timeline" or by dragging
 * them onto the timeline panel.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AudioLines, Film, FolderOpen, Image as ImageIcon, Library, Package, Plus, Star, Trash2, Type, Upload, Wand2 } from "lucide-react";
import type { MediaItem, MediaKind, MediaLicenceKind } from "@/types/media";
import {
  KIND_LABELS,
  MEDIA_ACCEPT,
  MAX_MEDIA_BYTES,
  ORIGIN_LABELS,
  applyMediaGovernance,
  cleanFolder,
  cleanTags,
  fileIdFor,
  filterItems,
  folderTree,
  formatBytes,
  formatDuration,
  itemFromStoredFile,
  kindFromMime,
  referencedHashes,
  shareAcrossProjects,
  sortItems,
  storeSourceFor,
  titleItem,
  type BinScope,
  type BinSort,
} from "@/lib/media/bin";
import { LICENCE_LABELS, SOUND_SOURCES, isCleared } from "@/lib/media/licences";
import { TITLE_TEMPLATES, guessDirection, titleStyle, titleTemplate } from "@/lib/media/titleTemplates";
import { DEFAULT_STEP_OPTIONS, STEP_TRANSITIONS, planStepCapture, type StepTransition } from "@/lib/media/stepCapture";
import { appendItem, applyStepPlan } from "@/lib/media/timelineClips";
import { buildPackage, packageFileName, readPackage, PACKAGE_EXTENSION } from "@/lib/media/package";
import { getMediaStore } from "@/lib/media/localStore";
import { probeMedia } from "@/lib/media/probe";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import type { UserRole } from "@/types/auth";
import type { Scene } from "@/types/timeline";
import { createScene } from "@/lib/timeline";

/** dataTransfer type for dragging a bin item onto the timeline. */
export const MEDIA_DRAG_TYPE = "application/x-learn-studio-media";

interface Props {
  items: MediaItem[];
  /** The preset whose bin is shown. */
  projectId: string;
  projectName: string;
  role: UserRole;
  canManage: boolean;
  onSave: (item: MediaItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const KIND_ICON: Record<MediaKind, React.ComponentType<{ className?: string }>> = {
  video: Film,
  audio: AudioLines,
  image: ImageIcon,
  title: Type,
};

const input = "w-full rounded border border-edge bg-surface px-2 py-1 text-xs text-ink";
const btn = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-xs text-ink hover:border-accent disabled:opacity-50";

function download(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function MediaBin({ items, projectId, projectName, role, canManage, onSave, onDelete }: Props) {
  const studio = useStudioScene();
  const store = useMemo(() => getMediaStore(), []);
  const [scope, setScope] = useState<BinScope>("project");
  const [kind, setKind] = useState<MediaKind | "all">("all");
  const [folder, setFolder] = useState<string | undefined>(undefined);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<BinSort>("recent");
  const [picked, setPicked] = useState<string[]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [onDevice, setOnDevice] = useState<Set<string>>(new Set());
  const [dragOver, setDragOver] = useState(false);
  const [mode, setMode] = useState<"items" | "new-title" | "sound" | "steps">("items");
  const fileInput = useRef<HTMLInputElement>(null);
  const packageInput = useRef<HTMLInputElement>(null);

  const refreshDevice = useCallback(async () => {
    try {
      setOnDevice(new Set((await store.listMedia()).map((r) => r.sha256)));
    } catch {
      setOnDevice(new Set());
    }
  }, [store]);

  useEffect(() => {
    void refreshDevice();
  }, [refreshDevice]);

  const shown = useMemo(
    () => sortItems(filterItems(items, { scope, projectId, kind, folder, query }), sort),
    [items, scope, projectId, kind, folder, query, sort]
  );
  const folders = useMemo(() => folderTree(items.filter((i) => filterItems([i], { scope, projectId }).length)), [items, scope, projectId]);
  const focus = items.find((i) => i.id === focusId) ?? null;
  const pickedItems = items.filter((i) => picked.includes(i.id));

  const say = (msg: string) => {
    setStatus(msg);
    window.setTimeout(() => setStatus((s) => (s === msg ? null : s)), 6000);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      say(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const save = (item: MediaItem) => onSave(applyMediaGovernance(item, role));

  /** Stores files on this device and adds them to the bin. */
  const importFiles = (files: File[], extra: Partial<MediaItem> = {}) =>
    run(async () => {
      let added = 0;
      const refused: string[] = [];
      for (const file of files) {
        const fileKind = kindFromMime(file.type);
        if (!fileKind || file.size > MAX_MEDIA_BYTES) {
          refused.push(file.name);
          continue;
        }
        const origin = extra.origin ?? "upload";
        const probe = await probeMedia(file);
        const record = await store.putMedia(file, {
          name: file.name,
          source: storeSourceFor(origin),
          durationMs: probe.durationMs ?? null,
          width: probe.width ?? null,
          height: probe.height ?? null,
        });
        const existing = items.find((i) => i.id === record.sha256);
        const item = existing
          ? shareAcrossProjects(existing, scope === "library" ? null : projectId)
          : { ...itemFromStoredFile(record, { projectId: scope === "library" ? null : projectId, origin, thumbDataUrl: probe.thumbDataUrl, folder: folder ?? "" }), ...extra };
        await save(item);
        added++;
      }
      await refreshDevice();
      say(`${added} added${refused.length ? `; not taken: ${refused.join(", ")}` : ""}. Files stay on this device.`);
    });

  /** Edits the current scene as one undo step; makes the first scene when the lesson has none. */
  const editTimeline = (fn: (scene: Scene) => Scene): boolean => {
    if (!studio.canEdit || !studio.lesson) {
      say(studio.lesson ? "You can't edit this lesson's timeline." : "Pick a lesson first.");
      return false;
    }
    if (studio.scene) studio.editScene(fn);
    else studio.setVideo({ ...studio.video, scenes: [fn(createScene({ title: "Scene 1", presetId: studio.lesson.presetId }))] });
    return true;
  };

  const addToTimeline = (list: MediaItem[]) => {
    if (editTimeline((scene) => list.reduce((s, it) => appendItem(s, it), scene))) say(`Added ${list.length} to the timeline.`);
  };

  const remove = (item: MediaItem) =>
    run(async () => {
      if (!window.confirm(`Delete "${item.name}" from the bin?`)) return;
      await onDelete(item.id);
      const left = items.filter((i) => i.id !== item.id);
      const id = fileIdFor(item);
      // The file goes too, unless another record still uses it.
      if (id && item.sha256 && !referencedHashes(left).has(item.sha256)) await store.deleteMedia(id);
      setPicked((p) => p.filter((x) => x !== item.id));
      if (focusId === item.id) setFocusId(null);
      await refreshDevice();
    });

  const exportPackage = () =>
    run(async () => {
      const list = pickedItems.length ? pickedItems : shown;
      if (!list.length) return say("Nothing to package.");
      const name = `${projectName} assets`;
      const pkg = await buildPackage(name, list, async (it) => {
        const id = fileIdFor(it);
        return id ? ((await store.getMedia(id))?.blob ?? null) : null;
      });
      download(pkg.bytes, packageFileName(name));
      say(`Packaged ${pkg.manifest.items.length} items${pkg.missing.length ? `; files not on this device: ${pkg.missing.join(", ")}` : ""}.`);
    });

  const importPackage = (file: File) =>
    run(async () => {
      const pkg = await readPackage(file);
      for (const f of pkg.files) await store.putMedia(f.blob, { name: f.name, source: "upload", mime: f.mime });
      for (const item of pkg.items) {
        const existing = items.find((i) => i.id === item.id);
        await save(existing ? { ...existing, inLibrary: true } : item);
      }
      await refreshDevice();
      setScope("library");
      say(`Imported ${pkg.items.length} items into the library${pkg.rejected.length ? `; left out: ${pkg.rejected.map((r) => `${r.name} (${r.reason})`).join("; ")}` : ""}.`);
    });

  const toggle = (item: MediaItem, patch: Partial<MediaItem>) => run(() => save({ ...item, ...patch }));

  return (
    <div
      className={`flex h-full flex-col gap-2 text-xs ${dragOver ? "outline outline-2 outline-accent" : ""}`}
      onDragOver={(e) => {
        if (!canManage || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        setDragOver(false);
        if (!canManage || !e.dataTransfer.files.length) return;
        e.preventDefault();
        const files = [...e.dataTransfer.files];
        const pkg = files.find((f) => f.name.toLowerCase().endsWith(PACKAGE_EXTENSION));
        if (pkg) void importPackage(pkg);
        else void importFiles(files);
      }}
    >
      <div className="flex gap-1" role="tablist" aria-label="Media bin views">
        {(
          [
            ["project", "This project"],
            ["library", "Library"],
            ["favorites", "Favourites"],
          ] as [BinScope, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={scope === id}
            onClick={() => {
              setScope(id);
              setFolder(undefined);
              setPicked([]);
            }}
            className={`rounded px-2 py-1 ${scope === id ? "bg-accent text-accent-ink" : "bg-raised text-ink hover:text-accent"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-1">
        <input className={`${input} min-w-0 flex-1`} placeholder="Search names, folders, tags" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search the media bin" />
        <select className={`${input} w-auto`} value={kind} onChange={(e) => setKind(e.target.value as MediaKind | "all")} aria-label="Kind">
          <option value="all">All kinds</option>
          {(Object.keys(KIND_LABELS) as MediaKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABELS[k]}
            </option>
          ))}
        </select>
        <select className={`${input} w-auto`} value={sort} onChange={(e) => setSort(e.target.value as BinSort)} aria-label="Sort">
          <option value="recent">Newest</option>
          <option value="name">Name</option>
          <option value="size">Size</option>
          <option value="duration">Length</option>
        </select>
      </div>

      {canManage && (
        <div className="flex flex-wrap gap-1">
          <button type="button" className={btn} disabled={busy} onClick={() => fileInput.current?.click()}>
            <Upload className="h-3 w-3" /> Import
          </button>
          <button type="button" className={btn} onClick={() => setMode(mode === "new-title" ? "items" : "new-title")}>
            <Type className="h-3 w-3" /> New title
          </button>
          <button type="button" className={btn} onClick={() => setMode(mode === "sound" ? "items" : "sound")}>
            <AudioLines className="h-3 w-3" /> Music & sound
          </button>
          <button type="button" className={btn} disabled={!pickedItems.some((i) => i.kind === "image")} onClick={() => setMode(mode === "steps" ? "items" : "steps")}>
            <Wand2 className="h-3 w-3" /> Step capture
          </button>
          <button type="button" className={btn} disabled={busy} onClick={exportPackage} title="Save the picked items (or all shown) as a package">
            <Package className="h-3 w-3" /> Export package
          </button>
          <button type="button" className={btn} disabled={busy} onClick={() => packageInput.current?.click()}>
            <Package className="h-3 w-3" /> Import package
          </button>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept={MEDIA_ACCEPT}
            hidden
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              if (files.length) void importFiles(files);
            }}
          />
          <input
            ref={packageInput}
            type="file"
            accept={PACKAGE_EXTENSION}
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void importPackage(f);
            }}
          />
        </div>
      )}

      {mode === "new-title" && <NewTitleForm onCancel={() => setMode("items")} onCreate={(t) => run(async () => {
        await save(titleItem(t.templateId, t.heading, { projectId: scope === "library" ? null : projectId, subheading: t.subheading, direction: guessDirection(t.heading) }));
        setMode("items");
        say("Title added to the bin.");
      })} />}

      {mode === "sound" && <SoundForm onCancel={() => setMode("items")} onPick={(file, licence) => {
        setMode("items");
        void importFiles([file], { origin: "sound-library", licence, folder: "Music & sound", inLibrary: true });
      }} />}

      {mode === "steps" && (
        <StepForm
          count={pickedItems.filter((i) => i.kind === "image").length}
          titles={items.filter((i) => i.kind === "title" && filterItems([i], { scope, projectId }).length)}
          onCancel={() => setMode("items")}
          onCreate={(opts) => {
            const titles = opts.titleId ? items.filter((i) => i.id === opts.titleId) : [];
            const plan = planStepCapture(pickedItems, opts);
            if (!editTimeline((scene) => applyStepPlan(scene, plan, [...pickedItems, ...titles], studio.timeMs))) return;
            setMode("items");
            say(`Step capture: ${plan.clips.length} clips, ${formatDuration(plan.totalMs)} on a new track.`);
          }}
        />
      )}

      {folders.length > 0 && (
        <div className="flex flex-wrap gap-1" aria-label="Folders">
          <button type="button" onClick={() => setFolder(undefined)} className={`rounded px-1.5 py-0.5 ${folder === undefined ? "bg-raised text-accent" : "text-ink-muted"}`}>
            All folders
          </button>
          {folders.map((f) => (
            <button key={f} type="button" onClick={() => setFolder(f)} className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${folder === f ? "bg-raised text-accent" : "text-ink-muted"}`}>
              <FolderOpen className="h-3 w-3" />
              {f}
            </button>
          ))}
        </div>
      )}

      {picked.length > 0 && (
        <div className="flex items-center gap-2 rounded bg-raised px-2 py-1">
          <span className="text-ink-body">{picked.length} picked</span>
          <button type="button" className={btn} onClick={() => addToTimeline(pickedItems)}>
            <Plus className="h-3 w-3" /> Add to timeline
          </button>
          <button type="button" className="text-ink-muted hover:text-ink" onClick={() => setPicked([])}>
            Clear
          </button>
        </div>
      )}

      <ul className="grid min-h-0 flex-1 grid-cols-2 content-start gap-2 overflow-y-auto pe-1" aria-label="Media items">
        {shown.length === 0 && (
          <li className="col-span-2 rounded border border-dashed border-edge p-4 text-center text-ink-muted">
            {canManage ? "Drop video, audio or images here, or use Import. They stay on this device." : "Nothing here yet."}
          </li>
        )}
        {shown.map((item) => {
          const Icon = KIND_ICON[item.kind];
          const missing = item.sha256 ? !onDevice.has(item.sha256) : false;
          const isPicked = picked.includes(item.id);
          return (
            <li
              key={item.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(MEDIA_DRAG_TYPE, item.id);
                e.dataTransfer.effectAllowed = "copy";
              }}
              className={`group relative flex flex-col gap-1 rounded border p-1.5 ${focusId === item.id ? "border-accent" : "border-edge"} bg-surface`}
            >
              <button type="button" className="relative block aspect-video w-full overflow-hidden rounded bg-raised text-start" onClick={() => setFocusId(item.id)} aria-label={`Details of ${item.name}`}>
                {item.kind === "title" && item.title ? (
                  <TitleThumb item={item} />
                ) : item.thumbDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.thumbDataUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <Icon className="absolute inset-0 m-auto h-6 w-6 text-ink-muted" />
                )}
                {item.durationMs ? <span className="absolute bottom-1 end-1 rounded bg-surface/90 px-1 text-[10px] text-ink">{formatDuration(item.durationMs)}</span> : null}
              </button>
              <div className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={isPicked}
                  onChange={() => setPicked((p) => (isPicked ? p.filter((x) => x !== item.id) : [...p, item.id]))}
                  aria-label={`Pick ${item.name}`}
                />
                <span className="min-w-0 flex-1 truncate text-ink" title={item.name} dir="auto">
                  {item.name}
                </span>
                {canManage && (
                  <button type="button" onClick={() => toggle(item, { favorite: !item.favorite })} aria-label={item.favorite ? "Remove from favourites" : "Add to favourites"} aria-pressed={item.favorite}>
                    <Star className={`h-3.5 w-3.5 ${item.favorite ? "fill-accent text-accent" : "text-ink-muted"}`} />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1 text-[10px] text-ink-muted">
                <span>{ORIGIN_LABELS[item.origin]}</span>
                {item.bytes ? <span>· {formatBytes(item.bytes)}</span> : null}
                {item.inLibrary && (
                  <span className="inline-flex items-center gap-0.5">
                    · <Library className="h-2.5 w-2.5" /> library
                  </span>
                )}
                {item.aiGenerated && <span className="rounded bg-raised px-1 text-ink">مولّد بالذكاء الاصطناعي</span>}
                {missing && <span className="text-danger">· file not on this device</span>}
                {(item.kind === "audio" || item.kind === "video") && !isCleared(item) && <span>· licence not set</span>}
              </div>
            </li>
          );
        })}
      </ul>

      {focus && (
        <ItemDetails
          key={focus.id}
          item={focus}
          canManage={canManage}
          onClose={() => setFocusId(null)}
          onSave={(next) => run(() => save(next))}
          onDelete={() => remove(focus)}
          onAdd={() => addToTimeline([focus])}
        />
      )}

      <p className="text-[10px] text-ink-muted">
        {status ?? `Files are kept ${store.kind === "desktop" ? "in the Mac app's data folder" : store.kind === "opfs" ? "in this browser's private storage" : "in memory until the page closes"}; only their names and hashes are saved to the cloud.`}
      </p>
    </div>
  );
}

function TitleThumb({ item }: { item: MediaItem }) {
  const tpl = titleTemplate(item.title!.templateId);
  if (!tpl) return null;
  const css = titleStyle(tpl, 240);
  return (
    <div className="absolute inset-0" style={{ background: "var(--ground)" }}>
      <div style={css.box} dir={item.title!.direction}>
        <div style={css.heading} className="truncate">
          {item.title!.heading}
        </div>
        {item.title!.subheading && (
          <div style={css.subheading} className="truncate">
            {item.title!.subheading}
          </div>
        )}
      </div>
    </div>
  );
}

function NewTitleForm({ onCreate, onCancel }: { onCreate: (t: { templateId: string; heading: string; subheading?: string }) => void; onCancel: () => void }) {
  const [templateId, setTemplateId] = useState(TITLE_TEMPLATES[0].id);
  const [heading, setHeading] = useState("");
  const [subheading, setSubheading] = useState("");
  const tpl = titleTemplate(templateId)!;
  return (
    <form
      className="space-y-1.5 rounded border border-edge bg-raised p-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (heading.trim()) onCreate({ templateId, heading, subheading: subheading || undefined });
      }}
    >
      <select className={input} value={templateId} onChange={(e) => setTemplateId(e.target.value)} aria-label="Title template">
        {TITLE_TEMPLATES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}: {t.hint}
          </option>
        ))}
      </select>
      <input className={input} dir="auto" maxLength={tpl.headingMax} placeholder="Title text" value={heading} onChange={(e) => setHeading(e.target.value)} aria-label="Title text" />
      <input className={input} dir="auto" maxLength={tpl.subheadingMax} placeholder="Second line (optional)" value={subheading} onChange={(e) => setSubheading(e.target.value)} aria-label="Second line" />
      <div className="flex gap-1">
        <button type="submit" className={btn} disabled={!heading.trim()}>
          Add title
        </button>
        <button type="button" className={btn} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function SoundForm({ onPick, onCancel }: { onPick: (file: File, licence: MediaItem["licence"]) => void; onCancel: () => void }) {
  const [kind, setKind] = useState<MediaLicenceKind>("pixabay");
  const [sourceUrl, setSourceUrl] = useState("");
  const [author, setAuthor] = useState("");
  const [attribution, setAttribution] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const needsCredit = kind === "cc-by";
  const ok = file && /^https:\/\//.test(sourceUrl) && (!needsCredit || (author.trim() && attribution.trim()));
  return (
    <form
      className="space-y-1.5 rounded border border-edge bg-raised p-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok || !file) return;
        onPick(file, { kind, sourceUrl, ...(needsCredit ? { author, attribution } : {}) });
      }}
    >
      <p className="text-ink-body">Only music and sound effects whose licence allows reuse. The licence is kept with the file.</p>
      <ul className="list-disc ps-4 text-ink-muted">
        {SOUND_SOURCES.map((s) => (
          <li key={s.url}>
            <a href={s.url} target="_blank" rel="noreferrer" className="text-accent underline">
              {s.name}
            </a>
            : {s.note}
          </li>
        ))}
      </ul>
      <input className={input} type="file" accept="audio/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="Audio file" />
      <select className={input} value={kind} onChange={(e) => setKind(e.target.value as MediaLicenceKind)} aria-label="Licence">
        {(["pixabay", "cc0", "cc-by"] as MediaLicenceKind[]).map((k) => (
          <option key={k} value={k}>
            {LICENCE_LABELS[k]}
          </option>
        ))}
      </select>
      <input className={input} placeholder="https:// page the sound came from" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} aria-label="Source page" />
      {needsCredit && (
        <>
          <input className={input} placeholder="Author" value={author} onChange={(e) => setAuthor(e.target.value)} aria-label="Author" />
          <input className={input} placeholder='Credit line, e.g. "Click by A (CC BY 4.0)"' value={attribution} onChange={(e) => setAttribution(e.target.value)} aria-label="Credit line" />
        </>
      )}
      <div className="flex gap-1">
        <button type="submit" className={btn} disabled={!ok}>
          Add to library
        </button>
        <button type="button" className={btn} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function StepForm({
  count,
  titles,
  onCreate,
  onCancel,
}: {
  count: number;
  titles: MediaItem[];
  onCreate: (o: { holdMs: number; transition: StepTransition; transitionMs: number; order: "picked" | "name" | "taken"; titleId?: string }) => void;
  onCancel: () => void;
}) {
  const [holdS, setHoldS] = useState(DEFAULT_STEP_OPTIONS.holdMs / 1000);
  const [transition, setTransition] = useState<StepTransition>(DEFAULT_STEP_OPTIONS.transition);
  const [order, setOrder] = useState<"picked" | "name" | "taken">(DEFAULT_STEP_OPTIONS.order);
  const [titleId, setTitleId] = useState("");
  return (
    <form
      className="space-y-1.5 rounded border border-edge bg-raised p-2"
      onSubmit={(e) => {
        e.preventDefault();
        onCreate({ holdMs: holdS * 1000, transition, transitionMs: DEFAULT_STEP_OPTIONS.transitionMs, order, titleId: titleId || undefined });
      }}
    >
      <p className="text-ink-body">{count} screenshots become clips on a new track, starting at the playhead.</p>
      <label className="flex items-center gap-2">
        Each for
        <input className={`${input} w-16`} type="number" min={1} max={20} step={0.5} value={holdS} onChange={(e) => setHoldS(Number(e.target.value))} /> s
      </label>
      <select className={input} value={transition} onChange={(e) => setTransition(e.target.value as StepTransition)} aria-label="Transition">
        {STEP_TRANSITIONS.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
      <select className={input} value={order} onChange={(e) => setOrder(e.target.value as typeof order)} aria-label="Order">
        <option value="name">By name (Step 1, Step 2, ...)</option>
        <option value="taken">By when they were added</option>
        <option value="picked">As picked</option>
      </select>
      <select className={input} value={titleId} onChange={(e) => setTitleId(e.target.value)} aria-label="Opening title">
        <option value="">No opening title</option>
        {titles.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      <div className="flex gap-1">
        <button type="submit" className={btn} disabled={!count}>
          Make step video
        </button>
        <button type="button" className={btn} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function ItemDetails({
  item,
  canManage,
  onClose,
  onSave,
  onDelete,
  onAdd,
}: {
  item: MediaItem;
  canManage: boolean;
  onClose: () => void;
  onSave: (item: MediaItem) => void;
  onDelete: () => void;
  onAdd: () => void;
}) {
  const [draft, setDraft] = useState(item);
  const set = (patch: Partial<MediaItem>) => setDraft((d) => ({ ...d, ...patch }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(item);
  return (
    <section className="space-y-1.5 rounded border border-edge bg-raised p-2" aria-label="Item details">
      <div className="flex items-center justify-between">
        <strong className="text-ink">{KIND_LABELS[item.kind]} details</strong>
        <button type="button" className="text-ink-muted hover:text-ink" onClick={onClose}>
          Close
        </button>
      </div>
      <input className={input} dir="auto" disabled={!canManage} value={draft.name} onChange={(e) => set({ name: e.target.value })} aria-label="Name" />
      <input className={input} disabled={!canManage} placeholder="Folder, e.g. Intro/Screens" value={draft.folder} onChange={(e) => set({ folder: e.target.value })} onBlur={() => set({ folder: cleanFolder(draft.folder) })} aria-label="Folder" />
      <input
        className={input}
        disabled={!canManage}
        placeholder="Tags, comma separated"
        defaultValue={item.tags.join(", ")}
        onBlur={(e) => set({ tags: cleanTags(e.target.value.split(",")) })}
        aria-label="Tags"
      />
      {item.kind === "title" && draft.title && (
        <>
          <input className={input} dir="auto" disabled={!canManage} value={draft.title.heading} onChange={(e) => set({ title: { ...draft.title!, heading: e.target.value, direction: guessDirection(e.target.value) } })} aria-label="Title text" />
          <input className={input} dir="auto" disabled={!canManage} value={draft.title.subheading ?? ""} onChange={(e) => set({ title: { ...draft.title!, subheading: e.target.value || undefined } })} aria-label="Second line" />
        </>
      )}
      {item.kind !== "title" && (
        <div className="grid grid-cols-2 gap-1">
          <select className={input} disabled={!canManage || item.origin === "sound-library"} value={draft.licence.kind} onChange={(e) => set({ licence: { ...draft.licence, kind: e.target.value as MediaLicenceKind } })} aria-label="Licence">
            {(Object.keys(LICENCE_LABELS) as MediaLicenceKind[]).map((k) => (
              <option key={k} value={k}>
                {LICENCE_LABELS[k]}
              </option>
            ))}
          </select>
          <input className={input} disabled={!canManage} placeholder="https:// source" value={draft.licence.sourceUrl ?? ""} onChange={(e) => set({ licence: { ...draft.licence, sourceUrl: e.target.value || undefined } })} aria-label="Licence source" />
          {draft.licence.kind === "cc-by" && (
            <>
              <input className={input} disabled={!canManage} placeholder="Author" value={draft.licence.author ?? ""} onChange={(e) => set({ licence: { ...draft.licence, author: e.target.value || undefined } })} aria-label="Author" />
              <input className={input} disabled={!canManage} placeholder="Credit line" value={draft.licence.attribution ?? ""} onChange={(e) => set({ licence: { ...draft.licence, attribution: e.target.value || undefined } })} aria-label="Credit line" />
            </>
          )}
        </div>
      )}
      <p className="text-[10px] text-ink-muted">
        {[item.mime, formatBytes(item.bytes), item.width && item.height ? `${item.width}×${item.height}` : "", formatDuration(item.durationMs), item.sha256 ? `SHA-256 ${item.sha256.slice(0, 12)}…` : ""]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="flex flex-wrap gap-1">
        <button type="button" className={btn} onClick={onAdd}>
          <Plus className="h-3 w-3" /> Add to timeline
        </button>
        {canManage && (
          <>
            <button type="button" className={btn} disabled={!dirty} onClick={() => onSave(draft)}>
              Save
            </button>
            <button type="button" className={btn} onClick={() => onSave({ ...item, inLibrary: !item.inLibrary })} disabled={item.projectId === null}>
              <Library className="h-3 w-3" /> {item.inLibrary ? "Remove from library" : "Keep in library"}
            </button>
            <button type="button" className={`${btn} text-danger`} onClick={onDelete}>
              <Trash2 className="h-3 w-3" /> Delete
            </button>
          </>
        )}
      </div>
    </section>
  );
}
