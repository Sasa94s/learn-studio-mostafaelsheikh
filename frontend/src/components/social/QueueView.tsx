"use client";

import React, { useState } from "react";
import type { SocialJob } from "@/types/social";
import { describeUnit } from "@/lib/social/plan";
import { platformInfo, platformLabel } from "@/lib/social/limits";
import type { Social } from "./useSocial";
import { PlatformMark, TimeInput, card, ghost, linkButton, showTime } from "./ui";

function stateText(job: SocialJob): string {
  switch (job.state) {
    case "waiting":
      if (job.nextTryAt > Date.now()) return `Tries again ${showTime(job.nextTryAt)}`;
      return job.at === null ? "Next in line" : `Waiting for ${showTime(job.at)}`;
    case "running":
      return `Posting${job.progress ? ` ${Math.round(job.progress * 100)}%` : "…"}`;
    case "scheduled":
      return `${platformLabel(job.platform)} posts it ${job.at ? showTime(job.at) : ""}`;
    case "published":
      return `Published${job.finishedAt ? ` ${showTime(Math.max(job.finishedAt, job.at ?? 0))}` : ""}`;
    case "failed":
      return "Not posted";
    case "check":
      return "Check the platform";
    case "missed":
      return `Missed its time${job.at ? ` (${showTime(job.at)})` : ""}`;
  }
}

function JobRow({ job, social }: { job: SocialJob; social: Social }) {
  const [moving, setMoving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const busy = social.busy.has(job.id);
  const bad = ["failed", "check", "missed"].includes(job.state);
  const run = (method: "retry" | "markPublished" | "remove", ...rest: boolean[]) => void social.call(job.id, method, job.id, ...(rest as []));
  const pending = ["waiting", "failed", "missed"].includes(job.state);
  return (
    <li className="flex gap-2 border-t border-line py-2 first:border-0">
      <PlatformMark platform={job.platform} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span dir="auto" className="font-medium">{job.accountName}</span>
          <span className={bad ? "text-danger" : job.state === "published" ? "text-ok" : "text-ink-muted"}>{stateText(job)}</span>
        </div>
        <div className="text-ink-muted">{job.units.map(describeUnit).join(" · ")}</div>
        {job.error && <p className="text-danger">{job.error}</p>}
        {job.results.map((r) => r.warning && <p key={r.unitId} className="text-ink-body">{r.warning}</p>)}
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {job.results.map((r, i) => (
            <a key={r.unitId} href={r.url} target="_blank" rel="noreferrer" className={linkButton}>{job.results.length > 1 ? `Open ${i + 1}` : "Open"}</a>
          ))}
          {job.state === "check" && (
            <>
              <button type="button" className={linkButton} disabled={busy} onClick={() => run("markPublished")}>It is there</button>
              <button type="button" className={linkButton} disabled={busy} onClick={() => run("retry", true)}>It is not there, post again</button>
            </>
          )}
          {pending && <button type="button" className={linkButton} disabled={busy} onClick={() => run("retry", true)}>Post now</button>}
          {pending && <button type="button" className={linkButton} disabled={busy} aria-expanded={moving} onClick={() => setMoving(!moving)}>Change time</button>}
          {job.state !== "running" &&
            (removing ? (
              <>
                <span className="text-danger">{job.state !== "scheduled" ? "Remove from this list?" : job.platform === "youtube" ? "Cancel, and delete the uploaded video from YouTube?" : `Cancel this post on ${platformLabel(job.platform)}?`}</span>
                <button type="button" className={`${linkButton} !text-danger`} disabled={busy} onClick={() => run("remove")}>Yes</button>
                <button type="button" className={linkButton} autoFocus onClick={() => setRemoving(false)}>No</button>
              </>
            ) : (
              <button type="button" className={linkButton} onClick={() => setRemoving(true)}>{job.state === "published" || job.state === "check" ? "Clear" : "Cancel"}</button>
            ))}
        </div>
        {moving && pending && (
          <div className="mt-1">
            <TimeInput label="New time" value={job.at} onChange={(at) => void social.call(job.id, "reschedule", job.id, at)} />
          </div>
        )}
      </div>
    </li>
  );
}

/** What waits, what is held by the platforms and what went out from here, newest first. */
export function QueueView({ social, onCompose }: { social: Social; onCompose: () => void }) {
  const jobs = social.snapshot?.jobs ?? [];
  const posts = new Map<string, SocialJob[]>();
  for (const j of [...jobs].sort((a, b) => b.createdAt - a.createdAt)) posts.set(j.postId, [...(posts.get(j.postId) ?? []), j]);
  const onMac = [...new Set(jobs.filter((j) => j.state === "waiting" && j.at !== null && platformInfo(j.platform).holds !== true).map((j) => platformLabel(j.platform)))];
  if (!posts.size)
    return (
      <div className={`${card} text-center`}>
        <p className="py-4 text-ink-muted">Nothing is waiting.</p>
        <button type="button" className={ghost} onClick={onCompose}>Write a post</button>
      </div>
    );
  return (
    <div className="space-y-3">
      {onMac.length > 0 && <p className={`${card} text-ink-body`}>Posts for {onMac.join(", ")} go out from this Mac: keep it on, awake and online at their times.</p>}
      {[...posts.values()].map((list) => (
        <section key={list[0].postId} className={card}>
          <h2 className="truncate font-semibold" dir="auto">{list[0].title}</h2>
          <ul>{list.map((j) => <JobRow key={j.id} job={j} social={social} />)}</ul>
        </section>
      ))}
    </div>
  );
}
