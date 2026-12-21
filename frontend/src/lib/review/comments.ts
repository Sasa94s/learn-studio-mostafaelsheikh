/**
 * Review and collaboration (Camtasia parity, PR O): comments pinned to a time in the lesson
 * video, review links for people without a studio role, and the reviewer's verdict. This
 * module is pure; storage lives in ./store.ts (demo) and session/firestoreReviewStore.ts.
 * firestore.rules enforces the same permissions as reviewAccess() below.
 */

import type { StudioUser, UserRole } from "@/types/auth";
import type { Lesson } from "@/types/course";
import type { LessonVideo } from "@/types/timeline";
import type { ReviewAnchor, ReviewComment, ReviewLink } from "@/types/review";
import { hasPermission } from "@/lib/auth";
import { clipsAt, lessonDuration, sceneStarts } from "@/lib/timeline/model";

export const REVIEW_LIMITS = {
  bodyMax: 4000,
  noteMax: 1000,
  /** Six hours: longer than any lesson. */
  timeMaxMs: 6 * 60 * 60 * 1000,
  linkDaysDefault: 7,
  linkDaysMax: 30,
  idMax: 80,
} as const;

/** Roles that review in the studio: they read, comment, resolve and share review links. */
export const REVIEW_STAFF: UserRole[] = ["owner", "reviewer", "author"];

export interface ReviewAccess {
  canRead: boolean;
  canComment: boolean;
  /** Resolve or reopen any comment. */
  canResolve: boolean;
  canShare: boolean;
  /** Record a verdict and grant بإشراف مصطفى: owner and reviewer only. */
  canApprove: boolean;
}

/**
 * What a user can do in a lesson's review. `link` is the review link they opened, if any; it
 * only matters for someone without a studio review role, and it never grants approval.
 */
export function reviewAccess(user: StudioUser, link: ReviewLink | null = null, now: Date = new Date()): ReviewAccess {
  const staff = REVIEW_STAFF.includes(user.role);
  const canApprove = hasPermission(user.role, "governance:approve_human");
  if (staff) return { canRead: true, canComment: true, canResolve: true, canShare: true, canApprove };
  // The AI pipeline reads feedback so it can act on it, but does not take part in the review.
  if (user.role === "ai_pipeline") return { canRead: true, canComment: false, canResolve: false, canShare: false, canApprove: false };
  const guest = !!link && isLinkActive(link, now);
  return { canRead: guest, canComment: guest && !!link?.canComment, canResolve: false, canShare: false, canApprove: false };
}

/** The comment's author can edit their words; the author or the owner can delete it. */
export function canEditComment(user: StudioUser, comment: ReviewComment): boolean {
  return comment.authorEmail === user.email;
}

export function canDeleteComment(user: StudioUser, comment: ReviewComment): boolean {
  return comment.authorEmail === user.email || user.role === "owner";
}

/** Resolve or reopen: review staff, or the person who wrote the comment. */
export function canToggleResolved(user: StudioUser, comment: ReviewComment, access: ReviewAccess): boolean {
  return access.canResolve || comment.authorEmail === user.email;
}

export function isLinkActive(link: ReviewLink, now: Date = new Date()): boolean {
  return !link.revoked && Date.parse(link.expiresAt) > now.getTime();
}

// ---------------------------------------------------------------------------------------------
// Time codes

