import type {
  Concept,
  QuizQuestion,
  ScriptSegment,
  VideoChapter,
  VideoHotspot,
  VideoInteractions,
  VideoQuizCheckpoint,
} from "@/types/course";

/**
 * The interactive player's rules, kept free of React so the studio player, the SCORM player
 * and the tests all agree. Times are seconds from the start of the concept's video.
 */

export function emptyInteractions(): VideoInteractions {
  return { chapters: [], quizzes: [], hotspots: [] };
}

export function interactionsOf(concept: Concept): VideoInteractions {
  const i = concept.videoMeta?.interactions;
  return {
    chapters: i?.chapters ?? [],
    quizzes: i?.quizzes ?? [],
    hotspots: i?.hotspots ?? [],
  };
}

/* ------------------------------------------------------------------ Quizzes */

export interface QuizGrade {
  perQuestion: { id: string; correct: boolean }[];
  score: number;
  total: number;
  percent: number;
}

export function gradeQuiz(questions: QuizQuestion[], answers: Record<string, string[]>): QuizGrade {
  const perQuestion = questions.map((q) => {
    const picked = [...(answers[q.id] ?? [])].sort();
    const correct = [...q.correctOptionIds].sort();
    return { id: q.id, correct: picked.length > 0 && JSON.stringify(picked) === JSON.stringify(correct) };
  });
  const score = perQuestion.filter((q) => q.correct).length;
  return { perQuestion, score, total: questions.length, percent: questions.length ? Math.round((score / questions.length) * 100) : 0 };
}

/**
 * The checkpoint the player must stop at when time moves from `prevSec` to `nextSec`, or null.
 * Only forward playback stops; seeking back never re-asks an answered checkpoint. A seek forward
 * past an unanswered required checkpoint stops at that checkpoint, so it cannot be skipped.
 */
export function checkpointToStopAt(
  quizzes: VideoQuizCheckpoint[],
  prevSec: number,
  nextSec: number,
  answeredIds: ReadonlySet<string>
): VideoQuizCheckpoint | null {
  if (nextSec <= prevSec) return null;
  const sorted = [...quizzes].sort((a, b) => a.atSec - b.atSec);
  for (const q of sorted) {
    if (answeredIds.has(q.id)) continue;
    if (q.atSec > nextSec) break;
    const crossed = q.atSec > prevSec || (prevSec === 0 && q.atSec === 0);
    if (crossed) return q;
  }
  return null;
}

/** The furthest time a learner may seek to: the first unanswered required checkpoint. */
export function seekLimit(quizzes: VideoQuizCheckpoint[], durationSec: number, answeredIds: ReadonlySet<string>): number {
  const blocking = quizzes
    .filter((q) => q.required && !answeredIds.has(q.id))
    .map((q) => q.atSec)
    .sort((a, b) => a - b);
  return blocking.length ? Math.min(blocking[0], durationSec) : durationSec;
}

export interface CheckpointResult {
  checkpointId: string;
  score: number;
  total: number;
  answeredAt: string;
}

/** Overall in-video score across checkpoints, as SCORM's 0-100 raw score. */
export function overallPercent(quizzes: VideoQuizCheckpoint[], results: Record<string, CheckpointResult>): number {
  const total = quizzes.reduce((n, q) => n + q.questions.length, 0);
  if (!total) return 100;
  const score = quizzes.reduce((n, q) => n + (results[q.id]?.score ?? 0), 0);
  return Math.round((score / total) * 100);
}

/* ------------------------------------------------------------------ Hotspots */

export function activeHotspots(hotspots: VideoHotspot[], tSec: number): VideoHotspot[] {
  return hotspots.filter((h) => tSec >= h.startSec && tSec < h.endSec);
}

