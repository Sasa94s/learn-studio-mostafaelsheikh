/**
 * Review data as a file, so reviews work fully offline: a reviewer exports a lesson's comments
 * and verdicts, sends the file however they like, and the author imports it into their own
 * copy. The same JSON goes into a project file (.lstudio) as `review/<lessonId>.json` once
 * project files carry lessons (see docs/Review-and-Collaboration.md#offline).
 */

import type { ReviewComment, ReviewDecision } from "@/types/review";
import { validateComment } from "./comments";

export const REVIEW_FORMAT = "learn-studio-review";
export const REVIEW_VERSION = 1;
export const REVIEW_FILE_EXT = ".lsreview.json";
/** Path of a lesson's review inside a project file. */
export const reviewPathInProject = (lessonId: string) => `review/${lessonId}.json`;

export interface ReviewBundle {
  format: typeof REVIEW_FORMAT;
  version: number;
  lessonId: string;
  exportedAt: string;
  comments: ReviewComment[];
  decisions: ReviewDecision[];
}

export function buildReviewBundle(
  lessonId: string,
  comments: ReviewComment[],
  decisions: ReviewDecision[],
  now: Date = new Date()
): ReviewBundle {
  return {
    format: REVIEW_FORMAT,
    version: REVIEW_VERSION,
    lessonId,
    exportedAt: now.toISOString(),
    comments: comments.filter((c) => c.lessonId === lessonId),
    decisions: decisions.filter((d) => d.lessonId === lessonId),
  };
}

export function reviewFileName(lessonSlug: string, now: Date = new Date()): string {
  const safe = lessonSlug.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "lesson";
  return `${safe}_review_${now.toISOString().slice(0, 10)}${REVIEW_FILE_EXT}`;
}

const isDecision = (d: unknown): d is ReviewDecision => {
  const x = d as ReviewDecision;
  return (
    !!x &&
    typeof x.id === "string" &&
    /^[A-Za-z0-9_-]{1,80}$/.test(x.id) &&
    (x.decision === "approved" || x.decision === "changes_requested") &&
    typeof x.by === "string" &&
    typeof x.at === "string" &&
    typeof x.note === "string" &&
    x.note.length <= 1000 &&
    /^[0-9a-f]{64}$/.test(x.contentHash)
  );
};

/** Checks a review file; throws a readable message when it is not one or is from a newer app. */
export function parseReviewBundle(value: unknown): ReviewBundle {
  const b = value as Partial<ReviewBundle>;
  if (!b || b.format !== REVIEW_FORMAT) throw new Error("This is not a Learn Studio review file.");
  if (typeof b.version !== "number" || b.version > REVIEW_VERSION) throw new Error("This review file is from a newer version of the app. Update the app to open it.");
  if (typeof b.lessonId !== "string" || !Array.isArray(b.comments) || !Array.isArray(b.decisions)) throw new Error("The review file is incomplete.");
  const lessonId = b.lessonId;
  const comments = b.comments.filter((c: ReviewComment) => c && c.lessonId === lessonId && validateComment(c).length === 0);
  const decisions = b.decisions.filter((d) => isDecision(d) && d.lessonId === lessonId);
  return { format: REVIEW_FORMAT, version: b.version, lessonId, exportedAt: String(b.exportedAt ?? ""), comments, decisions };
}

/** The latest moment a comment changed. */
function changedAt(c: ReviewComment): string {
  return [c.createdAt, c.editedAt ?? "", c.resolvedAt ?? ""].sort().pop()!;
}

export interface MergeResult<T> {
  items: T[];
  added: number;
  updated: number;
}

/**
 * Merges imported comments into the local ones by id: new ones are added, and a comment changed
 * later in the file (edited, resolved) replaces the local copy. Nothing local is deleted.
 */
export function mergeComments(local: ReviewComment[], incoming: ReviewComment[]): MergeResult<ReviewComment> {
  const byId = new Map(local.map((c) => [c.id, c]));
  let added = 0;
  let updated = 0;
  for (const c of incoming) {
    const mine = byId.get(c.id);
    if (!mine) {
      byId.set(c.id, c);
      added++;
    } else if (changedAt(c) > changedAt(mine)) {
      byId.set(c.id, c);
      updated++;
    }
  }
  return { items: [...byId.values()], added, updated };
}

/** Verdicts are a log: imported ones are added once, never changed. */
export function mergeDecisions(local: ReviewDecision[], incoming: ReviewDecision[]): MergeResult<ReviewDecision> {
  const ids = new Set(local.map((d) => d.id));
  const fresh = incoming.filter((d) => !ids.has(d.id));
  return { items: [...local, ...fresh], added: fresh.length, updated: 0 };
}
