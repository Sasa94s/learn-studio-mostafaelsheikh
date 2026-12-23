"use client";

/**
 * The open projects (one per tab) and the device's project library: what the Stage Canvas edits,
 * which projects have unsaved changes, and the File menu actions (new, open, close, save, save as,
 * revert, export). The session (every tab, with unsaved edits) is kept as you work, so a reload or
 * a restart brings it back.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Course, Lesson } from "@/types/course";
import type { BlueprintPreset } from "@/types/blueprint";
import type { ProjectSessionRecord, ProjectTab, StudioProject } from "@/types/project";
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
import {
  NO_TABS,
  activateTab,
  activeTab,
  closeTab,
  fromSession,
  moveTab,
  neighbourTab,
  openTab,
  replaceTab,
  toSession,
  updateTab,
  type TabsState,
} from "@/lib/project/tabs";
import type { CanvasMemory } from "@/lib/project/canvasMemory";
import { seedProjectVideo } from "@/lib/stage/scriptScenes";
import { voicedLesson } from "@/lib/voice/autoVoice";
import { autoVoiceOn, savedNarrator } from "@/lib/voice/narrator";
import { recordingController } from "@/components/recording/recordingController";
import { busyWork } from "./busyWork";

export type ProjectDialog =
  | { kind: "new" }
  | { kind: "open" }
  /** Asks for a name; `then` runs after a first save that was part of closing. `id` renames a tab that is not shown. */
  | { kind: "name"; mode: "save" | "save-as" | "rename"; suggested: string; id?: string; then?: () => void }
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
  /** May speak with the owner's own voice. */
  canManageVoices: boolean;
  onNotice: (message: string | null) => void;
  /** A project (or the start screen) was asked for, so the canvas should be in view. */
  onShow: () => void;
}

interface State extends TabsState {
  loading: boolean;
}

