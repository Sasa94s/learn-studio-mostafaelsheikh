"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AvatarProfile } from "@/types/avatar";
import type { Course } from "@/types/course";
import type { StudioProject } from "@/types/project";
import type { DraftMedia, PostDraft, SocialAccount } from "@/types/social";
import type { Projects } from "@/components/project/useProjects";
import { Modal } from "@/components/project/ProjectDialogs";
import { ExportCancelled, type RenderOptions } from "@/lib/export/encode";
import { PROJECT_EXT } from "@/lib/stage/projectFile";
import { PLATFORMS } from "@/lib/social/limits";
import type { ProjectOutput } from "@/lib/social/outputs";
import { defaultTarget, emptyDraft, parseDraft, planPost, postRequest, serializeDraft } from "@/lib/social/plan";
import { prepareCaptions, prepareFile, prepareOutput, type ProjectRender } from "@/lib/social/prepare";
import { AccountsView } from "./AccountsView";
import { Composer, type Preparing } from "./Composer";
import { LibraryView } from "./LibraryView";
import { MediaPicker } from "./MediaPicker";
import { QueueView } from "./QueueView";
import { SeriesView } from "@/components/series/SeriesView";
import { card, ghost, primary } from "./ui";
import { useSocial } from "./useSocial";

type View = "compose" | "queue" | "library" | "accounts" | "series";

/** On the website nothing is connected, so one stand-in per platform shows how a post would be split. */
const STAND_INS: SocialAccount[] = PLATFORMS.map((p) => ({ id: `sample-${p.id}`, platform: p.id, name: "Not connected here", connectedAt: "" }));
const NONE: SocialAccount[] = [];

interface Props {
  projects: Projects;
  courses: Course[];
  avatars: AvatarProfile[];
  themeIdOf: (p: StudioProject) => string | undefined;
  /** Whose draft this is on this device. */
  draftKey: string;
  /** File > Publish to Social Media… was chosen for this project. */
  openProjectId: string | null;
  onOpenedProject: () => void;
  onNotice: (message: string | null) => void;
}

