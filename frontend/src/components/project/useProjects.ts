"use client";

/**
 * The open project and the device's project library: what the Stage Canvas edits, whether it has
 * unsaved changes, and the File menu actions (new, open, close, save, save as, revert, export).
 * The session (with unsaved edits) is kept as you work, so a reload or a restart brings it back.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Course, Lesson } from "@/types/course";
import type { BlueprintPreset } from "@/types/blueprint";
import type { ProjectSessionRecord, StudioProject } from "@/types/project";
import { getAssetFile, putAssetFile } from "@/lib/stage/assetStore";
import { getMediaStore } from "@/lib/media/localStore";
import { loadCustomTemplates, mergeTemplates, saveCustomTemplates } from "@/lib/stage/templateStore";
import { MAX_PROJECT_MEDIA_BYTES, buildProjectFile, projectFileName, projectManifest, readProjectFile, timelineMedia } from "@/lib/stage/projectFile";
import {
  FIRST_PROJECT_NAME,
  copyProject,
  importedProject,
  lessonProject,
  newProject,
  projectLesson,
  renameProject,
  uniqueProjectName,
  type NewProjectOptions,
} from "@/lib/project/project";
import { openProjectStore, type ProjectStore } from "@/lib/project/store";

export type ProjectDialog =
  | { kind: "new" }
  | { kind: "open" }
  /** Asks for a name; `then` runs after a first save that was part of closing or opening. */
  | { kind: "name"; mode: "save" | "save-as" | "rename"; suggested: string; then?: () => void }
  | { kind: "unsaved"; then: () => void }
  | { kind: "revert" };

interface Options {
  /** Whose projects these are on this device. */
  scope: string;
  /** Presets and courses have loaded (or failed to), so the first project can be made. */
  ready: boolean;
  courses: Course[];
  presets: BlueprintPreset[];
  canWrite: boolean;
  onNotice: (message: string | null) => void;
  /** Another project (or the start screen) is on the canvas. */
  onShow: () => void;
}

