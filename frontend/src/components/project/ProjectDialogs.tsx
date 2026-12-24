"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { FilePlus2, FolderOpen, Upload, X } from "lucide-react";
import { WindowButtons } from "@/components/workspace/WindowButtons";
import { useWindowMode } from "@/components/workspace/useWindowMode";
import type { AvatarProfile } from "@/types/avatar";
import type { BlueprintPreset, ContentSourceType } from "@/types/blueprint";
import type { StageTheme } from "@/types/theme";
import type { StudioProject } from "@/types/project";
import { StagePreview } from "@/components/blueprint/StagePreview";
import { MAX_PROJECT_NAME } from "@/lib/project/project";
import { PROJECT_EXT } from "@/lib/stage/projectFile";
import { allTemplates, applyTemplate, type CustomTemplate } from "@/lib/stage/templates";
import { loadCustomTemplates } from "@/lib/stage/templateStore";
import { THEMES, resolveTheme, themeAvatar } from "@/lib/themes/themes";
import type { Projects } from "./useProjects";

const ghost = "rounded border border-edge px-3 py-1.5 text-ink hover:border-accent disabled:opacity-40";
const primary = "rounded bg-accent px-3 py-1.5 font-semibold text-accent-ink disabled:opacity-40";
const link = "rounded px-1.5 py-0.5 text-ink-body hover:bg-raised hover:text-ink disabled:opacity-40";

/** The stage is drawn at this width and scaled down, because its small text has a minimum size. */
const THUMB_W = 640;

