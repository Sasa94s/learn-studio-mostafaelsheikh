/**
 * Caption tracks as a whole: making one from Whisper or a file, translations, the
 * content-source label and sign-off, and the AI title, description and chapters.
 */
import type { StudioUser } from "@/types/auth";
import type {
  CaptionCue,
  CaptionDirection,
  CaptionTrack,
  TranscriptChapter,
  TranscriptSummary,
} from "@/types/captions";
import { canApproveHuman } from "@/lib/governance";

const RTL_LANGUAGES = new Set(["ar", "fa", "he", "ur", "ps", "ckb", "yi", "dv"]);

export function directionFor(language: string): CaptionDirection {
  return RTL_LANGUAGES.has(language.split("-")[0].toLowerCase()) ? "rtl" : "ltr";
}

export interface NewTrackInput {
  id: string;
  language: string;
  label: string;
  origin: CaptionTrack["origin"];
  cues: CaptionCue[];
  sourceTrackId?: string;
}

/**
 * A new track. Anything Whisper, a translation or an imported file made starts as
 * `ai-generated`; only an owner or reviewer sign-off makes it `human-supervised`.
 */
export function newCaptionTrack(input: NewTrackInput): CaptionTrack {
  return {
    ...input,
    direction: directionFor(input.language),
    contentSource: "ai-generated",
    style: { highlightWords: input.cues.some((c) => (c.words?.length ?? 0) > 0) },
  };
}

export interface TrackGovernanceResult {
  track: CaptionTrack;
  notice: string | null;
}

/**
 * Applies the content-source rules to a caption edit, like lessons:
 * the AI pipeline's tracks stay AI-generated, only owner or reviewer approve, and an edit by
 * anyone else to a reviewed track sends it back to `مولّد بالذكاء الاصطناعي`.
 */
export function applyTrackGovernance(
  prev: CaptionTrack | null,
  next: CaptionTrack,
  user: StudioUser,
  now: string = new Date().toISOString()
): TrackGovernanceResult {
  const strip = (t: CaptionTrack): CaptionTrack => {
    const { reviewerSignoff: _drop, ...rest } = t;
    void _drop;
    return { ...rest, contentSource: "ai-generated" };
  };
  const wantsHuman = next.contentSource === "human-supervised";
  if (user.role === "ai_pipeline") {
    return wantsHuman || next.reviewerSignoff
      ? { track: strip(next), notice: "AI pipeline captions are always labelled مولّد بالذكاء الاصطناعي." }
      : { track: next, notice: null };
  }
  if (!canApproveHuman(user)) {
    if (!wantsHuman) return { track: next, notice: null };
    const wasHuman = prev?.contentSource === "human-supervised";
    return {
      track: strip(next),
      notice: wasHuman
        ? "Edited after review: the captions are back to مولّد بالذكاء الاصطناعي until an owner or reviewer approves them."
        : "Only an owner or reviewer can approve بإشراف مصطفى.",
    };
  }
  if (!wantsHuman) return { track: strip(next), notice: null };
  return {
    track: { ...next, reviewerSignoff: { reviewerId: user.id, reviewerName: user.name, signedAt: now } },
    notice: null,
  };
}

/** One line to translate, keyed by cue id so the answer lines up with the cue times. */
export interface TranslationLine {
  id: string;
  text: string;
}

export function translationLines(track: CaptionTrack): TranslationLine[] {
  return track.cues.map((c) => ({ id: c.id, text: c.text }));
}

export interface TranslationApplyResult {
  track: CaptionTrack;
  /** Cue ids the translator gave no text for; they keep the source text so nothing is lost. */
  missing: string[];
}

/**
 * Builds the translated track from the translator's answer. It keeps the source's cue times,
 * drops word timings (they belong to the source language) and is always AI-generated.
 */
export function applyTranslation(
  source: CaptionTrack,
  language: string,
  label: string,
  translated: Record<string, string>
): TranslationApplyResult {
  const missing: string[] = [];
  const cues = source.cues.map((c) => {
    const text = translated[c.id]?.replace(/\s+/g, " ").trim();
    if (!text) missing.push(c.id);
    return { id: c.id, startSec: c.startSec, endSec: c.endSec, text: text || c.text };
  });
  const track = newCaptionTrack({
    id: `${source.id}-${language}`,
    language,
    label,
    origin: "translation",
    sourceTrackId: source.id,
    cues,
  });
  return { track: { ...track, style: { ...source.style, highlightWords: false } }, missing };
}

/** Plain transcript text with a time stamp per cue, as the summary model reads it. */
export function transcriptText(track: CaptionTrack): string {
  return track.cues.map((c) => `[${Math.floor(c.startSec)}] ${c.text}`).join("\n");
}

/**
 * Checks the model's title, description and chapters. Chapters must start inside the video,
 * in order, at least 10 seconds apart, and the first one starts at 0 (YouTube's rule too).
 */
export function parseSummary(raw: unknown, durationSec: number): TranscriptSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = typeof r.title === "string" ? r.title.trim() : "";
  const description = typeof r.description === "string" ? r.description.trim() : "";
  if (!title) return null;
  const chapters: TranscriptChapter[] = [];
  const candidates = (Array.isArray(r.chapters) ? r.chapters : [])
    .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    .map((c) => ({ start: Number(c.startSec), name: typeof c.title === "string" ? c.title.trim() : "" }))
    .filter((c) => c.name && Number.isFinite(c.start) && c.start >= 0 && c.start < durationSec)
    .sort((a, b) => a.start - b.start);
  for (const { start, name } of candidates) {
    const last = chapters[chapters.length - 1];
    if (last && start - last.startSec < 10) continue;
    chapters.push({ startSec: Math.floor(start), title: name });
  }
  if (chapters.length > 0) chapters[0] = { ...chapters[0], startSec: 0 };
  return { title, description, chapters, contentSource: "ai-generated" };
}
