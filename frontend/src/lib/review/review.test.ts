import { describe, expect, it } from "vitest";
import type { Lesson } from "@/types/course";
import type { ReviewComment } from "@/types/review";
import type { LessonVideo, Scene } from "@/types/timeline";
import { DEMO_USERS } from "@/lib/auth";
import { DEFAULT_COURSES } from "@/lib/defaults";
import { createScene } from "@/lib/timeline";
import {
  anchorAt,
  anchorTime,
  buildComment,
  buildReviewLink,
  canDeleteComment,
  canEditComment,
  commentMarkers,
  filterThreads,
  formatTimecode,
  isAnchorStale,
  isLinkActive,
  lessonReviewTimeline,
  openCount,
  parseTimecode,
  randomToken,
  readReviewParam,
  reviewAccess,
  reviewLinkUrl,
  threadComments,
  validateComment,
} from "./comments";
import { LocalReviewStore } from "./store";
import { mergeComments, parseReviewBundle, reviewFileName } from "./bundle";

const lesson = DEFAULT_COURSES[0].lessons[0];
const NOW = new Date("2026-12-21T12:00:00Z");

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

function withVideo(base: Lesson, scenes: Scene[]): Lesson {
  const video: LessonVideo = { version: 1, scenes };
  return { ...base, video };
}

function comment(id: string, timeMs: number, extra: Partial<ReviewComment> = {}): ReviewComment {
  return {
    id,
    lessonId: lesson.id,
    anchor: { timeMs },
    body: "Check this",
    authorEmail: DEMO_USERS.reviewer.email,
    authorName: "R",
    authorRole: "reviewer",
    createdAt: `2026-12-21T10:00:0${id.length % 10}Z`,
    status: "open",
    ...extra,
  };
}

describe("review access", () => {
  it("owner, reviewer and author review; only owner and reviewer approve", () => {
    expect(reviewAccess(DEMO_USERS.owner).canApprove).toBe(true);
    expect(reviewAccess(DEMO_USERS.reviewer).canApprove).toBe(true);
    const author = reviewAccess(DEMO_USERS.author);
    expect(author).toMatchObject({ canRead: true, canComment: true, canShare: true, canApprove: false });
  });

  it("the AI pipeline reads feedback only", () => {
    expect(reviewAccess(DEMO_USERS.ai_pipeline)).toEqual({ canRead: true, canComment: false, canResolve: false, canShare: false, canApprove: false });
  });

  it("a learner needs a live link, and a link never approves", () => {
    const link = buildReviewLink(DEMO_USERS.author, lesson.id, { days: 7 }, NOW);
    expect(reviewAccess(DEMO_USERS.learner, null, NOW).canRead).toBe(false);
    expect(reviewAccess(DEMO_USERS.learner, link, NOW)).toMatchObject({ canRead: true, canComment: true, canApprove: false, canResolve: false });
    expect(reviewAccess(DEMO_USERS.learner, { ...link, canComment: false }, NOW).canComment).toBe(false);
    expect(reviewAccess(DEMO_USERS.learner, { ...link, revoked: true }, NOW).canRead).toBe(false);
    expect(reviewAccess(DEMO_USERS.learner, link, new Date("2027-01-01T00:00:00Z")).canRead).toBe(false);
  });

  it("authors edit their own comments; the owner may delete any", () => {
    const c = comment("c1", 0);
    expect(canEditComment(DEMO_USERS.reviewer, c)).toBe(true);
    expect(canEditComment(DEMO_USERS.owner, c)).toBe(false);
    expect(canDeleteComment(DEMO_USERS.owner, c)).toBe(true);
    expect(canDeleteComment(DEMO_USERS.author, c)).toBe(false);
  });
});

describe("time codes", () => {
  it("formats and parses", () => {
    expect(formatTimecode(83_500)).toBe("1:23");
    expect(formatTimecode(3_723_000)).toBe("1:02:03");
    expect(parseTimecode("1:23")).toBe(83_000);
    expect(parseTimecode("1:23.5")).toBe(83_500);
    expect(parseTimecode("83")).toBe(83_000);
    expect(parseTimecode("1:02:03")).toBe(3_723_000);
    expect(parseTimecode("1:75")).toBeNull();
    expect(parseTimecode("abc")).toBeNull();
    expect(parseTimecode("99:00:00")).toBeNull();
  });
});