/** A small, still picture of a stage. */
function Thumb({ preset, theme, avatars, templates, tone = "light", source = "human-supervised" }: {
  preset: BlueprintPreset;
  theme: StageTheme;
  avatars: AvatarProfile[];
  templates: CustomTemplate[];
  tone?: "light" | "dark";
  source?: ContentSourceType;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / THUMB_W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The stage takes 48% of its box when vertical and 75% when square (StagePreview), so it is taller than 16:9.
  const fit = { "16:9": 1, "9:16": 360 / 546, "1:1": 360 / 480 }[preset.primaryChar.aspectRatio] ?? 1;
  return (
    <div ref={box} className="pointer-events-none relative aspect-video overflow-hidden rounded bg-ground" aria-hidden>
      <div className="absolute left-1/2 top-1/2" style={{ width: THUMB_W, transform: `translate(-50%, -50%) scale(${scale * fit})` }}>
        <StagePreview
          preset={preset}
          templates={templates}
          previewTheme={tone}
          previewSource={source}
          reducedMotion
          primaryAvatar={themeAvatar(preset, theme, "primary-human-3d", avatars)}
          secondaryAvatar={themeAvatar(preset, theme, "secondary-cartoon-3d", avatars)}
          theme={theme}
        />
      </div>
    </div>
  );
}

export function Modal({ title, wide, huge, onClose, children }: { title: string; wide?: boolean; /** Wider still, for a work area with a preview beside its settings. */ huge?: boolean; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!box.current?.contains(document.activeElement)) box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
      if (e.key !== "Tab" || !box.current) return;
      // Keep the keyboard inside the dialog.
      const all = [...box.current.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href]")].filter((el) => !(el as HTMLButtonElement).disabled && el.offsetParent);
      const [first, last] = [all[0], all[all.length - 1]];
      if (!first) return;
      if (e.shiftKey ? document.activeElement === first || document.activeElement === box.current : document.activeElement === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, []);
  // A big dialog is a work area (the voice wizard, a post): it can fill the window or the screen.
  const [mode, setMode] = useWindowMode();
  const big = mode !== "normal";
  return (
    <div className={`fixed inset-0 z-[150] flex items-center justify-center bg-black/50 ${big ? "" : "p-4"}`} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-dialog-title"
        className={`w-full overflow-y-auto border-edge bg-surface p-4 text-xs text-ink shadow-brand outline-none ${big ? "h-full" : `max-h-full rounded-xl border ${huge ? "h-full max-w-6xl" : wide ? "max-w-3xl" : "max-w-sm"}`}`}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="project-dialog-title" className="min-w-0 flex-1 text-sm font-bold">{title}</h2>
          {(wide || huge) && <WindowButtons name={title} mode={mode} onMode={setMode} minimize={false} className="rounded p-1 hover:bg-raised" />}
          <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 hover:bg-raised">
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function OpenFileButton({ projects, className }: { projects: Projects; className: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={`inline-flex items-center gap-1.5 ${className}`} onClick={() => input.current?.click()}>
        <Upload className="h-3.5 w-3.5" /> Open a file…
      </button>
      <input
        ref={input}
        type="file"
        aria-label="Open a project file"
        accept={`${PROJECT_EXT},application/zip`}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          projects.setDialog(null);
          projects.openFile(file);
        }}
      />
    </>
  );
}

interface ListProps {
  projects: Projects;
  avatars: AvatarProfile[];
  canWrite: boolean;
  /** The track's theme of a project's lesson. */
  themeOf: (project: StudioProject) => string | undefined;
}

/** The projects on this device, with a picture of each stage. */
function ProjectGrid({ projects, avatars, canWrite, themeOf }: ListProps) {
  const templates = useMemo(loadCustomTemplates, []);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  if (!projects.library.length) return <p className="py-6 text-center text-ink-muted">No saved projects on this device yet.</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {projects.library.map((p) => {
        const isOpen = projects.tabs.some((t) => t.project.id === p.id);
        return (
          <li key={p.id} className={`rounded-lg border p-2 ${isOpen ? "border-accent bg-raised" : "border-line hover:border-accent"}`}>
            <button
              type="button"
              className="block w-full text-start"
              onClick={() => {
                projects.setDialog(null);
                projects.openById(p.id);
              }}
            >
              <Thumb preset={p.preset} theme={resolveTheme(themeOf(p))} avatars={avatars} templates={templates} tone={p.view?.tone} source={p.view?.source} />
              <span className="mt-2 block truncate font-semibold" dir="auto">{p.name}</span>
              <span className="block text-ink-muted">
                {isOpen ? "Open in a tab" : `Saved ${new Date(p.updatedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`}
                {p.linked ? " · course lesson" : ""}
              </span>
            </button>
            {renaming?.id === p.id ? (
              <form
                className="mt-1 flex gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  void projects.rename(p.id, renaming.name);
                  setRenaming(null);
                }}
              >
                <input
                  autoFocus
                  aria-label="Project name"
                  dir="auto"
                  maxLength={MAX_PROJECT_NAME}
                  value={renaming.name}
                  onChange={(e) => setRenaming({ id: p.id, name: e.target.value })}
                  className="min-w-0 flex-1 rounded border border-edge bg-ground px-2 py-1"
                />
                <button type="submit" disabled={!renaming.name.trim()} className={link}>Rename</button>
              </form>
            ) : deleting === p.id ? (
              <div className="mt-1 flex items-center gap-1">
                <span className="flex-1 text-danger">Delete for good?</span>
                <button
                  type="button"
                  className={`${link} text-danger`}
                  onClick={() => {
                    setDeleting(null);
                    void projects.remove(p.id);
                  }}
                >
                  Delete
                </button>
                <button type="button" autoFocus className={link} onClick={() => setDeleting(null)}>Keep</button>
              </div>
            ) : (
              <div className="mt-1 flex flex-wrap gap-0.5">
                {canWrite && <button type="button" className={link} aria-label={`Rename ${p.name}`} onClick={() => setRenaming({ id: p.id, name: p.name })}>Rename</button>}
                {canWrite && <button type="button" className={link} aria-label={`Duplicate ${p.name}`} onClick={() => void projects.duplicate(p.id)}>Duplicate</button>}
                <button type="button" className={link} aria-label={`Export ${p.name}`} title="As last saved" onClick={() => void projects.exportFile(p)}>Export</button>
                {canWrite && (
                  <button type="button" className={link} aria-label={`Delete ${p.name}`} disabled={isOpen} title={isOpen ? "Close the project first" : undefined} onClick={() => setDeleting(p.id)}>
                    Delete
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** What the canvas shows when no project's tab is picked. */
export function StartScreen(props: ListProps) {
  const { projects, canWrite } = props;
  const open = useRef(projects.openFile);
  open.current = projects.openFile;
  // A dropped .lstudio file opens; without this the browser would load the file in place of the app.
  useEffect(() => {
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      const file = [...(e.dataTransfer?.files ?? [])].find((f) => f.name.toLowerCase().endsWith(PROJECT_EXT));
      if (file) open.current(file);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, []);
  return (
    <div className="h-full overflow-y-auto text-xs text-ink">
      <div className="mx-auto max-w-5xl px-4 py-10">
        <h1 className="text-lg font-bold">Projects</h1>
        <p className="mt-1 text-sm text-ink-body">Start a new project, or open one saved on this device.</p>
        <div className="mb-8 mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={!canWrite} title={canWrite ? undefined : "Read-only for your role"} onClick={() => projects.setDialog({ kind: "new" })} className={`inline-flex items-center gap-1.5 ${primary}`}>
            <FilePlus2 className="h-3.5 w-3.5" /> New project…
          </button>
          <OpenFileButton projects={projects} className={ghost} />
        </div>
        <ProjectGrid {...props} />
      </div>
    </div>
  );
}

function NewProjectDialog({ projects, base, avatars, defaultThemeId }: { projects: Projects; base: BlueprintPreset; avatars: AvatarProfile[]; defaultThemeId?: string }) {
  const templates = useMemo(loadCustomTemplates, []);
  const [name, setName] = useState("Untitled project");
  const [aspectRatio, setAspectRatio] = useState(base.primaryChar.aspectRatio);
  const [themeId, setThemeId] = useState(resolveTheme(defaultThemeId).id);
  const [templateId, setTemplateId] = useState("lesson-frame");
  const theme = resolveTheme(themeId);
  const sized = { ...base, primaryChar: { ...base.primaryChar, aspectRatio } };
  const create = (id = templateId) => {
    if (!name.trim()) return;
    projects.setDialog(null);
    projects.create({ name, templateId: id, aspectRatio, base, templates, themeId });
  };
  const field = "mt-1 block w-full rounded border border-edge bg-ground px-2.5 py-1.5 text-ink";
  return (
    <Modal title="New project" wide onClose={() => projects.setDialog(null)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
      >
        <div className="mb-3 grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
          <label>
            <span className="text-ink-muted">Name</span>
            <input autoFocus onFocus={(e) => e.target.select()} dir="auto" value={name} maxLength={MAX_PROJECT_NAME} onChange={(e) => setName(e.target.value)} className={field} />
          </label>
          <label>
            <span className="text-ink-muted">Size</span>
            <select value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value as typeof aspectRatio)} className={field}>
              <option value="16:9">16:9 (YouTube, lessons)</option>
              <option value="9:16">9:16 (Shorts, Reels)</option>
              <option value="1:1">1:1 (square post)</option>
            </select>
          </label>
          <label>
            <span className="text-ink-muted">Theme</span>
            <select value={themeId} onChange={(e) => setThemeId(e.target.value)} className={field}>
              {THEMES.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
        </div>
        <div role="radiogroup" aria-label="Template" className="grid max-h-[50vh] gap-3 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
          {allTemplates(templates).map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={templateId === t.id}
              onClick={() => setTemplateId(t.id)}
              onDoubleClick={() => create(t.id)}
              className={`rounded-lg border p-2 text-start ${templateId === t.id ? "border-accent bg-raised" : "border-line hover:border-accent"}`}
            >
              <Thumb preset={applyTemplate(sized, t.id, templates)} theme={theme} avatars={avatars} templates={templates} tone={t.frame?.tone} source={t.frame?.source} />
              <span className="mt-2 block font-semibold">{t.name}</span>
            </button>
          ))}
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={() => projects.setDialog(null)} className={ghost}>Cancel</button>
          <button type="submit" disabled={!name.trim()} className={primary}>Create project</button>
        </div>
      </form>
    </Modal>
  );
}

const NAME_TEXT = {
  save: { title: "Save project", action: "Save", note: "The project is kept on this device. To move it to another one, use File > Export Project File." },
  "save-as": { title: "Save as a new project", action: "Save", note: "Makes a separate copy with its own timeline, which takes this tab. The project you had open stays as it was last saved." },
  rename: { title: "Rename project", action: "Rename", note: null },
} as const;

function NameDialog({ projects, mode, suggested, id, then }: { projects: Projects; mode: keyof typeof NAME_TEXT; suggested: string; id?: string; then?: () => void }) {
  const [name, setName] = useState(suggested);
  const text = NAME_TEXT[mode];
  return (
    <Modal title={text.title} onClose={() => projects.setDialog(null)}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          projects.setDialog(null);
          if (mode === "save") void projects.write(name, then);
          else if (mode === "save-as") projects.saveAs(name);
          else if (id ?? projects.project) void projects.rename(id ?? projects.project!.id, name);
        }}
      >
        <label className="block">
          <span className="text-ink-muted">Project name</span>
          <input autoFocus onFocus={(e) => e.target.select()} dir="auto" value={name} maxLength={MAX_PROJECT_NAME} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded border border-edge bg-ground px-2.5 py-1.5" />
        </label>
        {text.note && <p className="text-ink-muted">{text.note}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => projects.setDialog(null)} className={ghost}>Cancel</button>
          <button type="submit" disabled={!name.trim()} className={primary}>{text.action}</button>
        </div>
      </form>
    </Modal>
  );
}

/** Whichever project dialog the File menu, a shortcut or the start screen asked for. */
export function ProjectDialogs({ base, defaultThemeId, ...props }: ListProps & { base: BlueprintPreset; defaultThemeId?: string }) {
  const { projects } = props;
  const d = projects.dialog;
  const cancel = () => projects.setDialog(null);
  if (!d) return null;
  if (d.kind === "new") return <NewProjectDialog projects={projects} base={base} avatars={props.avatars} defaultThemeId={defaultThemeId} />;
  if (d.kind === "name") return <NameDialog projects={projects} mode={d.mode} suggested={d.suggested} id={d.id} then={d.then} />;
  if (d.kind === "open")
    return (
      <Modal title="Open project" wide onClose={cancel}>
        <div className="max-h-[60vh] overflow-y-auto">
          <ProjectGrid {...props} />
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-ink-muted"><FolderOpen className="h-3.5 w-3.5" /> Projects saved on this device</span>
          <OpenFileButton projects={projects} className={ghost} />
        </div>
      </Modal>
    );
  if (d.kind === "revert")
    return (
      <Modal title="Revert to the saved project?" onClose={cancel}>
        <p className="text-ink-body">Changes since the last save are thrown away. This can&apos;t be undone.</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" autoFocus onClick={cancel} className={ghost}>Cancel</button>
          <button
            type="button"
            className={primary}
            onClick={() => {
              cancel();
              projects.revert();
            }}
          >
            Revert
          </button>
        </div>
      </Modal>
    );
  return (
    <Modal title={`Save changes to "${projects.project?.name ?? "this project"}"?`} onClose={cancel}>
      <p className="text-ink-body">If you don&apos;t save, the changes since the last save are lost.</p>
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          className={`${ghost} me-auto`}
          onClick={() => {
            cancel();
            d.then();
          }}
        >
          Don&apos;t save
        </button>
        <button type="button" onClick={cancel} className={ghost}>Cancel</button>
        <button
          type="button"
          autoFocus
          className={primary}
          onClick={() => {
            cancel();
            projects.save(d.then);
          }}
        >
          Save
        </button>
      </div>
    </Modal>
  );
}