/** The Publish tab: write a post for every platform at once, its queue, the posts already out, and the accounts. */
export function PublishWorkspace({ projects, courses, avatars, themeIdOf, draftKey, openProjectId, onOpenedProject, onNotice }: Props) {
  const social = useSocial();
  const [view, setView] = useState<View>("compose");
  const storageKey = `learn-studio.social-draft.v1.${draftKey}`;
  const [draft, setDraft] = useState<PostDraft>(() => (typeof localStorage === "undefined" ? null : parseDraft(localStorage.getItem(storageKey))) ?? emptyDraft());
  const [picker, setPicker] = useState<{ startWith: string | null } | null>(null);
  const [preparing, setPreparing] = useState<Preparing[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [reuse, setReuse] = useState<string | null>(null);
  const projectFile = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(storageKey, serializeDraft(draft));
      } catch {
        // The draft lasts until the app closes.
      }
    }, 400);
    return () => clearTimeout(t);
  }, [draft, storageKey]);

  useEffect(() => {
    if (!openProjectId) return;
    setView("compose");
    setPicker({ startWith: openProjectId });
    onOpenedProject();
  }, [openProjectId, onOpenedProject]);

  const accounts = social.snapshot?.accounts ?? (social.available === false ? STAND_INS : NONE);
  // A newly connected account is on; what was turned off stays off.
  useEffect(() => {
    setDraft((d) => {
      const fresh = accounts.filter((a) => !d.targets[a.id]);
      return fresh.length ? { ...d, targets: { ...d.targets, ...Object.fromEntries(fresh.map((a) => [a.id, defaultTarget()])) } } : d;
    });
  }, [accounts]);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const imageHost = social.available === false || !!social.snapshot?.prefs.imageHost;
  const plans = useMemo(() => planPost(draft, accounts, { now, imageHost }), [draft, accounts, now, imageHost]);

  // ---- Making files, one after another ----
  const chain = useRef<Promise<void>>(Promise.resolve());
  const stop = useRef(new AbortController());
  useEffect(() => {
    if (stop.current.signal.aborted) stop.current = new AbortController();
    return () => stop.current.abort();
  }, []);
  const prepare = useCallback((label: string, make: (opts: RenderOptions) => Promise<DraftMedia>) => {
    const id = crypto.randomUUID();
    const { signal } = stop.current;
    setPreparing((l) => [...l, { id, label, progress: null }]);
    chain.current = chain.current.then(async () => {
      try {
        if (signal.aborted) return;
        const progress = (p: number) => setPreparing((l) => l.map((x) => (x.id === id ? { ...x, progress: p } : x)));
        progress(0);
        const item = await make({ signal, onProgress: (p) => progress(p.frame / p.frames) });
        if (!signal.aborted) setDraft((d) => ({ ...d, media: [...d.media, item] }));
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        if (!(e instanceof ExportCancelled)) setProblems((l) => [...l, why.startsWith(label) ? why : `${label}: ${why}`]);
      } finally {
        setPreparing((l) => l.filter((x) => x.id !== id));
      }
    });
  }, []);
  const stopPreparing = () => {
    stop.current.abort();
    stop.current = new AbortController();
  };

  const addFiles = async (files: File[]) => {
    setProblems([]);
    for (const f of files) {
      if (!f.name.toLowerCase().endsWith(PROJECT_EXT)) prepare(f.name, (opts) => prepareFile(f, f.name, opts));
      else {
        const project = await projects.importFile(f);
        if (project) setPicker({ startWith: project.id });
      }
    }
  };
  const addCaptions = async (mediaId: string, file: File) => {
    setProblems([]);
    try {
      const captions = await prepareCaptions(file, file.name);
      setDraft((d) => ({ ...d, media: d.media.map((m) => (m.id === mediaId ? { ...m, captions } : m)) }));
    } catch (e) {
      setProblems([e instanceof Error ? e.message : String(e)]);
    }
  };
  const addOutputs = (render: ProjectRender, outputs: ProjectOutput[]) => {
    setPicker(null);
    setProblems([]);
    for (const o of outputs) prepare(`${render.project.name}: ${o.label}`, (opts) => prepareOutput(render, o, opts));
  };

  const all = useMemo(() => {
    const open = projects.tabs.map((t) => t.project);
    return [...open, ...projects.library.filter((p) => !open.some((o) => o.id === p.id))];
  }, [projects.tabs, projects.library]);

  /** A new post keeps the accounts' settings, but not what belonged to the last one. */
  const nextDraft = (d: PostDraft): PostDraft => ({
    ...emptyDraft(),
    targets: Object.fromEntries(Object.entries(d.targets).map(([id, t]) => [id, { ...t, text: null, title: null, at: null, without: [], thumbnailId: null, synthetic: null, spoiler: "", canonicalUrl: "" }])),
  });
  const publish = async () => {
    // Planned again at this moment: a time may have passed while the dialog was open.
    const last = planPost(draft, accounts, { now: Date.now(), imageHost });
    if (!last.length || last.some((p) => p.errors.length)) {
      setNow(Date.now());
      return false;
    }
    if (!(await social.call("publish", "publish", postRequest(draft, last)))) return false;
    setDraft(nextDraft);
    setView("queue");
    return true;
  };

  /** Puts a text in the composer; the text already there is kept unless the person replaces it. */
  const useText = (text: string) => {
    if (draft.text.trim()) setReuse(text);
    else {
      setDraft((d) => ({ ...d, text }));
      setView("compose");
    }
  };

  const waiting = social.snapshot?.jobs.filter((j) => ["waiting", "running", "scheduled"].includes(j.state)).length ?? 0;
  const attention = social.snapshot?.jobs.filter((j) => ["failed", "check", "missed"].includes(j.state)).length ?? 0;
  const tabs: [View, string][] = [
    ["compose", "New post"],
    ["queue", `Queue${waiting ? ` (${waiting})` : ""}${attention ? ` · ${attention} need you` : ""}`],
    ["library", "All posts"],
    ["series", "Series"],
    ["accounts", "Accounts"],
  ];

  return (
    <div className="space-y-4 text-xs text-ink">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-bold">Publish</h1>
        <div className="flex gap-1 rounded-lg border border-line bg-surface p-1" role="tablist" aria-label="Publish">
          {tabs.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)} className={`rounded-md px-3 py-1.5 font-medium ${view === id ? "bg-raised text-ink" : "text-ink-body hover:text-ink"}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {[...problems, ...(social.error ? [social.error] : [])].map((p, i) => (
        <p key={`${i}-${p}`} role="alert" className={`${card} flex items-start justify-between gap-3 border-danger text-danger`}>
          <span dir="auto">{p}</span>
          <button type="button" className="shrink-0 underline" onClick={() => { setProblems([]); social.setError(null); }}>Dismiss</button>
        </p>
      ))}

      {view === "compose" && (
        <Composer
          draft={draft}
          onDraft={setDraft}
          accounts={accounts}
          plans={plans}
          preparing={preparing}
          onCancelPreparing={stopPreparing}
          onFiles={(f) => void addFiles(f)}
          onCaptions={(id, f) => void addCaptions(id, f)}
          social={social}
          onPickProject={() => setPicker({ startWith: projects.project?.id ?? null })}
          onAccounts={() => setView("accounts")}
          onPublish={social.available ? publish : undefined}
          publishing={social.busy.has("publish")}
          onClear={() => setDraft(nextDraft)}
        />
      )}
      {view === "queue" && <QueueView social={social} onCompose={() => setView("compose")} />}
      {view === "library" && (
        <LibraryView
          social={social}
          onAccounts={() => setView("accounts")}
          onReuse={useText}
        />
      )}
      {view === "series" && (
        <SeriesView
          scope={draftKey}
          projects={all}
          onError={(m) => setProblems(m ? [m] : [])}
          onPickProject={(id) => setPicker({ startWith: id })}
          onUseText={useText}
          onApplyPreset={(id, preset) => {
            // Only a project open in a tab can be written to; its edits then go with the tab.
            if (!projects.tabs.some((t) => t.project.id === id)) return false;
            projects.edit(id, { preset });
            return true;
          }}
        />
      )}
      {view === "accounts" && <AccountsView social={social} />}

      {picker && (
        <MediaPicker
          voiced={projects.voiced}
          key={picker.startWith ?? ""}
          projects={all}
          courses={courses}
          avatars={avatars}
          themeIdOf={themeIdOf}
          startWith={picker.startWith}
          onAdd={addOutputs}
          onOpenFile={() => projectFile.current?.click()}
          onClose={() => setPicker(null)}
        />
      )}
      <input
        ref={projectFile}
        type="file"
        hidden
        accept={PROJECT_EXT}
        onChange={(e) => {
          onNotice(null);
          void addFiles([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      {reuse !== null && (
        <Modal title="Replace the text you are writing?" onClose={() => setReuse(null)}>
          <p>The post you are writing already has text.</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" autoFocus className={ghost} onClick={() => setReuse(null)}>Keep mine</button>
            <button
              type="button"
              className={primary}
              onClick={() => {
                const text = reuse;
                setDraft((d) => ({ ...d, text }));
                setReuse(null);
                setView("compose");
              }}
            >
              Replace
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
