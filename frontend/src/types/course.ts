import { AudioPathType, ContentSourceType, RoleLensId } from "./blueprint";
import type { LessonVideo } from "./timeline";

export type LessonKind = "standard" | "project";

export type ConceptType =
  | "reading"
  | "video-reading"
  | "exercise"
  | "quiz"
  | "code-problem"
  | "project-overview";

export interface ScriptSegment {
  id: string;
  shotCode: string;
  startSec: number;
  endSec: number;
  spokenText: string;
  visualNote: string;
  droneCue: "calm_idle" | "intro_lens_pulse" | "concept_cue" | "subtle_nod" | "lens_switch_preview";
  expression: "neutral_approachable" | "warm_explaining" | "focused_problem" | "confident_solution";
}

/** A chapter start in the player's table of contents. */
export interface VideoChapter {
  id: string;
  atSec: number;
  title: string;
}

/**
 * A quiz inside the video. When playback reaches `atSec` the player pauses and asks the
 * questions. A required checkpoint must be answered before the video goes on.
 */
export interface VideoQuizCheckpoint {
  id: string;
  atSec: number;
  title: string;
  required: boolean;
  questions: QuizQuestion[];
}

export type HotspotAction =
  | { kind: "seek"; toSec: number }
  | { kind: "chapter"; chapterId: string }
  | { kind: "link"; url: string };

/**
 * A clickable area on the video, shown from `startSec` to `endSec`. The box is in fractions of
 * the stage (0 to 1) so it fits any player size.
 */
export interface VideoHotspot {
  id: string;
  startSec: number;
  endSec: number;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Pause the video while the hotspot shows, until the learner clicks it or plays again. */
  pauseUntilClicked: boolean;
  action: HotspotAction;
}

export interface VideoInteractions {
  chapters: VideoChapter[];
  quizzes: VideoQuizCheckpoint[];
  hotspots: VideoHotspot[];
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: { id: string; text: string; explanation: string }[];
  correctOptionIds: string[];
  multiSelect: boolean;
}

export type CriterionKind =
  | "io-case" // call functionName(...args) and compare with expected (JS and Python)
  | "js-assertion" // JS function body that returns a boolean
  | "py-assertion" // Python function body that returns a boolean
  | "regex-required"
  | "regex-forbidden";

export interface CompletionCriterion {
  id: string;
  label: string;
  kind: CriterionKind;
  /** Assertion body or regex pattern. Unused for io-case. */
  expression: string;
  weight: number;
  /** Hidden test: learners see that it passed or failed, never its label, input or message. */
  hidden?: boolean;
  /** io-case only. */
  functionName?: string;
  /** io-case only: JSON array of positional arguments. */
  argsJson?: string;
  /** io-case only: JSON of the expected return value. */
  expectedJson?: string;
}

export interface CodeProblemSpec {
  language: "javascript" | "typescript" | "python" | "sql";
  starterCode: string;
  solutionCode: string;
  instructions: string;
  criteria: CompletionCriterion[];
}

export interface ProjectSubmissionSpec {
  mode: "coding-workspace" | "manual-upload" | "both";
  deliverableChecklist: string[];
  acceptedFileExtensions: string[];
  maxUploadMb: number;
  rubricNotes: string;
  starterWorkspaceCode?: string;
}

export interface Concept {
  id: string;
  title: string;
  type: ConceptType;
  estimatedMinutes: number;
  lensOverride?: RoleLensId;
  // Reading / shared explanation markdown
  readingMarkdown: string;
  // Video side-by-side metadata
  videoMeta?: {
    durationSec: number;
    audioPath: AudioPathType;
    scriptSegments: ScriptSegment[];
    diagramSnippet: string;
    /** In-video interactivity: chapters, quiz checkpoints and hotspots. */
    interactions?: VideoInteractions;
  };
  // Guided exercise
  exerciseSteps?: string[];
  exerciseHints?: string[];
  exerciseSolution?: string;
  // Multi-choice quiz
  quizQuestions?: QuizQuestion[];
  // Auto-evaluated code problem
  codeProblem?: CodeProblemSpec;
  // Project brief & submission rules
  projectSubmission?: ProjectSubmissionSpec;
}

export interface Lesson {
  id: string;
  slug: string;
  titleAr: string;
  titleEn: string;
  kind: LessonKind;
  activeLens: RoleLensId;
  contentSource: ContentSourceType;
  presetId: string;
  summary: string;
  reviewerSignoff?: {
    approvedBy: string;
    approvedAt: string;
  };
  concepts: Concept[];
  projectConfig?: ProjectSubmissionSpec;
  /** The lesson's video as scenes on a timeline. Part of the reviewed content. */
  video?: LessonVideo;
}

export interface Course {
  id: string;
  slug: string;
  titleAr: string;
  titleEn: string;
  domain: "Software Engineering" | "Cloud Services" | "AI" | "Data Science" | "Data Engineering";
  level: "Beginner" | "Intermediate" | "Senior";
  description: string;
  defaultPresetId: string;
  /** Theme (presenters, drone, badges, palette) for this track. Missing means the Studio theme. */
  themeId?: string;
  updatedAt: string;
  lessons: Lesson[];
}

export interface ProjectSubmissionRecord {
  id: string;
  courseId: string;
  lessonId: string;
  learnerEmail: string;
  mode: "coding-workspace" | "manual-upload";
  codeSnapshot?: string;
  uploadedFileName?: string;
  uploadedFileSizeBytes?: number;
  repoUrl?: string;
  notes: string;
  submittedAt: string;
  status: "submitted" | "reviewed";
}
