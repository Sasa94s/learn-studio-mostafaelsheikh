import type { ContentSourceType } from "@/types/blueprint";

/** One spoken word with its time in the lesson audio, in seconds. */
export interface CaptionWord {
  id: string;
  text: string;
  startSec: number;
  endSec: number;
  /** Marked by filler detection ("يعني", "um"); the editor offers to cut it. */
  filler?: boolean;
}

/** One caption on screen. `words` is there when the cue came from word timings. */
export interface CaptionCue {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  words?: CaptionWord[];
}

export type CaptionDirection = "rtl" | "ltr";

/**
 * How a track is shown. Which edge the subtitles are pinned to is the stage layout's
 * `captionEdge` (the captions layer on the canvas), shared by every track.
 */
export interface CaptionStyle {
  /** Word-by-word highlight (dynamic captions); needs word timings. */
  highlightWords: boolean;
}

export interface CaptionSignoff {
  reviewerId: string;
  reviewerName: string;
  signedAt: string;
}

/**
 * A caption track: the cues for one language. A translation keeps the cue times of the track
 * it was made from (`sourceTrackId`) and has no word timings.
 */
export interface CaptionTrack {
  id: string;
  /** BCP 47 language tag, such as "ar-EG" or "en". */
  language: string;
  direction: CaptionDirection;
  label: string;
  contentSource: ContentSourceType;
  reviewerSignoff?: CaptionSignoff;
  /** How the cues were made: Whisper, an imported file, a translation or by hand. */
  origin: "whisper" | "import" | "translation" | "manual";
  sourceTrackId?: string;
  style: CaptionStyle;
  cues: CaptionCue[];
}

/** A chapter drafted from the transcript. */
export interface TranscriptChapter {
  startSec: number;
  title: string;
}

/** Title, description and chapters drafted from the transcript. Always AI-made until reviewed. */
export interface TranscriptSummary {
  title: string;
  description: string;
  chapters: TranscriptChapter[];
  contentSource: ContentSourceType;
}