/** Only http and https links open; anything else (javascript:, data:, file:) is refused. */
export function safeHotspotUrl(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Where a hotspot click sends playback, or a link to open. */
export function resolveHotspot(
  h: VideoHotspot,
  chapters: VideoChapter[]
): { seekTo: number } | { openUrl: string } | null {
  switch (h.action.kind) {
    case "seek":
      return { seekTo: Math.max(0, h.action.toSec) };
    case "chapter": {
      const id = h.action.chapterId;
      const ch = chapters.find((c) => c.id === id);
      return ch ? { seekTo: ch.atSec } : null;
    }
    case "link": {
      const url = safeHotspotUrl(h.action.url);
      return url ? { openUrl: url } : null;
    }
  }
}

/* ------------------------------------------------------------------ Chapters */

export function sortedChapters(chapters: VideoChapter[]): VideoChapter[] {
  return [...chapters].sort((a, b) => a.atSec - b.atSec);
}

export function chapterAt(chapters: VideoChapter[], tSec: number): VideoChapter | null {
  let current: VideoChapter | null = null;
  for (const c of sortedChapters(chapters)) {
    if (c.atSec <= tSec) current = c;
    else break;
  }
  return current;
}

/* ------------------------------------------------------------------ Transcript search */

/**
 * Folds Arabic and Latin text for search: drops tashkeel and tatweel, treats أ إ آ ٱ as ا,
 * ى as ي, ة as ه, and ignores case. "المُدخلات" finds "المدخلات".
 */
export function normalizeForSearch(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
    .replace(/\u0640/g, "")
    .replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/\u0629/g, "\u0647")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export interface TranscriptHit {
  segmentId: string;
  startSec: number;
  text: string;
}

/** Segments of the timed script whose spoken text contains every word of the query. */
export function searchTranscript(segments: ScriptSegment[], query: string): TranscriptHit[] {
  const words = normalizeForSearch(query).split(" ").filter(Boolean);
  if (!words.length) return [];
  return segments
    .filter((s) => {
      const hay = normalizeForSearch(s.spokenText);
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => a.startSec - b.startSec)
    .map((s) => ({ segmentId: s.id, startSec: s.startSec, text: s.spokenText }));
}

/* ------------------------------------------------------------------ Validation */

/** Authoring problems shown under the interactions editor. Empty means the setup is valid. */
export function interactionProblems(interactions: VideoInteractions, durationSec: number): string[] {
  const out: string[] = [];
  const inside = (t: number) => t >= 0 && t <= durationSec;
  interactions.chapters.forEach((c, i) => {
    const name = c.title || `Chapter ${i + 1}`;
    if (!c.title.trim()) out.push(`Chapter ${i + 1}: needs a title.`);
    if (!inside(c.atSec)) out.push(`${name}: starts outside the video (0 to ${durationSec}s).`);
  });
  const starts = interactions.chapters.map((c) => c.atSec);
  if (new Set(starts).size !== starts.length) out.push("Two chapters start at the same time.");

  interactions.quizzes.forEach((q, i) => {
    const name = q.title || `Quiz ${i + 1}`;
    if (!inside(q.atSec)) out.push(`${name}: is outside the video (0 to ${durationSec}s).`);
    if (!q.questions.length) out.push(`${name}: has no questions.`);
    q.questions.forEach((qq, qi) => {
      if (!qq.prompt.trim()) out.push(`${name}, question ${qi + 1}: needs a prompt.`);
      if (qq.options.length < 2) out.push(`${name}, question ${qi + 1}: needs at least two options.`);
      if (!qq.correctOptionIds.length) out.push(`${name}, question ${qi + 1}: mark the correct option.`);
      if (!qq.multiSelect && qq.correctOptionIds.length > 1) out.push(`${name}, question ${qi + 1}: one answer only, or allow several.`);
    });
  });

  interactions.hotspots.forEach((h, i) => {
    const name = h.label || `Hotspot ${i + 1}`;
    if (!h.label.trim()) out.push(`Hotspot ${i + 1}: needs a label (screen readers read it).`);
    if (!(h.endSec > h.startSec)) out.push(`${name}: end must be after start.`);
    if (!inside(h.startSec) || !inside(h.endSec)) out.push(`${name}: shows outside the video (0 to ${durationSec}s).`);
    const box = [h.x, h.y, h.w, h.h];
    if (box.some((v) => !(v >= 0 && v <= 1)) || h.w <= 0 || h.h <= 0 || h.x + h.w > 1.0001 || h.y + h.h > 1.0001) {
      out.push(`${name}: the box must sit inside the stage.`);
    }
    if (h.action.kind === "link" && !safeHotspotUrl(h.action.url)) out.push(`${name}: use an http:// or https:// link.`);
    if (h.action.kind === "seek" && !inside(h.action.toSec)) out.push(`${name}: jumps outside the video.`);
    if (h.action.kind === "chapter") {
      const id = h.action.chapterId;
      if (!interactions.chapters.some((c) => c.id === id)) out.push(`${name}: pick a chapter to jump to.`);
    }
  });
  return out;
}

/* ------------------------------------------------------------------ Formatting */

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
