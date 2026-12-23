"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Film, ImageIcon } from "lucide-react";
import { PrivateAvatarNotice } from "@/components/avatars/PrivateAvatarNotice";
import { PRIVATE_AVATAR_BLOCK, usesPrivateAvatar } from "@/lib/avatars/privateAvatars";
import type { AvatarProfile } from "@/types/avatar";
import type { Course, Lesson } from "@/types/course";
import type { StudioProject } from "@/types/project";
import { Modal } from "@/components/project/ProjectDialogs";
import { getAssetFile } from "@/lib/stage/assetStore";
import { mediaOnDevice } from "@/lib/avatars/loadPerformer";
import { supportsVideoEncoding } from "@/lib/export/encode";
import { probeMedia } from "@/lib/media/probe";
import { projectOutputs, type ProjectOutput } from "@/lib/social/outputs";
import { renderPreview, type ProjectRender } from "@/lib/social/prepare";
import { field, ghost, primary } from "./ui";

interface Props {
  /** Open tabs first, with their unsaved edits, then the library. */
  projects: StudioProject[];
  /** Adds the speech a project plays that no edit saved yet. */
  voiced: (project: StudioProject, lesson: Lesson) => Lesson;
  courses: Course[];
  avatars: AvatarProfile[];
  themeIdOf: (p: StudioProject) => string | undefined;
  startWith: string | null;
  onAdd: (render: ProjectRender, outputs: ProjectOutput[]) => void;
  onOpenFile: () => void;
  onClose: () => void;
}

/** Picks what to post from a project: its video, one scene, or any of its pictures. */
export function MediaPicker({ projects, voiced, courses, avatars, themeIdOf, startWith, onAdd, onOpenFile, onClose }: Props) {
  const [projectId, setProjectId] = useState(startWith && projects.some((p) => p.id === startWith) ? startWith : projects[0]?.id ?? null);
  const [picked, setPicked] = useState<string[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [at, setAt] = useState("");
  const project = projects.find((p) => p.id === projectId) ?? null;
  // Read once per project: scenes made from a script get new ids each time.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const content = useMemo(() => (project ? projectOutputs(project, courses, voiced) : null), [projectId]);
  const render = useMemo<ProjectRender | null>(
    () => (project && content ? { project, lesson: content.lesson, avatars, themeId: themeIdOf(project) } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [content]
  );
  const canEncode = supportsVideoEncoding();
  const blocked = !!project && usesPrivateAvatar(project.preset);

  useEffect(() => {
    if (!render || !content || blocked) return;
    let stop = false;
    const urls: string[] = [];
    setPreviews({});
    (async () => {
      for (const o of content.outputs) {
        if (stop) return;
        try {
          let url: string | undefined;
          if (o.previewSec !== undefined) {
            url = URL.createObjectURL(await renderPreview(render, o.previewSec));
            urls.push(url);
          } else {
            const file = o.source.type === "asset" ? await getAssetFile(o.source.asset.id) : o.source.type === "media" ? await mediaOnDevice(o.source.ref) : null;
            if (file && file.type.includes("svg")) {
              url = URL.createObjectURL(file);
              urls.push(url);
            } else if (file) url = (await probeMedia(file)).thumbDataUrl;
          }
          if (url && !stop) setPreviews((p) => ({ ...p, [o.id]: url! }));
        } catch {
          // The item can still be picked; it only has no picture.
        }
      }
    })();
    return () => {
      stop = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [render, content, blocked]);

  const second = Number(at);
  const stillAt = at.trim() !== "" && Number.isFinite(second) && second >= 0 && content && second <= content.durationSec ? second : null;
  const add = () => {
    if (!render || !content) return;
    const chosen = content.outputs.filter((o) => picked.includes(o.id));
    if (stillAt !== null) chosen.push({ id: "still-at", kind: "image", label: `Picture: at ${stillAt} s`, source: { type: "still", atSec: stillAt } });
    onAdd(render, chosen);
  };
  const count = picked.length + (stillAt !== null ? 1 : 0);

  return (
    <Modal title="Add from a project" wide onClose={onClose}>
      {!projects.length ? (
        <p className="py-4 text-ink-muted">No projects on this device yet.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
          <ul className="max-h-40 space-y-1 overflow-y-auto sm:max-h-[60vh]" aria-label="Projects">
            {projects.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  aria-pressed={p.id === projectId}
                  dir="auto"
                  onClick={() => {
                    setProjectId(p.id);
                    setPicked([]);
                    setAt("");
                  }}
                  className={`w-full truncate rounded border px-2 py-1.5 text-start ${p.id === projectId ? "border-accent bg-raised font-semibold" : "border-line hover:border-accent"}`}
                >
                  {p.name}
                </button>
              </li>
            ))}
          </ul>
          <div className="min-w-0">
            {project && <PrivateAvatarNotice preset={project.preset} />}
            <ul className="grid max-h-[50vh] grid-cols-2 gap-2 overflow-y-auto md:grid-cols-3">
              {content?.outputs.map((o) => {
                const on = picked.includes(o.id);
                const off = blocked || (o.source.type === "render" && !canEncode);
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      disabled={off}
                      title={blocked ? PRIVATE_AVATAR_BLOCK : off ? "This browser cannot make videos. Use the Mac app or Chrome." : undefined}
                      onClick={() => setPicked((l) => (on ? l.filter((x) => x !== o.id) : [...l, o.id]))}
                      className={`block w-full rounded-lg border p-1.5 text-start disabled:opacity-40 ${on ? "border-accent bg-raised ring-1 ring-accent" : "border-line hover:border-accent"}`}
                    >
                      <span className="flex aspect-video items-center justify-center overflow-hidden rounded bg-ground">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {previews[o.id] ? <img src={previews[o.id]} alt="" className="h-full w-full object-contain" /> : o.kind === "video" ? <Film className="h-5 w-5 text-ink-muted" /> : <ImageIcon className="h-5 w-5 text-ink-muted" />}
                      </span>
                      <span className="mt-1 flex items-center gap-1">
                        {o.kind === "video" ? <Film className="h-3 w-3 shrink-0 text-accent" aria-label="Video" /> : <ImageIcon className="h-3 w-3 shrink-0 text-accent" aria-label="Picture" />}
                        <span className="truncate" dir="auto">{o.label}</span>
                        {o.durationSec !== undefined && <span className="ms-auto shrink-0 text-ink-muted">{Math.round(o.durationSec)} s</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {content && content.durationSec > 0 && (
              <label className="mt-3 flex flex-wrap items-center gap-2 text-ink-muted">
                Or a picture at second
                <input type="number" min={0} max={content.durationSec} step={0.1} value={at} onChange={(e) => setAt(e.target.value)} className={`${field} !w-20`} />
                of {content.durationSec.toFixed(1)}
              </label>
            )}
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" className={ghost} onClick={onOpenFile}>Open a project file…</button>
        <span className="ms-auto" />
        <button type="button" className={ghost} onClick={onClose}>Cancel</button>
        <button type="button" className={primary} disabled={!count || blocked} onClick={add}>{count ? `Add ${count}` : "Add"}</button>
      </div>
    </Modal>
  );
}