describe("review timeline", () => {
  it("falls back to the video concepts' script segments", () => {
    const t = lessonReviewTimeline(lesson);
    expect(t.durationMs).toBeGreaterThan(0);
    expect(t.spans.every((s) => s.segmentId && s.conceptId)).toBe(true);
    const a = anchorAt(t, t.spans[1].startMs + 10);
    expect(a.segmentId).toBe(t.spans[1].segmentId);
    expect(a.sceneId).toBeUndefined();
  });

  it("pins a comment to the scene and front clip, and follows the scene when an earlier one changes", () => {
    const s1 = createScene({ title: "Intro", durationMs: 5000 });
    const s2 = createScene({ title: "Body", durationMs: 8000 });
    const t = lessonReviewTimeline(withVideo(lesson, [s1, s2]));
    expect(t.durationMs).toBe(13_000);
    const a = anchorAt(t, 6000);
    expect(a).toMatchObject({ timeMs: 6000, sceneId: s2.id, sceneTimeMs: 1000 });
    expect(a.clipId).toBe(s2.tracks[s2.tracks.length - 1].clips[0].id);

    const longer = lessonReviewTimeline(withVideo(lesson, [{ ...s1, durationMs: 9000 }, s2]));
    expect(anchorTime(longer, a)).toBe(10_000);
    expect(isAnchorStale(longer, a)).toBe(false);

    const removed = lessonReviewTimeline(withVideo(lesson, [s1]));
    expect(anchorTime(removed, a)).toBe(6000);
    expect(isAnchorStale(removed, a)).toBe(true);
  });

  it("counts transitions as overlaps and gives the later scene the overlap", () => {
    const s1 = createScene({ durationMs: 5000 });
    const s2 = { ...createScene({ durationMs: 5000 }), transitionIn: { type: "fade" as const, durationMs: 1000, scope: "scene" as const } };
    const t = lessonReviewTimeline(withVideo(lesson, [s1, s2]));
    expect(t.durationMs).toBe(9000);
    expect(anchorAt(t, 4500).sceneId).toBe(s2.id);
  });
});

describe("comments", () => {
  it("validates like the rules", () => {
    expect(validateComment(comment("c1", 1000))).toEqual([]);
    expect(validateComment(comment("c1", 1000, { body: "  " }))).toContain("Write something first.");
    expect(validateComment(comment("c1", -5)).length).toBe(1);
    expect(validateComment(comment("c1", 1000, { anchor: { timeMs: 1000, sceneId: "s1" } })).length).toBe(1);
    expect(validateComment(comment("bad id", 1000)).length).toBe(1);
  });

  it("builds a guest comment with its link and a staff comment without", () => {
    const g = buildComment(DEMO_USERS.learner, { lessonId: lesson.id, anchor: { timeMs: 5, clipId: undefined }, body: " hi ", viaLink: "x" }, NOW);
    expect(g).toMatchObject({ authorRole: "guest", viaLink: "x", body: "hi", status: "open" });
    expect("clipId" in g.anchor).toBe(false);
    const s = buildComment(DEMO_USERS.author, { lessonId: lesson.id, anchor: { timeMs: 5 }, body: "hi", viaLink: "x" }, NOW);
    expect(s.authorRole).toBe("author");
    expect(s.viaLink).toBeUndefined();
  });

  it("threads by time with replies under their comment, and counts open ones", () => {
    const list = [
      comment("late", 9000),
      comment("early", 1000, { status: "resolved" }),
      comment("r1", 9000, { parentId: "late", createdAt: "2026-12-21T11:00:00Z" }),
    ];
    const threads = threadComments(list);
    expect(threads.map((t) => t.comment.id)).toEqual(["early", "late"]);
    expect(threads[1].replies.map((r) => r.id)).toEqual(["r1"]);
    expect(filterThreads(threads, "open").map((t) => t.comment.id)).toEqual(["late"]);
    expect(openCount(list)).toBe(1);
    const markers = commentMarkers(threads, { durationMs: 10_000, spans: [] });
    expect(markers.map((m) => m.at)).toEqual([0.1, 0.9]);
  });
});

describe("review links", () => {
  it("are random, bounded to 30 days, and round-trip through the URL", () => {
    const link = buildReviewLink(DEMO_USERS.reviewer, lesson.id, { days: 90 }, NOW);
    expect(link.id).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(link.id).not.toBe(buildReviewLink(DEMO_USERS.reviewer, lesson.id, {}, NOW).id);
    expect(Date.parse(link.expiresAt) - NOW.getTime()).toBe(30 * 86_400_000);
    expect(isLinkActive(link, NOW)).toBe(true);
    const url = reviewLinkUrl("https://studio.learn.mostafaelsheikh.com/", link.id);
    expect(readReviewParam(new URL(url).search)).toBe(link.id);
    expect(readReviewParam("?review=short")).toBeNull();
    expect(randomToken(100)).toHaveLength(100);
  });
});