const tabKey = (t: ProjectTab) => `${t.project.id}:${t.revision}`;
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useProjects({ scope, ready, courses, presets, canWrite, canManageVoices, onNotice, onShow }: Options) {
  const [state, setState] = useState<State>({ ...NO_TABS, loading: true });
  const [library, setLibrary] = useState<StudioProject[]>([]);
  const [dialog, setDialog] = useState<ProjectDialog | null>(null);
  const store = useRef<ProjectStore | null>(null);
  const latest = useRef({ state, courses, presets, onNotice, onShow });
  latest.current = { state, courses, presets, onNotice, onShow };

  /** Changes the tabs. */
  const change = useCallback((fn: (s: TabsState) => TabsState) => {
    setState((s) => {
      const next = fn(s);
      return next === s ? s : { ...next, loading: false };
    });
  }, []);
  const show = useCallback((project: StudioProject) => change((s) => openTab(s, project)), [change]);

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
      const first = session ? null : firstProject();
      setState({ ...(session ? fromSession(session) : first ? openTab(NO_TABS, first) : NO_TABS), loading: false });
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, scope, firstProject]);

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
    if (state.loading) return;
    pending.current = toSession(state);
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

  /** Edits name their project, so work that ends after a tab switch still lands in the right one. */
  const edit = useCallback(
    (id: string, patch: Partial<Pick<StudioProject, "preset" | "lesson" | "themeId">>) =>
      change((s) => updateTab(s, id, (t) => ({ ...t, project: { ...t.project, ...patch }, dirty: true }))),
    [change]
  );

  /** How the stage is looked at; kept with the project but never "unsaved". */
  const setView = useCallback(
    (id: string, view: StudioProject["view"]) => change((s) => updateTab(s, id, (t) => ({ ...t, project: { ...t.project, view } }))),
    [change]
  );

  // ---- Tabs ----

  const memories = useRef(new Map<string, CanvasMemory>());
  /** Undo, playhead and zoom of a tab, for as long as it is open. */
  const memoryOf = (key: string): CanvasMemory => {
    if (!memories.current.has(key)) memories.current.set(key, {});
    return memories.current.get(key)!;
  };
  useEffect(() => {
    const open = new Set(state.tabs.map(tabKey));
    for (const key of memories.current.keys()) if (!open.has(key)) memories.current.delete(key);
  }, [state.tabs]);

  /** The last notice said why a switch was refused; it goes away once one works. */
  const refused = useRef(false);
  /** Runs what takes the current project off the canvas, unless work there would be cut off. */
  const leave = (then: () => void) => {
    const { onNotice } = latest.current;
    const tab = activeTab(latest.current.state);
    const work = tab && busyWork();
    if (work) {
      refused.current = true;
      onNotice(`${work} is still open or running in "${tab.project.name}". Finish or stop it first, then switch projects.`);
      return;
    }
    if (refused.current) onNotice(null);
    refused.current = false;
    // A take that was not placed yet stays in the Recording panel's list, not on the next project's timeline.
    recordingController.clearLastTake();
    then();
  };

  /** Shows a tab, or the start screen for null. */
  const activate = (id: string | null) => {
    if (id === latest.current.state.activeId) return;
    leave(() => {
      change((s) => activateTab(s, id));
      latest.current.onShow();
    });
  };

  const step = (by: 1 | -1) => {
    const id = neighbourTab(latest.current.state, by);
    if (id) activate(id);
  };

  const move = (id: string, to: number) => change((s) => moveTab(s, id, to));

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

  /** Names in use, on this device and in the open tabs, so that two tabs never look the same. */
  const names = (except?: string) => {
    const all = [...library, ...latest.current.state.tabs.map((t) => t.project)];
    return all.filter((p) => p.id !== except).map((p) => p.name);
  };
  const current = () => activeTab(latest.current.state)?.project ?? null;

  /** Saves the project on the canvas under a name. */
  const write = async (name: string, then?: () => void) => {
    const before = current();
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
    change((s) =>
      updateTab(s, saved.id, (t) =>
        t.project === before
          ? { ...t, project: saved, dirty: false }
          : { ...t, project: { ...t.project, name: saved.name, temporary: false, updatedAt: saved.updatedAt } }
      )
    );
    then?.();
  };

  const save = (then?: () => void) => {
    const project = current();
    if (!project || !canWrite) return;
    if (project.temporary) setDialog({ kind: "name", mode: "save", suggested: uniqueProjectName(project.name, names(project.id)), then });
    else void write(project.name, then);
  };

  /** The copy takes the project's place in its tab. */
  const saveAs = (name: string) =>
    leave(async () => {
      const project = current();
      if (!project) return;
      const copy = copyProject(project, name, projectLesson(project, latest.current.courses));
      if (await attempt("Project not saved", (s) => s.save(copy))) change((s) => replaceTab(s, project.id, copy));
    });

  const rename = async (id: string, name: string) => {
    const stored = library.find((p) => p.id === id);
    if (stored && !(await attempt("Project not renamed", (s) => s.save(renameProject(stored, name))))) return;
    change((s) => updateTab(s, id, (t) => ({ ...t, project: renameProject(t.project, name), dirty: t.dirty || !stored })));
  };

  /** Shows a saved project: its tab when it is open, else a new tab. */
  const openById = (id: string) => {
    if (latest.current.state.tabs.some((t) => t.project.id === id)) return activate(id);
    leave(async () => {
      const found = (await store.current?.list().catch(() => null))?.find((p) => p.id === id);
      if (!found) {
        latest.current.onNotice("This project is no longer on this device.");
        await refresh().catch(() => undefined);
        return;
      }
      show(found);
      latest.current.onShow();
    });
  };

  const create = (options: NewProjectOptions) =>
    leave(async () => {
      const project = newProject({ ...options, name: uniqueProjectName(options.name, names()) });
      if (!(await attempt("Project not created", (s) => s.save(project)))) return;
      show(project);
      latest.current.onShow();
    });

  /** Adds a project file to the library and says so. Resolves with the project, or null when it could not be read. */
  const importFile = async (file: File): Promise<StudioProject | null> => {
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
      if (!(await attempt("Project not opened", (s) => s.save(project)))) return null;
      const missing = lost + manifest.assets.length - files.size + manifest.media.length - media.size;
      latest.current.onNotice(
        `Opened ${file.name} as "${project.name}" and added it to your projects.${missing ? ` ${missing} of its files could not be read or stored.` : ""}`
      );
      return project;
    } catch (e) {
      latest.current.onNotice(`Could not open ${file.name}: ${errorText(e)}`);
      return null;
    }
  };

  const openFile = (file: File) =>
    leave(async () => {
      const project = await importFile(file);
      if (!project) return;
      show(project);
      latest.current.onShow();
    });

  /** The project's lesson with the speech it plays, also when no edit saved that speech yet. */
  const voiced = (project: StudioProject, lesson: Lesson): Lesson =>
    canWrite && autoVoiceOn() ? voicedLesson(lesson, seedProjectVideo(project.preset, lesson), savedNarrator(canManageVoices)) : lesson;

  const exportFile = async (project: StudioProject | null = current()) => {
    if (!project) return;
    try {
      const lesson = voiced(project, projectLesson(project, latest.current.courses));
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
    if (latest.current.state.tabs.some((t) => t.project.id === id)) return;
    await attempt("Project not deleted", (s) => s.remove(id));
  };

  /**
   * Closes tabs one after another. One with unsaved changes is shown and asked about first;
   * Cancel keeps it and the ones after it open.
   */
  const close = (ids: string[]) => {
    const { tabs, activeId } = latest.current.state;
    const [id, ...rest] = ids;
    const tab = tabs.find((t) => t.project.id === id);
    if (!id) return;
    if (!tab) return close(rest);
    const drop = () => {
      change((s) => closeTab(s, id));
      latest.current.onShow();
      // The next one is read after this change is on screen.
      if (rest.length) setTimeout(() => closeRef.current(rest));
    };
    const asks = tab.dirty && canWrite;
    if (!asks && activeId !== id) return drop();
    leave(() => {
      if (!asks) return drop();
      change((s) => activateTab(s, id));
      latest.current.onShow();
      setDialog({ kind: "unsaved", then: drop });
    });
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  const tab = activeTab(state);
  const project = tab?.project ?? null;
  const dirty = tab?.dirty ?? false;
  const stored = project ? library.find((p) => p.id === project.id) : undefined;

  const revert = () => {
    if (stored) leave(() => change((s) => replaceTab(s, stored.id, stored)));
  };

  /** Shows a course lesson on the canvas: its open tab, its saved project, or a new project. */
  const openLesson = (lesson: Lesson) => {
    const open = latest.current.state.tabs.find((t) => t.project.linked && t.project.lesson.id === lesson.id);
    if (open) return activate(open.project.id);
    leave(() => {
      const { presets } = latest.current;
      const saved = library.find((p) => p.linked && p.lesson.id === lesson.id);
      const preset = presets.find((p) => p.id === lesson.presetId) ?? current()?.preset ?? presets[0];
      if (saved) show(saved);
      else if (preset) show(lessonProject(lesson, preset));
    });
  };

  const reset = async () => {
    pending.current = null;
    await store.current?.clear();
    setLibrary([]);
    const first = firstProject();
    change(() => (first ? openTab(NO_TABS, first) : NO_TABS));
  };

  return {
    status: state.loading ? ("loading" as const) : project ? ("open" as const) : ("closed" as const),
    /** Every open project, in tab order. */
    tabs: state.tabs,
    /** The project on the canvas; null on the start screen. */
    project,
    dirty,
    /** Changes when another project, or another copy of it, is on the canvas. */
    canvasKey: tab ? tabKey(tab) : "",
    memory: tab ? memoryOf(tabKey(tab)) : undefined,
    activate,
    step,
    move,
    /** Saved projects, the latest first. */
    library,
    dialog,
    setDialog,
    canRevert: !!stored && dirty,
    lesson: project ? projectLesson(project, courses) : null,
    edit,
    setView,
    save,
    write,
    saveAs,
    rename,
    openById,
    openFile,
    importFile,
    openLesson,
    create,
    exportFile,
    voiced,
    duplicate,
    remove,
    close,
    revert,
    reset,
  };
}

export type Projects = ReturnType<typeof useProjects>;