/** 83_500 -> "1:23", 3_723_000 -> "1:02:03". Fractions of a second are dropped. */
export function formatTimecode(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Reads "83", "1:23", "1:23.5" or "1:02:03" as milliseconds; null when it isn't a time. */
export function parseTimecode(text: string): number | null {
  const t = text.trim();
  if (!/^\d+(:\d{1,2}){0,2}(\.\d{1,3})?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  const parts = whole.split(":").map(Number);
  if (parts.slice(1).some((p) => p > 59)) return null;
  const seconds = parts.reduce((acc, p) => acc * 60 + p, 0);
  const ms = seconds * 1000 + Math.round(Number(`0.${frac || "0"}`) * 1000);
  return ms <= REVIEW_LIMITS.timeMaxMs ? ms : null;
}

// ---------------------------------------------------------------------------------------------
// The lesson's review timeline

export interface ReviewSpan {
  /** A scene of the lesson timeline, when the lesson has one. */
  sceneId?: string;
  conceptId?: string;
  segmentId?: string;
  label: string;
  startMs: number;
  endMs: number;
}

export interface ReviewTimeline {
  durationMs: number;
  spans: ReviewSpan[];
  /** The lesson's timeline, when it has scenes. */
  video?: LessonVideo;
}

/**
 * What a reviewer scrubs through. With a lesson timeline it is the scenes, placed with
 * sceneStarts() so transitions count as overlaps. Lessons with no timeline yet use their video
 * concepts end to end, one span per script segment.
 */
export function lessonReviewTimeline(lesson: Lesson): ReviewTimeline {
  const video = lesson.video;
  if (video?.scenes.length) {
    const starts = sceneStarts(video);
    return {
      durationMs: lessonDuration(video),
      video,
      spans: video.scenes.map((scene, i) => ({
        sceneId: scene.id,
        conceptId: scene.conceptId,
        label: scene.title || `Scene ${i + 1}`,
        startMs: starts[i],
        endMs: starts[i] + scene.durationMs,
      })),
    };
  }
  const spans: ReviewSpan[] = [];
  let offset = 0;
  for (const concept of lesson.concepts) {
    const vm = concept.videoMeta;
    if (!vm || !(vm.durationSec > 0)) continue;
    const conceptMs = Math.round(vm.durationSec * 1000);
    const segments = [...(vm.scriptSegments ?? [])].sort((a, b) => a.startSec - b.startSec);
    if (!segments.length) {
      spans.push({ conceptId: concept.id, label: concept.title, startMs: offset, endMs: offset + conceptMs });
    }
    for (const seg of segments) {
      const start = offset + Math.round(Math.max(0, seg.startSec) * 1000);
      const end = offset + Math.round(Math.min(vm.durationSec, Math.max(seg.startSec, seg.endSec)) * 1000);
      spans.push({
        conceptId: concept.id,
        segmentId: seg.id,
        label: seg.shotCode || seg.spokenText.slice(0, 40) || concept.title,
        startMs: start,
        endMs: end,
      });
    }
    offset += conceptMs;
  }
  return { durationMs: offset, spans };
}

/** The span playing at a lesson time. Where scenes overlap in a transition, the later scene wins. */
export function spanAt(timeline: ReviewTimeline, timeMs: number): ReviewSpan | undefined {
  const hits = timeline.spans.filter((s) => timeMs >= s.startMs && timeMs < s.endMs);
  return hits[hits.length - 1] ?? timeline.spans.find((s) => timeMs === s.endMs);
}

/** The anchor for a lesson time: the scene (or concept and segment) and the clip playing then. */
export function anchorAt(timeline: ReviewTimeline, timeMs: number, extra: Partial<ReviewAnchor> = {}): ReviewAnchor {
  const t = clampTime(timeMs, timeline.durationMs);
  const span = spanAt(timeline, t);
  const anchor: ReviewAnchor = { timeMs: t, ...extra };
  if (!span) return anchor;
  if (span.conceptId) anchor.conceptId = span.conceptId;
  if (span.segmentId) anchor.segmentId = span.segmentId;
  if (span.sceneId) {
    anchor.sceneId = span.sceneId;
    anchor.sceneTimeMs = t - span.startMs;
    const scene = timeline.video?.scenes.find((s) => s.id === span.sceneId);
    // The front-most clip under the playhead is what the reviewer is looking at.
    const front = scene ? clipsAt(scene, anchor.sceneTimeMs).pop() : undefined;
    if (front && !extra.trackId) {
      anchor.trackId = front.track.id;
      anchor.clipId = front.clip.id;
    }
  }
  return anchor;
}

/**
 * Where a comment sits on the lesson timeline now. A scene-pinned comment follows its scene
 * when earlier scenes change; if the scene is gone, the time it was written at is used.
 */
export function anchorTime(timeline: ReviewTimeline, anchor: ReviewAnchor): number {
  if (anchor.sceneId && anchor.sceneTimeMs !== undefined) {
    const span = timeline.spans.find((s) => s.sceneId === anchor.sceneId);
    if (span) return Math.min(span.endMs, span.startMs + anchor.sceneTimeMs);
  }
  return anchor.timeMs;
}

/** Whether the comment's scene or clip has been removed since it was written. */
export function isAnchorStale(timeline: ReviewTimeline, anchor: ReviewAnchor): boolean {
  if (!anchor.sceneId || !timeline.video) return false;
  const scene = timeline.video.scenes.find((s) => s.id === anchor.sceneId);
  if (!scene) return true;
  if (!anchor.clipId) return false;
  return !scene.tracks.some((t) => t.clips.some((c) => c.id === anchor.clipId));
}

export function clampTime(timeMs: number, durationMs: number): number {
  const max = durationMs > 0 ? durationMs : REVIEW_LIMITS.timeMaxMs;
  return Math.min(max, Math.max(0, Math.round(timeMs)));
}

// ---------------------------------------------------------------------------------------------
// Comments

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

/** Reasons a comment can't be saved; empty when it can. Mirrors firestore.rules. */
export function validateComment(c: ReviewComment): string[] {
  const problems: string[] = [];
  if (!ID_RE.test(c.id)) problems.push("The comment id is not valid.");
  if (!ID_RE.test(c.lessonId)) problems.push("The lesson id is not valid.");
  if (!c.body.trim()) problems.push("Write something first.");
  if (c.body.length > REVIEW_LIMITS.bodyMax) problems.push(`Comments are at most ${REVIEW_LIMITS.bodyMax} characters.`);
  const a = c.anchor;
  if (!Number.isInteger(a.timeMs) || a.timeMs < 0 || a.timeMs > REVIEW_LIMITS.timeMaxMs) problems.push("The time is not valid.");
  if (a.endMs !== undefined && (!Number.isInteger(a.endMs) || a.endMs < a.timeMs || a.endMs > REVIEW_LIMITS.timeMaxMs)) {
    problems.push("The end time must come after the start.");
  }
  if ((a.sceneId === undefined) !== (a.sceneTimeMs === undefined)) problems.push("A scene comment needs both the scene and its time.");
  if (a.sceneTimeMs !== undefined && (!Number.isInteger(a.sceneTimeMs) || a.sceneTimeMs < 0 || a.sceneTimeMs > REVIEW_LIMITS.timeMaxMs)) {
    problems.push("The scene time is not valid.");
  }
  for (const key of ["sceneId", "conceptId", "segmentId", "trackId", "clipId"] as const) {
    const v = a[key];
    if (v !== undefined && !ID_RE.test(v)) problems.push(`The ${key} is not valid.`);
  }
  if (c.parentId !== undefined && !ID_RE.test(c.parentId)) problems.push("The reply's parent is not valid.");
  return problems;
}

export function newReviewId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${randomToken(8)}`;
}

/** URL-safe random token from the browser's CSPRNG. */
export function randomToken(length: number): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(length);
  // 248 is the largest multiple of 62 below 256; skip bytes above it so every character is equally likely.
  let out = "";
  while (out.length < length) {
    crypto.getRandomValues(bytes);
    for (const b of bytes) if (b < 248 && out.length < length) out += alphabet[b % 62];
  }
  return out;
}

export interface CommentInput {
  lessonId: string;
  anchor: ReviewAnchor;
  body: string;
  parentId?: string;
  viaLink?: string;
}

export function buildComment(user: StudioUser, input: CommentInput, now: Date = new Date()): ReviewComment {
  const staff = REVIEW_STAFF.includes(user.role) || user.role === "ai_pipeline";
  const comment: ReviewComment = {
    id: newReviewId("cmt"),
    lessonId: input.lessonId,
    anchor: stripUndefined(input.anchor),
    body: input.body.trim(),
    authorEmail: user.email,
    authorName: user.name,
    authorRole: staff ? user.role : "guest",
    createdAt: now.toISOString(),
    status: "open",
  };
  if (input.parentId) comment.parentId = input.parentId;
  if (!staff && input.viaLink) comment.viaLink = input.viaLink;
  return comment;
}

export interface CommentThread {
  comment: ReviewComment;
  replies: ReviewComment[];
}

/**
 * Top-level comments in time order (then oldest first), each with its replies, oldest first.
 * `timeOf` places a comment; pass (a) => anchorTime(timeline, a) so scene-pinned comments follow
 * their scene.
 */
export function threadComments(comments: ReviewComment[], timeOf: (a: ReviewAnchor) => number = (a) => a.timeMs): CommentThread[] {
  const byCreated = (a: ReviewComment, b: ReviewComment) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
  const roots = comments.filter((c) => !c.parentId || !comments.some((p) => p.id === c.parentId && !p.parentId));
  return roots
    .sort((a, b) => timeOf(a.anchor) - timeOf(b.anchor) || byCreated(a, b))
    .map((comment) => ({ comment, replies: comments.filter((c) => c.parentId === comment.id).sort(byCreated) }));
}

export type CommentFilter = "open" | "resolved" | "all";

export function filterThreads(threads: CommentThread[], filter: CommentFilter): CommentThread[] {
  return filter === "all" ? threads : threads.filter((t) => t.comment.status === filter);
}

export function openCount(comments: ReviewComment[]): number {
  return comments.filter((c) => !c.parentId && c.status === "open").length;
}

/** Marker positions (0..1) along the review timeline for the top-level comments. */
export function commentMarkers(threads: CommentThread[], timeline: ReviewTimeline): { id: string; timeMs: number; at: number; open: boolean }[] {
  const times = threads.map((t) => anchorTime(timeline, t.comment.anchor));
  const span = timeline.durationMs > 0 ? timeline.durationMs : Math.max(1, ...times);
  return threads.map((t, i) => ({ id: t.comment.id, timeMs: times[i], at: Math.min(1, times[i] / span), open: t.comment.status === "open" }));
}

// ---------------------------------------------------------------------------------------------
// Review links

export function buildReviewLink(
  user: StudioUser,
  lessonId: string,
  { days = REVIEW_LIMITS.linkDaysDefault, canComment = true }: { days?: number; canComment?: boolean } = {},
  now: Date = new Date()
): ReviewLink {
  const d = Math.min(REVIEW_LIMITS.linkDaysMax, Math.max(1, Math.round(days)));
  return {
    id: randomToken(32),
    lessonId,
    createdBy: user.email,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + d * 86_400_000).toISOString(),
    revoked: false,
    canComment,
  };
}

export const REVIEW_PARAM = "review";

export function reviewLinkUrl(origin: string, linkId: string): string {
  return `${origin.replace(/\/$/, "")}/?${REVIEW_PARAM}=${encodeURIComponent(linkId)}`;
}

/** The review link token in a page's query string, or null. */
export function readReviewParam(search: string): string | null {
  const v = new URLSearchParams(search).get(REVIEW_PARAM);
  return v && /^[A-Za-z0-9]{32}$/.test(v) ? v : null;
}

function stripUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}
