"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, FileUp, Link2, MessageSquarePlus, RotateCcw, ShieldCheck, Trash2, Pencil, Reply, XCircle } from "lucide-react";
import type { StudioUser } from "@/types/auth";
import type { Lesson } from "@/types/course";
import type { ReviewComment, ReviewDecision, ReviewLink } from "@/types/review";
import type { ReviewStore } from "@/lib/review/store";
import { parseReviewBundle, reviewFileName } from "@/lib/review/bundle";
import {
  REVIEW_LIMITS,
  anchorAt,
  anchorTime,
  buildComment,
  buildReviewLink,
  canDeleteComment,
  canEditComment,
  canToggleResolved,
  commentMarkers,
  filterThreads,
  formatTimecode,
  isAnchorStale,
  isLinkActive,
  lessonReviewTimeline,
  openCount,
  parseTimecode,
  reviewAccess,
  reviewLinkUrl,
  spanAt,
  threadComments,
  type CommentFilter,
} from "@/lib/review/comments";

interface Props {
  user: StudioUser;
  lesson: Lesson;
  store: ReviewStore;
  /** The review link this visitor opened, for someone without a studio review role. */
  link?: ReviewLink | null;
  /** The timeline playhead, when a player drives the review; otherwise the panel keeps its own. */
  playheadMs?: number;
  onSeek?: (ms: number) => void;
  /** Owner and reviewer: grant بإشراف مصطفى through the normal governance path. */
  onApprove?: (lesson: Lesson, note: string) => Promise<void>;
  onRequestChanges?: (lesson: Lesson, note: string) => Promise<void>;
  /** Why this lesson cannot be shared by link now, if it cannot. */
  shareBlocked?: string;
}

const btn = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-[11px] text-ink hover:border-accent disabled:opacity-50";
const ROLE_LABEL: Record<ReviewComment["authorRole"], string> = {
  owner: "Owner",
  reviewer: "Reviewer",
  author: "Author",
  ai_pipeline: "AI pipeline",
  learner: "Learner",
  guest: "Guest",
};

/**
 * Comments pinned to a time in the lesson video, with replies, resolve and reopen, review links
 * and the reviewer's verdict (docs/Review-and-Collaboration.md).
 */