interface State {
  status: "loading" | "open" | "closed";
  project: StudioProject | null;
  dirty: boolean;
  /** Changes each time a project is opened, so the canvas starts fresh. */
  revision: number;
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useProjects({ scope, ready, courses, presets, canWrite, onNotice, onShow }: Options) {
  const [state, setState] = useState<State>({ status: "loading", project: null, dirty: false, revision: 0 });
  const [library, setLibrary] = useState<StudioProject[]>([]);
  const [dialog, setDialog] = useState<ProjectDialog | null>(null);
  const store = useRef<ProjectStore | null>(null);
  const latest = useRef({ state, courses, presets, onNotice, onShow });
  latest.current = { state, courses, presets, onNotice, onShow };

  const show = useCallback((project: StudioProject | null, dirty = false) => {
    setState((s) => ({ status: project ? "open" : "closed", project, dirty, revision: s.revision + 1 }));
  }, []);

  const firstProject = useCallback((): StudioProject | null => {
    const { courses, presets } = latest.current;
    const lesson = courses[0]?.lessons[0];
    if (lesson && presets[0]) return lessonProject(lesson, presets[0], FIRST_PROJECT_NAME);
    return presets[0] ? newProject({ name: FIRST_PROJECT_NAME, templateId: "lesson-frame", aspectRatio: presets[0].primaryChar.aspectRatio, base: presets[0] }) : null;
  }, []);

  // ---- Start: what was open last time, or the first project ----
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      let session: ProjectSessionRecord | null = null;
      try {
        const opened = await openProjectStore(scope);
        if (cancelled) return;
        store.current = opened.store;
        if (!opened.persistent) latest.current.onNotice("This browser blocks its project library, so projects last only until you close it. Export a project file to keep one.");
        setLibrary(await opened.store.list());
        session = await opened.store.loadSession();
      } catch (e) {
        latest.current.onNotice(`Could not read the project library: ${errorText(e)}`);
      }
      if (cancelled) return;
      if (session) show(session.project, session.dirty);
      else show(firstProject());
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, scope, show, firstProject]);

  // ---- Keep the session, so nothing is lost on a reload or restart ----
  const pending = useRef<ProjectSessionRecord | null>(null);
  const sessionFailed = useRef(false);
  const flush = useCallback(() => {
    const record = pending.current;
    if (!record || !store.current) return;
    pending.current = null;
    store.current.saveSession(record).catch((e: unknown) => {
      if (sessionFailed.current) return;
      sessionFailed.current = true;
      latest.current.onNotice(`Unsaved changes are not being kept on this device: ${errorText(e)}`);
    });
  }, []);
  useEffect(() => {
    if (state.status === "loading") return;
    pending.current = { project: state.project, dirty: state.dirty };
    const t = setTimeout(flush, 500);
    return () => clearTimeout(t);
  }, [state, flush]);
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [flush]);

  // ---- Edits ----

  const edit = useCallback((patch: Partial<Pick<StudioProject, "preset" | "lesson" | "themeId">>) => {
    setState((s) => (s.project ? { ...s, project: { ...s.project, ...patch }, dirty: true } : s));
  }, []);

  /** How the stage is looked at; kept with the project but never "unsaved". */
  const setView = useCallback((view: StudioProject["view"]) => {
    setState((s) => (s.project ? { ...s, project: { ...s.project, view } } : s));
  }, []);

  // ---- Library ----

  const refresh = async () => {
    if (store.current) setLibrary(await store.current.list());
  };

  /** Runs a storage change and says why when it fails. */
  const attempt = async (what: string, fn: (s: ProjectStore) => Promise<void>): Promise<boolean> => {
    try {
      if (!store.current) throw new Error("The project library is not open.");
      await fn(store.current);
      await refresh();
      return true;
    } catch (e) {
      latest.current.onNotice(`${what}: ${errorText(e)}`);
      return false;
    }
  };

  const names = () => library.map((p) => p.name);

  /** Asks about unsaved changes first; Cancel leaves everything as it is. */
  const guard = (then: () => void) => {
    const { project, dirty } = latest.current.state;
    if (project && dirty && canWrite) setDialog({ kind: "unsaved", then });
    else then();
  };

  const write = async (name: string, then?: () => void) => {
    const before = latest.current.state.project;
    if (!before) return;
    const named = renameProject(before, name);
    const saved: StudioProject = {
      ...named,
      temporary: false,
      updatedAt: new Date().toISOString(),
      lesson: named.linked ? projectLesson(named, latest.current.courses) : named.lesson,
    };
    if (!(await attempt("Project not saved", (s) => s.save(saved)))) return;
    // An edit made while the save ran is still unsaved.
    setState((s) =>
      s.project?.id !== saved.id
        ? s
        : s.project === before
          ? { ...s, project: saved, dirty: false }
          : { ...s, project: { ...s.project, name: saved.name, temporary: false, updatedAt: saved.updatedAt } }
    );
    then?.();
  };

  const save = (then?: () => void) => {
    const { project } = latest.current.state;
    if (!project || !canWrite) return;
    if (project.temporary) setDialog({ kind: "name", mode: "save", suggested: uniqueProjectName(project.name, names()), then });
    else void write(project.name, then);
  };

  const saveAs = async (name: string) => {
    const { project } = latest.current.state;
    if (!project) return;
    const copy = copyProject(project, name, projectLesson(project, latest.current.courses));
    if (await attempt("Project not saved", (s) => s.save(copy))) show(copy);
  };

  const rename = async (id: string, name: string) => {
    const stored = library.find((p) => p.id === id);
    if (stored && !(await attempt("Project not renamed", (s) => s.save(renameProject(stored, name))))) return;
    setState((s) => (s.project?.id === id ? { ...s, project: renameProject(s.project, name), dirty: s.dirty || !stored } : s));
  };

  const openById = (id: string) =>
    guard(async () => {
      const found = (await store.current?.list().catch(() => null))?.find((p) => p.id === id);
      if (!found) {
        latest.current.onNotice("This project is no longer on this device.");
        await refresh().catch(() => undefined);
        return;
      }
      show(found);
      latest.current.onShow();
    });

  const create = (options: NewProjectOptions) =>
    guard(async () => {
      const project = newProject({ ...options, name: uniqueProjectName(options.name, names()) });
      if (!(await attempt("Project not created", (s) => s.save(project)))) return;
      show(project);
      latest.current.onShow();
    });

  const openFile = (file: File) =>
    guard(async () => {
      try {
        const { manifest, files, media } = await readProjectFile(file);
        const project = importedProject(manifest);
        project.name = uniqueProjectName(project.name, names());
        let lost = 0;
        for (const [id, blob] of files) if (!(await putAssetFile(id, blob))) lost++;
        const refs = new Map(timelineMedia(project.lesson.video).map((r) => [r.sha256, r]));
        for (const [sha, blob] of media) {
          const ref = refs.get(sha);
          const stored = await getMediaStore().putMedia(blob, {
            name: `${project.name} media`,
            source: "upload",
            durationMs: ref?.durationMs,
            width: ref?.width,
            height: ref?.height,
          });
          if (stored.sha256 !== sha) lost++;
        }
        if (manifest.templates.length) saveCustomTemplates(mergeTemplates(loadCustomTemplates(), manifest.templates));
        if (!(await attempt("Project not opened", (s) => s.save(project)))) return;
        show(project);
        latest.current.onShow();
        const missing = lost + manifest.assets.length - files.size + manifest.media.length - media.size;
        latest.current.onNotice(
          `Opened ${file.name} as "${project.name}" and added it to your projects.${missing ? ` ${missing} of its files could not be read or stored.` : ""}`
        );
      } catch (e) {
        latest.current.onNotice(`Could not open ${file.name}: ${errorText(e)}`);
      }
    });

  const exportFile = async (project: StudioProject | null = latest.current.state.project) => {
    if (!project) return;
    try {
      const lesson = projectLesson(project, latest.current.courses);
      const manifest = projectManifest({ ...project, lesson }, loadCustomTemplates());
      const files = new Map<string, Blob>();
      for (const a of manifest.assets) {
        const f = await getAssetFile(a.id);
        if (f) files.set(a.id, f);
      }
      const media = new Map<string, Blob>();
      let room = MAX_PROJECT_MEDIA_BYTES;
      for (const ref of timelineMedia(lesson.video)) {
        const got = await getMediaStore().getMedia(ref.mediaId);
        if (!got || got.blob.size > room) continue;
        room -= got.blob.size;
        media.set(ref.sha256, got.blob);
      }
      const url = URL.createObjectURL(await buildProjectFile(manifest, files, media));
      const link = document.createElement("a");
      link.href = url;
      link.download = projectFileName(project.name);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      const missing = manifest.assets.length - files.size + manifest.media.length - media.size;
      latest.current.onNotice(
        `Exported ${link.download}.${missing ? ` ${missing} file${missing === 1 ? " was" : "s were"} left out: not on this device, or over the 1 GB limit for recordings.` : ""}`
      );
    } catch (e) {
      latest.current.onNotice(`Project not exported: ${errorText(e)}`);
    }
  };

  const duplicate = async (id: string) => {
    const p = library.find((x) => x.id === id);
    if (!p) return;
    const name = uniqueProjectName(`${p.name.slice(0, 70)} copy`, names());
    await attempt("Project not duplicated", (s) => s.save(copyProject(p, name, projectLesson(p, latest.current.courses))));
  };

  const remove = async (id: string) => {
    if (latest.current.state.project?.id === id) return;
    await attempt("Project not deleted", (s) => s.remove(id));
  };

  const close = () =>
    guard(() => {
      show(null);
      latest.current.onShow();
    });

  const stored = state.project ? library.find((p) => p.id === state.project!.id) : undefined;

  const revert = () => {
    if (stored) show(stored);
  };

  /** Shows a course lesson on the canvas: its saved project when there is one, else a new one. */
  const openLesson = (lesson: Lesson) => {
    const open = latest.current.state.project;
    if (open?.linked && open.lesson.id === lesson.id) return;
    guard(() => {
      const { presets } = latest.current;
      const saved = library.find((p) => p.linked && p.lesson.id === lesson.id);
      const preset = presets.find((p) => p.id === lesson.presetId) ?? open?.preset ?? presets[0];
      if (saved) show(saved);
      else if (preset) show(lessonProject(lesson, preset));
    });
  };

  const reset = async () => {
    pending.current = null;
    await store.current?.clear();
    setLibrary([]);
    show(firstProject());
  };

  return {
    ...state,
    /** Saved projects, the latest first. */
    library,
    dialog,
    setDialog,
    canRevert: !!stored && state.dirty,
    lesson: state.project ? projectLesson(state.project, courses) : null,
    edit,
    setView,
    save,
    write,
    saveAs,
    rename,
    openById,
    openFile,
    openLesson,
    create,
    exportFile,
    duplicate,
    remove,
    close,
    revert,
    reset,
  };
}

export type Projects = ReturnType<typeof useProjects>;