describe("local review store", () => {
  it("adds, resolves, reopens and deletes comments with their replies, and tells watchers", async () => {
    const store = new LocalReviewStore(new MemoryStorage());
    const seen: number[] = [];
    const stop = store.watchComments(lesson.id, (c) => seen.push(c.length));
    await store.addComment(comment("c1", 1000));
    await store.addComment(comment("c2", 2000, { parentId: "c1" }));
    await store.updateComment(lesson.id, "c1", { status: "resolved", resolvedBy: "r", resolvedAt: NOW.toISOString() });
    await store.updateComment(lesson.id, "c1", { status: "open" });
    let current: ReviewComment[] = [];
    store.watchComments(lesson.id, (c) => (current = c))();
    expect(current.find((c) => c.id === "c1")).not.toHaveProperty("resolvedBy");
    await store.deleteComment(lesson.id, "c1");
    stop();
    expect(seen).toEqual([0, 1, 2, 2, 2, 0]);
    await expect(store.addComment(comment("c3", 1, { body: "" }))).rejects.toThrow();
  });

  it("keeps links and verdicts per lesson", async () => {
    const store = new LocalReviewStore(new MemoryStorage());
    const link = buildReviewLink(DEMO_USERS.author, lesson.id, {}, NOW);
    await store.createLink(link);
    await store.revokeLink(link.id);
    expect((await store.openLink(link.id))?.revoked).toBe(true);
    expect(await store.listLinks("other")).toEqual([]);
    await store.addDecision({ id: "d1", lessonId: lesson.id, decision: "changes_requested", by: "r", at: NOW.toISOString(), contentHash: "a".repeat(64), note: "" });
    expect(await store.listDecisions(lesson.id)).toHaveLength(1);
  });
});

describe("offline review files", () => {
  it("round-trip between two devices, merging by id and keeping the later change", async () => {
    const author = new LocalReviewStore(new MemoryStorage());
    const reviewer = new LocalReviewStore(new MemoryStorage());
    await author.addComment(comment("c1", 1000, { authorEmail: DEMO_USERS.author.email, authorRole: "author" }));
    await reviewer.importReview(parseReviewBundle(JSON.parse(JSON.stringify(await author.exportReview(lesson.id)))));
    await reviewer.addComment(comment("c2", 2000));
    await reviewer.updateComment(lesson.id, "c1", { status: "resolved", resolvedBy: "r", resolvedAt: "2026-12-22T00:00:00Z" });
    await reviewer.addDecision({ id: "d1", lessonId: lesson.id, decision: "changes_requested", by: "r", at: NOW.toISOString(), contentHash: "a".repeat(64), note: "" });
    const back = parseReviewBundle(await reviewer.exportReview(lesson.id));
    expect(await author.importReview(back)).toEqual({ added: 2, updated: 1 });
    expect(await author.importReview(back)).toEqual({ added: 0, updated: 0 });
    let list: ReviewComment[] = [];
    author.watchComments(lesson.id, (c) => (list = c))();
    expect(list.find((c) => c.id === "c1")?.status).toBe("resolved");
    expect(await author.listDecisions(lesson.id)).toHaveLength(1);
  });

  it("refuses other files and newer versions, and drops invalid comments", () => {
    expect(() => parseReviewBundle({ format: "x" })).toThrow(/not a Learn Studio review file/);
    expect(() => parseReviewBundle({ format: "learn-studio-review", version: 99, lessonId: "l", comments: [], decisions: [] })).toThrow(/newer version/);
    const b = parseReviewBundle({
      format: "learn-studio-review", version: 1, lessonId: lesson.id, exportedAt: "",
      comments: [comment("ok", 1), comment("bad", -1), { ...comment("other", 1), lessonId: "other" }],
      decisions: [{ id: "d", lessonId: lesson.id, decision: "approved", by: "x", at: "", contentHash: "nope", note: "" }],
    });
    expect(b.comments.map((c) => c.id)).toEqual(["ok"]);
    expect(b.decisions).toEqual([]);
    expect(reviewFileName("Idempotency / pay", NOW)).toBe("Idempotency-pay_review_2026-12-21.lsreview.json");
    expect(mergeComments([], [comment("a", 1)]).added).toBe(1);
  });
});