export function ReviewPanel({ user, lesson, store, link = null, playheadMs, onSeek, onApprove, onRequestChanges, shareBlocked }: Props) {
  const access = reviewAccess(user, link);
  const timeline = useMemo(() => lessonReviewTimeline(lesson), [lesson]);
  const [comments, setComments] = useState<ReviewComment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [localTime, setLocalTime] = useState(0);
  const time = playheadMs ?? localTime;
  const [timeText, setTimeText] = useState(formatTimecode(time));
  const [draft, setDraft] = useState("");
  const [filter, setFilter] = useState<CommentFilter>("open");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);

  useEffect(() => {
    if (!access.canRead) return;
    setError(null);
    return store.watchComments(lesson.id, setComments, (e) => setError(`Comments could not load: ${e.message}`));
  }, [store, lesson.id, access.canRead]);

  useEffect(() => setTimeText(formatTimecode(time)), [time]);

  const seek = (ms: number) => {
    const t = Math.max(0, Math.min(timeline.durationMs || REVIEW_LIMITS.timeMaxMs, Math.round(ms)));
    setLocalTime(t);
    onSeek?.(t);
  };

  const run = async (fn: () => Promise<void>) => {
    try {
      setError(null);
      await fn();
    } catch (e) {
      setError(`Not saved: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  if (!access.canRead) {
    return <p className="text-xs text-ink-muted">Reviews are open to the owner, reviewers and authors, or with a review link.</p>;
  }

  const timeOf = (a: ReviewComment["anchor"]) => anchorTime(timeline, a);
  const threads = threadComments(comments, timeOf);
  const shown = filterThreads(threads, filter);
  const markers = commentMarkers(threads, timeline);
  const span = spanAt(timeline, time);
  const parsed = parseTimecode(timeText);
  const label = (c: ReviewComment) => {
    const s = c.anchor.sceneId
      ? timeline.spans.find((x) => x.sceneId === c.anchor.sceneId)
      : timeline.spans.find((x) => x.segmentId && x.segmentId === c.anchor.segmentId);
    return s?.label;
  };

  const add = () =>
    run(async () => {
      const at = parsed ?? time;
      await store.addComment(
        buildComment(user, { lessonId: lesson.id, anchor: anchorAt(timeline, at), body: draft, viaLink: link?.id })
      );
      setDraft("");
      setFilter((f) => (f === "resolved" ? "open" : f));
    });

  const reply = (parent: ReviewComment) =>
    run(async () => {
      await store.addComment(
        buildComment(user, { lessonId: lesson.id, anchor: parent.anchor, body: replyText, parentId: parent.id, viaLink: link?.id })
      );
      setReplyTo(null);
      setReplyText("");
    });

  const toggle = (c: ReviewComment) =>
    run(() =>
      store.updateComment(
        lesson.id,
        c.id,
        c.status === "open" ? { status: "resolved", resolvedBy: user.email, resolvedAt: new Date().toISOString() } : { status: "open" }
      )
    );

  const saveEdit = () =>
    run(async () => {
      if (!editing) return;
      await store.updateComment(lesson.id, editing.id, { body: editing.text.trim(), editedAt: new Date().toISOString() });
      setEditing(null);
    });

  const renderComment = (c: ReviewComment, isReply: boolean) => (
    <div key={c.id} className={isReply ? "mt-2 border-l-2 border-line pl-2" : ""}>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
        {!isReply && (
          <button type="button" onClick={() => seek(timeOf(c.anchor))} className="rounded bg-ground px-1.5 py-0.5 font-mono text-accent hover:underline" title="Go to this time">
            {formatTimecode(timeOf(c.anchor))}
          </button>
        )}
        <strong className="text-ink">{c.authorName}</strong>
        <span>{ROLE_LABEL[c.authorRole]}</span>
        {!isReply && label(c) && <span className="truncate">· {label(c)}</span>}
        {!isReply && isAnchorStale(timeline, c.anchor) && (
          <span className="rounded border border-edge px-1 text-[10px]" title="The scene or clip it pointed at was changed or removed">
            moved
          </span>
        )}
        {c.editedAt && <span>(edited)</span>}
      </div>
      {editing?.id === c.id ? (
        <div className="mt-1 space-y-1">
          <textarea
            value={editing.text}
            maxLength={REVIEW_LIMITS.bodyMax}
            onChange={(e) => setEditing({ id: c.id, text: e.target.value })}
            className="w-full rounded border border-edge bg-ground p-1.5 text-xs text-ink"
            rows={3}
          />
          <div className="flex gap-1">
            <button type="button" className={btn} disabled={!editing.text.trim()} onClick={saveEdit}>
              Save
            </button>
            <button type="button" className={btn} onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <p dir="auto" className="mt-0.5 whitespace-pre-wrap text-xs text-ink-body">
          {c.body}
        </p>
      )}
      <div className="mt-1 flex flex-wrap gap-1">
        {!isReply && access.canComment && (
          <button type="button" className={btn} onClick={() => setReplyTo(replyTo === c.id ? null : c.id)}>
            <Reply className="h-3 w-3" /> Reply
          </button>
        )}
        {!isReply && canToggleResolved(user, c, access) && (
          <button type="button" className={btn} onClick={() => toggle(c)}>
            {c.status === "open" ? <Check className="h-3 w-3" /> : <RotateCcw className="h-3 w-3" />}
            {c.status === "open" ? "Resolve" : "Reopen"}
          </button>
        )}
        {canEditComment(user, c) && editing?.id !== c.id && (
          <button type="button" className={btn} onClick={() => setEditing({ id: c.id, text: c.body })} aria-label="Edit comment">
            <Pencil className="h-3 w-3" />
          </button>
        )}
        {canDeleteComment(user, c) && (
          <button type="button" className={btn} onClick={() => run(() => store.deleteComment(lesson.id, c.id))} aria-label="Delete comment">
            <Trash2 className="h-3 w-3" />
          </button>
        )}
      </div>
      {!isReply && c.status === "resolved" && c.resolvedBy && <p className="mt-1 text-[10px] text-ok">Resolved by {c.resolvedBy}</p>}
    </div>
  );

  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-semibold text-ink" dir="auto">
            {lesson.titleEn || lesson.titleAr}
          </div>
          <div className="text-[11px] text-ink-muted">
            {openCount(comments)} open · {threads.length} total · {formatTimecode(timeline.durationMs)} long
          </div>
        </div>
      </div>

      {/* Timeline strip: spans, comment markers and the playhead. Click to pick a time. */}
      <div>
        <div
          role="slider"
          tabIndex={0}
          aria-label="Review time"
          aria-valuemin={0}
          aria-valuemax={timeline.durationMs}
          aria-valuenow={time}
          aria-valuetext={formatTimecode(time)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") seek(time + 1000);
            if (e.key === "ArrowLeft") seek(time - 1000);
          }}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            seek(((e.clientX - r.left) / r.width) * timeline.durationMs);
          }}
          className="relative h-8 cursor-pointer overflow-hidden rounded border border-edge bg-ground"
        >
          {timeline.durationMs > 0 &&
            timeline.spans.map((s, i) => (
              <div
                key={`${s.sceneId ?? s.segmentId ?? s.conceptId}-${i}`}
                title={`${s.label} (${formatTimecode(s.startMs)})`}
                className={`absolute inset-y-0 border-r border-line ${i % 2 ? "bg-surface" : "bg-raised"}`}
                style={{ left: `${(s.startMs / timeline.durationMs) * 100}%`, width: `${((s.endMs - s.startMs) / timeline.durationMs) * 100}%` }}
              />
            ))}
          {markers.map((m) => (
            <span
              key={m.id}
              aria-hidden
              className={`absolute top-1 h-2 w-2 -translate-x-1/2 rounded-full ${m.open ? "bg-accent" : "bg-ink-muted"}`}
              style={{ left: `${m.at * 100}%` }}
            />
          ))}
          {timeline.durationMs > 0 && (
            <span aria-hidden className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `${(time / timeline.durationMs) * 100}%` }} />
          )}
        </div>
        <div className="mt-1 truncate text-[11px] text-ink-muted">
          {timeline.durationMs > 0 ? `${formatTimecode(time)} · ${span?.label ?? "no segment here"}` : "This lesson has no video yet; comments use the time you type."}
        </div>
      </div>

      {access.canComment && (
        <div className="space-y-1.5 rounded border border-line p-2">
          <div className="flex items-center gap-2">
            <label className="text-[11px] text-ink-muted" htmlFor="review-time">
              At
            </label>
            <input
              id="review-time"
              value={timeText}
              onChange={(e) => setTimeText(e.target.value)}
              onBlur={() => parsed !== null && seek(parsed)}
              className={`w-20 rounded border bg-ground px-1.5 py-0.5 font-mono text-xs text-ink ${parsed === null ? "border-danger" : "border-edge"}`}
              aria-invalid={parsed === null}
            />
          </div>
          <textarea
            dir="auto"
            value={draft}
            maxLength={REVIEW_LIMITS.bodyMax}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="What should change at this moment?"
            className="w-full rounded border border-edge bg-ground p-1.5 text-xs text-ink"
            rows={3}
          />
          <button type="button" className={btn} disabled={!draft.trim() || parsed === null} onClick={add}>
            <MessageSquarePlus className="h-3 w-3" /> Pin comment at {parsed === null ? "?" : formatTimecode(parsed)}
          </button>
        </div>
      )}

      <div className="flex gap-1" role="tablist" aria-label="Show comments">
        {(["open", "resolved", "all"] as CommentFilter[]).map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={`rounded px-2 py-0.5 text-[11px] capitalize ${filter === f ? "bg-accent text-accent-ink" : "text-ink-muted hover:text-ink"}`}
          >
            {f}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="text-[11px] text-danger">
          {error}
        </p>
      )}

      <div className="space-y-2">
        {shown.length === 0 && <p className="text-[11px] text-ink-muted">No {filter === "all" ? "" : `${filter} `}comments.</p>}
        {shown.map((t) => (
          <div key={t.comment.id} className="rounded border border-line bg-surface p-2">
            {renderComment(t.comment, false)}
            {t.replies.map((r) => renderComment(r, true))}
            {replyTo === t.comment.id && (
              <div className="mt-2 space-y-1">
                <textarea
                  dir="auto"
                  value={replyText}
                  maxLength={REVIEW_LIMITS.bodyMax}
                  onChange={(e) => setReplyText(e.target.value)}
                  className="w-full rounded border border-edge bg-ground p-1.5 text-xs text-ink"
                  rows={2}
                />
                <button type="button" className={btn} disabled={!replyText.trim()} onClick={() => reply(t.comment)}>
                  Reply
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      <ReviewFile lesson={lesson} store={store} canImport={access.canComment && store.supportsImport} />
      {access.canShare && store.supportsLinks && <ShareLinks user={user} lesson={lesson} store={store} blocked={shareBlocked} />}
      {access.canApprove && (onApprove || onRequestChanges) && (
        <Verdict lesson={lesson} store={store} open={openCount(comments)} onApprove={onApprove} onRequestChanges={onRequestChanges} />
      )}
    </div>
  );
}

/**
 * Offline review: export this lesson's comments and verdicts as a file and import someone
 * else's. Works with no network; importing merges by comment id and never deletes.
 */
function ReviewFile({ lesson, store, canImport }: { lesson: Lesson; store: ReviewStore; canImport: boolean }) {
  const [msg, setMsg] = useState<string | null>(null);

  const exportFile = async () => {
    try {
      const bundle = await store.exportReview(lesson.id);
      const blob = new Blob([`${JSON.stringify(bundle, null, 2)}\n`], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = reviewFileName(lesson.slug);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMsg(`Exported ${bundle.comments.length} comment(s) and ${bundle.decisions.length} verdict(s).`);
    } catch (e) {
      setMsg(`Not exported: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bundle = parseReviewBundle(JSON.parse(await file.text()));
      if (bundle.lessonId !== lesson.id) throw new Error("This review file is for another lesson. Select that lesson first.");
      const { added, updated } = await store.importReview(bundle);
      setMsg(`Imported: ${added} new, ${updated} updated.`);
    } catch (e) {
      setMsg(`Not imported: ${e instanceof SyntaxError ? "the file is not valid JSON." : e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <div className="space-y-1.5 border-t border-line pt-2">
      <div className="flex items-center gap-1 font-semibold text-ink">
        <FileUp className="h-3.5 w-3.5 text-accent" /> Review file
      </div>
      <p className="text-[11px] text-ink-muted">
        Works offline: send the file to a reviewer, and import the file they send back. Comments merge; nothing is deleted.
      </p>
      <div className="flex flex-wrap gap-1">
        <button type="button" className={btn} onClick={exportFile}>
          <Download className="h-3 w-3" /> Export review
        </button>
        {canImport && (
          <label className={`${btn} cursor-pointer`}>
            <FileUp className="h-3 w-3" /> Import review
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => {
                void importFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        )}
      </div>
      {msg && <p className="text-[11px] text-ink-muted">{msg}</p>}
    </div>
  );
}

function ShareLinks({ user, lesson, store, blocked }: { user: StudioUser; lesson: Lesson; store: ReviewStore; blocked?: string }) {
  const [links, setLinks] = useState<ReviewLink[]>([]);
  const [days, setDays] = useState<number>(REVIEW_LIMITS.linkDaysDefault);
  const [canComment, setCanComment] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    store.listLinks(lesson.id).then(setLinks, (e: Error) => setMsg(e.message));
  }, [store, lesson.id]);

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const copy = async (l: ReviewLink) => {
    try {
      await navigator.clipboard.writeText(reviewLinkUrl(origin, l.id));
      setMsg("Link copied.");
    } catch {
      setMsg(reviewLinkUrl(origin, l.id));
    }
  };

  const create = async () => {
    if (blocked) return;
    try {
      const l = buildReviewLink(user, lesson.id, { days, canComment });
      await store.createLink(l);
      setLinks(await store.listLinks(lesson.id));
      await copy(l);
    } catch (e) {
      setMsg(`Not created: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const revoke = async (id: string) => {
    try {
      await store.revokeLink(id);
      setLinks(await store.listLinks(lesson.id));
    } catch (e) {
      setMsg(`Not revoked: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <div className="space-y-1.5 border-t border-line pt-2">
      <div className="flex items-center gap-1 font-semibold text-ink">
        <Link2 className="h-3.5 w-3.5 text-accent" /> Review links
      </div>
      <p className="text-[11px] text-ink-muted">
        Anyone you send a link to signs in, watches this lesson and comments. Links never approve.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1 text-[11px] text-ink-muted">
          Days
          <input
            type="number"
            min={1}
            max={REVIEW_LIMITS.linkDaysMax}
            value={days}
            onChange={(e) => setDays(Number(e.target.value) || 1)}
            className="w-14 rounded border border-edge bg-ground px-1 py-0.5 text-xs text-ink"
          />
        </label>
        <label className="flex items-center gap-1 text-[11px] text-ink-muted">
          <input type="checkbox" checked={canComment} onChange={(e) => setCanComment(e.target.checked)} /> Can comment
        </label>
        <button type="button" className={btn} disabled={!!blocked} title={blocked} onClick={create}>
          <Copy className="h-3 w-3" /> Create and copy
        </button>
      </div>
      {blocked && <p className="text-[11px] text-ink">{blocked}</p>}
      {msg && <p className="break-all text-[11px] text-ink-muted">{msg}</p>}
      {links.map((l) => {
        const live = isLinkActive(l);
        return (
          <div key={l.id} className="flex items-center justify-between gap-2 text-[11px]">
            <span className={live ? "text-ink-body" : "text-ink-muted line-through"}>
              …{l.id.slice(-6)} · {l.canComment ? "comment" : "view"} · {live ? `until ${l.expiresAt.slice(0, 10)}` : l.revoked ? "revoked" : "expired"}
            </span>
            {live && (
              <span className="flex gap-1">
                <button type="button" className={btn} onClick={() => copy(l)} aria-label="Copy link">
                  <Copy className="h-3 w-3" />
                </button>
                <button type="button" className={btn} onClick={() => revoke(l.id)}>
                  Revoke
                </button>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Verdict({
  lesson,
  store,
  open,
  onApprove,
  onRequestChanges,
}: {
  lesson: Lesson;
  store: ReviewStore;
  open: number;
  onApprove?: (lesson: Lesson, note: string) => Promise<void>;
  onRequestChanges?: (lesson: Lesson, note: string) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [decisions, setDecisions] = useState<ReviewDecision[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    store.listDecisions(lesson.id).then(setDecisions, () => setDecisions([]));
  }, [store, lesson.id, lesson]);

  const act = async (fn: (l: Lesson, n: string) => Promise<void>, done: string) => {
    try {
      await fn(lesson, note.trim());
      setNote("");
      setConfirming(false);
      setMsg(done);
      setDecisions(await store.listDecisions(lesson.id));
    } catch (e) {
      setMsg(`Not saved: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const last = decisions[0];
  return (
    <div className="space-y-1.5 border-t border-line pt-2">
      <div className="flex items-center gap-1 font-semibold text-ink">
        <ShieldCheck className="h-3.5 w-3.5 text-accent" /> Verdict
      </div>
      <p className="text-[11px] text-ink-muted">
        Now: {lesson.contentSource === "human-supervised" ? "بإشراف مصطفى" : "مولّد بالذكاء الاصطناعي"}
        {last && ` · last: ${last.decision === "approved" ? "approved" : "changes requested"} by ${last.by} on ${last.at.slice(0, 10)}`}
      </p>
      <textarea
        dir="auto"
        value={note}
        maxLength={REVIEW_LIMITS.noteMax}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note (optional)"
        className="w-full rounded border border-edge bg-ground p-1.5 text-xs text-ink"
        rows={2}
      />
      {confirming ? (
        <div className="space-y-1">
          <p className="text-[11px] text-danger">{open} comment(s) are still open. Approve anyway?</p>
          <div className="flex gap-1">
            {onApprove && (
              <button type="button" className={btn} onClick={() => act(onApprove, "Approved as بإشراف مصطفى.")}>
                Approve anyway
              </button>
            )}
            <button type="button" className={btn} onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-1">
          {onApprove && (
            <button
              type="button"
              className={btn}
              onClick={() => (open > 0 ? setConfirming(true) : act(onApprove, "Approved as بإشراف مصطفى."))}
            >
              <ShieldCheck className="h-3 w-3" /> Approve بإشراف مصطفى
            </button>
          )}
          {onRequestChanges && (
            <button type="button" className={btn} onClick={() => act(onRequestChanges, "Changes requested.")}>
              <XCircle className="h-3 w-3" /> Request changes
            </button>
          )}
        </div>
      )}
      {msg && <p className="text-[11px] text-ink-muted">{msg}</p>}
    </div>
  );
}
